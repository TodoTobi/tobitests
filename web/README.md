# TobiTests Web Package

## Overview
Vite 8 + React 19 + Tailwind CSS v4 dashboard package (`tobitests-web`). In addition to compiling the SPA under `./src`, `vite.config.ts` mounts `tobiTestsBridgePlugin` (extracted to `./server/tobiBridgePlugin.ts`), a local dev-server backend providing REST endpoints, demand-driven SSE telemetry streaming, evidence file serving, port discovery, and Python runner orchestration, alongside Figma Make dev/build plugins.

## Interface
- `[vite.config.ts:default]`: Async Vite configuration factory setting `base`, `build.manualChunks` (`vendor-react`), `'@'` alias (`./src`), `server.watch.ignored`, and auto-resolved dev port (`PORT` env or `5180`).
- `[vite.config.ts:tobiTestsBridgePlugin]`: Imported and re-exported from `./server/tobiBridgePlugin.ts` (along with `resolveContained`, `sendJson`, `readJsonBody`, and `withFileLockSync`), exposing:
  - `GET /evidence/*` and `GET /data/*`: Direct file streaming from `web/public/` with MIME types (`.png`, `.jpg`, `.jpeg`, `.webp`, `.webm`, `.mp4`, `.svg`, `.json`) and `Cache-Control: no-cache, no-store, must-revalidate`.
  - `GET /api/antigravity/live`: Merged live transcript + blackboard JSON payload.
  - `POST /api/antigravity/scope`: Updates `auditScope` (and optional `activeProject`) in the blackboard and broadcasts SSE `ANTIGRAVITY_LIVE`.
  - `POST /api/antigravity/orchestration`: Updates BYOA orchestration config (with freshly detected engines) and broadcasts SSE `ANTIGRAVITY_LIVE`.
  - `POST /api/audit/trigger`: Single-flight trigger (`202` if already running); resolves `localhost` to `127.0.0.1`/`::1`, spawns `python scripts/tobitests_cli.py` when a custom spec is missing, then runs `python scripts/ingest_playwright_results.py`, and broadcasts SSE `UPDATE` and `ANTIGRAVITY_LIVE`.
  - `POST /api/project/delete`: Deletes non-default project state JSONs and generated `specs/*.spec.ts` with containment, returning HTTP `400` on invalid raw input and HTTP `403` on the 5 protected demo slugs; resets the blackboard to `tobitests` if active.
  - `GET /api/stream`: SSE stream emitting initial `INIT` (or `ERROR`), `ANTIGRAVITY_LIVE`, and demand-driven `ANTIGRAVITY_LIVE` updates every `1200ms` while at least one client is connected.
  - `GET /api/projects`: Enumerates `web/public/data/*-state.json` (plus in-memory overlay under `TOBI_NO_STATE_WRITE`), excluding `tobi` and `tobitests`.
  - `GET /api/state?project=<id>` & `POST /api/state`: Reads/writes canonical `web/public/data/tobitests-state.json` for `tobi`/`tobitests` (falling back read-only to `src/data/tobi-state.json` when absent), requires an explicit non-empty slug on `POST` (`400` otherwise), and broadcasts SSE `UPDATE` with `project` and `payload`.
  - `GET /api/detect-local-ports`: TCP probes `127.0.0.1` ports `[5173, 3000, 8080, 8000, 4173, 4200, 5000]` with a `350ms` timeout.
  - `GET /api/agent/digest?project=<id>`: Serves `../workspaces/<slug>/agent-digest.json` or computes a compact v2.0.0 digest from state JSON.
  - `POST /api/agent/heal`: Spawns `python scripts/tobitests_mcp.py --call-tool tobitests_heal_selectors --args <json>` (`shell: false`).
