# Web Dev Bridge Server (`web/server/`)

## Overview
Local Vite dev-server middleware extracted from `web/vite.config.ts` into `tobiBridgePlugin.ts`. Exposes REST endpoints, demand-driven SSE live telemetry, evidence/data file streaming, local port discovery, and Python runner orchestration while supporting non-destructive `TOBI_NO_STATE_WRITE` test isolation.

## Interface
- `[tobiBridgePlugin.ts:resolveContained]`: Resolves user paths strictly within a base directory, rejecting escapes.
- `[tobiBridgePlugin.ts:sendJson]` / `[tobiBridgePlugin.ts:readJsonBody]`: Shared JSON response and request body parsing helpers.
- `[tobiBridgePlugin.ts:withFileLockSync]`: Cross-runtime `.lock` helper (`fs.openSync(lockPath, 'wx')`, 10s stale-lock recovery, 8 retries via `Atomics.wait`, `finally` unlink) matching Python `tobitests_common.locked_update`.
- `[tobiBridgePlugin.ts:tobiTestsBridgePlugin]`: Vite serve middleware exposing `/evidence/*`, `/data/*`, `/api/antigravity/{live,scope,orchestration}`, `/api/audit/trigger`, `/api/project/delete`, `/api/stream`, `/api/projects`, `/api/state`, `/api/detect-local-ports`, `/api/agent/digest`, and `/api/agent/heal`.

## Invariants
- `[tobiBridgePlugin.ts:DEFAULT_WEB_ROOT]` / `[tobiBridgePlugin.ts:DEFAULT_REPO_ROOT]`: Resolve relative to `web/server/` (`..` and `../..`), independent of `process.cwd()`.
- `[tobiBridgePlugin.ts:atomicWriteJsonSync]`: Wraps atomic temp-file writes inside `withFileLockSync` to coordinate concurrent writes with Python scripts.
- `[tobiBridgePlugin.ts:ensureLiveInterval]`: Starts the `1200ms` SSE `ANTIGRAVITY_LIVE` broadcast timer on demand when `sseClients` becomes non-empty, and calls `stopLiveInterval()` when `sseClients.size === 0` or on `httpServer.on('close')`.
- `[tobiBridgePlugin.ts:detectEnvironmentAgents]`: Receives `repoRoot` explicitly from both call sites so tests and external roots stay isolated.

## Verification
- Run: `npm test --prefix web && npm run typecheck --prefix web`
