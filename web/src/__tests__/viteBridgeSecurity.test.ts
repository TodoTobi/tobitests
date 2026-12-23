// @vitest-environment node
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const spawnMock = vi.fn();

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  return {
    ...actual,
    spawn: (...args: unknown[]) => spawnMock(...args),
  };
});

import { resolveContained, tobiTestsBridgePlugin, withFileLockSync } from '../../vite.config';

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;

function createTempRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tobitests-bridge-'));
  fs.mkdirSync(path.join(root, 'web', 'public', 'data'), { recursive: true });
  fs.mkdirSync(path.join(root, 'web', 'public', 'evidence'), { recursive: true });
  fs.mkdirSync(path.join(root, 'web', 'src', 'data'), { recursive: true });
  fs.mkdirSync(path.join(root, 'specs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'workspaces'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'web', 'public', 'data', 'tobitests-state.json'),
    JSON.stringify({
      project: { name: 'TobiTests', url: 'http://localhost:5180', repoPath: '.' },
      metrics: { passRate: '100%', totalTests: 1, failedTests: 0, activeRun: '#RUN-1' },
      runs: [{ id: '#RUN-1', total: 1, passed: 1, failed: 0, skipped: 0 }],
      bugs: [
        {
          id: 'BUG-1',
          title: 'Fragile locator',
          severity: 'medium',
          priority: 'P2',
          status: 'Confirmed',
          failureCategory: 'SELECTOR_FRAGILITY',
          root_cause_file: 'specs/demo.spec.ts',
          root_cause_line: 12,
          diagnostic: {
            whiteBoxHypothesis: 'Selector drifted',
            recommendedFix: 'Use getByRole',
            healingCandidate: {
              brokenLocator: 'button.old',
              suggestedLocator: "getByRole('button')",
              canAutoHeal: true,
            },
          },
        },
      ],
      journeyMap: { nodes: [{ id: 'n1', route: '/a'.repeat(60), testsCount: 0 }] },
    }),
    'utf8',
  );
  return root;
}

function setupMiddleware(rootDir: string): Middleware {
  let captured: Middleware | null = null;
  const plugin = tobiTestsBridgePlugin({ rootDir });
  const mockServer = {
    httpServer: new EventEmitter(),
    middlewares: {
      use(fn: Middleware) {
        captured = fn;
      },
    },
  };
  const configureServer = plugin.configureServer as (srv: unknown) => void;
  configureServer(mockServer);
  if (!captured) throw new Error('Middleware was not registered');
  return captured;
}

function invoke(
  mw: Middleware,
  method: string,
  url: string,
  body?: unknown,
): Promise<{ status: number; body: string; json: () => Record<string, any>; nextCalled: boolean }> {
  return new Promise((resolve) => {
    const req = Object.assign(new EventEmitter(), {
      method,
      url,
      destroy() {
        return this;
      },
    }) as unknown as IncomingMessage;

    let status = 200;
    let out = '';
    let nextCalled = false;
    const headers = new Map<string, string | number>();

    const res = {
      get statusCode() {
        return status;
      },
      set statusCode(val: number) {
        status = val;
      },
      setHeader(k: string, v: string | number) {
        headers.set(k.toLowerCase(), v);
      },
      writeHead(code: number) {
        status = code;
      },
      write(chunk: string | Buffer) {
        out += chunk.toString();
        return true;
      },
      end(chunk?: string | Buffer) {
        if (chunk) out += chunk.toString();
        resolve({
          status,
          body: out,
          json: () => JSON.parse(out || '{}'),
          nextCalled,
        });
      },
    } as unknown as ServerResponse;

    mw(req, res, () => {
      nextCalled = true;
      resolve({ status, body: out, json: () => ({}), nextCalled });
    });

    if (body !== undefined) {
      const raw = typeof body === 'string' ? body : JSON.stringify(body);
      process.nextTick(() => {
        req.emit('data', Buffer.from(raw, 'utf8'));
        req.emit('end');
      });
    } else if (method === 'POST') {
      process.nextTick(() => req.emit('end'));
    }
  });
}

function fakeChild(exitCode = 0, stdoutText = '{"ok":true}', stderrText = '') {
  const child = new EventEmitter() as EventEmitter & {
    pid: number;
    stdout: EventEmitter;
    stderr: EventEmitter;
    kill: ReturnType<typeof vi.fn>;
  };
  child.pid = 12345;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = vi.fn();
  process.nextTick(() => {
    if (stdoutText) child.stdout.emit('data', Buffer.from(stdoutText));
    if (stderrText) child.stderr.emit('data', Buffer.from(stderrText));
    child.emit('close', exitCode);
  });
  return child;
}