- `[vite.config.ts:figmaSiteConfiguration]`: Applies `./.figma/make/site.json` HTML slots, meta/OG/Twitter/GA/bypass-link tags, and `/robots.txt` serving/emission when `robots.index === false`.
- `[vite.config.ts:figmaErrorOverlayReplay]`: Serve-only plugin replaying the most recent WS `error` payload to newly connected clients until `update`/`full-reload`.
- `[vite.config.ts:figmaReactRefreshBoundaryFallback]`: Serve-only post plugin forcing a full reload when a module loses `registerExportsForReactRefresh`.
- `[vite.config.ts:figmaMakeKitPlugin]`: Serve-only plugin registering `virtual:figma-stories` and serving `/.figma/make/kit.html`.
- `[package.json:scripts]`: `dev` (`vite`), `build` (`vite build`), `preview` (`vite preview`), `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `format` (`oxfmt`).
- `[tsconfig.json:compilerOptions]`: TypeScript strict config (`strict: true`, `noFallthroughCasesInSwitch: true`, `noEmit: true`, `jsx: 'react-jsx'`, `@/*` -> `./src/*`, includes `["src", "server", "vite.config.ts"]`).
- Subdirectories:
  - [Server (`server/`)](./server/README.md) — Extracted `tobiTestsBridgePlugin` Vite dev-server middleware and `withFileLockSync`.
  - [Source (`src/`)](./src/README.md) — React application shell, views, components, and state hook.

## Invariants
- `[vite.config.ts:TOBI_NO_STATE_WRITE]`: When set to `'1'` or `'true'`, `tobiTestsBridgePlugin` intercepts state/data writes and deletes in an in-memory `Map`/`Set` overlay instead of mutating disk.
- `[vite.config.ts:tobiTestsBridgePlugin]`: `POST /api/audit/trigger` prevents overlapping audits via `auditInProgress` (returning HTTP `202`).
- `[server/tobiBridgePlugin.ts:withFileLockSync]`: Coordinates cross-runtime `.lock` access (`fs.openSync('wx')`, 10s stale recovery, 8 retries) around `atomicWriteJsonSync` (temp-file write + `renameSync`).
- `[vite.config.ts:sanitizeTelemetryText]`: Replaces Windows/POSIX absolute paths with `./workspace` and UUIDs with `local-agent-session` in live telemetry output.
- `[vite.config.ts:tobiTestsBridgePlugin]`: `POST /api/project/delete` returns HTTP `403` for all 5 protected demo slugs (`tobitests`, `tobi`, `vetconnect`, `vetconnect-demo`, `tobitests-self-audit`) and HTTP `400` for missing/invalid raw `project`. `POST /api/audit/trigger` and mutating `POST /api/agent/heal` (`apply !== false`) return HTTP `409` while `TOBI_NO_STATE_WRITE` is `'1'` or `'true'`.
- `[vite.config.ts:resolveDevPort]`: Scans up to 25 consecutive ports starting from `PORT` (default `5180`) on `process.env.FIGMA_DEV_SERVER_HOST || '127.0.0.1'`.
- `[vite.config.ts:figmaMakeKitPlugin]`: `figmaErrorOverlayReplay`, `figmaReactRefreshBoundaryFallback`, and `figmaMakeKitPlugin` specify `apply: 'serve'` and are excluded from production builds.

## Side Effects
- `[vite.config.ts:getAntigravityLiveStatus]`: Reads the newest `transcript.jsonl` (last 64 KB) under `~/.gemini/antigravity/brain` (`USERPROFILE`/`HOME`).
- `[vite.config.ts:detectEnvironmentAgents]`: Checks filesystem markers for Antigravity, OpenCode, Claude Code, Cursor, Codex, and Windsurf plus env flags (`ANTIGRAVITY`, `AGY_VERSION`).
- `[vite.config.ts:tobiTestsBridgePlugin]`: Writes/deletes files under `web/public/data/`, `web/src/data/tobi-state.json`, and `../specs/` (unless `TOBI_NO_STATE_WRITE` is enabled).
- `[vite.config.ts:tobiTestsBridgePlugin]`: Spawns Python subprocesses (`scripts/tobitests_cli.py`, `scripts/ingest_playwright_results.py`, and `scripts/tobitests_mcp.py`) with `shell: false`, resolved `TOBI_PYTHON`/`python3`/`python` executable, subprocess timeout (`TOBI_AUDIT_TIMEOUT_MS`, default `300000`), and process-tree kill on expiry.
- `[server/tobiBridgePlugin.ts:tobiTestsBridgePlugin]`: Opens TCP connections to `127.0.0.1` (and `::1` in `/api/audit/trigger`) and runs a demand-driven `1200ms` SSE broadcast `setInterval` only while clients are connected (cleared on disconnect and `httpServer` close).
- `[vite.config.ts:figmaSiteConfiguration]`: Emits `robots.txt` into the Vite build bundle when `robots.index === false`.

## Verification
- Run: `npm test --prefix web && npm run typecheck --prefix web && npm run build --prefix web`
- E2E: `npx playwright test` (from repository root)
