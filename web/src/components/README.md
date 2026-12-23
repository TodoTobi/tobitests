# Web UI Components

## Overview
Provides the interactive visual modules rendered inside the TobiTests workspace shell: the 2.5D isometric multi-agent office studio (`OfficeView`, `OfficeScene`, `OfficeCharacters`, `officeIso`, `useAgentMotion`), the pan/zoom E2E journey flow graph (`JourneyCanvas`), the test execution detail inspector (`TestDetailModal`), and a React error isolation boundary (`ErrorBoundary`).

## Interface
- `[ErrorBoundary.tsx:ErrorBoundary]`: Class component wrapping subtrees with `fallbackTitle?` and `onReset?` recovery controls (`getDerivedStateFromError`, `componentDidCatch`, `handleReset`).
- `[useAgentMotion.ts:AgentPose]`: `{ id, x, y, dir: 1 | -1, action: "walk" | StopAction }`.
- `[useAgentMotion.ts:useAgentMotion]`: `useAgentMotion(agents: OfficeAgent[], isSimulating: boolean, isStandup?: boolean): AgentPose[]`.
- `[officeIso.ts:TILE]`, `HALF`, `COLS`, `ROWS`, `WALL_H`, `OFFSET_X`, `OFFSET_Y`, `SCENE_W`, `SCENE_H`: Isometric grid dimensions (`TILE = 40`, `COLS = 18`, `ROWS = 13`, `WALL_H = 150`).
- `[officeIso.ts:Pt]`, `Grid`, `BoxSpec`, `Zone`, `ScreenModal`, `MonitorSpec`, `Lamp`, `StopAction`, `Stop`, `StandupSpec`, `DeskLedSpec`: Isometric geometry and metadata types.
- `[officeIso.ts:project]`, `pts`, `boxPolygons`, `rugPolygon`, `wallPanel`: Projection and SVG polygon helpers.
- `[officeIso.ts:ZONES]`, `FURNITURE`, `MONITORS_VET`, `MONITORS_TOBI`, `MONITORS`, `LAMPS`, `ROUTES`, `STANDUP_POSITIONS`, `DESK_LEDS`: Static scene layout and waypoint definitions.
- `[officeIso.ts:getMonitorsForProject]`: Returns `MONITORS_TOBI`, `MONITORS_VET`, or a generic 5-monitor array for custom projects.
- `[officeIso.ts:getAgentStationPoint]`: Projects an agent ID to its desk `Pt`.
- `[officeIso.ts:findPath]`: 8-direction A* grid pathfinder over the collision map derived from `FURNITURE`.
- `[OfficeCharacters.tsx:ENGINE_THEMES]`: Gradient/badge palette map aligned with `SUPPORTED_AGENT_ENGINES` for `antigravity` (`AGY`), `opencode` (`OC`), `claude-code` (`CC`), `cursor` (`CUR`), `codex` (`CDX`), `windsurf` (`WS`), and `custom` (`AI`).
- `[OfficeCharacters.tsx:AgentFigure]`: SVG crewmate renderer keyed by `id` (`orchestrator`, `explorer`, `telemetry`, `writer`, `opencode`, `security`/default), `status`, `activity?`, `size?`, and `engineId?`.
- `[OfficeScene.tsx:AntigravityThought]`, `ANTIGRAVITY_REAL_THOUGHTS`, `OfficeScene`: Isometric scene renderer combining the memoized `IsoStatic` SVG/lamps/monitors layer, interactive `DESK_LEDS`, and animated agent figures with live thought bubbles. Accepts optional `orchestrationConfig` (preferred over `antigravityLive?.orchestrationConfig`) for immediate engine recoloring.
- `[OfficeView.tsx:OfficeView]`: Multi-agent office studio combining `OfficeScene`, `useAgentMotion`, pan/zoom HUD, standup toggle, BYOA orchestration roster controls, agent inspector, simulated E2E walkthrough, filterable event terminal, and screen preview modal.
- `[TestDetailModal.tsx:TestStep]`, `TestCaseItem`, `TestDetailModal`: Modal inspector with `preview`/`code`/`log`/`history` tabs, `screenshot`/`video`/`http` view modes, `error`/`cause`/`fix`/`heal` diagnostic sub-tabs, MCP healing command copy, and fix prompt copy.
- `[JourneyCanvas.tsx:JourneyNode]`, `JourneyEdge`, `JourneyCanvas`: Interactive E2E route/API flow graph with scope filtering (`frontend`/`backend`/`fullstack`), hover path tracing, edge popover inspection, floating blackboard thought HUD, and collapsible test sidebar.