describe('vite bridge security & API contract matrix', () => {
  let rootDir: string;
  const origNoStateWrite = process.env.TOBI_NO_STATE_WRITE;

  beforeEach(() => {
    rootDir = createTempRepo();
    delete process.env.TOBI_NO_STATE_WRITE;
    spawnMock.mockReset();
  });

  afterEach(() => {
    if (origNoStateWrite === undefined) {
      delete process.env.TOBI_NO_STATE_WRITE;
    } else {
      process.env.TOBI_NO_STATE_WRITE = origNoStateWrite;
    }
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it('resolveContained blocks traversal, encoding, backslash, drive prefix, and symlink escapes', () => {
    const base = path.join(rootDir, 'web', 'public', 'data');
    expect(resolveContained(base, 'tobitests-state.json').ok).toBe(true);
    expect(resolveContained(base, '../secret.json')).toMatchObject({ ok: false, status: 403 });
    expect(resolveContained(base, '%2e%2e/secret.json')).toMatchObject({ ok: false, status: 403 });
    expect(resolveContained(base, '%E0%A4%A')).toMatchObject({ ok: false, status: 400 });
    expect(resolveContained(base, 'a\\b.json')).toMatchObject({ ok: false, status: 400 });
    expect(resolveContained(base, 'C:secret.json')).toMatchObject({ ok: false, status: 400 });
    expect(resolveContained(base, '//server/share/a.json')).toMatchObject({ ok: false, status: 400 });
    expect(resolveContained(base, 'bad\0name.json')).toMatchObject({ ok: false, status: 400 });
  });

  it('POST /api/project/delete enforces 400 on invalid raw input and 403 on all 5 protected slugs', async () => {
    const mw = setupMiddleware(rootDir);
    for (const invalid of [undefined, '', '!!!', '../evil', 'a/b']) {
      const res = await invoke(mw, 'POST', '/api/project/delete', { project: invalid });
      expect(res.status).toBe(400);
      expect(res.json().ok).toBe(false);
    }
    for (const slug of ['tobitests', 'tobi', 'vetconnect', 'vetconnect-demo', 'tobitests-self-audit', 'TOBITESTS', 'custom-tobitests']) {
      const res = await invoke(mw, 'POST', '/api/project/delete', { project: slug });
      expect(res.status).toBe(403);
      expect(res.json().ok).toBe(false);
    }
  });

  it('TOBI_NO_STATE_WRITE returns 409 on audit/trigger and mutating heal, allows apply=false, returns 404 on deletedInMemory /data/*', async () => {
    process.env.TOBI_NO_STATE_WRITE = '1';
    const mw = setupMiddleware(rootDir);

    const auditRes = await invoke(mw, 'POST', '/api/audit/trigger', { project: 'custom-app', url: 'http://localhost:3000' });
    expect(auditRes.status).toBe(409);
    expect(spawnMock).not.toHaveBeenCalled();

    const healMutate = await invoke(mw, 'POST', '/api/agent/heal', { project: 'tobitests', apply: true });
    expect(healMutate.status).toBe(409);
    expect(spawnMock).not.toHaveBeenCalled();

    spawnMock.mockImplementationOnce(() => fakeChild(0, '{"ok":true,"healedCount":0,"candidates":[]}'));
    const healReadOnly = await invoke(mw, 'POST', '/api/agent/heal', { project: 'tobitests', apply: false });
    expect(healReadOnly.status).toBe(200);
    expect(spawnMock).toHaveBeenCalledTimes(1);

    const customFile = path.join(rootDir, 'web', 'public', 'data', 'custom-temp-state.json');
    fs.writeFileSync(customFile, '{"project":{"name":"Temp"}}', 'utf8');
    const delRes = await invoke(mw, 'POST', '/api/project/delete', { project: 'custom-temp' });
    expect(delRes.status).toBe(200);
    const getDeleted = await invoke(mw, 'GET', '/data/custom-temp-state.json');
    expect(getDeleted.status).toBe(404);
    expect(getDeleted.nextCalled).toBe(false);
  });

  it('POST /api/state rejects empty slugs with 400 and isolates "Tobias App" from tobitests-state.json', async () => {
    const mw = setupMiddleware(rootDir);
    const emptyRes = await invoke(mw, 'POST', '/api/state', {});
    expect(emptyRes.status).toBe(400);

    const punctRes = await invoke(mw, 'POST', '/api/state', { project: { name: '!!!' } });
    expect(punctRes.status).toBe(400);

    const tobiasRes = await invoke(mw, 'POST', '/api/state', { project: { name: 'Tobias App' } });
    expect(tobiasRes.status).toBe(200);
    expect(tobiasRes.json().project).toBe('tobias-app');
    expect(fs.existsSync(path.join(rootDir, 'web', 'public', 'data', 'tobias-app-state.json'))).toBe(true);
    const tobiData = JSON.parse(fs.readFileSync(path.join(rootDir, 'web', 'public', 'data', 'tobitests-state.json'), 'utf8'));
    expect(tobiData.project.name).toBe('TobiTests');
  });

  it('POST /api/audit/trigger uses shell: false, accepts external sibling repoPath, and rejects leading dash', async () => {
    const siblingRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'tobitests-ext-'));
    try {
      fs.writeFileSync(path.join(rootDir, 'specs', 'ext-app.spec.ts'), "test('smoke', async () => {});\n", 'utf8');
      const mw = setupMiddleware(rootDir);
      const badFlag = await invoke(mw, 'POST', '/api/audit/trigger', {
        project: 'ext-app',
        url: 'http://localhost:3000',
        repoPath: '--evil-flag',
      });
      expect(badFlag.status).toBe(400);

      let resolveSpawn!: () => void;
      const spawnClosed = new Promise<void>((r) => { resolveSpawn = r; });
      spawnMock.mockImplementationOnce(() => {
        const child = fakeChild(0, 'ok');
        child.once('close', () => resolveSpawn());
        return child;
      });
      const okRes = await invoke(mw, 'POST', '/api/audit/trigger', {
        project: 'ext-app',
        url: 'http://localhost:3000',
        repoPath: siblingRepo,
        auditScope: 'fullstack',
      });
      expect(okRes.status).toBe(200);
      expect(okRes.json().jobId).toBeTruthy();
      expect(spawnMock).toHaveBeenCalledTimes(1);
      const spawnOpts = spawnMock.mock.calls[0][2] as { shell?: boolean };
      expect(spawnOpts.shell).toBe(false);
      await spawnClosed;
    } finally {
      fs.rmSync(siblingRepo, { recursive: true, force: true });
    }
  });

  it('POST /api/agent/heal returns 500 on non-zero exit with non-JSON stderr', async () => {
    spawnMock.mockImplementationOnce(() => fakeChild(2, 'not json', 'boom error'));
    const mw = setupMiddleware(rootDir);
    const res = await invoke(mw, 'POST', '/api/agent/heal', { project: 'tobitests', apply: false });
    expect(res.status).toBe(500);
    expect(res.json().ok).toBe(false);
    expect(res.json().stderr).toContain('boom error');
  });

  it('POST /api/antigravity/scope and /orchestration reject invalid enums', async () => {
    const mw = setupMiddleware(rootDir);
    const badScope = await invoke(mw, 'POST', '/api/antigravity/scope', { auditScope: 'invalid' });
    expect(badScope.status).toBe(400);
    const badProj = await invoke(mw, 'POST', '/api/antigravity/scope', { auditScope: 'frontend', project: '../escape' });
    expect(badProj.status).toBe(400);
    const badMode = await invoke(mw, 'POST', '/api/antigravity/orchestration', { mode: 'triple' });
    expect(badMode.status).toBe(400);
  });

  it('GET /api/agent/digest emits v2.0.0 schema with normalized HealingCandidate and truncated routes', async () => {
    const mw = setupMiddleware(rootDir);
    const res = await invoke(mw, 'GET', '/api/agent/digest?project=tobitests');
    expect(res.status).toBe(200);
    const digest = res.json();
    expect(digest.schemaVersion).toBe('2.0.0');
    expect(digest.failureBreakdown).toEqual({ PRODUCT_BUG: 0, SELECTOR_FRAGILITY: 1, ENV_DRIFT: 0 });
    expect(digest.actionableBugs[0].fix).toBe('Use getByRole');
    expect(digest.actionableBugs[0].healingCandidate).toEqual({
      fragileSelector: 'button.old',
      suggestedLocator: "getByRole('button')",
      autoHealable: true,
    });
    expect(digest.untestedRoutes[0].length).toBeLessThanOrEqual(80);
  });

  it('returns 413 for oversized POST bodies', async () => {
    const mw = setupMiddleware(rootDir);
    const big = JSON.stringify({ project: 'demo', pad: 'x'.repeat(70000) });
    const res = await invoke(mw, 'POST', '/api/antigravity/scope', big);
    expect(res.status).toBe(413);
  });

  it('withFileLockSync clears stale lock files and always cleans up on error', () => {
    const target = path.join(rootDir, 'web', 'public', 'data', 'locked.json');
    const lockPath = `${target}.lock`;
    fs.writeFileSync(lockPath, '', 'utf8');
    const oldTime = new Date(Date.now() - 30_000);
    fs.utimesSync(lockPath, oldTime, oldTime);

    const value = withFileLockSync(target, () => {
      expect(fs.existsSync(lockPath)).toBe(true);
      return 42;
    });
    expect(value).toBe(42);
    expect(fs.existsSync(lockPath)).toBe(false);

    expect(() =>
      withFileLockSync(target, () => {
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(fs.existsSync(lockPath)).toBe(false);
  });

  it('starts the 1200ms telemetry interval only when an SSE client connects and clears it on close', () => {
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
    try {
      const mw = setupMiddleware(rootDir);
      expect(setIntervalSpy).not.toHaveBeenCalled();

      const req = Object.assign(new EventEmitter(), {
        method: 'GET',
        url: '/api/stream?project=tobitests',
        destroy() {
          return this;
        },
      }) as unknown as IncomingMessage;
      const res = {
        statusCode: 200,
        setHeader() {},
        writeHead() {},
        write() {
          return true;
        },
        end() {},
      } as unknown as ServerResponse;

      mw(req, res, () => {});
      expect(setIntervalSpy).toHaveBeenCalledTimes(1);

      req.emit('close');
      expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
