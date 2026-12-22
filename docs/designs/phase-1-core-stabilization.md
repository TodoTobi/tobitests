# TobiTests Phase 1 Core Stabilization

*   **Author:** todotobi
*   **Status:** Proposed (Stages 5–9 review findings resolved)
*   **Date:** 2026-12-22

---

## Overview

TobiTests runs a local end-to-end QA loop across four runtime components: Python orchestration scripts ([`scripts/`](../../scripts/README.md)), a native Model Context Protocol (MCP) stdio server ([`scripts/tobitests_mcp.py`](../../scripts/tobitests_mcp.py)), an HTTP/SSE middleware plugin embedded in the Vite dev server ([`web/vite.config.ts`](../../web/vite.config.ts)), and a React 19 observability dashboard ([`web/src/`](../../web/src/README.md)). Phase 1 resolves the integration, security, protocol, schema, and runtime-crash defects blocking that loop while preserving CLI flags, MCP tool names, `/api/*` endpoint shapes, demo workspace IDs, and Windows/Linux support.

## Domain Glossary & Context

*   **5-Module Python Layout:** [`pyproject.toml`](../../pyproject.toml) (`tool.setuptools.py-modules`) declares exactly five flat modules under `scripts/`: `tobitests_cli.py`, `tobitests_mcp.py`, `ingest_playwright_results.py`, `sync_specs.py`, and `run_deep_audit.py`. Phase 1 modifies the first four and leaves `run_deep_audit.py` unchanged.
*   **Blackboard (`antigravity-live.json`):** Shared coordination file at `web/public/data/antigravity-live.json` defined in [AGENTS.md](../../AGENTS.md). It tracks `blackboardState` (`idle`, `exploring`, `writing_specs`, `auditing_telemetry`, `standup_meeting`), `activeOrchestrator`, `handoffReady`, `currentPipelineStep` (`1..8`), `activeProject`, `auditScope`, and `orchestrationConfig`.
*   **8-Step Pipeline & BYOA Orchestration:** TobiTests supports Bring Your Own Agent (BYOA) roles pairing a primary lead (`Antigravity` by default) with a secondary runner (`OpenCode` by default). In `dual` mode, steps 1–4 and 7 hand off to steps 5–6 and 8 via `handoffReady`. In `single` mode, one agent runs end-to-end with `secondaryAgent: null` and `handoffReady: false`.
*   **`TOBI_NO_STATE_WRITE` & Vite In-Memory Overlay:** Setting `TOBI_NO_STATE_WRITE` to `'1'` or `'true'` (used by Playwright E2E runs in [`playwright.config.ts`](../../playwright.config.ts)) isolates disk files during dev-server requests. Vite keeps an in-memory map (`inMemoryFiles`) and tombstone set (`deletedInMemory`) for state overlay writes, checked via `existsWithIsolation` and `readFileWithIsolation`.
*   **Mock Lock (`__lockMock` / `__mockedByTest`):** Test-isolation flags stored in `localStorage` (`__lockMock === 'true'`) and cached state objects (`__mockedByTest` / `__lockMock`) to stop background hydration, SSE, or polling from overwriting seeded test fixtures.
*   **Failure Taxonomy (`PRODUCT_BUG`, `SELECTOR_FRAGILITY`, `ENV_DRIFT`, `P0`–`P3`):** Triage labels assigned by `ingest_playwright_results.py`. `_format_network` emits network entries formatted as `METHOD URL -> STATUS`.
*   **Dev-Server Environment & Agent Discovery:** `FIGMA_DEV_SERVER_HOST` overrides Vite's bind host (originating from the Figma Make template scaffold). `detectEnvironmentAgents()` checks local PATH and repo markers (`.cursorrules`, `CLAUDE.md`, `opencode.json`, `CODEX.md`, `.windsurfrules`). Vite also reads `~/.gemini/antigravity/brain` during active SSE sessions to mirror live agent telemetry.
*   **Protected Demo Slugs (5):** `tobitests`, `tobi`, `vetconnect`, `vetconnect-demo`, `tobitests-self-audit`.
*   **EGM:** Elephant-Goldfish Model (the multi-stage design and review workflow producing this document).

## The Problem

Baseline checks pass (`python -m pytest -q`: 127 passed; `npm run typecheck --prefix web`: 0 errors), but the end-to-end audit cycle fails at integration boundaries:

1.  **Security and workspace-corruption defects across Vite and Python:**
    *   `POST /api/audit/trigger` spawns `python` with `shell: true` and raw request-body fields, enabling command injection on Windows and Linux.
    *   `scripts/ingest_playwright_results.py` still runs Playwright with `shell=(os.name == "nt")` and uncontained `args.spec` on Windows.
    *   Both `server.host` and `preview.host` in `web/vite.config.ts` default to `0.0.0.0`, exposing the dev-server API to the LAN, and hardcoded `'python'` fails on systems providing only `python3` (also in `POST /api/agent/heal`).
    *   Unsanitized paths reach `path.resolve` in `GET /evidence/*`, `GET /data/*` (missing `decodeURIComponent`), `GET /api/state`, `GET /api/stream`, `GET /api/agent/digest`, `POST /api/project/delete`, `POST /api/antigravity/scope` (interpolated raw in `getMergedLivePayload()`), `validate_evidence_paths`, and `heal_fragile_selectors`.
    *   `POST /api/antigravity/orchestration` accepts unvalidated enum fields, and all five `POST` handlers buffer request bodies without size limits.
    *   `POST /api/state` routes writes using `projectName.toLowerCase().includes('tobi') || projectName === ''`, overwriting demo files for custom names containing `"tobi"`. Even without `.includes('tobi')`, `slugifyProject()` falls back to `'tobitests'` on empty input, and `useTobiState.ts` sends `POST /api/state` without `?project=`.
    *   `POST /api/state` omits `project` from broadcast SSE `UPDATE` events.
    *   `TOBI_NO_STATE_WRITE` is bypassed by raw `fs.existsSync`/`readFileSync` on `GET /evidence/*` and `GET /data/*`, by unguarded `POST /api/audit/trigger` and `POST /api/agent/heal`, and by `deletedInMemory` `/data/*` entries falling through to SPA `index.html`.
