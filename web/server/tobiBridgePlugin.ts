import type { Plugin } from 'vite'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { spawn, spawnSync } from 'node:child_process'

const __dirname = import.meta.dirname;
const DEFAULT_WEB_ROOT = path.resolve(__dirname, '..');
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '../..');

function sanitizeTelemetryText(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .replace(/[a-zA-Z]:[\\/][^\s"'`<>|]+/g, './workspace')
    .replace(/\/(?:Users|home)\/[^\s"'`<>|]+/gi, './workspace')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, 'local-agent-session');
}

const PROTECTED_DEMO_SLUGS = new Set([
  'tobitests',
  'tobi',
  'vetconnect',
  'vetconnect-demo',
  'tobitests-self-audit',
]);

const VALID_AUDIT_SCOPES = new Set(['frontend', 'backend', 'fullstack']);
const VALID_ORCHESTRATION_MODES = new Set(['dual', 'single']);
const VALID_AGENT_ENGINES = new Set([
  'antigravity',
  'opencode',
  'claude-code',
  'cursor',
  'codex',
  'windsurf',
  'custom',
]);
const STATE_BODY_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_BODY_MAX_BYTES = 64 * 1024;
const MAX_STDERR_CHARS = 4096;

function isNoStateWrite(): boolean {
  const val = String(process.env.TOBI_NO_STATE_WRITE || '').toLowerCase();
  return val === '1' || val === 'true';
}

function slugifyProject(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/^custom-/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'tobitests'
  );
}

function validateExplicitSlug(raw: unknown): { ok: true; raw: string; slug: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Missing or non-string project identifier' };
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.includes('\0') ||
    trimmed.includes('\\') ||
    trimmed.includes('/') ||
    trimmed.includes('..') ||
    /^[a-zA-Z]:/.test(trimmed)
  ) {
    return { ok: false, error: 'Invalid project identifier' };
  }
  const normalized = trimmed
    .toLowerCase()
    .replace(/^custom-/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  if (!normalized) {
    return { ok: false, error: 'Project identifier contains no valid slug characters' };
  }
  return { ok: true, raw: trimmed, slug: normalized };
}

function isContainedPath(normBase: string, normTarget: string): boolean {
  const baseCmp = process.platform === 'win32' ? normBase.toLowerCase() : normBase;
  const targetCmp = process.platform === 'win32' ? normTarget.toLowerCase() : normTarget;
  const rel = path.relative(baseCmp, targetCmp);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function resolveContained(
  baseDir: string,
  rawRel: string,
): { ok: true; fullPath: string } | { ok: false; status: 400 | 403; error: string } {
  if (typeof rawRel !== 'string') {
    return { ok: false, status: 400, error: 'Invalid path input' };
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawRel);
  } catch {
    return { ok: false, status: 400, error: 'Malformed percent-encoding in path' };
  }
  if (
    !decoded ||
    decoded.includes('\0') ||
    decoded.includes('\\') ||
    /^[a-zA-Z]:/.test(decoded) ||
    decoded.startsWith('//')
  ) {
    return { ok: false, status: 400, error: 'Disallowed characters or prefix in path' };
  }

  const resolvedBase = path.resolve(baseDir);
  const stripped = decoded.replace(/^\/+/, '');
  if (!stripped || /^[a-zA-Z]:/.test(stripped)) {
    return { ok: false, status: 400, error: 'Invalid relative path' };
  }

  const fullPath = path.resolve(resolvedBase, stripped);
  if (!isContainedPath(resolvedBase, fullPath)) {
    return { ok: false, status: 403, error: 'Path escapes allowed directory' };
  }

  // Walk upward to the nearest existing ancestor so symlinked parent dirs cannot escape baseDir.
  if (fs.existsSync(resolvedBase)) {
    let realBase: string;
    try {
      realBase = fs.realpathSync(resolvedBase);
    } catch {
      return { ok: false, status: 403, error: 'Unable to resolve base directory' };
    }
    let cursor = fullPath;
    while (true) {
      if (fs.existsSync(cursor)) {
        try {
          const realCursor = fs.realpathSync(cursor);
          if (!isContainedPath(realBase, realCursor)) {
            return { ok: false, status: 403, error: 'Symlink path escapes allowed directory' };
          }
        } catch {
          return { ok: false, status: 403, error: 'Unable to resolve path target' };
        }
        break;
      }
      const parent = path.dirname(cursor);
      if (parent === cursor) break;
      cursor = parent;
    }
  }

  return { ok: true, fullPath };
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-cache');
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

export function readJsonBody(
  req: IncomingMessage,
  maxBytes: number = DEFAULT_BODY_MAX_BYTES,
): Promise<Record<string, any>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (status: number, error: string) => {
      if (settled) return;
      settled = true;
      reject({ status, error });
    };

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        fail(413, `Request body exceeds maximum size of ${maxBytes} bytes`);
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on('error', (err) => fail(400, String(err)));
    req.on('aborted', () => fail(400, 'Request aborted'));
    req.on('end', () => {
      if (settled) return;
      settled = true;
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text.trim()) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject({ status: 400, error: 'Request body must be a JSON object' });
          return;
        }
        resolve(parsed as Record<string, any>);
      } catch (err) {
        reject({ status: 400, error: `Invalid JSON body: ${String(err)}` });
      }
    });
  });
}

let cachedPythonExecutable: string | null = null;

function resolvePythonExecutable(): string {
  const override = process.env.TOBI_PYTHON?.trim();
  if (override) return override;
  if (cachedPythonExecutable) return cachedPythonExecutable;

  const candidates = process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python'];
  for (const cmd of candidates) {
    try {
      const probe = spawnSync(cmd, ['--version'], { shell: false, stdio: 'ignore', timeout: 3000 });
      if (probe.status === 0) {
        cachedPythonExecutable = cmd;
        return cmd;
      }
    } catch {}
  }
  return candidates[0];
}

function killProcessTree(child: ReturnType<typeof spawn>): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { shell: false, stdio: 'ignore' });
    } catch {
      try { child.kill(); } catch {}
    }
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      try { child.kill('SIGKILL'); } catch {}
    }
  }
}

function truncateTail(text: string, maxChars: number = MAX_STDERR_CHARS): string {
  if (text.length <= maxChars) return text;
  return text.slice(text.length - maxChars);
}

function normalizeHealingCandidate(raw: any): Record<string, any> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const fragileSelector = 'fragileSelector' in raw ? raw.fragileSelector : raw.brokenLocator;
  const autoHealable = 'autoHealable' in raw ? Boolean(raw.autoHealable) : Boolean(raw.canAutoHeal);
  const out: Record<string, any> = {
    fragileSelector: String(fragileSelector ?? ''),
    suggestedLocator: String(raw.suggestedLocator ?? ''),
    autoHealable,
  };
  if (typeof raw.strategy === 'string' && raw.strategy) out.strategy = raw.strategy;
  if (typeof raw.reason === 'string' && raw.reason) out.reason = raw.reason;
  if (typeof raw.confidence === 'number') out.confidence = raw.confidence;
  return out;
}

