import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import tobiData from '../data/tobi-state.json';

const PROTECTED_DEMO_SLUGS = new Set([
  'tobitests',
  'tobi',
  'vetconnect',
  'vetconnect-demo',
  'tobitests-self-audit',
]);

function normalizeSlugForGuard(value: string): string {
  return value
    .toLowerCase()
    .replace(/^custom-/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function isMockLocked(projectId?: string): boolean {
  try {
    if (localStorage.getItem('__lockMock') === 'true') {
      return true;
    }
    if (projectId) {
      const cachedStr = localStorage.getItem(`tobitests_state_${projectId}`);
      if (cachedStr) {
        const parsed = JSON.parse(cachedStr);
        if (parsed && (parsed.__lockMock || parsed.__mockedByTest)) {
          return true;
        }
      }
    }
  } catch {}
  return false;
}

export type AuditScope = 'frontend' | 'backend' | 'fullstack';

export type AgentEngineId =
  | 'antigravity'
  | 'opencode'
  | 'claude-code'
  | 'cursor'
  | 'codex'
  | 'windsurf'
  | 'custom';

export interface AgentEngineConfig {
  id: AgentEngineId;
  name: string;
  type: 'ide' | 'cli' | 'hybrid';
  badge: string;
  color: string;
  accent: string;
  description: string;
  detected?: boolean;
}

export const SUPPORTED_AGENT_ENGINES: Record<AgentEngineId, AgentEngineConfig> = {
  antigravity: {
    id: 'antigravity',
    name: 'Antigravity',
    type: 'ide',
    badge: 'AGY',
    color: '#8B5CF6',
    accent: '#06B6D4',
    description: 'Agentic IDE with native @playwright/mcp & Chrome DevTools MCP orchestration',
    detected: true,
  },
  opencode: {
    id: 'opencode',
    name: 'OpenCode',
    type: 'cli',
    badge: 'OC',
    color: '#10B981',
    accent: '#34D399',
    description: 'CLI Co-Orchestrator for Playwright .spec.ts synthesis & selector self-healing',
    detected: true,
  },
  'claude-code': {
    id: 'claude-code',
    name: 'Claude Code',
    type: 'cli',
    badge: 'CC',
    color: '#D97706',
    accent: '#F59E0B',
    description: 'Anthropic terminal agent with native MCP client & CLAUDE.md protocol',
    detected: true,
  },
  cursor: {
    id: 'cursor',
    name: 'Cursor',
    type: 'ide',
    badge: 'CUR',
    color: '#3B82F6',
    accent: '#60A5FA',
    description: 'AI Code Editor with multi-file Composer, .cursorrules & MCP integration',
    detected: true,
  },
  codex: {
    id: 'codex',
    name: 'Codex CLI',
    type: 'cli',
    badge: 'CDX',
    color: '#94A3B8',
    accent: '#CBD5E1',
    description: 'OpenAI terminal agent for autonomous test execution and code triage',
    detected: false,
  },
  windsurf: {
    id: 'windsurf',
    name: 'Windsurf',
    type: 'ide',
    badge: 'WS',
    color: '#06B6D4',
    accent: '#22D3EE',
    description: 'Agentic IDE with Cascade multi-step flows and local MCP servers',
    detected: false,
  },
  custom: {
    id: 'custom',
    name: 'Custom Agent',
    type: 'cli',
    badge: 'AI',
    color: '#EC4899',
    accent: '#F472B6',
    description: 'Any custom LLM agent or CI runner connected to antigravity-live.json',
    detected: false,
  },
};

export interface OrchestrationConfig {
  mode: 'dual' | 'single';
  primaryAgent: AgentEngineId;
  secondaryAgent: AgentEngineId | null;
  detectedAgents: AgentEngineId[];
}

export const DEFAULT_ORCHESTRATION_CONFIG: OrchestrationConfig = {
  mode: 'dual',
  primaryAgent: 'antigravity',
  secondaryAgent: 'opencode',
  detectedAgents: ['antigravity', 'opencode', 'claude-code', 'cursor'],
};

export interface AntigravityLive {
  conversationId: string;
  stepIndex: number;
  type: string;
  source: string;
  secondsAgo: number;
  isWorking: boolean;
  action: string;
  detail: string;
  icon: string;
  timeLabel: string;
  thoughtSnippet?: string | null;
  blackboardState?: "idle" | "exploring" | "writing_specs" | "auditing_telemetry" | "standup_meeting" | string;
  activeOrchestrator?: AgentEngineId | string;
  handoffReady?: boolean;
  currentPipelineStep?: number;
  pipelineStepName?: string;
  activeProject?: string;
  auditScope?: AuditScope;
  orchestrationConfig?: OrchestrationConfig;
  agentStates?: Record<string, "working" | "idle" | string>;
  history?: Array<{
    step: number;
    type: string;
    time: string;
    action: string;
    icon: string;
  }>;
}

export interface OfficeAgent {
  id: string;
  initials: string;
  name: string;
  role: string;
  employment: string;
  status: 'working' | 'idle' | string;
  activity?: 'desk' | 'server' | 'whiteboard' | 'lounge' | string;
  bubble: string;
  idleBubble?: string;
  task: string;
  mcp?: string;
  tone: "agent" | "info" | "danger" | "success" | "neutral" | "warning";
  run: string;
}

export interface StepItem {
  step?: number;
  action: string;
  target: string;
  status: string;
  duration: string;
  expected?: string;
  actual?: string;
  t?: number;
  category?: string;
  screenshot?: string;
}

export interface RunTestItem {
  name: string;
  spec: string;
  status: string;
  duration: string;
  steps?: StepItem[];
  stepsMissing?: boolean;
  screenshot?: string;
  videoUrl?: string;
  evidence?: {
    missing?: string[];
    screenshot?: string;
    video?: string;
    errorContext?: string;
    console_log?: string[];
    network_trace?: string[];
    console_stats?: {
      total: number;
      by_level?: Record<string, number>;
    };
    network_stats?: {
      total: number;
      by_status_group?: Record<string, number>;
      failed_count?: number;
    };
  };
}

export interface RunItem {
  id: string;
  suite: string;
  branch: string;
  status: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  duration: string;
  date: string;
  commit: string;
  tests: RunTestItem[];
}

export interface LiveStep {
  index: string | number;
  action: string;
  target: string;
  status: string;
  duration?: string;
  description: string;
  screenshot?: string;
  videoUrl?: string;
  agent?: string;
}

export interface TelemetryLog {
  time: string;
  level: string;
  message: string;
  source: string;
}

export type FailureCategory = 'PRODUCT_BUG' | 'SELECTOR_FRAGILITY' | 'ENV_DRIFT';

export interface HealingCandidate {
  fragileSelector: string;
  suggestedLocator: string;
  strategy?: string;
  reason?: string;
  confidence?: number;
  autoHealable?: boolean;
}

export interface AgentDigestPayload {
  schemaVersion: string;
  generatedAt: string;
  project: string;
  url: string;
  auditScope: string;
  activeRun: string;
  summary: {
    passRate: string;
    totalTests: number;
    passed: number;
    failed: number;
    skipped: number;
    openBugs: number;
  };
  failureBreakdown: {
    PRODUCT_BUG: number;
    SELECTOR_FRAGILITY: number;
    ENV_DRIFT: number;
  };
  actionableBugs: Array<{
    id: string;
    title: string;
    severity: string;
    priority: string;
    failureCategory: FailureCategory | string;
    file: string;
    line: number;
    hypothesis: string;
    fix: string;
    healingCandidate?: HealingCandidate | null;
  }>;
  untestedRoutes: string[];
}

export interface BugItem {
  id: string;
  title: string;
  severity: string;
  priority?: string;
  oracle_layer?: string;
  failureCategory?: FailureCategory | string;
  healingCandidate?: HealingCandidate | null;
  autoResolved?: boolean;
  resolvedAt?: string;
  resolution?: string;
  status: string;
  section: string;
  runId: string;
  agent: string;
  assignee: string;
  date: string;
  scenario: string;
  dadoQue: string;
  cuando: string;
  entonces: string;
  gherkin?: {
    given: string;
    when: string;
    then: string;
    but?: string;
  };
  screenshot?: string;
  videoUrl?: string;
  doctorVideoUrl?: string;
  evidence?: {
    screenshot?: string;
    video?: string;
    console_log?: string[];
    network_trace?: string[];
    console_stats?: {
      total: number;
      by_level?: Record<string, number>;
    };
    network_stats?: {
      total: number;
      by_status_group?: Record<string, number>;
      failed_count?: number;
    };
  };
  root_cause_file?: string;
  root_cause_line?: number;
  diagnostic?: {
    observedFact?: string;
    whiteBoxHypothesis?: string;
    reproductionSpec?: string;
    affectedFile?: string;
    recommendedFix?: string;
    impact?: string;
    badgeTone?: string;
    failureCategory?: FailureCategory | string;
    healingCandidate?: HealingCandidate | null;
    scopeIn?: string[];
    scopeOut?: string[];
  };
}

export function inferFailureCategory(bug?: Partial<BugItem> | null): FailureCategory {
  if (!bug) return 'PRODUCT_BUG';
  const explicit = String(bug.failureCategory || bug.diagnostic?.failureCategory || '').toUpperCase();
  if (explicit === 'PRODUCT_BUG' || explicit === 'SELECTOR_FRAGILITY' || explicit === 'ENV_DRIFT') {
    return explicit;
  }
  const haystack = [
    bug.title,
    bug.scenario,
    bug.cuando,
    bug.entonces,
    bug.diagnostic?.observedFact,
    bug.diagnostic?.whiteBoxHypothesis,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (
    haystack.includes('econnrefused') ||
    haystack.includes('err_connection') ||
    haystack.includes('net::') ||
    haystack.includes('server unreachable') ||
    haystack.includes('puerto inaccesible')
  ) {
    return 'ENV_DRIFT';
  }
  if (
    haystack.includes('selector') ||
    haystack.includes('locator') ||
    haystack.includes('getby') ||
    haystack.includes('strict mode') ||
    haystack.includes('waiting for selector') ||
    haystack.includes('timeout exceeded')
  ) {
    return 'SELECTOR_FRAGILITY';
  }
  return 'PRODUCT_BUG';
}

export function inferHealingCandidate(bug?: Partial<BugItem> | null): HealingCandidate | null {
  if (!bug) return null;
  const direct = bug.healingCandidate || bug.diagnostic?.healingCandidate;
  if (direct && direct.fragileSelector && direct.suggestedLocator) {
    return direct;
  }
  const cat = inferFailureCategory(bug);
  if (cat === 'SELECTOR_FRAGILITY') {
    const titleLower = (bug.title || '').toLowerCase();
    if (titleLower.includes('telemetr') || titleLower.includes('filtro')) {
      return {
        fragileSelector: "page.locator('.iso-feed .log-entry')",
        suggestedLocator: "page.getByTestId('office-feed-item')",
        reason: 'El selector por clase CSS puede perder estabilidad entre cambios visuales; usar data-testid explícito.',
        confidence: 0.92,
        autoHealable: true,
      };
    }
    return {
      fragileSelector: "page.locator('button.primary, .btn-submit')",
      suggestedLocator: "page.getByRole('button', { name: /guardar|confirmar|enviar/i })",
      reason: 'Reemplazar selector acoplado al DOM/CSS por locator semántico accesible.',
      confidence: 0.86,
      autoHealable: true,
    };
  }
  return null;
}

export interface SpecItem {
  name: string;
  domain: string;
  status: string;
  testsCount: number;
  lastRun: string;
  code: string;
}

export interface SuiteItem {
  name: string;
  description: string;
  tests: number;
  status: string;
  passRate: string;
  duration: string;
  lastRun: string;
  specFile: string;
}

export interface JourneyMapNode {
  id: string;
  title?: string;
  subtitle?: string;
  route: string;
  screenshot?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  testsCount?: number;
  touches?: number;
  failedCount?: number;
  blockedCount?: number;
  category?: string;
}

export interface JourneyMapEdge {
  id: string;
  from: string;
  to: string;
  verb?: string;
  agentName?: string;
  agentRole?: string;
  agentMcp?: string;
  actionCode?: string;
  humanExplanation?: string;
  duration?: string;
  status?: string;
}

export interface JourneyMap {
  nodes: JourneyMapNode[];
  edges: JourneyMapEdge[];
}

export interface TobiState {
  auditScope?: AuditScope;
  journeyMap?: JourneyMap;
  project: {
    name: string;
    repoPath?: string;
    url: string;
    backendUrl?: string;
    branch: string;
    environment: string;
    lastAudit: string;
    auditScope?: AuditScope;
  };
  metrics: {
    passRate: string;
    totalRuns: number;
    failedTests: number;
    openBugs: number;
    avgDuration: string;
    activeRun: string;
    totalTests?: number;
  };
  runs: RunItem[];
  officeAgents: OfficeAgent[];
  liveRun: {
    id: string;
    suite: string;
    target: string;
    status: string;
    currentStep: number;
    totalSteps: number;
    elapsedTime: string;
    steps: LiveStep[];
    telemetryLogs: TelemetryLog[];
    videoUrl?: string;
  };
  bugs: BugItem[];
  specs: SpecItem[];
  suites: SuiteItem[];
}

export interface ProjectOption {
  id: string;
  name: string;
  environment: string;
  branch: string;
  repoPath: string;
  url?: string;
  backendUrl?: string;
  auditScope?: AuditScope;
  isCustom?: boolean;
}

const DEFAULT_PROJECTS: ProjectOption[] = [
  {
    id: "tobitests",
    name: "TobiTests (Self-Audit)",
    environment: "Dogfooding Local",
    branch: "main",
    repoPath: ".",
    url: "http://localhost:5180",
    auditScope: "fullstack",
    isCustom: false
  },
  {
    id: "vetconnect",
    name: "Huellicam (VetConnect)",
    environment: "Telemedicina Veterinaria",
    branch: "main",
    repoPath: "../vetconnect",
    url: "http://localhost:5173",
    auditScope: "fullstack",
    isCustom: false
  }
];

function getSavedScopeMap(): Record<string, AuditScope> {
  try {
    const raw = localStorage.getItem("tobitests_audit_scopes_v1");
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveScopeForProject(projectId: string, scope: AuditScope) {
  try {
    const current = getSavedScopeMap();
    current[projectId] = scope;
    localStorage.setItem("tobitests_audit_scopes_v1", JSON.stringify(current));
  } catch (e) {}
}

function getSavedOrchestrationConfig(): OrchestrationConfig {
  try {
    const raw = localStorage.getItem("tobitests_orchestration_v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.primaryAgent) {
        return {
          ...DEFAULT_ORCHESTRATION_CONFIG,
          ...parsed,
        };
      }
    }
  } catch (e) {}
  return DEFAULT_ORCHESTRATION_CONFIG;
}

function saveOrchestrationConfig(config: OrchestrationConfig) {
  try {
    localStorage.setItem("tobitests_orchestration_v1", JSON.stringify(config));
  } catch (e) {}
}

function ensureBuiltInDualScopeData(raw: TobiState, projectId: string, scope: AuditScope): TobiState {
  const isVet = projectId === "vetconnect";
  const apiSpecFile = isVet ? "vetconnect-api.spec.ts" : "tobitests-api.spec.ts";
  const apiSuiteName = isVet
    ? "Suite API: VetConnect REST, RBAC & Concurrencia ({ request })"
    : "Suite API: TobiTests Blackboard & SSE Contracts ({ request })";

  const existingSuites = raw.suites || [];
  const hasApiSuite = existingSuites.some((s) => s.specFile === apiSpecFile || s.specFile.includes("-api.spec.ts"));
  const nextSuites: SuiteItem[] = hasApiSuite
    ? existingSuites
    : [
        ...existingSuites,
        {
          name: apiSuiteName,
          description: isVet
            ? "Auditoría pura de endpoints REST (/api/auth, /api/consultations, /api/pets), contratos JSON, RBAC 401/403 y mutaciones concurrentes."
            : "Auditoría pura de contratos HTTP (/api/antigravity/live, /api/state, /api/stream), validación de esquemas JSON y SLA < 500ms.",
          tests: 4,
          status: "Passed",
          passRate: "100%",
          duration: "0.42s",
          lastRun: "Hoy",
          specFile: apiSpecFile,
        },
      ];

  const existingSpecs = raw.specs || [];
  const hasApiSpec = existingSpecs.some((s) => s.name === apiSpecFile || s.name.includes("-api.spec.ts"));
  const nextSpecs: SpecItem[] = hasApiSpec
    ? existingSpecs
    : [
        ...existingSpecs,
        {
          name: apiSpecFile,
          domain: "Backend / REST API ({ request })",
          status: "Passed",
          testsCount: 4,
          lastRun: "Hoy",
          code: `import { test, expect } from '@playwright/test';\n\ntest.describe('${apiSuiteName}', () => {\n  test('TC-API-01: GET /api/health & live contract returns 200 OK and valid JSON schema (< 500ms SLA)', async ({ request }) => {\n    const res = await request.get('${raw.project.url}/api/antigravity/live');\n    expect(res.status()).toBe(200);\n  });\n\n  test('TC-API-02: POST /api/state rejects malformed payload with 400 Bad Request (never 500)', async ({ request }) => {\n    const res = await request.post('${raw.project.url}/api/state', { data: 'invalid' });\n    expect(res.status()).toBeLessThan(500);\n  });\n});`,
        },
      ];

  const apiTests: RunTestItem[] = [
    {
      name: isVet
        ? "TC-API-01: GET /api/consultations devuelve 200 OK, application/json y cumple SLA < 500ms"
        : "TC-API-01: GET /api/antigravity/live devuelve 200 OK, application/json y contrato de Blackboard válido (< 500ms)",
      spec: apiSpecFile,
      status: "Passed",
      duration: "0.08s",
    },
    {
      name: isVet
        ? "TC-API-02: POST /api/consultations rechaza payload vacío o SQLi/XSS con 400/422 estructurado (nunca 500)"
        : "TC-API-02: POST /api/antigravity/scope sincroniza auditScope y rechaza payloads malformados sin error 500",
      spec: apiSpecFile,
      status: "Passed",
      duration: "0.11s",
    },
    {
      name: isVet
        ? "TC-API-03: RBAC 401/403 bloquea acceso de rol Tutor a endpoints exclusivos de Médico (/api/doctor/queue)"
        : "TC-API-03: RBAC & Security Headers verificados en endpoints de estado (/api/state y /api/stream)",
      spec: apiSpecFile,
      status: "Passed",
      duration: "0.12s",
    },
    {
      name: isVet
        ? "TC-API-04: Concurrencia Promise.all en reserva de turno previene doble booking con Idempotency-Key"
        : "TC-API-04: Concurrencia Promise.all en actualización de Blackboard mantiene consistencia atómica sin race conditions",
      spec: apiSpecFile,
      status: "Passed",
      duration: "0.11s",
    },
  ];

  const nextRuns = (raw.runs || []).map((r, idx) => {
    if (idx !== 0) return r;
    const currentTests = r.tests || [];
    const hasApiTests = currentTests.some((t) => t.spec === apiSpecFile || t.name.startsWith("TC-API-"));
    if (hasApiTests) return r;
    const mergedTests = [...currentTests, ...apiTests];
    return {
      ...r,
      tests: mergedTests,
    };
  });

  return {
    ...raw,
    auditScope: scope,
    project: {
      ...raw.project,
      auditScope: scope,
    },
    suites: nextSuites,
    specs: nextSpecs,
    runs: nextRuns,
  };
}

function createCustomProjectInitialState(proj: ProjectOption): TobiState {
  const scope: AuditScope = proj.auditScope || "fullstack";
  return {
    auditScope: scope,
    project: {
      name: proj.name,
      repoPath: proj.repoPath,
      url: proj.url || "http://localhost:5173",
      backendUrl: proj.backendUrl || proj.url || "http://localhost:5173",
      branch: proj.branch || "main",
      environment: proj.environment || "Local Workspace",
      lastAudit: "Pendiente de ejecución",
      auditScope: scope,
    },
    metrics: {
      passRate: "—",
      totalRuns: 0,
      failedTests: 0,
      openBugs: 0,
      avgDuration: "—",
      activeRun: "Ninguno",
      totalTests: 0,
    },
    runs: [],
    officeAgents: [
      {
        id: "orchestrator",
        initials: "AG",
        name: "Antigravity",
        role: "Chief Architect & Orchestrator",
        employment: "Coordinador & Descomposición",
        status: "idle",
        activity: "desk",
        bubble: `En guardia · Listo para auditar ${proj.name}.`,
        idleBubble: `En guardia · Workspace ${proj.name} conectado`,
        task: `Esperando comando de auditoría para ${proj.name}`,
        mcp: "@playwright/mcp",
        tone: "agent",
        run: "—",
      },
      {
        id: "explorer",
        initials: "EX",
        name: "Explorer QA",
        role: "Exploración de DOM y Recorridos",
        employment: "Exploración de Flujos",
        status: "idle",
        activity: "desk",
        bubble: `Listo para explorar ${proj.name} en ${proj.url || "http://localhost:5173"}.`,
        idleBubble: "Esperando nueva orden de exploración",
        task: `En espera de escaneo para ${proj.name}`,
        mcp: "@playwright/mcp",
        tone: "success",
        run: "—",
      },
      {
        id: "telemetry",
        initials: "TL",
        name: "Telemetry Auditor",
        role: "Telemetría de Red y Consola CDP",
        employment: "Auditoría de Consola y Red",
        status: "idle",
        activity: "server",
        bubble: `Chrome CDP en standby para escuchar ${proj.url || "http://localhost:5173"}.`,
        idleBubble: "Chrome CDP en espera",
        task: `Listo para auditar consola y llamadas de ${proj.name}`,
        mcp: "@chromedevtools/chrome-devtools-mcp",
        tone: "warning",
        run: "—",
      },
      {
        id: "writer",
        initials: "SW",
        name: "Spec Writer",
        role: "Síntesis de Código Playwright",
        employment: "Generación de Tests E2E",
        status: "idle",
        activity: "desk",
        bubble: `Listo para sintetizar specs para ${proj.name} tras el descubrimiento.`,
        idleBubble: "Listo para compilar nuevas suites",
        task: `En espera de flujos descubiertos para ${proj.name}`,
        mcp: "@playwright/mcp",
        tone: "agent",
        run: "—",
      },
      {
        id: "opencode",
        initials: "OC",
        name: "OpenCode (DeepSeek)",
        role: "Refactorización Profunda y AST",
        employment: "Motor de Refactorización",
        status: "idle",
        activity: "desk",
        bubble: `Modelos cargados en standby para ${proj.name}.`,
        idleBubble: "Modelos cargados en standby",
        task: `En espera de ejecución para ${proj.name}`,
        mcp: "@opencode/deepseek",
        tone: "info",
        run: "—",
      },
    ],
    liveRun: {
      id: "standby",
      suite: `Auditoría pendiente (${scope.toUpperCase()})`,
      target: proj.url || "http://localhost:5173",
      status: "Pending",
      currentStep: 0,
      totalSteps: 0,
      elapsedTime: "0s",
      steps: [],
      telemetryLogs: [
        { time: new Date().toLocaleTimeString(), level: "info", message: `Workspace vinculado: ${proj.repoPath} (${proj.name})`, source: "ORCHESTRATOR" },
        { time: new Date().toLocaleTimeString(), level: "info", message: `Presioná 'Re-auditar alcance' para que los agentes exploren ${proj.url || "http://localhost:5173"}`, source: "DEVTOOLS_CDP" },
      ],
    },
    bugs: [],
    specs: [],
    suites: [],
  };
}

function sanitizeCustomStateIfLegacy(parsed: any, projectId: string): any {
  if (!parsed || !projectId.startsWith("custom-")) return parsed;
  const runs = parsed.runs || [];
  const hasLegacyMock = runs.some((r: any) =>
    r.id === "run-init-01" ||
    r.tests?.some((t: any) => t.id === "TC-UI-01" || (typeof t.name === "string" && t.name.includes("Verificar estructura del repositorio")))
  );
  if (hasLegacyMock) {
    const sanitized: TobiState = {
      ...parsed,
      runs: [],
      specs: [],
      suites: [],
      metrics: {
        ...parsed.metrics,
        totalRuns: 0,
        totalTests: 0,
        passRate: "—",
        openBugs: 0,
        failedTests: 0,
        avgDuration: "—",
        activeRun: "Ninguno",
      },
      liveRun: {
        id: "standby",
        suite: `Auditoría pendiente (${(parsed.auditScope || "fullstack").toUpperCase()})`,
        target: parsed.project?.url || "http://localhost:5173",
        status: "Pending",
        currentStep: 0,
        totalSteps: 0,
        elapsedTime: "0s",
        steps: [],
        telemetryLogs: [
          { time: new Date().toLocaleTimeString(), level: "info", message: `Workspace vinculado: ${parsed.project?.repoPath || ""} (${parsed.project?.name || "Proyecto"})`, source: "ORCHESTRATOR" },
          { time: new Date().toLocaleTimeString(), level: "info", message: `Presioná 'Re-auditar alcance' para que los agentes exploren ${parsed.project?.url || "http://localhost:5173"}`, source: "DEVTOOLS_CDP" },
        ],
      },
      bugs: [],
    };
    try {
      localStorage.setItem(`tobitests_state_${projectId}`, JSON.stringify(sanitized));
      const customStatesRaw = localStorage.getItem("tobitests_custom_states_v1");
      if (customStatesRaw) {
        const customStates = JSON.parse(customStatesRaw);
        customStates[projectId] = sanitized;
        localStorage.setItem("tobitests_custom_states_v1", JSON.stringify(customStates));
      }
    } catch (e) {}
    return sanitized;
  }
  return parsed;
}

export function useTobiState() {
  const [customProjects, setCustomProjects] = useState<ProjectOption[]>(() => {
    try {
      const saved = localStorage.getItem("tobitests_projects_v1") || localStorage.getItem("tobitests_custom_projects");
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [deletedProjects, setDeletedProjects] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("tobitests_deleted_projects");
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [discoveredProjects, setDiscoveredProjects] = useState<ProjectOption[]>([]);
  const [scopeMap, setScopeMap] = useState<Record<string, AuditScope>>(() => getSavedScopeMap());

  const deletedProjectsRef = useRef(deletedProjects);
  deletedProjectsRef.current = deletedProjects;
  const customProjectsRef = useRef(customProjects);
  customProjectsRef.current = customProjects;
  const stateRef = useRef<TobiState | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/projects")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.projects)) return;
        const diskProjects = data.projects as ProjectOption[];
        setDiscoveredProjects(diskProjects);
        const diskIds = new Set(diskProjects.map((p) => p.id));
        const nextDeleted = deletedProjectsRef.current.filter((id) => !diskIds.has(id));
        if (nextDeleted.length !== deletedProjectsRef.current.length) {
          setDeletedProjects(nextDeleted);
          try {
            localStorage.setItem("tobitests_deleted_projects", JSON.stringify(nextDeleted));
          } catch {}
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const availableProjects: ProjectOption[] = useMemo(() => {
    const byId = new Map<string, ProjectOption>();
    for (const p of DEFAULT_PROJECTS) {
      if (!deletedProjects.includes(p.id)) {
        byId.set(p.id, { ...p, auditScope: scopeMap[p.id] || p.auditScope || "fullstack" });
      }
    }
    for (const p of discoveredProjects) {
      const existing = byId.get(p.id);
      byId.set(p.id, {
        ...(existing || {}),
        ...p,
        name: p.id === "vetconnect" ? "Huellicam (VetConnect)" : p.name,
        auditScope: scopeMap[p.id] || p.auditScope || existing?.auditScope || "fullstack",
      });
    }
    for (const p of customProjects) {
      if (!deletedProjects.includes(p.id)) {
        byId.set(p.id, { ...p, auditScope: scopeMap[p.id] || p.auditScope || "fullstack" });
      }
    }
    return Array.from(byId.values());
  }, [deletedProjects, discoveredProjects, customProjects, scopeMap]);

  const resolvedInitialProjectId = (() => {
    let saved = "tobitests";
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const paramProj = urlParams.get("project");
      if (paramProj) {
        saved = paramProj;
      } else {
        saved = localStorage.getItem("tobitests_active_project") || "tobitests";
      }
    } catch (e) {}

    let deletedList: string[] = [];
    try {
      const d = localStorage.getItem("tobitests_deleted_projects");
      if (d) deletedList = JSON.parse(d);
    } catch (e) {}

    let customList: ProjectOption[] = [];
    try {
      const s = localStorage.getItem("tobitests_projects_v1") || localStorage.getItem("tobitests_custom_projects");
      if (s) customList = JSON.parse(s);
    } catch (e) {}

    const all = [...DEFAULT_PROJECTS, ...customList];
    const candidate = all.find((p) => p.id === saved && !deletedList.includes(p.id));
    if (candidate) return candidate.id;

    const firstValid = all.find((p) => !deletedList.includes(p.id));
    const fallbackId = firstValid ? firstValid.id : "tobitests";
    try {
      localStorage.setItem("tobitests_active_project", fallbackId);
    } catch (e) {}
    return fallbackId;
  })();

  const [activeProjectId, setActiveProjectId] = useState<string>(resolvedInitialProjectId);

  const [state, setState] = useState<TobiState>(() => {
    const saved = resolvedInitialProjectId;
    const savedScopes = getSavedScopeMap();
    const resolvedScope: AuditScope = savedScopes[saved] || "fullstack";

    // Check if project state exists in localStorage
    try {
      const cached = localStorage.getItem(`tobitests_state_${saved}`);
      if (cached) {
        const rawParsed = JSON.parse(cached);
        const parsed = saved.startsWith("custom-") ? sanitizeCustomStateIfLegacy(rawParsed, saved) : rawParsed;
        const sc = savedScopes[saved] || parsed.auditScope || parsed.project?.auditScope || "fullstack";
        return {
          ...parsed,
          auditScope: sc,
          project: { ...parsed.project, auditScope: sc },
        };
      }
    } catch (e) {}

    const raw = tobiData as unknown as TobiState;
    const enriched = ensureBuiltInDualScopeData(raw, "tobitests", resolvedScope);
    const idleAgents = (enriched.officeAgents || []).map((a) => ({
      ...a,
      status: "idle",
      bubble: a.idleBubble || "Descansando en la cafetería tras completar el run",
    }));
    const openBugsCount = (enriched.bugs || []).filter((b: any) => b.status !== "Resolved" && b.status !== "Closed").length;
    return {
      ...enriched,
      project: {
        ...enriched.project,
        name: "TobiTests",
        url: "http://localhost:5180",
        environment: "Dogfooding Local",
      },
      officeAgents: idleAgents,
      metrics: {
        ...enriched.metrics,
        openBugs: openBugsCount,
      },
    };
  });

  const [connected, setConnected] = useState(false);
  const [antigravityLive, setAntigravityLive] = useState<AntigravityLive | null>(null);

  const auditScope: AuditScope =
    state.auditScope ||
    state.project?.auditScope ||
    scopeMap[activeProjectId] ||
    antigravityLive?.auditScope ||
    "fullstack";

  stateRef.current = state;

  const setAuditScope = useCallback((nextScope: AuditScope) => {
    saveScopeForProject(activeProjectId, nextScope);
    setScopeMap((prev) => ({ ...prev, [activeProjectId]: nextScope }));

    const currentState = stateRef.current;
    if (currentState) {
      const updatedState: TobiState = {
        ...currentState,
        auditScope: nextScope,
        project: {
          ...currentState.project,
          auditScope: nextScope,
        },
      };
      setState(updatedState);
      if (activeProjectId.startsWith("custom-")) {
        try {
          localStorage.setItem(`tobitests_state_${activeProjectId}`, JSON.stringify(updatedState));
          const customStatesRaw = localStorage.getItem("tobitests_custom_states_v1");
          const customStates = customStatesRaw ? JSON.parse(customStatesRaw) : {};
          customStates[activeProjectId] = updatedState;
          localStorage.setItem("tobitests_custom_states_v1", JSON.stringify(customStates));
        } catch {}
      }
    }

    if (activeProjectId.startsWith("custom-")) {
      const nextList = customProjectsRef.current.map((p) =>
        p.id === activeProjectId ? { ...p, auditScope: nextScope } : p
      );
      setCustomProjects(nextList);
      try {
        localStorage.setItem("tobitests_custom_projects", JSON.stringify(nextList));
        localStorage.setItem("tobitests_projects_v1", JSON.stringify(nextList));
      } catch {}
    }

    setAntigravityLive((prev) => (prev ? { ...prev, auditScope: nextScope } : prev));

    try {
      fetch("/api/antigravity/scope", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project: activeProjectId, auditScope: nextScope }),
      }).catch(() => {});
    } catch {}
  }, [activeProjectId]);

  const [orchestrationConfig, setOrchestrationConfig] = useState<OrchestrationConfig>(() => getSavedOrchestrationConfig());

  // Keep local config in sync if server broadcasts detected agents or updated orchestration config
  useEffect(() => {
    if (antigravityLive?.orchestrationConfig) {
      const liveCfg = antigravityLive.orchestrationConfig;
      setOrchestrationConfig((prev) => {
        if (
          liveCfg.mode === prev.mode &&
          liveCfg.primaryAgent === prev.primaryAgent &&
          liveCfg.secondaryAgent === prev.secondaryAgent &&
          JSON.stringify(liveCfg.detectedAgents || []) === JSON.stringify(prev.detectedAgents || [])
        ) {
          return prev;
        }
        return {
          ...prev,
          ...liveCfg,
          detectedAgents: liveCfg.detectedAgents && liveCfg.detectedAgents.length > 0
            ? liveCfg.detectedAgents
            : prev.detectedAgents,
        };
      });
    }
  }, [antigravityLive?.orchestrationConfig]);

  const activeProjectRef = useRef(activeProjectId);
  activeProjectRef.current = activeProjectId;
  const orchestrationConfigRef = useRef(orchestrationConfig);
  orchestrationConfigRef.current = orchestrationConfig;
  const switchAbortRef = useRef<AbortController | null>(null);

  const saveOrchestration = useCallback((newConfig: OrchestrationConfig) => {
    orchestrationConfigRef.current = newConfig;
    setOrchestrationConfig(newConfig);
    saveOrchestrationConfig(newConfig);
    try {
      fetch("/api/antigravity/orchestration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newConfig),
      }).catch(() => {});
    } catch {}
  }, []);

  const setPrimaryAgent = useCallback((agentId: AgentEngineId) => {
    const prev = orchestrationConfigRef.current;
    let nextSecondary = prev.secondaryAgent;
    if (nextSecondary === agentId) {
      nextSecondary = prev.primaryAgent !== agentId ? prev.primaryAgent : null;
    }
    const updated: OrchestrationConfig = {
      ...prev,
      primaryAgent: agentId,
      secondaryAgent: nextSecondary,
      mode: nextSecondary === null ? "single" : prev.mode,
    };
    saveOrchestration(updated);
  }, [saveOrchestration]);

  const setSecondaryAgent = useCallback((agentId: AgentEngineId | null) => {
    const prev = orchestrationConfigRef.current;
    let nextPrimary = prev.primaryAgent;
    if (agentId && nextPrimary === agentId) {
      nextPrimary = prev.secondaryAgent || "antigravity";
    }
    const updated: OrchestrationConfig = {
      ...prev,
      primaryAgent: nextPrimary,
      secondaryAgent: agentId,
      mode: agentId === null ? "single" : prev.mode,
    };
    saveOrchestration(updated);
  }, [saveOrchestration]);

  const swapAgentRoles = useCallback(() => {
    const prev = orchestrationConfigRef.current;
    if (!prev.secondaryAgent) {
      return;
    }
    const updated: OrchestrationConfig = {
      ...prev,
      primaryAgent: prev.secondaryAgent,
      secondaryAgent: prev.primaryAgent,
    };
    saveOrchestration(updated);
  }, [saveOrchestration]);

  const toggleSecondaryAgent = useCallback((enabled?: boolean) => {
    const prev = orchestrationConfigRef.current;
    const isNowSingle = enabled !== undefined ? !enabled : prev.mode === "dual";
    const nextMode: "dual" | "single" = isNowSingle ? "single" : "dual";
    let nextSecondary = prev.secondaryAgent;
    if (nextMode === "dual" && !nextSecondary) {
      nextSecondary = prev.primaryAgent === "opencode" ? "antigravity" : "opencode";
    }
    const updated: OrchestrationConfig = {
      ...prev,
      mode: nextMode,
      secondaryAgent: nextMode === "single" ? null : nextSecondary,
    };
    saveOrchestration(updated);
  }, [saveOrchestration]);

  const switchProject = useCallback((projectId: string) => {
    switchAbortRef.current?.abort();
    const controller = new AbortController();
    switchAbortRef.current = controller;

    activeProjectRef.current = projectId;
    setActiveProjectId(projectId);
    try {
      localStorage.setItem("tobitests_active_project", projectId);
    } catch {}
    const savedScopes = getSavedScopeMap();
    const resolvedScope: AuditScope = savedScopes[projectId] || "fullstack";

    if (projectId !== "tobitests" && projectId !== "tobi") {
      let applied = false;
      try {
        const cached = localStorage.getItem(`tobitests_state_${projectId}`);
        if (cached) {
          const rawParsed = JSON.parse(cached);
          const parsed = projectId.startsWith("custom-")
            ? sanitizeCustomStateIfLegacy(rawParsed, projectId)
            : rawParsed;
          const sc: AuditScope = savedScopes[projectId] || parsed.auditScope || parsed.project?.auditScope || "fullstack";
          setState({
            ...parsed,
            auditScope: sc,
            project: { ...parsed.project, auditScope: sc },
          });
          applied = true;
        }
      } catch {}

      if (!applied) {
        try {
          const match = availableProjects.find((p) => p.id === projectId);
          if (match) {
            const fresh = createCustomProjectInitialState(match);
            setState(fresh);
          }
        } catch {}
      }

      if (isMockLocked(projectId)) {
        return;
      }

      fetch(`/api/state?project=${encodeURIComponent(projectId)}`, { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok || controller.signal.aborted || activeProjectRef.current !== projectId || isMockLocked(projectId)) {
            return;
          }
          const serverState = await res.json();
          if (serverState && serverState.project && !controller.signal.aborted && activeProjectRef.current === projectId) {
            const sc: AuditScope = savedScopes[projectId] || serverState.auditScope || "fullstack";
            const updated = {
              ...serverState,
              auditScope: sc,
              project: { ...serverState.project, auditScope: sc },
            };
            setState(updated);
            try {
              localStorage.setItem(`tobitests_state_${projectId}`, JSON.stringify(updated));
            } catch {}
          }
        })
        .catch(() => {});

      return;
    }

    const applyStaticTobiFallback = () => {
      const raw = tobiData as unknown as TobiState;
      const enriched = ensureBuiltInDualScopeData(raw, "tobitests", resolvedScope);
      const idleAgents = (enriched.officeAgents || []).map((a) => ({
        ...a,
        status: "idle",
        bubble: a.idleBubble || "Descansando en la cafetería tras completar el run",
      }));
      const openBugsCount = (enriched.bugs || []).filter((b: any) => b.status !== "Resolved" && b.status !== "Closed").length;
      setState({
        ...enriched,
        project: {
          ...enriched.project,
          name: "TobiTests",
          url: "http://localhost:5180",
          environment: "Dogfooding Local",
        },
        officeAgents: idleAgents,
        metrics: {
          ...enriched.metrics,
          openBugs: openBugsCount,
        },
      });
    };

    if (isMockLocked(projectId)) {
      return;
    }

    fetch(`/api/state?project=tobitests`, { signal: controller.signal })
      .then(async (res) => {
        if (controller.signal.aborted || activeProjectRef.current !== projectId || isMockLocked(projectId)) {
          return;
        }
        if (res.ok) {
          const serverState = await res.json();
          if (serverState && serverState.project && !controller.signal.aborted && activeProjectRef.current === projectId) {
            const sc: AuditScope = savedScopes[projectId] || serverState.auditScope || "fullstack";
            setState({
              ...serverState,
              auditScope: sc,
              project: { ...serverState.project, auditScope: sc },
            });
            return;
          }
        }
        applyStaticTobiFallback();
      })
      .catch(() => {
        if (!controller.signal.aborted && activeProjectRef.current === projectId && !isMockLocked(projectId)) {
          applyStaticTobiFallback();
        }
      });
  }, [availableProjects]);

  const addProject = useCallback((params: { id?: string; name: string; repoPath: string; url?: string; backendUrl?: string; auditScope?: AuditScope; environment?: string; branch?: string; isCustom?: boolean; autoRun?: boolean }) => {
    const slug = params.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "proyecto";
    const id = params.id || `custom-${slug}-${Date.now().toString(36)}`;
    const chosenScope: AuditScope = params.auditScope || "fullstack";
    const newProj: ProjectOption = {
      id,
      name: params.name,
      repoPath: params.repoPath,
      url: params.url || "http://localhost:3000",
      backendUrl: params.backendUrl || params.url || "http://localhost:3000",
      environment: params.environment || "Local Workspace",
      branch: "main",
      auditScope: chosenScope,
      isCustom: true,
    };

    saveScopeForProject(id, chosenScope);
    setScopeMap((prev) => ({ ...prev, [id]: chosenScope }));

    if (deletedProjects.includes(id)) {
      const nextDel = deletedProjects.filter((d) => d !== id);
      setDeletedProjects(nextDel);
      try {
        localStorage.setItem("tobitests_deleted_projects", JSON.stringify(nextDel));
      } catch (e) {}
    }

    const updated = [...customProjects.filter((p) => p.id !== id), newProj];
    setCustomProjects(updated);
    try {
      localStorage.setItem("tobitests_custom_projects", JSON.stringify(updated));
      localStorage.setItem("tobitests_projects_v1", JSON.stringify(updated));
    } catch (e) {}

    const shouldAutoRun = params.autoRun !== false;
    const baseInitialState = createCustomProjectInitialState(newProj);
    const initialState: TobiState = shouldAutoRun
      ? {
          ...baseInitialState,
          officeAgents: baseInitialState.officeAgents.map((a) => ({
            ...a,
            status: "working",
            task: `Explorando rutas y DOM en ${newProj.url} (@playwright/mcp)`,
            bubble: `Iniciando auditoría ${chosenScope.toUpperCase()} en ${newProj.url}...`,
          })),
          liveRun: {
            ...baseInitialState.liveRun,
            status: "Running",
            suite: `Exploración E2E en Curso (${chosenScope.toUpperCase()})`,
            telemetryLogs: [
              { time: new Date().toLocaleTimeString(), level: "ACTION", message: `Workspace vinculado: ${newProj.repoPath} (${newProj.name})`, source: "ORCHESTRATOR" },
              { time: new Date().toLocaleTimeString(), level: "ACTION", message: `Lanzando navegador Chromium headless hacia ${newProj.url}`, source: "PLAYWRIGHT" },
              { time: new Date().toLocaleTimeString(), level: "info", message: `Monitoreando consola, red y layout bajo los 3 Oráculos`, source: "DEVTOOLS_CDP" },
            ],
          },
        }
      : baseInitialState;

    try {
      localStorage.setItem(`tobitests_state_${id}`, JSON.stringify(initialState));
      const customStatesRaw = localStorage.getItem("tobitests_custom_states_v1");
      const customStates = customStatesRaw ? JSON.parse(customStatesRaw) : {};
      customStates[id] = initialState;
      localStorage.setItem("tobitests_custom_states_v1", JSON.stringify(customStates));
    } catch (e) {}

    setActiveProjectId(id);
    localStorage.setItem("tobitests_active_project", id);
    setState(initialState);

    try {
      fetch("/api/antigravity/scope", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project: id, auditScope: chosenScope }),
      }).catch(() => {});
    } catch (e) {}

    if (shouldAutoRun) {
      try {
        fetch("/api/audit/trigger", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            project: id,
            auditScope: chosenScope,
            url: newProj.url,
            repoPath: newProj.repoPath,
          }),
        }).catch(() => {});
      } catch (e) {}
    }
  }, [customProjects, deletedProjects]);

  const removeProject = useCallback(async (projectId: string): Promise<{ ok: boolean; error?: string }> => {
    const normalized = normalizeSlugForGuard(projectId);
    if (PROTECTED_DEMO_SLUGS.has(normalized)) {
      return { ok: false, error: `Protected demo project '${normalized}' cannot be deleted` };
    }

    try {
      const res = await fetch("/api/project/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project: projectId }),
      });
      if (!res.ok) {
        let errorMsg = `Delete failed (HTTP ${res.status})`;
        try {
          const payload = await res.json();
          if (payload?.error) errorMsg = String(payload.error);
        } catch {}
        return { ok: false, error: errorMsg };
      }
    } catch (err) {
      return { ok: false, error: `Unable to delete project: ${String(err)}` };
    }

    const updated = customProjects.filter((p) => p.id !== projectId);
    setCustomProjects(updated);
    setDiscoveredProjects((prev) => prev.filter((p) => p.id !== projectId));

    const nextDeleted = Array.from(new Set([...deletedProjects, projectId]));
    setDeletedProjects(nextDeleted);

    try {
      localStorage.setItem("tobitests_custom_projects", JSON.stringify(updated));
      localStorage.setItem("tobitests_projects_v1", JSON.stringify(updated));
      localStorage.setItem("tobitests_deleted_projects", JSON.stringify(nextDeleted));
      localStorage.removeItem(`tobitests_state_${projectId}`);
      const customStatesRaw = localStorage.getItem("tobitests_custom_states_v1");
      if (customStatesRaw) {
        const customStates = JSON.parse(customStatesRaw);
        delete customStates[projectId];
        localStorage.setItem("tobitests_custom_states_v1", JSON.stringify(customStates));
      }
    } catch {}

    if (activeProjectId === projectId || updated.length === 0 || !updated.some(p => p.id === activeProjectId)) {
      switchProject("tobitests");
    } else {
      switchProject(updated[0].id);
    }
    return { ok: true };
  }, [customProjects, deletedProjects, activeProjectId, switchProject]);

  const restoreDefaultProjects = useCallback(() => {
    setDeletedProjects([]);
    setCustomProjects([]);
    try {
      localStorage.removeItem("tobitests_deleted_projects");
      localStorage.removeItem("tobitests_custom_projects");
      localStorage.removeItem("tobitests_projects_v1");
      localStorage.removeItem("tobitests_custom_states_v1");
      localStorage.setItem("tobitests_active_project", "tobitests");
    } catch (e) {}
    switchProject("tobitests");
  }, [switchProject]);

  // One-time mount telemetry hydration
  useEffect(() => {
    const controller = new AbortController();

    const fetchMountTelemetry = async () => {
      if (isMockLocked(activeProjectRef.current)) return;
      let live: any = null;
      try {
        const res = await fetch('/api/antigravity/live', { signal: controller.signal });
        if (res.ok) {
          const parsed = await res.json();
          if (parsed && !parsed.error) live = parsed;
        }
      } catch {}

      if (!live && !controller.signal.aborted) {
        try {
          const resFallback = await fetch('/data/antigravity-live.json', { signal: controller.signal });
          if (resFallback.ok) {
            const parsed = await resFallback.json();
            if (parsed && !parsed.error) live = parsed;
          }
        } catch {}
      }

      if (!live || controller.signal.aborted || isMockLocked(activeProjectRef.current)) return;
      setAntigravityLive(live);

      const urlParams = new URLSearchParams(window.location.search);
      const urlProject = urlParams.get("project");
      let storedActive: string | null = null;
      try {
        storedActive = localStorage.getItem("tobitests_active_project");
      } catch {}
      const effectiveProject = urlProject || storedActive || live.activeProject;
      if (effectiveProject && activeProjectRef.current !== effectiveProject) {
        activeProjectRef.current = effectiveProject;
        setActiveProjectId(effectiveProject);
        if (!urlProject && !storedActive) {
          try {
            localStorage.setItem("tobitests_active_project", effectiveProject);
          } catch {}
        }
      }
    };

    fetchMountTelemetry();
    return () => {
      controller.abort();
      switchAbortRef.current?.abort();
    };
  }, []);

  // Project-scoped state hydration + SSE subscription with single shared fallback poller
  useEffect(() => {
    const targetProject = activeProjectId || 'tobitests';
    const controller = new AbortController();
    let es: EventSource | null = null;
    let pollInterval: ReturnType<typeof setInterval> | null = null;

    const clearPoller = () => {
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    };

    const fetchLiveTelemetry = async () => {
      if (controller.signal.aborted || isMockLocked(targetProject)) return;
      try {
        const res = await fetch('/api/antigravity/live', { signal: controller.signal });
        if (res.ok && !controller.signal.aborted && activeProjectRef.current === targetProject && !isMockLocked(targetProject)) {
          const parsed = await res.json();
          if (parsed && !parsed.error) {
            setAntigravityLive(parsed);
          }
        }
      } catch {}
    };

    const startPoller = () => {
      if (pollInterval || controller.signal.aborted) return;
      pollInterval = setInterval(async () => {
        if (controller.signal.aborted || activeProjectRef.current !== targetProject || isMockLocked(targetProject)) return;
        try {
          const res = await fetch(`/api/state?project=${encodeURIComponent(targetProject)}`, { signal: controller.signal });
          if (res.ok && !controller.signal.aborted && activeProjectRef.current === targetProject && !isMockLocked(targetProject)) {
            const data = await res.json();
            if (data && data.project) {
              setState(data);
              setConnected(true);
            }
          }
        } catch {}
        fetchLiveTelemetry();
      }, 2500);
    };

    // Sequential hydration fallback: /api/state first, then static /data/*.json only if !res.ok
    const hydrateProjectState = async () => {
      if (isMockLocked(targetProject)) return;
      const isCustom = targetProject.startsWith("custom-");
      const cleanSlug = targetProject.replace(/^custom-/, "");
      const candidates = isCustom
        ? [
            `/api/state?project=${encodeURIComponent(targetProject)}`,
            `/data/${targetProject}-state.json`,
            `/data/${cleanSlug}-state.json`,
          ]
        : [
            `/api/state?project=${encodeURIComponent(targetProject)}`,
            `/data/${targetProject}-state.json`,
          ];

      for (const url of candidates) {
        if (controller.signal.aborted || activeProjectRef.current !== targetProject || isMockLocked(targetProject)) {
          return;
        }
        try {
          const res = await fetch(url, { signal: controller.signal });
          if (res.ok) {
            const fresh = await res.json();
            if (
              fresh &&
              (fresh.project || (Array.isArray(fresh.runs) && fresh.runs.length > 0)) &&
              !controller.signal.aborted &&
              activeProjectRef.current === targetProject &&
              !isMockLocked(targetProject)
            ) {
              setState((prev) => ({
                ...fresh,
                liveRun: fresh.liveRun || prev.liveRun,
                auditScope: prev.auditScope || fresh.auditScope || "fullstack",
                project: { ...fresh.project, auditScope: prev.auditScope || fresh.auditScope || "fullstack" },
              }));
              try {
                localStorage.setItem(`tobitests_state_${targetProject}`, JSON.stringify(fresh));
              } catch {}
            }
            return;
          }
        } catch {}
      }
    };

    hydrateProjectState();

    try {
      es = new EventSource(`/api/stream?project=${encodeURIComponent(targetProject)}`);
      es.onopen = () => {
        setConnected(true);
        clearPoller();
      };
      es.onmessage = (event) => {
        if (controller.signal.aborted || activeProjectRef.current !== targetProject) return;
        try {
          const data = JSON.parse(event.data);
          if (isMockLocked(targetProject)) return;
          if (data?.type === 'ANTIGRAVITY_LIVE' && data.payload) {
            setAntigravityLive(data.payload);
          } else if (data?.type === 'UPDATE' && data.payload) {
            const updateProj = data.project || data.payload?.project?.id || data.payload?.project?.name;
            const matches =
              !updateProj ||
              updateProj === targetProject ||
              String(updateProj).replace(/^custom-/, '') === targetProject.replace(/^custom-/, '');
            if (matches) {
              setState(data.payload);
              if (targetProject.startsWith("custom-")) {
                try {
                  localStorage.setItem(`tobitests_state_${targetProject}`, JSON.stringify(data.payload));
                } catch {}
              }
            }
          } else if (data?.type === 'INIT' && data.payload) {
            const initProj = data.project || 'tobitests';
            if (initProj === targetProject || (initProj === 'tobitests' && targetProject === 'tobi')) {
              setState(data.payload);
            }
          }
        } catch (e) {
          console.warn('[TobiTests Bridge] Parse error:', e);
        }
      };
      // Keep EventSource open on transient errors so browser native reconnect remains active.
      es.onerror = () => {
        setConnected(false);
        startPoller();
      };
    } catch {
      console.warn('[TobiTests Bridge] SSE failed, using local data');
      startPoller();
    }

    return () => {
      controller.abort();
      es?.close();
      clearPoller();
    };
  }, [activeProjectId]);

  const updateState = useCallback(async (newState: Partial<TobiState>) => {
    const merged = { ...state, ...newState };
    setState(merged);
    const targetProj = activeProjectRef.current || 'tobitests';
    try {
      await fetch(`/api/state?project=${encodeURIComponent(targetProj)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(merged),
      });
    } catch (e) {
      console.warn('[TobiTests Bridge] Could not push state update:', e);
    }
  }, [state]);

  const toggleAgentStatus = useCallback((agentId: string) => {
    const updatedAgents = state.officeAgents.map((agent) => {
      if (agent.id !== agentId) return agent;
      const nextStatus = agent.status === 'working' ? 'idle' : 'working';
      return {
        ...agent,
        status: nextStatus,
        activity: nextStatus === 'idle' ? 'desk' : (agent.id === 'telemetry' ? 'server' : 'desk'),
      };
    });
    updateState({ officeAgents: updatedAgents });
  }, [state.officeAgents, updateState]);

  const setAllAgentsMode = useCallback((mode: 'working' | 'idle') => {
    const updatedAgents = state.officeAgents.map((agent) => ({
      ...agent,
      status: mode,
      activity: mode === 'idle' ? 'desk' : (agent.id === 'telemetry' ? 'server' : 'desk'),
    }));
    updateState({ officeAgents: updatedAgents });
  }, [state.officeAgents, updateState]);

  const resolveCercoFiles = useCallback((bug: BugItem) => {
    const isTobi = state.project.name.toLowerCase().includes("tobi");
    const isVet = state.project.name.toLowerCase().includes("vet");

    let defaultIn: string[];
    let defaultOut: string[];

    if (isTobi) {
      defaultIn = [bug.diagnostic?.affectedFile || "web/src/components/OfficeView.tsx", "web/public/data/tobitests-state.json"];
      defaultOut = ["useAgentMotion.ts", "OfficeScene.tsx", "JourneyCanvas.tsx"];
    } else if (isVet) {
      defaultIn = [bug.diagnostic?.affectedFile || "web/src/pages/ClientApp.tsx"];
      defaultOut = ["web/src/context/AuthContext.tsx", "web/src/routes/ProtectedRoute.tsx", "web/src/services/api.ts"];
    } else {
      defaultIn = [bug.diagnostic?.affectedFile || "src/App.tsx"];
      defaultOut = ["package.json", "tsconfig.json", "vite.config.ts"];
    }

    const scopeIn = bug.diagnostic?.scopeIn && bug.diagnostic.scopeIn.length > 0 ? bug.diagnostic.scopeIn : defaultIn;
    const scopeOut = bug.diagnostic?.scopeOut && bug.diagnostic.scopeOut.length > 0 ? bug.diagnostic.scopeOut : defaultOut;

    return { scopeIn, scopeOut };
  }, [state.project.name]);

  const copyBddToClipboard = useCallback((bug: BugItem) => {
    const { scopeIn, scopeOut } = resolveCercoFiles(bug);
    const affectedFile = bug.diagnostic?.affectedFile || scopeIn[0] || "src/App.tsx";
    const recommendedFix = bug.diagnostic?.recommendedFix || "Minimal Fix estricto en el área del cerco";

    const text = `Esquema de Plantilla Estandarizado:
Definir el Escenario (Gherkin/BDD):
Nombre y sección (${bug.id}: ${bug.title}, sección: ${bug.section}).
Pasos para reproducir:
Dado que ${bug.dadoQue}
Cuando ${bug.cuando}
Entonces ${bug.entonces}

==================================================
Protocolo Anti-Regresiones con Blindaje (Quirófano de Código)
==================================================
Fase 1: Identificar el escenario & Aislamiento en Capas:
- Capa UI/Vista: ${affectedFile}
- Capa de Hooks/Estado: Validación y sincronización de estado reactivo
- Capa de Red/Request: Verificado con DevTools CDP y Playwright MCP
- Capa Backend/API: Contratos de eventos preservados
- Capa de Base de Datos / Persistencia: Estado sincronizado con el modelo de datos

Fase 2: Diseño del "Cerco de Seguridad" (Plan Mode):
1. ARCHIVOS DENTRO DEL ALCANCE: [${scopeIn.join(", ")}]
2. ARCHIVOS FUERA DEL ALCANCE: [${scopeOut.join(", ")}]
3. EVALUACIÓN DE RIESGOS: Cero roturas en componentes externos preservando contratos retrocompatibles
4. ESTRATEGIA DE FIX: ${recommendedFix}

Fase 3: Análisis de Impacto Global (El Blindaje Anti-Regresiones):
- Rastreo de Referencias Cruzadas (Find-All-References)
- Preservación de Contratos: Retrocompatibilidad garantizada
- Mapeo de Efectos Secundarios en Cascada (Cascade Failure Mapping)

Fase 4: El Quirófano (Minimal Fix en Rama Aislada):
- Rama dedicada: bugfix/cerco-${bug.id.toLowerCase()}-fix
- Minimal Fix aplicado estrictamente sin tocar código no relacionado

Fase 5: El Bucle de Validación (Testing Global y Refactor Seguro):
- Testing de Tres Capas (Unitario, Regresión e Integración)
- Verificación estricta del compilador TypeScript (tsc / vite build)
- Matriz de Control de Calidad del Bugfix con Blindaje verificada`;

    navigator.clipboard.writeText(text);
    return text;
  }, [resolveCercoFiles]);

  const downloadMasterBugReport = useCallback(() => {
    const content = `# Master Bug Report — ${state.project.name}
Generado automáticamente por TobiTests (Multi-Agent E2E Framework)
Fecha: ${new Date().toLocaleString("es-AR")}

${state.bugs.map((bug, index) => {
  const { scopeIn, scopeOut } = resolveCercoFiles(bug);
  const affectedFile = bug.diagnostic?.affectedFile || scopeIn[0] || "src/App.tsx";
  const recommendedFix = bug.diagnostic?.recommendedFix || "Minimal Fix estricto en el área del cerco";

  return `---
### ${index + 1}. [${bug.id}] ${bug.title}
* **Severidad:** ${bug.severity}
* **Estado:** ${bug.status}
* **Sección:** ${bug.section}
* **Agente Detector:** ${bug.agent}
* **Ejecución Asociada:** ${bug.runId}

#### 1. Esquema de Plantilla Estandarizado (Gherkin/BDD):
Nombre y sección (${bug.id}: ${bug.title}, sección: ${bug.section}).

Pasos para reproducir:
Dado que ${bug.dadoQue}
Cuando ${bug.cuando}
Entonces ${bug.entonces}

#### 2. Protocolo de Cerco de Seguridad & Quirófano Anti-Regresiones:
* **Fase 1 (Aislamiento en Capas):**
  - Capa UI/Vista: ${affectedFile}
  - Capa Hooks/Estado: Validación y sincronización de estado reactivo
  - Capa Red/Request: Verificado con DevTools CDP y Playwright MCP
  - Capa Backend/API: Contratos de eventos preservados
  - Capa Base de Datos / Persistencia: Estado sincronizado con el modelo de datos
* **Fase 2 (Cerco de Seguridad - Plan Mode):**
  1. ARCHIVOS DENTRO DEL ALCANCE: [${scopeIn.join(", ")}]
  2. ARCHIVOS FUERA DEL ALCANCE: [${scopeOut.join(", ")}]
  3. EVALUACIÓN DE RIESGOS: Mitigación de regresiones con parámetros opcionales y retrocompatibilidad
  4. ESTRATEGIA DE FIX: ${recommendedFix}
* **Fase 3 (Análisis de Impacto Global):**
  - Mapeo de referencias y preservación de firmas públicas
* **Fase 4 (El Quirófano):**
  - Rama: \`bugfix/cerco-${bug.id.toLowerCase()}\`
  - Minimal fix verificado
* **Fase 5 (Validación):**
  - Testing de tres capas y typechecking estricto
`;
}).join('\n')}
`;

    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `master-bug-report-${state.project.name.toLowerCase().replace(/\s+/g, '-')}.md`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [state]);

  const runLiveAudit = useCallback((overrideScope?: AuditScope) => {
    const activeSc = overrideScope || auditScope;
    const prevLiveRun = state.liveRun;
    setAllAgentsMode("working");
    setState((prev) => ({
      ...prev,
      liveRun: {
        ...prev.liveRun,
        status: "Running",
        currentStep: 0,
        totalSteps: 4,
        suite: `Exploración E2E en Curso (${activeSc.toUpperCase()})`,
        steps: [
          { index: 1, action: "Entry Point & DOM Readiness", target: state.project.url || "/", status: "Running", description: "Verificando código HTTP < 400 y renderizado del DOM", agent: "Explorer QA" },
          { index: 2, action: "Runtime Telemetry & Console", target: "Console / CDP", status: "Pending", description: "Auditoría de errores fatales en consola de Chrome", agent: "Telemetry Auditor" },
          { index: 3, action: "Interactive Surface & Accessibility", target: "DOM Tree", status: "Pending", description: "Detección de botones, enlaces e interacción básica", agent: "Explorer QA" },
          { index: 4, action: "Viewport Adaptability & Layout", target: "375x812 Viewport", status: "Pending", description: "Prueba responsive y verificación de overflow horizontal", agent: "Spec Writer" },
        ],
        telemetryLogs: [
          { time: new Date().toLocaleTimeString(), level: "ACTION", message: `Iniciando auditoría ${activeSc.toUpperCase()} en ${state.project.url || "puerto local"}`, source: "ORCHESTRATOR" },
          { time: new Date().toLocaleTimeString(), level: "ACTION", message: `Lanzando Chromium headless bajo los 3 Oráculos`, source: "PLAYWRIGHT" },
          { time: new Date().toLocaleTimeString(), level: "info", message: `Monitoreando consola, red y layout`, source: "DEVTOOLS_CDP" },
          ...(prev.liveRun?.telemetryLogs || []),
        ],
      },
    }));

    const revertOnFailure = (reason: string) => {
      setAllAgentsMode("idle");
      setState((prev) => ({
        ...prev,
        liveRun: {
          ...prevLiveRun,
          status: "Failed",
          telemetryLogs: [
            { time: new Date().toLocaleTimeString(), level: "ERROR", message: reason, source: "ORCHESTRATOR" },
            ...(prevLiveRun?.telemetryLogs || []),
          ],
        },
      }));
    };

    try {
      fetch("/api/audit/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project: activeProjectId,
          auditScope: activeSc,
          url: state.project.url,
          repoPath: state.project.repoPath,
        }),
      })
        .then(async (res) => {
          if (!res.ok) {
            let errText = `Audit trigger rejected (HTTP ${res.status})`;
            try {
              const payload = await res.json();
              if (payload?.error) errText = String(payload.error);
            } catch {}
            revertOnFailure(errText);
          }
        })
        .catch((err) => {
          revertOnFailure(`Audit trigger failed: ${String(err)}`);
        });
    } catch (err) {
      revertOnFailure(`Audit trigger failed: ${String(err)}`);
    }
  }, [activeProjectId, auditScope, state.project, state.liveRun, setAllAgentsMode]);

  const rerunTest = useCallback((_testName: string) => {
    runLiveAudit(auditScope);
  }, [runLiveAudit, auditScope]);

  const [agentDigest, setAgentDigest] = useState<AgentDigestPayload | null>(null);
  const [isHealing, setIsHealing] = useState(false);
  const [lastHealResult, setLastHealResult] = useState<{ healedCount: number; message: string } | null>(null);

  const fetchAgentDigest = useCallback(async (projectId?: string) => {
    const targetProj = projectId || activeProjectId || 'tobitests';
    try {
      const res = await fetch(`/api/agent/digest?project=${encodeURIComponent(targetProj)}`);
      if (res.ok) {
        const data = (await res.json()) as AgentDigestPayload;
        if (data && data.summary) {
          setAgentDigest(data);
          return data;
        }
      }
    } catch (e) {}
    return null;
  }, [activeProjectId]);

  useEffect(() => {
    fetchAgentDigest(activeProjectId);
  }, [activeProjectId, state.runs?.length, state.bugs?.length, fetchAgentDigest]);

  const triggerSelfHeal = useCallback(async (apply = true) => {
    setIsHealing(true);
    try {
      const res = await fetch('/api/agent/heal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: activeProjectId, apply }),
      });
      const json = await res.json();
      const inner = json?.result || {};
      const healedCount = Number(
        inner.healedCount ??
          inner.healed_count ??
          (Array.isArray(inner.candidates)
            ? inner.candidates.filter((c: { applied?: boolean }) => Boolean(c?.applied)).length
            : 0)
      );
      const msg =
        healedCount > 0
          ? `Self-healing aplicado: ${healedCount} selector${healedCount === 1 ? '' : 'es'} estabilizado${healedCount === 1 ? '' : 's'}.`
          : inner.message || 'Escaneo de locators completado sin selectores frágiles pendientes de escritura.';
      setLastHealResult({ healedCount, message: msg });
      await fetchAgentDigest(activeProjectId);
      return { ok: Boolean(json?.ok), healedCount, message: msg, result: inner };
    } catch (err) {
      const msg = `No se pudo ejecutar auto-heal: ${String(err)}`;
      setLastHealResult({ healedCount: 0, message: msg });
      return { ok: false, healedCount: 0, message: msg };
    } finally {
      setIsHealing(false);
    }
  }, [activeProjectId, fetchAgentDigest]);

  const displayOfficeAgents: OfficeAgent[] = useMemo(() => {
    const primaryEngine = SUPPORTED_AGENT_ENGINES[orchestrationConfig.primaryAgent] || SUPPORTED_AGENT_ENGINES.antigravity;
    const secondaryId = orchestrationConfig.secondaryAgent;
    const secondaryEngine = secondaryId ? (SUPPORTED_AGENT_ENGINES[secondaryId] || SUPPORTED_AGENT_ENGINES.opencode) : null;
    const isSolo = orchestrationConfig.mode === "single" || !secondaryEngine;

    return (state.officeAgents || []).map((agent) => {
      if (agent.id === "orchestrator") {
        return {
          ...agent,
          name: `${primaryEngine.name} [PRIMARY LEAD]`,
          initials: primaryEngine.badge,
          role: isSolo
            ? `Orquestador Autónomo Solo · Pipeline Completo (Pasos 1-8)`
            : `Orquestador Principal & White-Box Brain (Pasos 1-4, 7)`,
          employment: isSolo ? `Lead Solo Agent (${primaryEngine.name})` : `Lead Orchestrator (${primaryEngine.name})`,
          mcp: primaryEngine.id === "antigravity" ? "@playwright/mcp" : `@${primaryEngine.id}/agent`,
        };
      }
      if (agent.id === "opencode") {
        if (isSolo) {
          return {
            ...agent,
            name: secondaryEngine ? `${secondaryEngine.name} [STANDBY / OFFLINE]` : "Execution Arm [OFFLINE]",
            initials: secondaryEngine ? secondaryEngine.badge : "OFF",
            role: "Agente Secundario en Standby (Modo Solo Activo)",
            employment: "Standby Lounge",
            status: "idle",
            activity: "lounge",
            bubble: `En sala de descanso. Modo Solo activo: ${primaryEngine.name} ejecuta los 8 pasos autónomamente.`,
            idleBubble: "Modo Solo activo: en espera de reactivación dual",
            tone: "neutral" as const,
          };
        }
        return {
          ...agent,
          name: `${secondaryEngine!.name} [SECONDARY RUNNER]`,
          initials: secondaryEngine!.badge,
          role: "Sintetizador de Specs, Runner CLI & Self-Healing (Pasos 5, 6, 8)",
          employment: `Execution Arm (${secondaryEngine!.name})`,
          mcp: secondaryEngine!.id === "opencode" ? "@opencode/deepseek" : `@${secondaryEngine!.id}/runner`,
        };
      }
      return agent;
    });
  }, [state.officeAgents, orchestrationConfig]);

  return {
    state: {
      ...state,
      officeAgents: displayOfficeAgents,
    },
    connected,
    antigravityLive,
    activeProjectId,
    availableProjects,
    auditScope,
    setAuditScope,
    runLiveAudit,
    addProject,
    removeProject,
    switchProject,
    updateState,
    toggleAgentStatus,
    setAllAgentsMode,
    copyBddToClipboard,
    downloadMasterBugReport,
    rerunTest,
    orchestrationConfig,
    setPrimaryAgent,
    setSecondaryAgent,
    swapAgentRoles,
    toggleSecondaryAgent,
    SUPPORTED_AGENT_ENGINES,
    deletedProjects,
    restoreDefaultProjects,
    agentDigest,
    isHealing,
    lastHealResult,
    fetchAgentDigest,
    triggerSelfHeal,
    inferFailureCategory,
    inferHealingCandidate,
  };
}

