# Web State Hooks

## Overview
Contains `useTobiState.ts`, the centralized React state and integration hook powering project management, `auditScope` filtering, BYOA agent orchestration settings, SSE/polling synchronization with the Vite bridge server, agent digest fetching, selector self-healing, and BDD/Markdown report exports.

## Interface
- `[useTobiState.ts:AuditScope]`: `'frontend' | 'backend' | 'fullstack'`.
- `[useTobiState.ts:AgentEngineId]`: `'antigravity' | 'opencode' | 'claude-code' | 'cursor' | 'codex' | 'windsurf' | 'custom'`.
- `[useTobiState.ts:AgentEngineConfig]`, `SUPPORTED_AGENT_ENGINES`: Metadata and registry for the 7 supported agent engines.
- `[useTobiState.ts:OrchestrationConfig]`, `DEFAULT_ORCHESTRATION_CONFIG`: Dual/single execution mode, primary/secondary engine selection, and detected engine list.
- `[useTobiState.ts:AntigravityLive]`, `OfficeAgent`, `StepItem`, `RunTestItem`, `RunItem`, `LiveStep`, `TelemetryLog`, `FailureCategory`, `HealingCandidate`, `AgentDigestPayload`, `BugItem`, `SpecItem`, `SuiteItem`, `JourneyMapNode`, `JourneyMapEdge`, `JourneyMap`, `TobiState`, `ProjectOption`: Core client state schemas.
- `[useTobiState.ts:inferFailureCategory]`: Classifies a bug as `'PRODUCT_BUG'`, `'SELECTOR_FRAGILITY'`, or `'ENV_DRIFT'` using explicit fields first, then keyword matching on bug/diagnostic text.
- `[useTobiState.ts:inferHealingCandidate]`: Returns an explicit `healingCandidate` or synthesizes a default semantic locator suggestion when `inferFailureCategory` returns `'SELECTOR_FRAGILITY'`.
- `[useTobiState.ts:useTobiState]`: Returns `{ state, connected, antigravityLive, activeProjectId, availableProjects, auditScope, setAuditScope, runLiveAudit, addProject, removeProject, switchProject, updateState, toggleAgentStatus, setAllAgentsMode, copyBddToClipboard, downloadMasterBugReport, rerunTest, orchestrationConfig, setPrimaryAgent, setSecondaryAgent, swapAgentRoles, toggleSecondaryAgent, SUPPORTED_AGENT_ENGINES, deletedProjects, restoreDefaultProjects, agentDigest, isHealing, lastHealResult, fetchAgentDigest, triggerSelfHeal, inferFailureCategory, inferHealingCandidate }`.

## Invariants
- `[useTobiState.ts:ensureBuiltInDualScopeData]`: Built-in `tobitests` and `vetconnect` states automatically receive an API (`{ request }`) suite, spec, and 4 `TC-API-*` tests if not already present.
- `[useTobiState.ts:sanitizeCustomStateIfLegacy]`: Any cached `custom-*` project state containing run ID `'run-init-01'` or `'TC-UI-01'` / `'Verificar estructura del repositorio'` is reset to an empty standby state and persisted back to `localStorage`.
- `[useTobiState.ts:useTobiState]`: Switching orchestration mode to `'single'` (or `setPrimaryAgent` clearing `secondaryAgent` to `null`) sets `mode: 'single'`, `secondaryAgent: null`, and projects the `opencode` office agent into standby/lounge mode.
- `[useTobiState.ts:useTobiState]`: If `localStorage.getItem('__lockMock') === 'true'` or cached project state contains `__lockMock` / `__mockedByTest`, server hydration and live `activeProject` switching are skipped to preserve test fixtures.
- `[useTobiState.ts:useTobiState]`: When the SSE `EventSource` errors, it keeps the connection open for native browser reconnect and runs one guarded `2500ms` fallback poller (cleared on `onopen`). `switchProject("tobitests")` fetches live `/api/state?project=tobitests` (bundled `tobi-state.json` fallback only when offline/non-`ok`). `updateState` sends `?project=`, `runLiveAudit` reverts optimistic `"Running"` on non-`ok`, `removeProject` awaits `POST /api/project/delete`, `resolveCercoFiles` points at `web/public/data/tobitests-state.json`, and `localStorage.setItem` runs outside React functional state updaters via refs.

## Side Effects
- `[useTobiState.ts:useTobiState]`: Reads/writes `localStorage` keys `tobitests_audit_scopes_v1`, `tobitests_orchestration_v1`, `tobitests_projects_v1`, `tobitests_custom_projects`, `tobitests_deleted_projects`, `tobitests_active_project`, `tobitests_state_<projectId>`, `tobitests_custom_states_v1`, and reads `__lockMock`.
- `[useTobiState.ts:useTobiState]`: Calls `fetch` against `/api/projects`, `/api/state`, `/api/antigravity/live`, `/api/antigravity/scope`, `/api/antigravity/orchestration`, `/api/audit/trigger`, `/api/project/delete`, `/api/agent/digest`, `/api/agent/heal`, plus static fallbacks `/data/antigravity-live.json` and `/data/<id>-state.json`.
- `[useTobiState.ts:useTobiState]`: Opens an `EventSource` to `/api/stream?project=<id>` and manages fallback polling timers.
- `[useTobiState.ts:copyBddToClipboard]`: Writes the formatted BDD + surgical fix protocol prompt to `navigator.clipboard`.
- `[useTobiState.ts:downloadMasterBugReport]`: Generates a Markdown `Blob`, creates an object URL (not revoked), and clicks a temporary download anchor (`master-bug-report-<slug>.md`).

## Verification
- Run: `npm run typecheck --prefix web && npm run build --prefix web`
- E2E: `npx playwright test` (from repository root)