## Invariants
- `[officeIso.ts:BLOCKED]`: Only furniture with `h >= 18` blocks A* traversal (padded by `0.12` grid cells); chairs and low props remain walkable.
- `[officeIso.ts:findPath]`: Diagonal traversal is rejected if either adjacent cardinal cell is blocked.
- `[useAgentMotion.ts:useAgentMotion]`: Clamps frame delta `dt` to `0.06` seconds, throttles React state updates to `>40ms`, and cancels the active `requestAnimationFrame` on unmount/dependency change.
- `[OfficeView.tsx:OfficeView]`: Clamps viewport zoom to `[0.45, 2.4]`, keeps the terminal log buffer bounded to the latest 46 entries (`prev.slice(-45)`), and scopes `warn` logs to `selectedId` unless `selectedId === "orchestrator"`.
- `[JourneyCanvas.tsx:JourneyCanvas]`: Clamps canvas zoom to `[0.3, 2.2]` and filters API nodes/tests according to `activeScope`.
- `[JourneyCanvas.tsx:getTestTouchedNodeIds]`: References canonical node ID `"api-live-contract"` matching `TOBI_NODES`, and dead counters in `dynamicNodes` have been removed.
- `[TestDetailModal.tsx:TestDetailModal]`: Auto-focuses the first step with `status === "Failed"` (or index `0`) on test change, selects `"http"` mode for API specs unless `auditScope === "frontend"`, and derives `projectName` dynamically from `projectSlug`/`spec` (title-casing custom slugs instead of defaulting to `"VetConnect"`).

## Side Effects
- `[ErrorBoundary.tsx:componentDidCatch]`: Logs errors via `console.error`; the reload button invokes `window.location.reload()`.
- `[useAgentMotion.ts:useAgentMotion]`: Schedules/cancels `requestAnimationFrame` loops and calls `Math.random()` for stop dwell durations.
- `[OfficeScene.tsx:OfficeScene]`: Starts a `3800ms` `setInterval` cycling `ANTIGRAVITY_REAL_THOUGHTS`.
- `[OfficeView.tsx:OfficeView]`: Attaches window `resize` and viewport `wheel` listeners, tracks `window.setTimeout` handles from `runFullOfficeSimulation` in `simTimersRef` (cleared on unmount and restart), passes `tobi.orchestrationConfig` to `OfficeScene`, includes `SUBAGENT` logs under the `subagent` terminal filter, uses dynamic non-Tobi `project.name`/`project.url`/spec names, and calls `tobi.toggleAgentStatus` / `tobi.setAllAgentsMode`.
- `[JourneyCanvas.tsx:JourneyCanvas]`: Starts a `100ms` braille spinner `setInterval`, attaches a non-passive `wheel` listener, and triggers `tobi.runLiveAudit` from the empty-state CTA.
- `[TestDetailModal.tsx:TestDetailModal]`: Registers a window `keydown` (`Escape`) listener, writes to `navigator.clipboard` with availability/error guards, uses active `projectSlug` in the copied MCP heal command, clears UI feedback `setTimeout` handles on unmount, and invokes `onRunTest`, `onCreateBug`, and `onTriggerSelfHeal`.

## Verification
- Run: `npm run typecheck --prefix web && npm run build --prefix web`
- E2E: `npx playwright test` (from repository root)