const LOCK_SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms: number): void {
  try {
    Atomics.wait(LOCK_SLEEP_BUF, 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {}
  }
}

export function withFileLockSync<T>(
  filePath: string,
  fn: () => T,
  options?: { retries?: number; delayMs?: number; staleMs?: number },
): T {
  const retries = options?.retries ?? 8;
  const delayMs = options?.delayMs ?? 100;
  const staleMs = options?.staleMs ?? 10_000;
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const lockPath = `${filePath}.lock`;
  let acquired = false;

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      if (fs.existsSync(lockPath)) {
        const ageMs = Date.now() - fs.statSync(lockPath).mtimeMs;
        if (ageMs > staleMs) {
          try {
            fs.unlinkSync(lockPath);
          } catch {}
        }
      }
    } catch {}

    try {
      const fd = fs.openSync(lockPath, 'wx');
      fs.closeSync(fd);
      acquired = true;
      break;
    } catch (err: any) {
      if (err?.code === 'EEXIST' && attempt < retries - 1) {
        sleepSync(delayMs);
        continue;
      }
      if (err?.code !== 'EEXIST') {
        break;
      }
    }
  }

  try {
    return fn();
  } finally {
    if (acquired && fs.existsSync(lockPath)) {
      try {
        fs.unlinkSync(lockPath);
      } catch {}
    }
  }
}

function atomicWriteJsonSync(filePath: string, data: unknown): void {
  withFileLockSync(filePath, () => {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const content = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, content, 'utf8');
      try {
        fs.renameSync(tmpPath, filePath);
      } catch {
        fs.writeFileSync(filePath, content, 'utf8');
        if (fs.existsSync(tmpPath)) {
          try {
            fs.unlinkSync(tmpPath);
          } catch {}
        }
      }
    } catch (err) {
      if (fs.existsSync(tmpPath)) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {}
      }
      throw err;
    }
  });
}