2.  **MCP stdio protocol defects and silent tool failures (`scripts/tobitests_mcp.py`):**
    *   `tobitests_run_audit` calls `ingest_playwright_results.py:main`, which prints plain text to `stdout` and spawns Playwright with inherited OS fd 1 (`list` reporter), corrupting JSON-RPC framing.
    *   `serve_stdio` mixes NDJSON with text-mode `Content-Length:` parsing (character count instead of UTF-8 byte count), violating the [MCP `2024-11-05` stdio transport spec](https://spec.modelcontextprotocol.io/specification/2024-11-05/basic/transports/#stdio).
    *   `tobitests_get_digest` and `tobitests_heal_selectors` return `{"ok": false}` with `isError: false`.
    *   `tobitests_run_audit` hides Playwright exit codes, test-failure flags, and `--heal-specs` warnings.
    *   `tobitests_bootstrap` invokes `generate_workspace_artifacts` directly, bypassing the 5-slug protected-demo guard in `tobitests_cli.py:main`.
    *   `tobitests_get_digest` writes `agent-digest.json` to disk during a read call.
    *   `tobitests_blackboard_sync` skips enum and integer `step` range validation, and `--call-tool` does not emit structured errors for invalid JSON/arguments.
    *   `opencode.json` omits `"-y"` from `@playwright/mcp@latest`, unlike `.mcp.json`, breaking non-interactive MCP startup.
3.  **Cross-language schema mismatches and ingestion defects:**
    *   `HealingCandidate` disagrees across layers: Python emits `{ brokenLocator, suggestedLocator, canAutoHeal, strategy }`, while TypeScript requires `{ fragileSelector, suggestedLocator, autoHealable? }`. `heal_fragile_selectors` also returns `brokenLocator`, and `useTobiState.ts:triggerSelfHeal` reads mismatched count fields (`healed_count`, `healedCount`, `healedFiles`).
    *   `agent-digest.json` v2.0.0 has three divergent producers (`ingest_playwright_results.py`, `tobitests_cli.py`, and `web/vite.config.ts`) plus a divergent TypeScript interface (`AgentDigestPayload`). Worst-case payloads reach ~6–8 KB, exceeding the `< 450-token` docstring claim in `scripts/tobitests_mcp.py`.
    *   `classify_failure` matches prose phrases (`"502 bad gateway"`, `"503 service unavailable"`, `"504 gateway timeout"`) that `_format_network` never emits, classifying gateway errors as `PRODUCT_BUG` `P0`.
    *   Bug upsert replaces full bug dictionaries on `title + section`, overwriting manual triage and `Resolved`/`Closed` tickets.
    *   `liveRun.telemetryLogs` grows without bound; corrupt state JSON falls back silently to `clean_state`; `heal_fragile_selectors` uses non-atomic `write_text` with global `content.replace` and a bare `broken` fallback.
    *   Undelimited spec prefix matching in `tobitests_cli.py`, `sync_specs.py`, and `playwright.config.ts` lets slug `app` match `apple.spec.ts`.
4.  **Frontend crashes, state-sync races, and missing unit tests:**
    *   Four verified crashes occur on empty/dynamic states: `RunDetailPage` runs hooks after an early return; `SuitesPage` filters `runs[0]?.tests` without a fallback array; `BugDetailPage` calls `diagOf(bug)` when `bugs` is empty; `useAgentMotion` dereferences missing agent IDs with a non-null assertion.
    *   `useTobiState.ts` binds `/api/stream?project=...` once on mount with `[]` deps, closes `EventSource` on `es.onerror`, skips `/api/state` polling on sync `catch`, applies `__lockMock` inconsistently, omits `AbortController` on project switches, calls `saveOrchestration` inside functional state updaters, loads frozen `tobiData` in `switchProject("tobitests")`, ignores `!res.ok` in `runLiveAudit`, and mutates local state before `/api/project/delete` resolves in `removeProject`.
    *   `TestDetailModal.tsx` hardcodes `"vetconnect"` in the copied MCP heal command for custom projects, inconsistently guards `navigator.clipboard`, and does not clear feedback timers on unmount.
    *   `web/package.json` has no unit/component test runner, and Playwright E2E runs under `TOBI_NO_STATE_WRITE=1`, leaving disk writes, hook races, and empty-state crashes unverified.
5.  **Multi-file demo state drift, inaccurate HTTP/blackboard status, and idle I/O:**
    *   Vite writes demo state to three files and Python writes two, causing HMR churn and drift. Committed `web/public/data/tobitests-state.json` contradicts itself (`metrics.failedTests: 0` and `BUG-01: Resolved` vs. failed `specs[1]`/`suites[1]` and running `liveRun` steps).
    *   `POST /api/audit/trigger` returns no `jobId`, has no subprocess timeout or process-tree kill, acquires `auditInProgress` before body validation, leaves the blackboard in `exploring` on `tobitests_cli.py` failure, and transitions to `standup_meeting` (`step 8`, `handoffReady: true`) even when ingestion fails.
    *   `POST /api/agent/heal` returns HTTP `200` on non-JSON non-zero exits; `POST /api/project/delete` returns HTTP `200 { ok: true }` on skipped protected slugs.
    *   `scripts/tobitests_cli.py:update_blackboard` leaves `handoffReady` and `secondaryAgent` stale in `single` mode and crashes on solo `swap_agents=True`.
    *   Root `package.json:audit:init` hardcodes `--status exploring --step 1` (drifted from `opencode.json` and `README.md`), and `README.md` still references non-existent `web/public/data/projects.json`.
    *   Vite's `1200ms` telemetry interval polls `~/.gemini/antigravity/brain` and runs `detectEnvironmentAgents()` even when zero SSE clients are connected.

## Goals

*   **Harden Vite and Python execution boundaries:** Use `shell: false` in both `web/vite.config.ts` and `scripts/ingest_playwright_results.py`, bind Vite `server.host` and `preview.host` to `127.0.0.1`, resolve `python3`/`python` with `--version` verification, cap POST body sizes, validate all `/api/*` payloads, and enforce distinct path trust classes across internal artifacts, target repositories, and MCP roots.
*   **Protect demo state and route explicitly:** Consolidate runtime demo state solely on `web/public/data/tobitests-state.json` (freezing `web/src/data/tobi-state.json` and `web/public/data/tobi-state.json`), route `POST /api/state` by explicit non-empty slug (`?project=` from client; HTTP `400` on missing/empty input), broadcast SSE `UPDATE` with `project` and `payload`, enforce HTTP `403`/`400` on `POST /api/project/delete` for all 5 protected slugs, and enforce HTTP `409` under `TOBI_NO_STATE_WRITE` for mutating audit/heal endpoints.
*   **Fix MCP stdio framing and error reporting:** Use NDJSON-only stdio per MCP `2024-11-05`, capture original `stdout` once at `serve_stdio` and redirect all tool/child `stdout` to `stderr` without an ambient env var, extract a structured return helper for `tobitests_run_audit`, propagate `isError: true` on `ok: false`, keep `tobitests_get_digest` read-only on disk, enforce the 5-slug guard inside `generate_workspace_artifacts`, validate `tobitests_blackboard_sync`, emit structured errors from `--call-tool`, and add `"-y"` to `opencode.json`.
*   **Align schemas and reuse single-owner helpers:** Standardize `HealingCandidate` and `agent-digest.json` v2.0.0 (measured `<= 8 KB` budget), align `triggerSelfHeal` counts, keep `pyproject.toml:py-modules` at 5 modules by reusing `ingest_playwright_results.py` helpers, and update `tobitests_cli.py`, `sync_specs.py`, and `playwright.config.ts` to delimiter-bounded spec matching.
*   **Fix ingestion, blackboard, and fixture accuracy:** Guard numeric `502`/`503`/`504` `ENV_DRIFT` classification against concurrent `pageerror`/`500` faults, preserve manual and `Resolved`/`Closed` bugs untouched on upsert, cap `liveRun.telemetryLogs` to newest 200 entries, warn to `stderr` on corrupt state JSON, constrain `heal_fragile_selectors` to targeted single-occurrence atomic writes, fix `update_blackboard` single-mode invariants, remove hardcoded flags from `audit:init`, and reconcile committed `web/public/data/tobitests-state.json`.
*   **Fix dashboard crashes, sync races, and idle I/O:** Fix all 4 UI crashes, separate mount telemetry from `[activeProjectId]` SSE/state effects with `AbortController`, `isMockLocked`, reconnect-preserving `EventSource`, `switchProject("tobitests")` live fetch, `runLiveAudit` failure revert, async `removeProject`, side-effect-free orchestration setters, active `projectSlug` in `TestDetailModal`, skip idle `1200ms` polling when `sseClients.size === 0`, and add explicit subprocess `jobId`, timeout, and process-tree kill in Vite.
*   **Establish automated regression coverage and doc parity:** Add Vitest + Testing Library in `web/`, pytest MCP stdio and ingestion tests, Vite middleware security/API tests, wire `npm run test:web` into root `verify`, and synchronize all 6 contract READMEs plus `AGENTS.md`.

## Non-Goals

*   Extracting a 6th shared Python module (`tobitests_common.py`) — deferred to Phase 2.
*   Adding a persistent Python proxy daemon or splitting `web/vite.config.ts` / `web/src/App.tsx`.
*   Supporting LSP `Content-Length:` framing in `tobitests_mcp.py`.
*   Runtime mirroring to `web/public/data/tobi-state.json` or `web/src/data/tobi-state.json`, or deleting `web/public/data/tobi-state.json` in Phase 1.
*   Full CSRF token middleware for the loopback-only dev server.
*   Cross-script `slugify` fallback unification beyond explicit `POST /api/state` and `POST /api/project/delete` validation.
*   Visual redesign of the 2.5D Office, reconciling `OfficeCharacters.tsx:ENGINE_THEMES` with `SUPPORTED_AGENT_ENGINES`, adding BYOA engines, editing `"VetConnect"` copy in `OfficeView.tsx` / `TestDetailModal.tsx`, `resolveCercoFiles`, remaining minor `localStorage` updater writes (`setDeletedProjects`, `setAuditScope`, `toggleCompact`), `resolveDevPort` host coupling, `JourneyCanvas.tsx` `"api-health"` highlight mismatch, legacy scripts under `workspaces/tobitests-self-audit/scripts/`, `test-matrix.json` reconciliation, or ES/EN i18n standardization.

## Resolved Decisions

1.  **Phase 1 Scope:** Blocker-only stabilization keeping `pyproject.toml:py-modules` at 5 flat modules.
2.  **MCP Stdio Framing:** NDJSON-only per MCP `2024-11-05`; drop `Content-Length:` parsing.
3.  **Web Unit Test Runner:** Add Vitest, Testing Library, `jest-dom`, and `jsdom` in `web/` (`web/vitest.config.ts`).
4.  **Canonical Runtime Demo State:** `web/public/data/tobitests-state.json` only; `web/src/data/tobi-state.json` stays frozen as static offline fallback; `web/public/data/tobi-state.json` is no longer written at runtime.
5.  **Canonical `HealingCandidate`:** `{ fragileSelector, suggestedLocator, autoHealable, strategy?, reason?, confidence? }`, with a temporary read-side alias for legacy `brokenLocator`/`canAutoHeal`.
6.  **Protected Demo Deletion:** HTTP `403 { ok: false, error }` for all 5 protected slugs; HTTP `400 { ok: false, error }` for missing/invalid `project`.
7.  **`TOBI_NO_STATE_WRITE` (`'1'` or `'true'`) Isolation:** Reject `POST /api/audit/trigger` and mutating `POST /api/agent/heal` (`apply !== false`) with HTTP `409`; keep read-only `apply: false` healing allowed; keep `POST /api/state` and `POST /api/project/delete` on Vite's in-memory overlay.

## Critical User Journeys (CUJs)

### CUJ 1: AI Client Runs Full Audit via MCP Stdio
*   **Given:** An MCP client connects to `tobitests_mcp.py` over NDJSON stdio (`2024-11-05`) and targets both a non-demo project and a protected demo slug.
*   **When:** The client invokes `tobitests_bootstrap`, `tobitests_run_audit` (spawning Playwright with `list` reporter), `tobitests_get_digest` (on a missing digest file), `tobitests_heal_selectors` (missing project and valid project), and `tobitests_blackboard_sync`.
*   **Then:** Every `stdout` frame is valid NDJSON with zero leaked Python or Playwright text; progress logs write to `stderr`; expected target test failures return `ok: true` with `hasFailures: true` while execution/missing-state failures set `isError: true`; `tobitests_bootstrap` blocks all 5 protected demo slugs; `tobitests_get_digest` writes nothing to disk; and `HealingCandidate` / `agent-digest.json` keys match across Python and TypeScript.

### CUJ 2: Developer Switches to an Empty Custom Project in the Dashboard
*   **Given:** A user registers a `custom-*` project with `runs: []`, `bugs: []`, and dynamically adds an office agent.
*   **When:** The user switches rapidly between `tobitests`, `vetconnect`, and the custom project, opens `RunDetail`, `Suites`, `BugDetail`, `Office`, and `TestDetailModal`, and triggers the MCP heal command copy action.
*   **Then:** Read fetches abort on switch and reconnect `/api/stream?project=<newId>` with no stale overwrites; switching back to `tobitests` fetches live state (falling back to static bundle only when offline); none of the four views crash; `TestDetailModal` copies the active project slug instead of `"vetconnect"`.

### CUJ 3: Dev Server Enforces Input Validation, Isolation, and Demo Protection
*   **Given:** Vite runs on `127.0.0.1:5180` (and with `TOBI_NO_STATE_WRITE=1` during E2E).
*   **When:** A client sends traversal payloads (`../`, `%2e%2e`, `\`, drive letters, symlink escapes) to file/state/delete/scope endpoints, shell metacharacters to `POST /api/audit/trigger` or `--spec`, empty or `"Tobias App"` payloads to `POST /api/state`, delete requests on protected slugs, or mutating audit/heal requests under `TOBI_NO_STATE_WRITE=1`.
*   **Then:** Containment rejects malformed/drive/backslash/UNC inputs with HTTP `400` and escape attempts with HTTP `403`; subprocesses run with `shell: false`; empty `POST /api/state` returns `400` and `"Tobias App"` writes only its own slug file; protected deletions return `403`; mutating audit/heal under `TOBI_NO_STATE_WRITE` return `409`; `deletedInMemory` `/data/*` returns `404`.

### CUJ 4: Audit Failure, Timeout, or Gateway 502/503/504 Reports Accurately
*   **Given:** A project holds a manually triaged or `Resolved` bug, and an audit encounters either a telemetry-only HTTP `502`/`503`/`504` response (without concurrent `pageerror` or `500`) or a failing/timed-out subprocess.
*   **When:** The audit runs via Vite or CLI.
*   **Then:** Isolated `502`/`503`/`504` responses classify as `ENV_DRIFT`; manual and `Resolved`/`Closed` bugs remain untouched; subprocess failure or timeout terminates the process tree, releases `auditInProgress`, updates the blackboard to `idle` with `lastAuditJob` error metadata, reverts the client's optimistic `"Running"` state on non-`ok` HTTP responses, and emits an SSE failure update instead of `standup_meeting`.

## Technical Plan (Architecture)

Phase 1 repairs blockers in place across four workstreams while keeping `pyproject.toml:py-modules` at five modules.

```text
  +--------------------+       NDJSON stdio (fd 1)      +---------------------------+
  |    MCP Client      | <----------------------------> | scripts/tobitests_mcp.py  |
  | (Antigravity/etc.) |   progress logs -> stderr      | (serve_stdio captures     |
  +--------------------+                                |  rpc_out; redirects all   |
                                                        |  tool + child stdout)     |
                                                        +-------------+-------------+
                                                                      |
                                           in-process call            |
                                           (run_audit_and_ingest)     v
  +--------------------+                                +---------------------------+
  | web/vite.config.ts | --- spawn(shell: false) -----> | scripts/tobitests_cli.py  |
  | (127.0.0.1:5180)   |     + tree-kill + timeout      | scripts/ingest_           |
  | - path trust rules |                                |   playwright_results.py   |
  | - TOBI_NO_STATE_   |                                | (single owner of digest,  |
  |   WRITE matrix     |                                |  spec match, atomic I/O)  |
  | - SSE broadcastSse |                                +-------------+-------------+
  +----+----------+----+                                              |
       |          |                                     atomic writes |
       |          |          +----------------------------------------+
       |          v          v                                        v
       |   +------------------------------------+     +--------------------------------+
       |   | web/public/data/                   |     | workspaces/<slug>/             |
       |   |   tobitests-state.json (canonical) |     |   agent-digest.json (v2.0.0)   |
       |   |   antigravity-live.json            |     +--------------------------------+
       |   +------------------------------------+
       |   +------------------------------------+     +--------------------------------+
       |   | web/src/data/tobi-state.json       |     | scripts/sync_specs.py          |
       |   |   (frozen read-only fallback)      |     | (standalone watcher; reuses    |
       |   +------------------------------------+     |  matches_project_spec)         |
       |                                              +--------------------------------+
       | HTTP / SSE (?project=<activeProjectId>)
       v
  +---------------------------------------------+
  | web/src/ (React 19 dashboard)               |
  | - useTobiState.ts: split hydration & SSE,   |
  |   AbortController, isMockLocked, live fetch |
  | - Crash fixes: RunDetailPage, SuitesPage,   |
  |   BugDetailPage, useAgentMotion             |
  | - TestDetailModal: active projectSlug       |
  +---------------------------------------------+
```

### Path Trust Classes

| Class | Examples | Validation Rule |
| :--- | :--- | :--- |
| **Repo-internal artifacts & specs** | `/evidence/*`, `/data/*`, `/api/state`, `/api/stream`, `/api/agent/digest`, `/api/project/delete`, `getMergedLivePayload`, `args.spec`, `heal_fragile_selectors` | Reject `\0`, `\`, Windows drive prefixes, UNC paths, and malformed percent-encoding (`400`). Resolve against endpoint `baseDir`; walk upward to nearest existing ancestor for `realpathSync` check; reject `..` or symlink escapes (`403` in HTTP, skip + `stderr` warning in Python). |
| **Target repository paths** | `POST /api/audit/trigger` `repoPath`, CLI `--repo` | External/sibling directories allowed (e.g., `../vetconnect`, `C:/path/to/my-app`). Reject `\0` and leading `-`, verify resolved path is an existing directory, and pass as argv element with `shell: false`. |
| **MCP caller root** | `tobitests_mcp.py` `workspaceRoot` | Explicitly caller-trusted local directory passed by the MCP client over stdio. Not restricted inside TobiTests' repo directory. |

### Vite Endpoint Contract Matrix

All POST endpoints parse JSON through `readJsonBody(req, maxBytes)` (`5 MB` for `/api/state`, `64 KB` for all other POSTs; returns HTTP `413` on overflow) and emit JSON via `sendJson(res, status, body)`. `TOBI_NO_STATE_WRITE` is active when set to `'1'` or `'true'`.

| Endpoint | `baseDir` / Trust Class | `TOBI_NO_STATE_WRITE` | Errors & Key Behavior |
| :--- | :--- | :--- | :--- |
| `GET /evidence/*` | `web/public/evidence` (internal) | `read-only` via isolation helpers | `400` malformed/backslash/drive, `403` escape, `404` missing |
| `GET /data/*` | `web/public/data` (internal) | `read-only` via overlay/isolation helpers | `400`/`403` traversal, `404` when `deletedInMemory` (no SPA fallback) |
| `GET /api/state` | `web/public/data` (internal) | `read-only` via overlay/isolation helpers | Maps `tobi`/`tobitests` -> `tobitests-state.json` (static fallback if absent) |
| `POST /api/state` | `web/public/data` (internal) | `in-memory overlay` | `400` missing/empty/punctuation-only slug or non-object JSON; `413` oversized; writes only `tobitests-state.json` for `tobi`/`tobitests`; SSE `UPDATE` includes `project` and `payload` |
| `GET /api/stream` | `web/public/data` (internal) | `read-only` | Validates slug; `400`/`403` invalid/escape; skips `1200ms` telemetry work when `sseClients.size === 0` |
| `GET /api/agent/digest` | `workspaces` + `web/public/data` (internal) | `read-only` | Computes v2.0.0 fallback aligned with Python when digest file is absent; `404` if state missing |
| `POST /api/project/delete` | `web/public/data` + `workspaces` (internal) | `in-memory overlay` | `400` missing/invalid raw `project`; `403` normalized slug in 5 protected demo slugs |
| `POST /api/audit/trigger` | `repoPath` (external dir); `project` slug (internal) | `409 reject` (no spawn) | `400` invalid `auditScope`/`url`/`repoPath`/`project`; `202` if `auditInProgress`; `200 { ok: true, status: 'started', jobId, project }`; tree-kill on timeout |
| `POST /api/agent/heal` | `project` slug (internal) | `409 reject` if `apply !== false`; `apply: false` allowed | Uses resolved Python executable; `500` with bounded `stderr` on non-zero exit |
| `POST /api/antigravity/scope` | `project` slug (internal) | `in-memory overlay` | `400` invalid `auditScope` enum or invalid `project` |
| `POST /api/antigravity/orchestration` | Blackboard JSON (internal) | `in-memory overlay` | `400` invalid `mode`, `primaryAgent`, or `secondaryAgent` enums |

### Canonical Schemas

**`HealingCandidate`:**

| Field | Type | Required | Notes |
| :--- | :--- | :--- | :--- |
| `fragileSelector` | `string` | Yes | Legacy read alias: `brokenLocator` (emits stderr deprecation warning; removed in Phase 2 after 1 release + fixture migration) |
| `suggestedLocator` | `string` | Yes | Semantic replacement locator |
| `autoHealable` | `boolean` | Yes | Legacy read alias: `canAutoHeal` via key-presence check (`"autoHealable" in candidate`) |
| `strategy` | `string` | Optional | Locator strategy emitted by Python (`role`, `label`, `testid`, etc.) |
| `reason` | `string` | Optional | Human-readable rationale |
| `confidence` | `number` | Optional | Optional heuristic score |

**`agent-digest.json` (`schemaVersion: "2.0.0"`):** Required top-level fields: `schemaVersion`, `generatedAt`, `project`, `url`, `auditScope`, `activeRun`, `summary` (`passRate`, `totalTests`, `passed`, `failed`, `skipped`, `openBugs`), `failureBreakdown` (`PRODUCT_BUG`, `SELECTOR_FRAGILITY`, `ENV_DRIFT`), `actionableBugs` (max 10 items with required `id`, `title` ≤ 100 chars, `severity`, `priority`, `failureCategory`, `file`, `line`, `hypothesis` ≤ 180 chars, `fix` ≤ 180 chars, and optional `healingCandidate` omitted only when absent), and `untestedRoutes` (max 15 items, each ≤ 80 chars). Target worst-case size is `<= 8 KB` JSON (replaces the inaccurate `< 450-token` docstring claim).

### Workstream 1: Vite Bridge Security, Isolation & Subprocess Lifecycle
*   Expose reusable validation (`resolveContained`), body reading (`readJsonBody`), JSON response (`sendJson`), and SSE broadcasting (`broadcastSse`) helpers, and allow optional `rootDir` injection on `tobiTestsBridgePlugin` for isolated unit tests.
*   Default both `server.host` and `preview.host` to `'127.0.0.1'` (overridable via `FIGMA_DEV_SERVER_HOST`).
*   Resolve Python once via `TOBI_PYTHON`, then probing `python3` and `python` with `--version` expecting exit `0` (skips Windows Microsoft Store stubs).
*   Enforce `TOBI_NO_STATE_WRITE` (`'1'` or `'true'`) per the Endpoint Contract Matrix above, and drop the dead `existsWithIsolation` requirement inside the `409`-gated `POST /api/audit/trigger` handler.
*   Acquire `auditInProgress` only after `409`, body parsing, and `400` validation pass (with request `error`/`aborted` cleanup), preserving the existing HTTP `202` busy response.
*   Kill the entire subprocess tree on timeout (`TOBI_AUDIT_TIMEOUT_MS`, default `300000`), cap `stderr`/`stderrTail` at `4096` chars, persist `lastAuditJob` in `antigravity-live.json`, include `jobId` in both success and failure SSE `ANTIGRAVITY_LIVE` events, and reset the blackboard to `idle` on failure or timeout instead of emitting `standup_meeting`.
*   Skip the `1200ms` polling body whenever `sseClients.size === 0` (without adding a 30-second cache on `detectEnvironmentAgents()`).

### Workstream 2: MCP Stdio & Python Pipeline
*   Keep `pyproject.toml:py-modules` at 5 modules by designating `ingest_playwright_results.py` as the single owner of `build_agent_digest`, `matches_project_spec`, and retry-backed `atomic_write_text`.
*   Standardize `tobitests_mcp.py:serve_stdio` on NDJSON-only framing (`-32700` on invalid JSON). Capture original `stdout` once at `serve_stdio` and redirect `sys.stdout` to `sys.stderr` around all `dispatch_tool` calls (no `TOBI_MCP_STDIO` ambient env var).
*   Extract `run_audit_and_ingest` returning structured exit/failure/healing metadata while preserving `main(argv) -> int`. Map expected target-app test failures (`exitCode == 0`, `hasFailures: true`) to `ok: true` and execution/ingestion failures (`exitCode in {2, 3, 4}`) to `ok: false` / `isError: true`.
*   Run Playwright with `shell=False` and `shutil.which("npx")` on Windows as well as POSIX, and enforce `specs/` containment on `args.spec`.
*   Enforce the 5-slug protected-demo guard inside `generate_workspace_artifacts(..., allow_wipe_demo=False)` by raising `PermissionError` unconditionally (CLI preserves exit `0` skip without `--force` and exit `2` with `--force` without `--wipe-demo`; MCP returns `isError: true`).
*   Keep `tobitests_get_digest` read-only on disk, validate `tobitests_blackboard_sync` enums and non-boolean `step` (`1..8`), and standardize `--call-tool` stderr JSON error payloads and exit codes (`2` for input/arg errors, `1` when tool returns `ok: false`).
*   Fix `classify_failure` numeric `502`/`503`/`504` matching (only when no concurrent `page_errors` or `-> 500` exists), leave manual and `Resolved`/`Closed` bugs untouched on upsert, cap `telemetryLogs` to the newest 200 entries, check `"API_NODE"` sentinel before containment in `validate_evidence_paths` (clearing out-of-root/missing paths to `""`), warn to `stderr` on corrupt state JSON, scope `heal_fragile_selectors` to single-occurrence targeted `locator(...)` replacements with `fragileSelector` output and retry-backed atomic writes, and fix `update_blackboard` single-mode state (`secondaryAgent: None`, `handoffReady: False`, no-op/guard on solo `swap_agents`).
*   Align `tobitests_cli.py`, `sync_specs.py`, and `playwright.config.ts` to delimiter-bounded spec matching (preserving the `tobi` -> `tobitests-` alias).

### Workstream 3: Single Runtime Demo State
*   Route `POST /api/state` solely by explicit non-empty slug (`?project=` or `project.id`/`project.name`, validated before slugification), writing only `web/public/data/tobitests-state.json` for `tobi`/`tobitests`, and emit SSE `UPDATE` with `{ type: 'UPDATE', project: targetSlug, payload: parsed }`.
*   Remove runtime mirror writes to `web/src/data/tobi-state.json` from all Python scripts and Vite. Leave `web/src/data/tobi-state.json` frozen as static offline fallback and `web/public/data/tobi-state.json` frozen (no longer written; removal deferred to Phase 2).
*   Reconcile committed `web/public/data/tobitests-state.json` so `specs[1]`, `suites[1]`, `liveRun.status`, `liveRun.currentStep`, and `liveRun.steps[6..7]` agree with `metrics` and `BUG-01: Resolved`.

### Workstream 4: Dashboard Sync, Crash Fixes & Test Harness
*   In `useTobiState.ts`: centralize `isMockLocked(projectId)` (also gating `setAntigravityLive`), split mount telemetry from `[activeProjectId]` state/SSE effects, apply `AbortController` to read/hydration fetches (including `switchProject`), keep `EventSource` open across `es.onerror` with a single guarded `2500ms` fallback poller cleared on `es.onopen`, pass `?project=` on `POST /api/state`, fetch live state on `switchProject("tobitests")`, revert optimistic `"Running"` on non-`ok` `runLiveAudit` responses, make `removeProject` `async` awaiting `/api/project/delete` (blocking 5 protected slugs offline), move `saveOrchestration` out of functional updaters, and align `triggerSelfHeal` with `healedCount` / applied `candidates`.
*   Fix the four UI crashes (`RunDetailPage` via keyed inner component + empty guards, `BugDetailPage`, `SuitesPage`, `useAgentMotion`), update `TestDetailModal.tsx` with active `projectSlug` fallback, safe `JSON.stringify` quoting, clipboard fallback, and timeout cleanup.
*   Add Vitest + Testing Library setup (`web/vitest.config.ts`) using explicit `vitest` imports so `web/tsconfig.json` stays unchanged. Wire `npm run test:web` into root `package.json:verify`.

## Alternatives Considered

### Alternative A: Extract Shared Python Module (`tobitests_common.py`) in Phase 1
*   **Pros:** Eliminates duplicate `atomic_write_json`, `locked_update`, `slugify`, and `validate_bug_report` immediately.
*   **Cons:** Changes `pyproject.toml:py-modules`, `tests/test_packaging_and_entrypoints.py`, `tests/conftest.py:isolated_scripts`, and `AGENTS.md`, mixing packaging refactors with blocker fixes.
*   **Reason for Rejection:** Deferred to Phase 2; reusing `ingest_playwright_results.py` helpers keeps Phase 1 confined to the existing 5 modules.

### Alternative B: Dual NDJSON + `Content-Length:` Framing in `tobitests_mcp.py`
*   **Pros:** Retains compatibility with LSP-style `Content-Length:` senders.
*   **Cons:** Requires binary buffer framing, malformed-header error handling, and extra tests for a transport mode excluded from MCP stdio `2024-11-05`.
*   **Reason for Rejection:** MCP stdio `2024-11-05` mandates newline-delimited JSON only; dropping `Content-Length:` removes UTF-8 byte-length desync bugs and dead transport code.

### Alternative C: Playwright-Only Web Testing (No Vitest)
*   **Pros:** Avoids adding devDependencies to `web/package.json`.
*   **Cons:** Playwright runs under `TOBI_NO_STATE_WRITE=1` against a full dev server, making it slow and imprecise for isolating hook races, StrictMode updater side effects, empty-state crashes, and Vite bridge unit cases.
*   **Reason for Rejection:** Vitest and Testing Library provide fast, deterministic unit and middleware tests alongside existing Playwright E2E specs.

### Alternative D: Runtime Mirroring to `tobi-state.json` and `web/src/data/tobi-state.json`
*   **Pros:** Keeps legacy readers of `tobi-state.json` and the bundled fallback updated automatically.
*   **Cons:** Writing under `web/src/` triggers Vite HMR churn during development, and maintaining 2-file Python writes vs. 3-file Vite writes causes drift on partial writes.
*   **Reason for Rejection:** Consolidating runtime state on `web/public/data/tobitests-state.json` eliminates multi-file sync hazards while preserving the frozen static fallback.

### Alternative E: Persistent Python Daemon Proxying Vite Reads & Polling
*   **Pros:** Removes all TypeScript/Python duplication (`slugify`, digest builder, agent detection, locking).
*   **Cons:** Adds daemon lifecycle management, crash recovery, and IPC overhead beyond a stabilization pass (without a daemon, spawning Python per poll adds cold-start latency).
*   **Reason for Rejection:** Out of scope for Phase 1; Vite remains a direct middleware proxy for static/SSE reads.

### Alternative F: Python `HealingCandidate` Keys (`brokenLocator`/`canAutoHeal`) as Canonical
*   **Pros:** Leaves `tests/test_testsprite_backend.py` and Python dict keys unchanged.
*   **Cons:** Requires changing the existing TypeScript `HealingCandidate` interface and UI consumers expecting `fragileSelector`/`autoHealable`.
*   **Reason for Rejection:** Standardizing on TypeScript's keys keeps UI contracts intact while Python supports the legacy keys as a temporary read-side alias.

### Alternative G: HTTP `200 { ok: true, skipped: true }` on Protected Demo Deletion
*   **Pros:** Avoids `4xx` responses for callers that only check `res.ok`.
*   **Cons:** Misleads callers ignoring `skipped` into treating demo files as deleted. Note: [`README.md:266`](../../README.md) currently states Vite refuses `tobitests` or `tobi` (2 slugs); Phase 1 expands Vite protection to all 5 demo slugs.
*   **Reason for Rejection:** Returning HTTP `403 { ok: false, error }` for all 5 protected slugs (and `400` on invalid input) makes refusal explicit.

### Alternative H: Propagate `TOBI_NO_STATE_WRITE` into Python Instead of HTTP `409`
*   **Pros:** Lets mutating HTTP endpoints run end-to-end under `TOBI_NO_STATE_WRITE`.
*   **Cons:** Requires dry-run guards at every write site across `tobitests_cli.py`, `ingest_playwright_results.py`, and `tobitests_mcp.py`, where any future unguarded write breaks isolation.
*   **Reason for Rejection:** Rejecting mutating `POST /api/audit/trigger` and `POST /api/agent/heal` (`apply !== false`) with HTTP `409` enforces isolation with a minimal change surface.

## Non-Functional Requirements

*   **Security:** Dev and preview servers default to `127.0.0.1` (`FIGMA_DEV_SERVER_HOST` override required for LAN binding). `shell: false` prevents shell metacharacter interpretation in both Vite and `ingest_playwright_results.py`. Path containment blocks traversal and symlink escapes across internal paths. All 5 demo slugs are protected against deletion (`403`) and unflagged overwrite (`generate_workspace_artifacts`). POST bodies are bounded (`5 MB` `/api/state`, `64 KB` others).
*   **Performance & Payload Size:** Skipping the `1200ms` polling body when `sseClients.size === 0` avoids disk polling when no dashboard tab is connected. Capping `liveRun.telemetryLogs` at 200 entries bounds browser `localStorage` growth. Bounding `actionableBugs` (10) and `untestedRoutes` (15 × 80 chars) keeps worst-case `agent-digest.json` payloads at `<= 8 KB`.
*   **Rollout & Rollback:** `pyproject.toml:py-modules` remains at 5 flat modules. Legacy `HealingCandidate` read aliases let existing persisted state files and `workspaces/*/agent-digest.json` files continue functioning during upgrade. Rolling back requires reverting the scoped Phase 1 commits.

## Risks & Mitigations

| Risk | Impact | Mitigation / Acceptance Criteria |
| :--- | :--- | :--- |
| **Multi-writer race on JSON files** | Vite does not acquire Python `.lock` files, and Python `locked_update` proceeds after retry exhaustion; concurrent writes can lose an update. | Acceptable last-writer-wins residual risk for single-user local dev in Phase 1; revisit file-lock coordination in Phase 2 (`tobitests_common.py`). |
| **Localhost CSRF / DNS rebinding** | Another local browser tab could issue cross-origin `POST` requests to `127.0.0.1:5180`. | Accepted dev-only risk in Phase 1 (documented in `Non-Goals`). Mitigation: bind to `127.0.0.1` by default and restrict inputs via `shell: false` and path containment. |
| **Orphaned browser processes if `taskkill` fails** | Rare permission/race failure during Windows tree-kill leaves Chromium running briefly. | Call `taskkill /PID <pid> /T /F` on Windows (`process.kill(-pid)` on POSIX) before releasing `auditInProgress`; log failure to `stderr` and blackboard `lastAuditJob`. |
| **Frozen `web/src/data/tobi-state.json` staleness** | Offline fallback shows snapshot data from when it was frozen. | Acceptable fallback-only behavior; online `switchProject("tobitests")` always fetches `/api/state?project=tobitests`. |
| **`agent-digest.json` size vs. `< 450-token` expectation** | Worst-case 10-bug digests reach ~6–8 KB (~1,500–2,000 tokens). | Update docstring in `scripts/tobitests_mcp.py` to `<= 8 KB` worst-case JSON; defer stricter token-budget pagination to Phase 2. |
| **Legacy `HealingCandidate` alias lifetime** | Old state files carry `brokenLocator`/`canAutoHeal` until re-ingested. | Emit stderr deprecation warning when legacy keys are read; remove aliases in Phase 2 after one release and migrated fixtures. |
| **Dropping `Content-Length:` in MCP stdio** | Any hypothetical non-standard LSP-framed client fails to parse. | Standard MCP `2024-11-05` stdio clients use NDJSON exclusively; return `-32700` parse error on non-JSON lines. |
| **Stale browser `localStorage` on upgrade** | Cached `tobitests_state_*` entries may hold old schema shapes. | `useTobiState.ts` hydrates from `/api/state?project=` on mount/switch and tolerates missing optional `AgentDigestPayload` fields. |

## Future Improvements

*   **Shared Python helper module (`tobitests_common.py`):** Consolidate `atomic_write_json`, `locked_update`, `slugify`, `validate_bug_report`, and cross-language `.lock` coordination in Phase 2. Update `pyproject.toml`, `tests/conftest.py`, and `AGENTS.md`, and add an installed-wheel smoke test outside repo `cwd`.
*   **Modularize `web/vite.config.ts` and `web/src/App.tsx`:** Split `tobiTestsBridgePlugin` and decompose page components after Phase 1 tests cover the seams.
*   **Cleanup deferred UI/state items:** Update `resolveCercoFiles` (`web/src/hooks/useTobiState.ts:1640`), move remaining `localStorage.setItem` calls out of `setDeletedProjects`/`setAuditScope`/`toggleCompact` updaters, align `resolveDevPort` with `FIGMA_DEV_SERVER_HOST`, delete frozen `web/public/data/tobi-state.json`, and start/stop the `1200ms` timer strictly on `sseClients.size` `0 <-> 1` transitions.
*   **Visual/copy cleanup, legacy scripts, and i18n:** Reconcile `JourneyCanvas.tsx` `"api-health"` highlights, align `OfficeCharacters.tsx:ENGINE_THEMES` with `SUPPORTED_AGENT_ENGINES`, remove `"VetConnect"` simulation copy, archive/update `workspaces/tobitests-self-audit/scripts/`, reconcile `workspaces/tobitests/test-matrix.json` vs `workspaces/tobitests-self-audit/test-matrix.json`, and standardize ES/EN copy.

---

## Detailed Implementation Plan

Execute sequentially across four slices: (1) Python contract alignment and MCP stdio isolation, (2) Vite bridge hardening, `playwright.config.ts`, and single runtime state file, (3) React state/crash fixes and Vitest setup, (4) tests, demo fixture reconciliation, config alignment, and documentation contracts. No 6th Python module is added under `scripts/`.

### Target Files to Create/Modify

#### 1. `scripts/ingest_playwright_results.py` (Modify)
*   **Type / Scope:** Core ingestion, triage, selector healing, and single-owner Python helpers.
*   **Proposed Changes:**
    *   Export retry-backed `atomic_write_text(path, content)` reusing the `PermissionError` retry pattern (`retries=6, delay=0.05`) from `atomic_write_json` (`scripts/ingest_playwright_results.py:134-153`).
    *   Export `matches_project_spec(filename, slug)` enforcing delimiter-bounded matching (`{slug}.spec.ts`, `{slug}-*.spec.ts`, `custom-{slug}.spec.ts`, `custom-{slug}-*.spec.ts`) and preserving the `tobi` -> `tobitests-` alias.
    *   Update `_suggest_semantic_locator` and `classify_failure` to emit `{ fragileSelector, suggestedLocator, autoHealable, strategy }`.
    *   Update `heal_fragile_selectors` (`scripts/ingest_playwright_results.py:2193-2260`): read `fragileSelector` (fallback `brokenLocator`) and `autoHealable` (fallback `canAutoHeal`) using key-presence checks (`"fragileSelector" in candidate`, `"autoHealable" in candidate`) so explicit `False` is never overridden; print a deprecation warning to `stderr` when legacy keys are used; resolve `spec_path` from `root_cause_file` (falling back to `section` / `specs/`) and skip with a `stderr` warning if `spec_path` escapes `repo_root` (via nearest-existing-ancestor `resolve()`); drop the bare `broken` fallback match (`scripts/ingest_playwright_results.py:2243`); replace only the first occurrence (`content.replace(old_str, new_str, 1)`); write via `atomic_write_text`; emit `"fragileSelector"` (not `"brokenLocator"`) in returned `entry` dicts.
    *   Extract pure `build_agent_digest(project_slug, state)` keeping required fields (`url`, `activeRun`, `file`, `hypothesis`, `fix`), omitting `healingCandidate` only when absent, capping `actionableBugs` at 10 (`title` 100, `hypothesis` 180, `fix` 180) and `untestedRoutes` at 15 (each entry truncated to 80 chars). Have `generate_agent_digest` call it and write `workspaces/<project_slug>/agent-digest.json`.
    *   In `classify_failure`, add numeric gateway matching `re.search(r"->\s*(?:502|503|504)\b", combined_text)` for `ENV_DRIFT` only when `not page_errors` and no non-gateway `-> 500` appears.
    *   In `ingest_report_into_state` (`scripts/ingest_playwright_results.py:2146-2166`): replace `existing_bugs[found_idx]` on upsert only when `autoGenerated is True` and `status not in ("Resolved", "Closed")`; otherwise leave `existing_bugs[found_idx]` untouched (do not merge or append a duplicate). Cap `liveRun.telemetryLogs` to `telemetryLogs[-200:]` (newest 200 entries). Log a warning to `stderr` before falling back to `clean_state` on corrupt state JSON. Remove runtime mirror write to `web/src/data/tobi-state.json` (`scripts/ingest_playwright_results.py:2183-2186`).
    *   In `validate_evidence_paths` (`scripts/ingest_playwright_results.py:1814-1872`), check the `"API_NODE"` sentinel first; for all other asset paths, enforce containment inside `public_dir` and clear out-of-root or missing asset fields to `""`.
    *   In Playwright execution (`scripts/ingest_playwright_results.py:2505-2509`): resolve `npx` via `shutil.which("npx")`, validate `args.spec` is contained within `specs/` with a `.spec.ts` suffix, and run `subprocess.run(cmd, cwd=str(repo_root), env=env, shell=False)` on both Windows and POSIX.
    *   Extract `run_audit_and_ingest(argv: Optional[List[str]] = None, *, redirect_child_stdout_to_stderr: bool = False) -> Dict[str, Any]` returning `{ exitCode, playwrightExitCode, hasFailures, healingWarnings, stateFile, liveFile, screenshots, videos }`. When `redirect_child_stdout_to_stderr=True`, pass child `stdout`/`stderr` to `sys.stderr` if it exposes a valid `fileno()`, else `sys.__stderr__` (or `subprocess.DEVNULL`). Keep `main(argv) -> int` delegating to `run_audit_and_ingest` and returning `result["exitCode"]`.

#### 2. `scripts/tobitests_cli.py` (Modify)
*   **Type / Scope:** Workspace bootstrapper and blackboard CLI.
*   **Proposed Changes:**
    *   Define `PROTECTED_DEMO_SLUGS` (5 slugs) and move enforcement into `generate_workspace_artifacts(..., allow_wipe_demo=False)` raising `PermissionError` unconditionally when `slug in PROTECTED_DEMO_SLUGS and not allow_wipe_demo`. In `tobitests_cli.py:main` (`scripts/tobitests_cli.py:1601-1646`), check protected slugs before calling when `not args.force` (preserving exit `0` skip) and catch `PermissionError` as exit `2` when `args.force and not args.wipe_demo`.
    *   Import `generate_agent_digest` and `matches_project_spec` from `ingest_playwright_results` using a helper that supports both flat module imports and `tests/conftest.py:isolated_scripts` (`*_iso_*` loading).
    *   Replace inline `agent-digest.json` creation (`scripts/tobitests_cli.py:1268-1315`) with `generate_agent_digest`.
    *   Replace undelimited `startswith` spec discovery (`scripts/tobitests_cli.py:1097`) with `matches_project_spec`.
    *   Remove runtime mirror write to `web/src/data/tobi-state.json` (`scripts/tobitests_cli.py:1262-1265`).
    *   In `update_blackboard` (`scripts/tobitests_cli.py:1401-1451`), compute effective `mode = mode if mode is not None else existing.get("orchestrationConfig", {}).get("mode", "dual")`; when effective `mode == "single"`, set `handoffReady = False`, set `secondaryAgent = None`, and no-op `swap_agents=True` (avoiding `AttributeError` at `scripts/tobitests_cli.py:1420`). When `mode == "dual"` and `swap_agents=True` without `--orchestrator`, swap `activeOrchestrator` between `primaryAgent` and `secondaryAgent`.

#### 3. `scripts/tobitests_mcp.py` (Modify)
*   **Type / Scope:** Native MCP stdio server and CLI tool runner.
*   **Proposed Changes:**
    *   Update module docstring (`scripts/tobitests_mcp.py:6`) from `< 450 tokens` to `<= 8 KB` worst-case JSON.
    *   Simplify `serve_stdio` (`scripts/tobitests_mcp.py:342-357`) to NDJSON-only per MCP `2024-11-05` (remove `Content-Length:` parsing; emit `-32700` on invalid JSON). Capture `rpc_out = sys.stdout` once at entry and write JSON-RPC responses only to `rpc_out`, redirecting `sys.stdout` to `sys.stderr` around all `dispatch_tool` calls.
    *   In `dispatch_tool` (`tobitests_run_audit`, `scripts/tobitests_mcp.py:191-211`), call `ing.run_audit_and_ingest(argv, redirect_child_stdout_to_stderr=True)`. Return `ok: True` for `exitCode == 0` (including when `hasFailures: True`) and `ok: False` for `exitCode in {2, 3, 4}`, always including `playwrightExitCode`, `hasFailures`, and `healingWarnings`.
    *   In `tobitests_heal_selectors` (`scripts/tobitests_mcp.py:239-244`), include `healedCount = sum(1 for c in candidates if c.get("applied"))` in the returned dict.
    *   In `handle_request` (`scripts/tobitests_mcp.py:310`), set `isError: True` whenever `isinstance(res, dict) and res.get("ok") is False`.
    *   In `tobitests_get_digest` (`scripts/tobitests_mcp.py:222`), call `ing.build_agent_digest(project_slug, state)` in memory when `agent-digest.json` is absent instead of writing to disk.
    *   Document caller-trusted `workspaceRoot` assumption (`scripts/tobitests_mcp.py:144-150`).
    *   In `tobitests_blackboard_sync` (`scripts/tobitests_mcp.py:246-263`), validate enum values against `TOOLS_CATALOG` and enforce `not isinstance(step, bool) and isinstance(step, int) and 1 <= step <= 8`, raising `ValueError` (mapped to `isError: True` by `handle_request`).
    *   In `main(--call-tool)` (`scripts/tobitests_mcp.py:396-400`), reject non-object `--args` JSON, catch `json.JSONDecodeError`/`ValueError`/`KeyError`, print `{"ok": false, "tool": name, "error": str(exc)}` to `stderr`, and exit `2`; exit `1` when the tool returns `ok is False`.

#### 4. `scripts/sync_specs.py` (Modify)
*   **Type / Scope:** Spec-to-state watcher.
*   **Proposed Changes:**
    *   Replace prefix matching in `sync_once` (`scripts/sync_specs.py:94-100`) by calling `matches_project_spec` from `ingest_playwright_results` (preserving the `tobi` -> `tobitests-` alias).
    *   Remove runtime mirror write to `web/src/data/tobi-state.json` (`scripts/sync_specs.py:123-126`).

#### 5. `web/vite.config.ts` (Modify)
*   **Type / Scope:** Vite configuration and embedded `tobiTestsBridgePlugin` middleware.
*   **Proposed Changes:**
    *   Export `resolveContained(baseDir, rawRel)`, `sendJson(res, status, body)`, `readJsonBody(req, maxBytes)`, and `tobiTestsBridgePlugin(options?: { rootDir?: string })`.
    *   `resolveContained`: single `decodeURIComponent`, reject `\0`, `\`, `^[a-zA-Z]:`, UNC paths, and malformed URI encoding with HTTP `400`; verify `path.relative` containment (case-insensitive on Windows) and walk upward to the nearest existing ancestor for `realpathSync` verification, rejecting escapes with HTTP `403`.
    *   `readJsonBody`: enforce `5 MB` cap for `POST /api/state` and `64 KB` for all other POST handlers, returning HTTP `413` on overflow.
    *   Add shared `broadcastSse(event)` helper and `isNoStateWrite()` checking `TOBI_NO_STATE_WRITE` for `'1'` or `'true'`.
    *   Default both `server.host` (`web/vite.config.ts:1181`) and `preview.host` (`web/vite.config.ts:1196`) to `'127.0.0.1'` (overridable via `FIGMA_DEV_SERVER_HOST`).
    *   Resolve Python once via `TOBI_PYTHON`, then probing `python3` and `python` with `--version` expecting exit `0`; reuse this executable in both `POST /api/audit/trigger` and `POST /api/agent/heal` (`web/vite.config.ts:1079`).
    *   Route `GET /evidence/*` and `GET /data/*` (`web/vite.config.ts:411-453`) through `resolveContained`, `existsWithIsolation`, and `readFileWithIsolation`; return HTTP `404` JSON (not `next()`) when a `/data/*` entry is in `deletedInMemory`.
    *   Validate `POST /api/antigravity/scope` (`web/vite.config.ts:463-491`: `auditScope` enum, `project` slug + containment) and `POST /api/antigravity/orchestration` (`web/vite.config.ts:493-526`: `mode`, `primaryAgent`, `secondaryAgent` enums); contain `getMergedLivePayload()` (`web/vite.config.ts:344`), `GET /api/stream` (`web/vite.config.ts:822-828`), and `GET /api/agent/digest` (`web/vite.config.ts:1007-1015`).
    *   In `POST /api/audit/trigger` (`web/vite.config.ts:528-742`): return HTTP `409 { ok: false, error }` under `TOBI_NO_STATE_WRITE` before acquiring `auditInProgress`; parse body via `readJsonBody`; validate `auditScope`, slugified `project`, `http:`/`https:` URL scheme, and `repoPath` (existing directory, no `\0`, no leading `-`; external directories allowed); only then acquire `auditInProgress` (keeping HTTP `202` when already busy and cleaning up on `error`/`aborted`); spawn with `shell: false`; return `200 { ok: true, status: 'started', jobId, project }`; enforce `TOBI_AUDIT_TIMEOUT_MS` (default `300000`) with Windows `taskkill /PID <pid> /T /F` or POSIX `detached: true` + `process.kill(-pid)`; cap `stderrTail` at `4096` chars; persist `lastAuditJob` in `antigravity-live.json`; emit `jobId` in both success and failure SSE `ANTIGRAVITY_LIVE` events; transition blackboard to `idle` on failure/timeout (do not emit `standup_meeting`).
    *   In `POST /api/project/delete` (`web/vite.config.ts:752-768`): validate raw `project` string first (HTTP `400`), then normalize slug and return HTTP `403 { ok: false, error }` for all 5 protected demo slugs.
    *   In `POST /api/agent/heal` (`web/vite.config.ts:1067-1105`): return HTTP `409 { ok: false, error }` when `TOBI_NO_STATE_WRITE` is active and `apply !== false`; allow `apply: false`; return HTTP `500` with `stderr` capped at `4096` chars on any non-zero exit.
    *   In `POST /api/state` (`web/vite.config.ts:935-969`): reject non-object JSON or missing/empty/punctuation-only raw `?project=` and `project.id`/`project.name` with HTTP `400` before calling `slugifyProject`; write only `web/public/data/tobitests-state.json` for `tobi`/`tobitests`; broadcast `{ type: 'UPDATE', project: targetSlug, payload: parsed }`.
    *   In `GET /api/state` and `GET /api/stream`: resolve `tobi`/`tobitests` to `web/public/data/tobitests-state.json` (read-only fallback to `web/src/data/tobi-state.json` only when absent).
    *   In `GET /api/agent/digest` (`web/vite.config.ts:1021-1059`): align fallback payload with v2.0.0 schema (`failureBreakdown`, `actionableBugs[].{fix, healingCandidate}`, 80-char `untestedRoutes` truncation, legacy `HealingCandidate` key normalization).
    *   Return immediately from the `1200ms` telemetry interval (`web/vite.config.ts:394-405`) when `sseClients.size === 0` (no 30-second cache on `detectEnvironmentAgents()`).

#### 6. `web/package.json` (Modify)
*   **Type / Scope:** Frontend package manifest.
*   **Proposed Changes:**
    *   Add Vite 8 compatible devDependencies: `vitest` (`^5.0.0`), `@testing-library/react` (`^16.3.0`), `@testing-library/jest-dom` (`^6.6.0`), and `jsdom` (`^26.0.0`).
    *   Add `"test": "vitest run"` to `scripts`.

#### 7. `web/vitest.config.ts` (Create)
*   **Type / Scope:** Frontend unit/component test configuration.
*   **Proposed Changes:**
    *   Configure `environment: 'jsdom'`, `setupFiles: ['./src/test/setup.ts']`, `'@'` alias to `./src`, `include: ['src/**/*.test.{ts,tsx}']`, and keep `globals: false` (tests import explicitly from `'vitest'`, leaving `web/tsconfig.json` unchanged).

#### 8. `web/src/hooks/useTobiState.ts` (Modify)
*   **Type / Scope:** Dashboard state, SSE/polling, and project-management hook.
*   **Proposed Changes:**
    *   Align `HealingCandidate` (add `strategy?: string`) and `AgentDigestPayload` (`web/src/hooks/useTobiState.ts:236-278`: add `failureBreakdown` and required `actionableBugs[].fix`, remove top-level `healingCandidates[]`).
    *   Centralize `isMockLocked(projectId)` checking `localStorage.getItem('__lockMock') === 'true'` and cached `__mockedByTest`/`__lockMock`; apply it across mount hydration, `fetchLiveTelemetry` (including `setAntigravityLive` at `web/src/hooks/useTobiState.ts:1421`), `switchProject`, SSE `onmessage`, and fallback polling.
    *   Separate mount telemetry hydration from `[activeProjectId]` state-hydration and `EventSource` subscription. Attach `AbortController` and `activeProjectRef` guards to read/hydration fetches only (including `switchProject` at `web/src/hooks/useTobiState.ts:1209-1227`), not mutation POSTs. Replace parallel `candidates.forEach(fetch)` with sequential fallback.
    *   Remove `es.close()` inside `es.onerror` (`web/src/hooks/useTobiState.ts:1569-1588`), track one shared `2500ms` fallback poller via ref (preventing duplicates), and clear it on `es.onopen`.
    *   Update `switchProject("tobitests")` (`web/src/hooks/useTobiState.ts:1232`) to fetch `/api/state?project=tobitests`, using bundled `tobiData` only when offline or non-`ok`.
    *   Update `updateState` (`web/src/hooks/useTobiState.ts:1596-1604`) to send `POST /api/state?project=${encodeURIComponent(activeProjectId)}`.
    *   Move `saveOrchestration(...)` out of functional state updaters in `setPrimaryAgent`, `setSecondaryAgent`, `swapAgentRoles`, and `toggleSecondaryAgent`.
    *   Update `removeProject` (`web/src/hooks/useTobiState.ts:1350-1381`) to be `async`, block the 5 protected slugs offline, await `POST /api/project/delete`, leave local state and `localStorage` intact on non-`ok` (`403`/`400`/network error), and return `{ ok, error? }`.
    *   Update `runLiveAudit` (`web/src/hooks/useTobiState.ts:1788-1798`) to inspect `res.ok` and revert optimistic `liveRun.status: "Running"` on `4xx`/`5xx`/network failure.
    *   Update `triggerSelfHeal` (`web/src/hooks/useTobiState.ts:1838`) to read `inner.healedCount`, falling back to `Array.isArray(inner.candidates) ? inner.candidates.filter((c) => c?.applied).length : 0`.

#### 9. `web/src/App.tsx` (Modify)
*   **Type / Scope:** React views and routing shell.
*   **Proposed Changes:**
    *   Export `RunDetailPage` (`web/src/App.tsx:1028`), `BugDetailPage` (`web/src/App.tsx:1431`), and `SuitesPage` (`web/src/App.tsx:1733`) for direct Vitest import.
    *   Refactor `RunDetailPage` into a thin guard (`if (!run) return <EmptyState />`) rendering `<RunDetailContent key={`${run.id}:${activeScope}`} run={run} ... />`, handling `selected === undefined` when `tests` is empty (guard `web/src/App.tsx:1075`, keep empty/fallback view at `1078`, guard `onInspectTest` at `1225`).
    *   In `BugDetailPage`, return an empty state when `!bug` before calling `diagOf(bug)`.
    *   In `SuitesPage`, use `(tobi.state.runs?.[0]?.tests ?? []).filter(...)`.
    *   Pass `projectSlug={tobi.activeProjectId}` into `<TestDetailModal />` (`web/src/App.tsx:2475-2496`).
    *   Surface `removeProject` `{ ok: false, error }` message in `Sidebar` (`web/src/App.tsx:568`).

#### 10. `web/src/components/useAgentMotion.ts` (Modify)
*   **Type / Scope:** Office agent animation hook.
*   **Proposed Changes:**
    *   Seed newly added agent IDs into `store.current` inside the effect/loop, prune removed IDs, and replace `store.current.get(a.id)!` (`web/src/components/useAgentMotion.ts:142`) with a lookup defaulting to a static origin pose when missing.

#### 11. `web/src/components/TestDetailModal.tsx` (Modify)
*   **Type / Scope:** Test inspection modal.
*   **Proposed Changes:**
    *   Add optional `projectSlug?: string` prop. In `handleCopyMcpCommand` (`web/src/components/TestDetailModal.tsx:146-149`), compute `resolvedSlug = projectSlug || slugify(projectName || '') || 'tobitests'` and serialize `--args` with `JSON.stringify` escaping single quotes.
    *   Guard `navigator.clipboard?.writeText` (falling back to an error message state when unavailable) and clear feedback `setTimeout` IDs on unmount.

#### 12. `web/public/data/tobitests-state.json` (Modify)
*   **Type / Scope:** Canonical runtime demo fixture.
*   **Proposed Changes:**
    *   Reconcile `specs[1]` and `suites[1]` (`tobitests-office.spec.ts`) to `"status": "Passed"` and `"passRate": "100%"` matching `metrics` and `BUG-01: Resolved`; set `liveRun.status` to `"Completed"`, `liveRun.currentStep` to `8`, and `liveRun.steps[6..7].status` to `"Completed"`.

#### 13. `package.json` (Modify)
*   **Type / Scope:** Root scripts manifest.
*   **Proposed Changes:**
    *   Remove hardcoded `--status exploring --step 1` from `audit:init` (`package.json:15`).
    *   Add `"test:web": "npm test --prefix web"` and include `npm run test:web` in `"verify"` (`package.json:22`).

#### 14. `opencode.json` (Modify)
*   **Type / Scope:** OpenCode MCP config.
*   **Proposed Changes:**
    *   Add `"-y"` to `["@playwright/mcp@latest"]` args (`opencode.json:39`) to match `.mcp.json:9`.

#### 15. `playwright.config.ts` (Modify)
*   **Type / Scope:** Playwright test-runner config.
*   **Proposed Changes:**
    *   Replace undelimited `testMatch` (`playwright.config.ts:24`) with delimiter-bounded patterns matching `{slug}.spec.ts`, `{slug}-*.spec.ts`, `custom-{slug}.spec.ts`, and `custom-{slug}-*.spec.ts` (plus `tobitests-*.spec.ts` for `tobi`/`tobitests`).

#### 16. `tests/test_testsprite_backend.py` (Modify)
*   **Type / Scope:** Existing Python test suite.
*   **Proposed Changes:**
    *   Update `tests/test_testsprite_backend.py:40-41` to assert `fragileSelector` and `autoHealable`.
    *   Add coverage verifying `heal_fragile_selectors` reads legacy `brokenLocator`/`canAutoHeal` via key-presence checks without letting explicit `autoHealable: False` fall back to `canAutoHeal: True`.

#### 17. `tests/test_mcp_and_ingestion.py` (Create)
*   **Type / Scope:** New Python integration test suite.
*   **Proposed Changes:**
    *   Subprocess NDJSON test for `tobitests_mcp.py`: zero stdout leakage (simulated child printing to OS fd 1), `Content-Length:` rejected with `-32700`, `ok: false` -> `isError: true`, expected test failure (`exitCode: 0`, `hasFailures: true`) -> `ok: true`, `tobitests_bootstrap` blocks all 5 demo slugs (`PermissionError` / `isError: true`), read-only `tobitests_get_digest`, `tobitests_blackboard_sync` enum/boolean-step validation, and `--call-tool` stderr JSON error contract (`exit 2` / `exit 1`).
    *   Ingestion and CLI tests: numeric `502`/`503`/`504` `ENV_DRIFT` (and non-masking when `page_errors` or `-> 500` exist), manual/`Resolved`/`Closed` bug left untouched on upsert, `telemetryLogs[-200:]` cap, `"API_NODE"` sentinel + `validate_evidence_paths` containment, single-occurrence atomic repo-contained `heal_fragile_selectors` (`fragileSelector` output), delimiter-bounded `matches_project_spec` (including `tobi` alias), Windows `shell=False` + `args.spec` containment, `update_blackboard` single-mode invariants, single runtime `tobitests-state.json`, and `agent-digest.json` parity between `tobitests_cli.py` and `ingest_playwright_results.py`.

#### 18. `web/src/test/setup.ts` (Create)
*   **Type / Scope:** Vitest setup file.
*   **Proposed Changes:**
    *   Import `@testing-library/jest-dom/vitest`.

#### 19. `web/src/hooks/__tests__/useTobiState.test.ts` (Create)
*   **Type / Scope:** Vitest hook suite (explicit `vitest` imports; stubs `globalThis.EventSource`).
*   **Proposed Changes:**
    *   Verify SSE reopens `/api/stream?project=<newId>` on switch and keeps `EventSource` open with one fallback timer on `es.onerror`; `AbortController` cancels in-flight reads while `activeProjectRef` discards stale resolved responses; `isMockLocked` blocks hydration, `setAntigravityLive`, SSE, polling, and switch overwrites; `switchProject("tobitests")` fetches live state; `updateState` sends `?project=`; `runLiveAudit` reverts `"Running"` on `409`; `removeProject` awaits `/api/project/delete` and preserves protected projects on `403`; orchestration setters avoid duplicate calls under StrictMode; `triggerSelfHeal` reads `healedCount`.

#### 20. `web/src/__tests__/runtimeCrashes.test.tsx` (Create)
*   **Type / Scope:** Vitest + Testing Library component suite (explicit `vitest` imports).
*   **Proposed Changes:**
    *   Verify `RunDetailPage` renders without throwing when transitioning `run` from `undefined` to defined and with empty `tests`; `SuitesPage` renders with `runs: []`; `BugDetailPage` renders with `bugs: []`; `useAgentMotion` handles added/removed agents without throwing; `TestDetailModal` copies the active custom `projectSlug` with escaped JSON.

#### 21. `web/src/__tests__/viteBridgeSecurity.test.ts` (Create)
*   **Type / Scope:** Vitest Node-environment middleware suite (`// @vitest-environment node`, explicit `vitest` imports, temp `rootDir`, mocked `node:child_process`).
*   **Proposed Changes:**
    *   Test `resolveContained` against `../`, `%2e%2e`, `\`, `\0`, drive prefixes, UNC paths, and symlink/ancestor-symlink escapes (`400` vs `403`).
    *   Test every route in the Endpoint Contract Matrix: `POST /api/audit/trigger` (`shell: false`, metacharacters, `409` under `TOBI_NO_STATE_WRITE`, external sibling `repoPath`, `202` busy, `413` oversized), `POST /api/agent/heal` (`409`/`apply: false`/`500`), `POST /api/project/delete` (`403` on 5 slugs, `400` on invalid raw input), `POST /api/state` (`400` on empty/punctuation-only, `"Tobias App"` isolated, SSE `UPDATE` includes `project` and `payload`), `POST /api/antigravity/scope` and `/orchestration` validation, `deletedInMemory` `/data/*` returning `404`, and `GET /api/agent/digest` v2.0.0 parity with Python.

#### 22. Documentation Contracts (Modify)
*   **Files & Exact Targets:**
    *   [`README.md`](../../README.md): `:197` (add `"-y"`), `:234` (remove `web/public/data/projects.json`), `:266` (5 protected slugs + `403`), `:268` (`telemetryLogs` 200 cap), `:271` (single runtime `tobitests-state.json`), `:277` (`verify` includes `npm run test:web`).
    *   [`scripts/README.md`](../../scripts/README.md): `:22,40,108,110,113` (remove runtime `tobi-state.json` mirror writes), `:23` (`autoHealable`/`fragileSelector`), `:60` (NDJSON-only, no `Content-Length:`), `:89` (protected demo guard in `generate_workspace_artifacts`).
    *   [`web/README.md`](../../web/README.md): `:14,35` (5 protected slugs + `403`), `:17` (single runtime state file), `:25,48` (`npm test` / Vitest), `:43` (`shell: false`, `TOBI_NO_STATE_WRITE` `409`).
    *   [`web/src/README.md`](../../web/src/README.md): `:21` (`BugDetailPage` empty-state guard).
    *   [`web/src/hooks/README.md`](../../web/src/hooks/README.md): `:21` (`EventSource` stays open on `es.onerror`, guarded fallback poller).
    *   [`web/src/components/README.md`](../../web/src/components/README.md): `:39` (`TestDetailModal` cleaned `setTimeout` + active `projectSlug`).
    *   [`AGENTS.md`](../../AGENTS.md): `:68` (remove non-existent `projects.json` reference), `:72` (align `npm run dev:all` description with `package.json:23`).

### Verification Plan

*   **Prerequisite:** Run `npm install --prefix web` once after adding Vitest devDependencies.
*   **Compilation & Build:** `npm run typecheck:web` (0 TypeScript errors) and `npm run build:web` (exit code `0`).
*   **Backend Tests:** `python -m pytest -q` (or `python3 -m pytest -q` on Linux/macOS); passes all 127 existing tests plus `tests/test_mcp_and_ingestion.py`.
*   **Web Unit & Middleware Tests:** `npm run test:web` (`vitest run` in `web/`).
*   **E2E Tests:** `npx playwright test` under `TOBI_NO_STATE_WRITE=1`; confirm `git --no-pager status --short` shows zero unintended writes under `web/public/data/` or `web/src/data/` (aside from the intentional Item 12 update to `web/public/data/tobitests-state.json`).
*   **Full Pipeline:** `npm run verify`.

---

*Drafted with EGM — Stages 5–9 findings resolved via `/egm-resolve`.*