function getAntigravityLiveStatus() {
  try {
    const home = process.env.USERPROFILE || process.env.HOME || os.homedir();
    const brainDir = path.join(home, '.gemini', 'antigravity', 'brain');
    if (!fs.existsSync(brainDir)) return null;

    const dirs = fs.readdirSync(brainDir, { withFileTypes: true })
      .filter((d: any) => d.isDirectory() && !d.name.startsWith('.'))
      .map((d: any) => {
        const p = path.join(brainDir, d.name, '.system_generated', 'logs', 'transcript.jsonl');
        if (fs.existsSync(p)) {
          return { dir: d.name, path: p, mtime: fs.statSync(p).mtimeMs };
        }
        return null;
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.mtime - a.mtime);

    if (dirs.length === 0 || !dirs[0]) return null;
    const activeTranscript = dirs[0].path;

    const stat = fs.statSync(activeTranscript);
    const bufferSize = Math.min(stat.size, 65536);
    const fd = fs.openSync(activeTranscript, 'r');
    const buffer = Buffer.alloc(bufferSize);
    fs.readSync(fd, buffer, 0, bufferSize, Math.max(0, stat.size - bufferSize));
    fs.closeSync(fd);

    const rawLines = buffer.toString('utf8').trim().split('\n');
    const items: any[] = [];
    for (let i = rawLines.length - 1; i >= 0 && items.length < 25; i--) {
      try {
        items.push(JSON.parse(rawLines[i]));
      } catch (e) {}
    }

    const latest = items[0];
    if (!latest) return null;

    const now = Date.now();
    const latestTime = new Date(latest.created_at || now).getTime();
    const secondsAgo = Math.max(0, Math.round((now - latestTime) / 1000));

    let action = 'En guardia Â· Mesa de Comando';
    let detail = 'Puesto listo para recibir Ã³rdenes';
    let icon = 'âš¡';
    let isWorking = true;
    let timeLabel = `Live Â· ${secondsAgo}s`;

    const lastToolCall = items.find((it: any) => it.tool_calls && it.tool_calls.length > 0);
    const lastThought = items.find((it: any) => it.thinking && it.thinking.trim().length > 0);

    if (latest.type === 'USER_INPUT') {
      action = 'Leyendo solicitud del Operator...';
      const cleanMsg = latest.content ? sanitizeTelemetryText(latest.content.replace(/<[^>]+>/g, '').trim()) : '';
      detail = cleanMsg ? `"${cleanMsg.slice(0, 80)}..."` : 'Analizando requerimiento recibido en chat';
      icon = 'ðŸ“–';
      isWorking = true;
      timeLabel = `Leyendo Â· ${secondsAgo}s`;
    } else if (latest.type === 'PLANNER_RESPONSE' && latest.tool_calls && latest.tool_calls.length > 0) {
      const tc = latest.tool_calls[0];
      const rawAction = sanitizeTelemetryText(tc.args?.toolAction?.replace(/"/g, '') || tc.args?.toolSummary?.replace(/"/g, '') || tc.name);
      action = rawAction;

      if (tc.name === 'run_command') {
        icon = 'ðŸ’»';
        detail = sanitizeTelemetryText(tc.args?.CommandLine?.replace(/"/g, '')?.slice(0, 85)) || 'Ejecutando comando en consola';
      } else if (tc.name === 'view_file') {
        icon = 'ðŸ”';
        const file = tc.args?.AbsolutePath?.replace(/"/g, '')?.split(/[\\/]/).pop();
        detail = file ? `Inspeccionando ${sanitizeTelemetryText(file)}` : 'Leyendo archivo del proyecto';
      } else if (tc.name === 'replace_file_content' || tc.name === 'write_to_file') {
        icon = 'âœï¸';
        const file = (tc.args?.TargetFile || tc.args?.AbsolutePath)?.replace(/"/g, '')?.split(/[\\/]/).pop();
        detail = file ? `Escribiendo cambios en ${sanitizeTelemetryText(file)}` : 'Modificando cÃ³digo del sistema';
      } else if (tc.name === 'call_mcp_tool') {
        icon = 'ðŸ”Œ';
        detail = `MCP ${tc.args?.ServerName} â€º ${tc.args?.ToolName}`;
      } else {
        icon = 'ðŸ› ï¸';
        detail = sanitizeTelemetryText(tc.args?.toolSummary?.replace(/"/g, '')) || 'Procesando paso de ingenierÃ­a';
      }
      isWorking = true;
      timeLabel = `Ejecutando Â· ${secondsAgo}s`;
    } else if (latest.type === 'GENERIC' && latest.source === 'MODEL') {
      if (lastToolCall && lastToolCall.tool_calls) {
        const tc = lastToolCall.tool_calls[0];
        const rawAction = sanitizeTelemetryText(tc.args?.toolAction?.replace(/"/g, '') || tc.name);
        action = `Procesando: ${rawAction}`;
        icon = 'ðŸ§ ';
        detail = 'Evaluando respuesta tÃ©cnica y preparando siguiente paso';
      } else {
        action = 'Razonando arquitectura...';
        icon = 'ðŸ§ ';
        detail = 'Evaluando lÃ³gica y verificando reglas';
      }
      isWorking = true;
      timeLabel = `Pensando Â· ${secondsAgo}s`;
    } else if (latest.type === 'PLANNER_RESPONSE' && !latest.tool_calls) {
      if (secondsAgo < 30) {
        action = 'Respuesta entregada al Operator';
        detail = 'Esperando revisiÃ³n y nueva indicaciÃ³n';
        icon = 'ðŸ’¬';
        isWorking = true;
        timeLabel = `Reciente Â· ${secondsAgo}s`;
      } else {
        action = 'En guardia Â· Mesa de Comando';
        detail = 'Esperando nuevo requerimiento o consulta';
        icon = 'â˜•';
        isWorking = false;
        timeLabel = `Standby Â· ${Math.round(secondsAgo / 60)}m`;
      }
    }

    let thoughtSnippet: string | null = null;
    if (lastThought && lastThought.thinking) {
      thoughtSnippet = sanitizeTelemetryText(lastThought.thinking.trim().slice(0, 160).replace(/\n+/g, ' '));
    }

    return {
      conversationId: 'local-agent-session',
      stepIndex: latest.step_index,
      type: latest.type,
      source: latest.source,
      secondsAgo,
      isWorking,
      action: sanitizeTelemetryText(action),
      detail: sanitizeTelemetryText(detail),
      icon,
      timeLabel,
      thoughtSnippet,
      history: items.filter((it: any) => it.tool_calls || it.type === 'USER_INPUT').slice(0, 8).map((it: any) => {
        let title = 'AcciÃ³n de agente';
        let actIcon = 'ðŸ› ï¸';
        if (it.type === 'USER_INPUT') {
          title = 'Mensaje del Operator';
          actIcon = 'ðŸ‘¤';
        } else if (it.tool_calls && it.tool_calls[0]) {
          const tc = it.tool_calls[0];
          title = sanitizeTelemetryText(tc.args?.toolAction?.replace(/"/g, '') || tc.args?.toolSummary?.replace(/"/g, '') || tc.name);
          actIcon = tc.name === 'run_command' ? 'ðŸ’»' : tc.name === 'view_file' ? 'ðŸ”' : (tc.name.includes('write') || tc.name.includes('replace')) ? 'âœï¸' : 'ðŸ› ï¸';
        }
        return {
          step: it.step_index,
          type: it.type,
          time: it.created_at,
          action: title,
          icon: actIcon
        };
      })
    };
  } catch (err) {
    return null;
  }
}

function detectEnvironmentAgents(repoRoot: string = DEFAULT_REPO_ROOT): string[] {
  const detected: string[] = [];
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir();

  // 1. Antigravity: ~/.gemini/antigravity or AGY environment
  const agyBrain = path.join(home, '.gemini', 'antigravity');
  if (fs.existsSync(agyBrain) || process.env.ANTIGRAVITY || process.env.AGY_VERSION) {
    detected.push('antigravity');
  }

  // 2. OpenCode: opencode.json in repo or ~/.opencode
  const opencodeJson = path.join(repoRoot, 'opencode.json');
  const opencodeHome = path.join(home, '.opencode');
  if (fs.existsSync(opencodeJson) || fs.existsSync(opencodeHome)) {
    detected.push('opencode');
  }

  // 3. Claude Code: CLAUDE.md in repo or ~/.claude
  const claudeMd = path.join(repoRoot, 'CLAUDE.md');
  const claudeHome = path.join(home, '.claude');
  if (fs.existsSync(claudeMd) || fs.existsSync(claudeHome)) {
    detected.push('claude-code');
  }

  // 4. Cursor: .cursorrules or .cursor in repo or home
  const cursorRules = path.join(repoRoot, '.cursorrules');
  const cursorDir = path.join(repoRoot, '.cursor');
  if (fs.existsSync(cursorRules) || fs.existsSync(cursorDir)) {
    detected.push('cursor');
  }

  // 5. Codex: CODEX.md or .codex
  const codexMd = path.join(repoRoot, 'CODEX.md');
  const codexDir = path.join(repoRoot, '.codex');
  if (fs.existsSync(codexMd) || fs.existsSync(codexDir)) {
    detected.push('codex');
  }

  // 6. Windsurf: .windsurfrules or .codeium
  const windsurfRules = path.join(repoRoot, '.windsurfrules');
  const codeiumHome = path.join(home, '.codeium');
  if (fs.existsSync(windsurfRules) || fs.existsSync(codeiumHome)) {
    detected.push('windsurf');
  }

  // 7. Custom agent engine is always supported
  detected.push('custom');

  return detected;
}

export function tobiTestsBridgePlugin(options?: { rootDir?: string }): Plugin {
  return {
    name: 'tobitests-bridge',
    configureServer(server) {
      const repoRoot = options?.rootDir ? path.resolve(options.rootDir) : DEFAULT_REPO_ROOT;
      const webRoot = options?.rootDir ? path.join(repoRoot, 'web') : DEFAULT_WEB_ROOT;
      const publicDir = path.join(webRoot, 'public');
      const publicDataDir = path.join(publicDir, 'data');
      const publicEvidenceDir = path.join(publicDir, 'evidence');
      const workspacesDir = path.join(repoRoot, 'workspaces');
      const stateFilePath = path.join(webRoot, 'src', 'data', 'tobi-state.json');
      const publicTobiStatePath = path.join(publicDataDir, 'tobitests-state.json');
      const publicLivePath = path.join(publicDataDir, 'antigravity-live.json');
      const sseClients = new Set<any>();
      let auditInProgress = false;

      const noStateWrite = isNoStateWrite();
      const inMemoryFiles = new Map<string, string>();
      const deletedInMemory = new Set<string>();
      const memKey = (filePath: string) => path.resolve(filePath);

      const broadcastSse = (event: Record<string, unknown>) => {
        const frame = `data: ${JSON.stringify(event)}\n\n`;
        sseClients.forEach((client) => {
          try {
            client.write(frame);
          } catch {}
        });
      };

      const existsWithIsolation = (filePath: string): boolean => {
        const key = memKey(filePath);
        if (noStateWrite) {
          if (deletedInMemory.has(key)) return false;
          if (inMemoryFiles.has(key)) return true;
        }
        return fs.existsSync(filePath);
      };

      const readFileWithIsolation = (filePath: string): string => {
        const key = memKey(filePath);
        if (noStateWrite) {
          if (deletedInMemory.has(key)) {
            throw new Error(`ENOENT: deleted in memory: ${filePath}`);
          }
          if (inMemoryFiles.has(key)) {
            return inMemoryFiles.get(key)!;
          }
        }
        return fs.readFileSync(filePath, 'utf8');
      };

      const writeJsonWithIsolation = (filePath: string, data: unknown): void => {
        const key = memKey(filePath);
        if (noStateWrite) {
          deletedInMemory.delete(key);
          const content = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
          inMemoryFiles.set(key, content);
          return;
        }
        atomicWriteJsonSync(filePath, data);
      };

      const deleteFileWithIsolation = (filePath: string): void => {
        const key = memKey(filePath);
        if (noStateWrite) {
          inMemoryFiles.delete(key);
          deletedInMemory.add(key);
          return;
        }
        if (fs.existsSync(filePath)) {
          try { fs.unlinkSync(filePath); } catch (e) {}
        }
      };

      // Helper to merge live transcript status with Shared Blackboard state
      const getMergedLivePayload = () => {
        const live = getAntigravityLiveStatus();
        let existingBlackboard: Record<string, any> = {};
        try {
          if (existsWithIsolation(publicLivePath)) {
            const parsed = JSON.parse(readFileWithIsolation(publicLivePath));
            if (parsed && typeof parsed === 'object') {
              let safeActiveProject = 'tobitests';
              if (typeof parsed.activeProject === 'string' && parsed.activeProject !== 'tobitests') {
                const checkProj = validateExplicitSlug(parsed.activeProject);
                if (checkProj.ok) {
                  const candPath = resolveContained(publicDataDir, `${checkProj.slug}-state.json`);
                  if (candPath.ok && existsWithIsolation(candPath.fullPath)) {
                    safeActiveProject = checkProj.slug;
                  }
                }
              }
              existingBlackboard = {
                blackboardState: parsed.blackboardState,
                activeOrchestrator: parsed.activeOrchestrator,
                handoffReady: parsed.handoffReady,
                currentPipelineStep: parsed.currentPipelineStep,
                pipelineStepName: parsed.pipelineStepName,
                activeProject: safeActiveProject,
                auditScope: VALID_AUDIT_SCOPES.has(parsed.auditScope) ? parsed.auditScope : 'fullstack',
                orchestrationConfig: parsed.orchestrationConfig,
                agentStates: parsed.agentStates,
                lastAuditJob: parsed.lastAuditJob,
              };
            }
          }
        } catch (e) {}

        const defaultState = live?.isWorking ? 'exploring' : 'idle';
        const detected = detectEnvironmentAgents(repoRoot);
        let existingOrchestration = existingBlackboard.orchestrationConfig;
        if (!existingOrchestration || typeof existingOrchestration !== 'object') {
          existingOrchestration = {
            mode: 'dual',
            primaryAgent: existingBlackboard.activeOrchestrator || 'antigravity',
            secondaryAgent: 'opencode',
            detectedAgents: detected,
          };
        } else {
          existingOrchestration = {
            ...existingOrchestration,
            detectedAgents: detected,
          };
        }

        return {
          ...(live || {}),
          conversationId: 'local-agent-session',
          blackboardState: existingBlackboard.blackboardState || defaultState,
          activeOrchestrator: existingOrchestration.primaryAgent || existingBlackboard.activeOrchestrator || 'antigravity',
          handoffReady: existingBlackboard.handoffReady ?? false,
          currentPipelineStep: existingBlackboard.currentPipelineStep || 1,
          pipelineStepName: existingBlackboard.pipelineStepName || 'Bootstrap & Port/Stack Discovery',
          activeProject: existingBlackboard.activeProject || 'tobitests',
          auditScope: existingBlackboard.auditScope || 'fullstack',
          orchestrationConfig: existingOrchestration,
          agentStates: existingBlackboard.agentStates || {
            orchestrator: live?.isWorking ? 'working' : 'idle',
            explorer: 'standby',
            telemetry: 'standby',
            writer: 'standby',
            opencode: 'standby',
          },
          ...(existingBlackboard.lastAuditJob ? { lastAuditJob: existingBlackboard.lastAuditJob } : {}),
        };
      };

      // Demand-driven live telemetry polling: active only while at least one SSE client is connected
      let liveInterval: ReturnType<typeof setInterval> | null = null;
      const ensureLiveInterval = () => {
        if (liveInterval || sseClients.size === 0) return;
        liveInterval = setInterval(() => {
          if (sseClients.size === 0) {
            stopLiveInterval();
            return;
          }
          try {
            const merged = getMergedLivePayload();
            if (merged) {
              broadcastSse({ type: 'ANTIGRAVITY_LIVE', payload: merged });
            }
          } catch {}
        }, 1200);
      };
      const stopLiveInterval = () => {
        if (liveInterval) {
          clearInterval(liveInterval);
          liveInterval = null;
        }
      };

      server.httpServer?.on('close', stopLiveInterval);

      server.middlewares.use((req, res, next) => {
        // Direct stream handler for evidence and data files with strict path containment & isolation
        if (req.url && (req.url.startsWith('/evidence/') || req.url.startsWith('/data/')) && req.method === 'GET') {
          const cleanUrl = req.url.split('?')[0];
          const isData = cleanUrl.startsWith('/data/');
          const baseDir = isData ? publicDataDir : publicEvidenceDir;
          const relPart = isData ? cleanUrl.slice('/data/'.length) : cleanUrl.slice('/evidence/'.length);
          const contained = resolveContained(baseDir, relPart);
          if (!contained.ok) {
            sendJson(res, contained.status, { ok: false, error: contained.error });
            return;
          }
          const filePath = contained.fullPath;
          const key = memKey(filePath);
          if (noStateWrite && isData && deletedInMemory.has(key)) {
            sendJson(res, 404, { ok: false, error: 'Resource deleted in isolated session' });
            return;
          }
          if (existsWithIsolation(filePath)) {
            if (noStateWrite && isData && inMemoryFiles.has(key)) {
              const content = inMemoryFiles.get(key)!;
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Content-Length', Buffer.byteLength(content, 'utf8'));
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
              res.end(content);
              return;
            }
            const stat = fs.statSync(filePath);
            if (stat.isFile()) {
              const ext = path.extname(filePath).toLowerCase();
              const mimeTypes: Record<string, string> = {
                '.png': 'image/png',
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
                '.webp': 'image/webp',
                '.webm': 'video/webm',
                '.mp4': 'video/mp4',
                '.svg': 'image/svg+xml',
                '.json': 'application/json',
              };
              res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
              res.setHeader('Content-Length', stat.size);
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
              if (ext === '.webm' || ext === '.mp4') {
                fs.createReadStream(filePath).pipe(res);
              } else {
                const fileBuf = fs.readFileSync(filePath);
                res.end(fileBuf);
              }
              return;
            }
          }
          if (isData) {
            sendJson(res, 404, { ok: false, error: 'Data resource not found' });
            return;
          }
        }

        if (req.url === '/api/antigravity/live' && req.method === 'GET') {
          const merged = getMergedLivePayload();
          sendJson(res, 200, merged || { error: 'No live telemetry' });
          return;
        }

        if (req.url === '/api/antigravity/scope' && req.method === 'POST') {
          readJsonBody(req, DEFAULT_BODY_MAX_BYTES)
            .then((payload) => {
              const nextScope = payload.auditScope === undefined ? 'fullstack' : String(payload.auditScope);
              if (!VALID_AUDIT_SCOPES.has(nextScope)) {
                sendJson(res, 400, { ok: false, error: `Invalid auditScope: ${nextScope}` });
                return;
              }
              let nextProj: string | undefined;
              if (payload.project !== undefined && payload.project !== null && payload.project !== '') {
                const check = validateExplicitSlug(payload.project);
                if (!check.ok) {
                  sendJson(res, 400, { ok: false, error: check.error });
                  return;
                }
                const contained = resolveContained(publicDataDir, `${check.slug}-state.json`);
                if (!contained.ok) {
                  sendJson(res, contained.status, { ok: false, error: contained.error });
                  return;
                }
                nextProj = check.slug;
              }
              const current = getMergedLivePayload() || {};
              const updated = {
                ...current,
                ...(nextProj ? { activeProject: nextProj } : {}),
                auditScope: nextScope,
              };
              writeJsonWithIsolation(publicLivePath, updated);
              broadcastSse({ type: 'ANTIGRAVITY_LIVE', payload: updated });
              sendJson(res, 200, { ok: true, auditScope: nextScope, ...(nextProj ? { activeProject: nextProj } : {}) });
            })
            .catch((err) => {
              sendJson(res, err?.status || 400, { ok: false, error: String(err?.error || err) });
            });
          return;
        }

        if (req.url === '/api/antigravity/orchestration' && req.method === 'POST') {
          readJsonBody(req, DEFAULT_BODY_MAX_BYTES)
            .then((payload) => {
              const current = getMergedLivePayload() || {};
              const nextMode = payload.mode !== undefined ? String(payload.mode) : (current.orchestrationConfig?.mode || 'dual');
              if (!VALID_ORCHESTRATION_MODES.has(nextMode)) {
                sendJson(res, 400, { ok: false, error: `Invalid mode: ${nextMode}` });
                return;
              }
              const nextPrimary = payload.primaryAgent !== undefined
                ? String(payload.primaryAgent)
                : (current.orchestrationConfig?.primaryAgent || 'antigravity');
              if (!VALID_AGENT_ENGINES.has(nextPrimary)) {
                sendJson(res, 400, { ok: false, error: `Invalid primaryAgent: ${nextPrimary}` });
                return;
              }
              let nextSecondary: string | null = null;
              if (nextMode !== 'single') {
                const rawSec = payload.secondaryAgent ?? current.orchestrationConfig?.secondaryAgent ?? 'opencode';
                if (rawSec !== null) {
                  const secStr = String(rawSec);
                  if (!VALID_AGENT_ENGINES.has(secStr)) {
                    sendJson(res, 400, { ok: false, error: `Invalid secondaryAgent: ${secStr}` });
                    return;
                  }
                  nextSecondary = secStr;
                }
              }
              const detected = detectEnvironmentAgents(repoRoot);
              const updatedConfig = {
                mode: nextMode,
                primaryAgent: nextPrimary,
                secondaryAgent: nextSecondary,
                detectedAgents: detected,
              };
              const updated = {
                ...current,
                activeOrchestrator: updatedConfig.primaryAgent,
                orchestrationConfig: updatedConfig,
              };
              writeJsonWithIsolation(publicLivePath, updated);
              broadcastSse({ type: 'ANTIGRAVITY_LIVE', payload: updated });
              sendJson(res, 200, { ok: true, orchestrationConfig: updatedConfig });
            })
            .catch((err) => {
              sendJson(res, err?.status || 400, { ok: false, error: String(err?.error || err) });
            });
          return;
        }

        if (req.url === '/api/audit/trigger' && req.method === 'POST') {
          if (isNoStateWrite()) {
            sendJson(res, 409, { ok: false, error: 'Audit trigger disabled while TOBI_NO_STATE_WRITE is active' });
            return;
          }
          if (auditInProgress) {
            sendJson(res, 202, { ok: true, alreadyRunning: true, message: 'Audit already in progress' });
            return;
          }
          readJsonBody(req, DEFAULT_BODY_MAX_BYTES)
            .then(async (payload) => {
              if (auditInProgress) {
                sendJson(res, 202, { ok: true, alreadyRunning: true, message: 'Audit already in progress' });
                return;
              }
              const projInput = payload.project === undefined || payload.project === '' ? 'tobitests' : payload.project;
              const projCheck = validateExplicitSlug(projInput);
              if (!projCheck.ok) {
                sendJson(res, 400, { ok: false, error: projCheck.error });
                return;
              }
              const proj = projCheck.slug;

              const scope = String(payload.auditScope || 'fullstack');
              if (!VALID_AUDIT_SCOPES.has(scope)) {
                sendJson(res, 400, { ok: false, error: `Invalid auditScope: ${scope}` });
                return;
              }

              const rawUrl = String(payload.url || 'http://localhost:5173');
              let targetUrl: string;
              try {
                const u = new URL(rawUrl);
                if (u.protocol !== 'http:' && u.protocol !== 'https:') {
                  sendJson(res, 400, { ok: false, error: `Unsupported URL protocol: ${u.protocol}` });
                  return;
                }
                targetUrl = u.toString().replace(/\/$/, '');
                if (u.hostname === 'localhost') {
                  const port = parseInt(u.port, 10) || 80;
                  const testHost = (h: string): Promise<boolean> =>
                    new Promise((resolveHost) => {
                      const s = net.createConnection({ host: h, port, timeout: 200 }, () => {
                        s.destroy();
                        resolveHost(true);
                      });
                      s.on('error', () => { s.destroy(); resolveHost(false); });
                      s.on('timeout', () => { s.destroy(); resolveHost(false); });
                    });
                  if (await testHost('127.0.0.1')) {
                    u.hostname = '127.0.0.1';
                    targetUrl = u.toString().replace(/\/$/, '');
                  } else if (await testHost('::1')) {
                    u.hostname = '[::1]';
                    targetUrl = u.toString().replace(/\/$/, '');
                  }
                }
              } catch {
                sendJson(res, 400, { ok: false, error: `Invalid target URL: ${rawUrl}` });
                return;
              }

              // repoPath is a target repository path (external/sibling dirs allowed, not contained inside repoRoot).
              const rawRepoPath = payload.repoPath === undefined || payload.repoPath === '' ? '.' : payload.repoPath;
              if (typeof rawRepoPath !== 'string' || rawRepoPath.includes('\0') || rawRepoPath.trim().startsWith('-')) {
                sendJson(res, 400, { ok: false, error: 'Invalid repoPath' });
                return;
              }
              const resolvedRepoPath = path.resolve(repoRoot, rawRepoPath);
              try {
                if (!fs.existsSync(resolvedRepoPath) || !fs.statSync(resolvedRepoPath).isDirectory()) {
                  sendJson(res, 400, { ok: false, error: `repoPath is not an existing directory: ${rawRepoPath}` });
                  return;
                }
              } catch {
                sendJson(res, 400, { ok: false, error: `Cannot access repoPath: ${rawRepoPath}` });
                return;
              }

              auditInProgress = true;
              const jobId = `audit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
              const timeoutMs = Math.max(1000, parseInt(process.env.TOBI_AUDIT_TIMEOUT_MS || '300000', 10) || 300000);
              const pythonBin = resolvePythonExecutable();

              const current = getMergedLivePayload() || {};
              const exploringState = {
                ...current,
                blackboardState: 'exploring',
                isWorking: true,
                activeProject: proj,
                auditScope: scope,
                currentPipelineStep: 1,
                pipelineStepName: 'Bootstrap & Port/Stack Discovery',
                lastAuditJob: { jobId, status: 'running', exitCode: null, stderrTail: '' },
                agentStates: {
                  orchestrator: 'working',
                  explorer: 'working',
                  telemetry: 'working',
                  writer: 'working',
                  opencode: 'working',
                },
              };
              writeJsonWithIsolation(publicLivePath, exploringState);
              broadcastSse({ type: 'ANTIGRAVITY_LIVE', jobId, payload: exploringState });

              const candidates = [
                `specs/${proj}.spec.ts`,
                `specs/custom-${proj}.spec.ts`,
              ];
              let specTarget: string | null = null;
              if (proj !== 'tobitests' && proj !== 'tobi') {
                for (const cand of candidates) {
                  const containedSpec = resolveContained(repoRoot, cand);
                  if (containedSpec.ok && existsWithIsolation(containedSpec.fullPath)) {
                    specTarget = cand;
                    break;
                  }
                }
              }

              const emitFailure = (exitCode: number | null, stderrTail: string, timedOut: boolean) => {
                const failedBlackboard = {
                  ...exploringState,
                  blackboardState: 'idle',
                  isWorking: false,
                  handoffReady: false,
                  lastAuditJob: {
                    jobId,
                    status: timedOut ? 'timeout' : 'failed',
                    exitCode,
                    stderrTail: truncateTail(stderrTail),
                  },
                  agentStates: {
                    orchestrator: 'idle',
                    explorer: 'idle',
                    telemetry: 'idle',
                    writer: 'idle',
                    opencode: 'idle',
                  },
                };
                writeJsonWithIsolation(publicLivePath, failedBlackboard);
                broadcastSse({ type: 'ANTIGRAVITY_LIVE', jobId, payload: failedBlackboard });
              };

              const runProcessSafe = (
                args: string[],
                customEnv: Record<string, string>,
                onDone: (code: number | null, stderrTail: string, timedOut: boolean) => void,
              ) => {
                let finished = false;
                let timedOut = false;
                let stderrBuf = '';
                const finish = (code: number | null) => {
                  if (finished) return;
                  finished = true;
                  clearTimeout(timer);
                  onDone(code, truncateTail(stderrBuf), timedOut);
                };

                const child = spawn(pythonBin, args, {
                  cwd: repoRoot,
                  shell: false,
                  detached: process.platform !== 'win32',
                  env: { ...process.env, ...customEnv },
                });
                const timer = setTimeout(() => {
                  timedOut = true;
                  killProcessTree(child);
                  finish(-1);
                }, timeoutMs);

                child.stdout?.on('data', (data) => {
                  console.log(`[Tobi Runner ${pythonBin}] ${data.toString().trim()}`);
                });
                child.stderr?.on('data', (data) => {
                  const text = data.toString();
                  stderrBuf = truncateTail(stderrBuf + text);
                  console.warn(`[Tobi Runner ${pythonBin} ERR] ${text.trim()}`);
                });
                child.on('error', (err) => {
                  stderrBuf = truncateTail(stderrBuf + `\n${String(err)}`);
                  finish(-1);
                });
                child.on('close', (code) => {
                  finish(code);
                });
              };

              const broadcastSuccess = () => {
                const stateCheck = resolveContained(publicDataDir, `${proj}-state.json`);
                let updatedPayload = null;
                if (stateCheck.ok && existsWithIsolation(stateCheck.fullPath)) {
                  try {
                    updatedPayload = JSON.parse(readFileWithIsolation(stateCheck.fullPath));
                  } catch {}
                }
                if (updatedPayload) {
                  broadcastSse({ type: 'UPDATE', project: proj, payload: updatedPayload });
                }
                const finalBlackboard = {
                  ...exploringState,
                  blackboardState: 'standup_meeting',
                  currentPipelineStep: 8,
                  pipelineStepName: 'Final Gherkin Report & Selector Self-Healing',
                  handoffReady: true,
                  lastAuditJob: { jobId, status: 'completed', exitCode: 0, stderrTail: '' },
                  agentStates: {
                    orchestrator: 'idle',
                    explorer: 'idle',
                    telemetry: 'idle',
                    writer: 'idle',
                    opencode: 'idle',
                  },
                };
                writeJsonWithIsolation(publicLivePath, finalBlackboard);
                broadcastSse({ type: 'ANTIGRAVITY_LIVE', jobId, payload: finalBlackboard });
              };

              const executePlaywright = (targetSpec: string | null) => {
                const ingestArgs = [
                  'scripts/ingest_playwright_results.py',
                  '--project', proj,
                  '--run-playwright',
                  ...(targetSpec ? ['--spec', targetSpec] : []),
                  '--scope', scope,
                ];
                runProcessSafe(ingestArgs, { TARGET_URL: targetUrl, BASE_URL: targetUrl }, (code, stderrTail, timedOut) => {
                  try {
                    if (code === 0 && !timedOut) {
                      broadcastSuccess();
                    } else {
                      emitFailure(code, stderrTail, timedOut);
                    }
                  } finally {
                    auditInProgress = false;
                  }
                });
              };

              if (proj === 'tobitests' || proj === 'tobi') {
                executePlaywright(null);
              } else if (specTarget) {
                executePlaywright(specTarget);
              } else {
                const initArgs = [
                  'scripts/tobitests_cli.py',
                  '--project', proj,
                  '--repo', resolvedRepoPath,
                  '--url', targetUrl,
                  '--scope', scope,
                  '--status', 'exploring',
                  '--step', '1',
                ];
                runProcessSafe(initArgs, { TARGET_URL: targetUrl, BASE_URL: targetUrl }, (initCode, stderrTail, timedOut) => {
                  if (initCode !== 0 || timedOut) {
                    emitFailure(initCode, stderrTail, timedOut);
                    auditInProgress = false;
                    return;
                  }
                  let foundSpec: string | null = null;
                  for (const cand of candidates) {
                    const containedSpec = resolveContained(repoRoot, cand);
                    if (containedSpec.ok && existsWithIsolation(containedSpec.fullPath)) {
                      foundSpec = cand;
                      break;
                    }
                  }
                  executePlaywright(foundSpec);
                });
              }

              sendJson(res, 200, { ok: true, status: 'started', jobId, project: proj });
            })
            .catch((err) => {
              sendJson(res, err?.status || 400, { ok: false, error: String(err?.error || err) });
            });
          return;
        }

        if (req.url === '/api/project/delete' && req.method === 'POST') {
          readJsonBody(req, DEFAULT_BODY_MAX_BYTES)
            .then((payload) => {
              const check = validateExplicitSlug(payload.project);
              if (!check.ok) {
                sendJson(res, 400, { ok: false, error: check.error });
                return;
              }
              const { raw: rawProj, slug: cleanSlug } = check;
              if (PROTECTED_DEMO_SLUGS.has(cleanSlug)) {
                sendJson(res, 403, { ok: false, error: `Protected demo project '${cleanSlug}' cannot be deleted` });
                return;
              }

              // 1. Delete state JSONs with containment
              for (const name of [`${rawProj}-state.json`, `${cleanSlug}-state.json`]) {
                const contained = resolveContained(publicDataDir, name);
                if (!contained.ok) {
                  sendJson(res, contained.status, { ok: false, error: contained.error });
                  return;
                }
                deleteFileWithIsolation(contained.fullPath);
              }
              // 2. Delete generated specs with containment
              for (const rel of [
                `specs/${rawProj}.spec.ts`,
                `specs/custom-${cleanSlug}.spec.ts`,
                `specs/${cleanSlug}.spec.ts`,
                `specs/custom-${rawProj}.spec.ts`,
              ]) {
                const contained = resolveContained(repoRoot, rel);
                if (!contained.ok) {
                  sendJson(res, contained.status, { ok: false, error: contained.error });
                  return;
                }
                deleteFileWithIsolation(contained.fullPath);
              }
              // 3. Reset live blackboard if deleted project was active
              let currentLive: any = null;
              if (existsWithIsolation(publicLivePath)) {
                try {
                  currentLive = JSON.parse(readFileWithIsolation(publicLivePath));
                } catch {}
              }
              if (currentLive && (currentLive.activeProject === rawProj || currentLive.activeProject === cleanSlug)) {
                const resetLive = {
                  ...currentLive,
                  activeProject: 'tobitests',
                  blackboardState: 'idle',
                  currentPipelineStep: 1,
                  pipelineStepName: 'Bootstrap & Port/Stack Discovery',
                  handoffReady: false,
                  agentStates: {
                    orchestrator: 'idle',
                    explorer: 'idle',
                    telemetry: 'idle',
                    writer: 'idle',
                    opencode: 'idle',
                  },
                };
                writeJsonWithIsolation(publicLivePath, resetLive);
                broadcastSse({ type: 'ANTIGRAVITY_LIVE', payload: resetLive });
              }
              sendJson(res, 200, { ok: true, deleted: cleanSlug });
            })
            .catch((err) => {
              sendJson(res, err?.status || 400, { ok: false, error: String(err?.error || err) });
            });
          return;
        }

        if (req.url?.startsWith('/api/stream')) {
          let targetSlug = 'tobitests';
          try {
            const urlObj = new URL(req.url, 'http://localhost');
            const projParam = urlObj.searchParams.get('project');
            if (projParam !== null && projParam !== '') {
              const check = validateExplicitSlug(projParam);
              if (!check.ok) {
                sendJson(res, 400, { ok: false, error: check.error });
                return;
              }
              targetSlug = check.slug === 'tobi' ? 'tobitests' : check.slug;
            }
          } catch {
            sendJson(res, 400, { ok: false, error: 'Invalid stream URL' });
            return;
          }
          const contained = resolveContained(publicDataDir, `${targetSlug}-state.json`);
          if (!contained.ok) {
            sendJson(res, contained.status, { ok: false, error: contained.error });
            return;
          }

          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive',
          });
          sseClients.add(res);
          ensureLiveInterval();
          req.on('close', () => {
            sseClients.delete(res);
            if (sseClients.size === 0) stopLiveInterval();
          });
          try {
            const isTobi = targetSlug === 'tobitests';
            const targetStateFile = isTobi
              ? (existsWithIsolation(publicTobiStatePath) ? publicTobiStatePath : stateFilePath)
              : contained.fullPath;

            if (existsWithIsolation(targetStateFile)) {
              const raw = readFileWithIsolation(targetStateFile);
              res.write(`data: ${JSON.stringify({ type: 'INIT', project: targetSlug, payload: JSON.parse(raw) })}\n\n`);
            } else {
              res.write(`data: ${JSON.stringify({ type: 'ERROR', error: `Project state not found for: ${targetSlug}` })}\n\n`);
            }
            const live = getAntigravityLiveStatus();
            if (live) {
              res.write(`data: ${JSON.stringify({ type: 'ANTIGRAVITY_LIVE', payload: live })}\n\n`);
            }
          } catch {}
          return;
        }

        if (req.url === '/api/projects' && req.method === 'GET') {
          try {
            const projects: any[] = [];
            const fileSet = new Set<string>();
            if (fs.existsSync(publicDataDir)) {
              for (const f of fs.readdirSync(publicDataDir)) {
                if (f.endsWith('-state.json')) fileSet.add(f);
              }
            }
            if (noStateWrite) {
              for (const key of inMemoryFiles.keys()) {
                if (path.dirname(key) === path.resolve(publicDataDir) && path.basename(key).endsWith('-state.json')) {
                  fileSet.add(path.basename(key));
                }
              }
            }
            for (const file of Array.from(fileSet).sort()) {
              const fullPath = path.join(publicDataDir, file);
              if (!existsWithIsolation(fullPath)) continue;
              const id = file.replace(/-state\.json$/, '');
              if (id === 'tobi' || id === 'tobitests') continue;
              try {
                const parsed = JSON.parse(readFileWithIsolation(fullPath));
                const p = parsed?.project || {};
                const rawName = String(p.name || id);
                const displayName = id === 'vetconnect' && /^vetconnect$/i.test(rawName)
                  ? 'Huellicam (VetConnect)'
                  : rawName;
                projects.push({
                  id,
                  name: displayName,
                  environment: p.environment || 'Local Workspace',
                  branch: p.branch || 'main',
                  repoPath: p.repoPath || '.',
                  url: p.url || 'http://localhost:5173',
                  backendUrl: p.backendUrl,
                  auditScope: parsed?.auditScope || p.auditScope || 'fullstack',
                  isCustom: id.startsWith('custom-'),
                });
              } catch {}
            }
            sendJson(res, 200, { projects });
          } catch (err) {
            sendJson(res, 500, { error: String(err) });
          }
          return;
        }

        if (req.url?.startsWith('/api/state') && req.method === 'GET') {
          try {
            const urlObj = new URL(req.url, 'http://localhost');
            const projParam = urlObj.searchParams.get('project');
            let targetSlug = 'tobitests';
            let rawName = 'tobitests';
            if (projParam !== null && projParam !== '') {
              const check = validateExplicitSlug(projParam);
              if (!check.ok) {
                sendJson(res, 400, { ok: false, error: check.error });
                return;
              }
              rawName = check.raw;
              targetSlug = check.slug === 'tobi' ? 'tobitests' : check.slug;
            }
            const isTobi = targetSlug === 'tobitests';
            const exactCheck = resolveContained(publicDataDir, `${rawName}-state.json`);
            const slugCheck = resolveContained(publicDataDir, `${targetSlug}-state.json`);
            if (!slugCheck.ok) {
              sendJson(res, slugCheck.status, { ok: false, error: slugCheck.error });
              return;
            }
            const targetStateFile = isTobi
              ? (existsWithIsolation(publicTobiStatePath) ? publicTobiStatePath : stateFilePath)
              : (exactCheck.ok && existsWithIsolation(exactCheck.fullPath) ? exactCheck.fullPath : slugCheck.fullPath);

            if (existsWithIsolation(targetStateFile)) {
              sendJson(res, 200, readFileWithIsolation(targetStateFile));
            } else {
              sendJson(res, 404, { error: `Project state not found: ${projParam || 'tobitests'}` });
            }
          } catch (e) {
            sendJson(res, 500, { error: String(e) });
          }
          return;
        }

        if (req.url?.startsWith('/api/state') && req.method === 'POST') {
          readJsonBody(req, STATE_BODY_MAX_BYTES)
            .then((parsed) => {
              const urlObj = new URL(req.url || '/api/state', 'http://localhost');
              const rawCandidate =
                urlObj.searchParams.get('project') ??
                parsed?.project?.id ??
                parsed?.project?.name;
              const check = validateExplicitSlug(rawCandidate);
              if (!check.ok) {
                sendJson(res, 400, { ok: false, error: check.error });
                return;
              }
              const targetSlug = check.slug === 'tobi' ? 'tobitests' : check.slug;
              const contained = resolveContained(publicDataDir, `${targetSlug}-state.json`);
              if (!contained.ok) {
                sendJson(res, contained.status, { ok: false, error: contained.error });
                return;
              }
              writeJsonWithIsolation(contained.fullPath, parsed);
              broadcastSse({ type: 'UPDATE', project: targetSlug, payload: parsed });
              sendJson(res, 200, { ok: true, project: targetSlug });
            })
            .catch((err) => {
              sendJson(res, err?.status || 400, { ok: false, error: String(err?.error || err) });
            });
          return;
        }

        if (req.url === '/api/detect-local-ports' && req.method === 'GET') {
          const commonPorts = [5173, 3000, 8080, 8000, 4173, 4200, 5000];
          const checks = commonPorts.map((p) => {
            return new Promise<{ port: number; active: boolean }>((resolve) => {
              const socket = new net.Socket();
              socket.setTimeout(350);
              socket.on('connect', () => {
                socket.destroy();
                resolve({ port: p, active: true });
              });
              socket.on('timeout', () => {
                socket.destroy();
                resolve({ port: p, active: false });
              });
              socket.on('error', () => {
                resolve({ port: p, active: false });
              });
              socket.connect(p, '127.0.0.1');
            });
          });

          Promise.all(checks).then((results) => {
            const active = results.filter((r) => r.active).map((r) => r.port);
            sendJson(res, 200, { activePorts: active });
          });
          return;
        }

        if (req.url?.startsWith('/api/agent/digest') && req.method === 'GET') {
          try {
            const urlObj = new URL(req.url, 'http://localhost');
            const rawProj = urlObj.searchParams.get('project');
            let slug = 'tobitests';
            if (rawProj !== null && rawProj !== '') {
              const check = validateExplicitSlug(rawProj);
              if (!check.ok) {
                sendJson(res, 400, { ok: false, error: check.error });
                return;
              }
              slug = check.slug === 'tobi' ? 'tobitests' : check.slug;
            }
            const digestCheck = resolveContained(workspacesDir, `${slug}/agent-digest.json`);
            if (!digestCheck.ok) {
              sendJson(res, digestCheck.status, { ok: false, error: digestCheck.error });
              return;
            }
            if (existsWithIsolation(digestCheck.fullPath)) {
              sendJson(res, 200, readFileWithIsolation(digestCheck.fullPath));
              return;
            }
            const stateCheck = resolveContained(publicDataDir, `${slug}-state.json`);
            if (!stateCheck.ok) {
              sendJson(res, stateCheck.status, { ok: false, error: stateCheck.error });
              return;
            }
            const fallbackState = slug === 'tobitests' && !existsWithIsolation(stateCheck.fullPath) ? stateFilePath : stateCheck.fullPath;
            if (!existsWithIsolation(fallbackState)) {
              sendJson(res, 404, { error: `Digest not found for project: ${slug}` });
              return;
            }
            const parsed = JSON.parse(readFileWithIsolation(fallbackState));
            const bugs = Array.isArray(parsed?.bugs) ? parsed.bugs : [];
            const openBugs = bugs.filter((b: any) => b && b.status !== 'Resolved' && b.status !== 'Closed');
            const breakdown = {
              PRODUCT_BUG: 0,
              SELECTOR_FRAGILITY: 0,
              ENV_DRIFT: 0,
            };
            const actionableBugs = [];
            for (const b of openBugs) {
              const diag = b.diagnostic && typeof b.diagnostic === 'object' ? b.diagnostic : {};
              const cat = String(b.failureCategory || diag.failureCategory || 'PRODUCT_BUG');
              if (cat === 'SELECTOR_FRAGILITY' || cat === 'ENV_DRIFT' || cat === 'PRODUCT_BUG') {
                breakdown[cat] += 1;
              } else {
                breakdown.PRODUCT_BUG += 1;
              }
              if (actionableBugs.length < 10) {
                const entry: Record<string, any> = {
                  id: b.id || '',
                  title: String(b.title || '').slice(0, 100),
                  severity: b.severity || 'high',
                  priority: b.priority || 'P1',
                  failureCategory: cat,
                  file: b.root_cause_file || diag.affectedFile || '',
                  line: b.root_cause_line ?? 1,
                  hypothesis: String(diag.whiteBoxHypothesis || b.entonces || '').slice(0, 180),
                  fix: String(diag.recommendedFix || '').slice(0, 180),
                };
                const hc = normalizeHealingCandidate(diag.healingCandidate);
                if (hc) entry.healingCandidate = hc;
                actionableBugs.push(entry);
              }
            }
            const runs = Array.isArray(parsed?.runs) ? parsed.runs : [];
            const latestRun = runs[0] || {};
            const nodes = Array.isArray(parsed?.journeyMap?.nodes) ? parsed.journeyMap.nodes : [];
            const untestedRoutes: string[] = [];
            for (const n of nodes) {
              if (n && Number(n.testsCount || 0) === 0) {
                const r = String(n.route || n.id || '').slice(0, 80);
                if (r && !untestedRoutes.includes(r)) {
                  untestedRoutes.push(r);
                }
              }
            }
            const compactDigest = {
              schemaVersion: '2.0.0',
              generatedAt: new Date().toISOString(),
              project: slug,
              url: parsed?.project?.url || '',
              auditScope: parsed?.auditScope || parsed?.project?.auditScope || 'fullstack',
              activeRun: parsed?.metrics?.activeRun || latestRun?.id || '',
              summary: {
                passRate: parsed?.metrics?.passRate || '0%',
                totalTests: Number(latestRun?.total ?? parsed?.metrics?.totalTests ?? 0),
                passed: Number(latestRun?.passed ?? 0),
                failed: Number(latestRun?.failed ?? parsed?.metrics?.failedTests ?? 0),
                skipped: Number(latestRun?.skipped ?? 0),
                openBugs: openBugs.length,
              },
              failureBreakdown: breakdown,
              actionableBugs,
              untestedRoutes: untestedRoutes.slice(0, 15),
            };
            sendJson(res, 200, JSON.stringify(compactDigest, null, 2));
          } catch (err) {
            sendJson(res, 500, { error: String(err) });
          }
          return;
        }

        if (req.url === '/api/agent/heal' && req.method === 'POST') {
          readJsonBody(req, DEFAULT_BODY_MAX_BYTES)
            .then((payload) => {
              const apply = payload.apply !== false;
              if (isNoStateWrite() && apply) {
                sendJson(res, 409, { ok: false, error: 'Mutating heal disabled while TOBI_NO_STATE_WRITE is active' });
                return;
              }
              const projInput = payload.project === undefined || payload.project === '' ? 'tobitests' : payload.project;
              const check = validateExplicitSlug(projInput);
              if (!check.ok) {
                sendJson(res, 400, { ok: false, error: check.error });
                return;
              }
              const slug = check.slug;
              const pythonBin = resolvePythonExecutable();
              const mcpArgs = JSON.stringify({ project: slug, apply });
              const child = spawn(pythonBin, ['scripts/tobitests_mcp.py', '--call-tool', 'tobitests_heal_selectors', '--args', mcpArgs], {
                cwd: repoRoot,
                shell: false,
                env: process.env,
              });
              let out = '';
              let errOut = '';
              child.stdout?.on('data', (d) => { out += d.toString(); });
              child.stderr?.on('data', (d) => { errOut = truncateTail(errOut + d.toString()); });
              child.on('error', (err) => {
                sendJson(res, 500, { ok: false, error: String(err) });
              });
              child.on('close', (code) => {
                const boundedStderr = truncateTail(errOut.trim());
                if (code !== 0) {
                  let parsedErr: unknown = undefined;
                  try { parsedErr = out.trim() ? JSON.parse(out.trim()) : undefined; } catch {}
                  sendJson(res, 500, {
                    ok: false,
                    project: slug,
                    apply,
                    exitCode: code,
                    ...(parsedErr ? { result: parsedErr } : { raw: truncateTail(out.trim()) }),
                    stderr: boundedStderr,
                  });
                  return;
                }
                try {
                  const parsed = out.trim() ? JSON.parse(out.trim()) : { status: 'ok', stderr: boundedStderr };
                  if (parsed && parsed.ok === false) {
                    sendJson(res, 500, { ok: false, project: slug, apply, result: parsed, stderr: boundedStderr });
                    return;
                  }
                  sendJson(res, 200, { ok: true, project: slug, apply, result: parsed });
                } catch {
                  sendJson(res, 200, { ok: true, project: slug, apply, raw: truncateTail(out.trim()), stderr: boundedStderr });
                }
              });
            })
            .catch((err) => {
              sendJson(res, err?.status || 400, { ok: false, error: String(err?.error || err) });
            });
          return;
        }

        next();
      });
    }
  };
}

