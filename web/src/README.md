# Web Application Source

## Overview
Entry point and application shell for the TobiTests React dashboard (`App.tsx`, `main.tsx`, `vite-env.d.ts`). Orchestrates 14 views across an operations shell (`Sidebar`, `AppHeader`, `Operations`) and a public `Landing` view, delegating state to `./hooks` and rich interactive widgets to `./components`.

## Interface
- `[App.tsx:AppView]`: Union type `'landing' | 'dashboard' | 'journey' | 'test-runs' | 'run-detail' | 'live-run' | 'bug-tracker' | 'bug-detail' | 'diagnostic' | 'office' | 'specs' | 'suites' | 'integrations' | 'settings'`.
- `[App.tsx:default]`: Root `App` component synchronizing `view` with `?view=` and `localStorage` and rendering either `Landing` or `Operations`.
- `[main.tsx]`: Mounts `<React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>` into `#root`.
- `[vite-env.d.ts]`: Vite client type reference (`/// <reference types="vite/client" />`).
- Internal components in `App.tsx`: `ScopeSwitcherBar`, `Icon`, `Logo`, `Button`, `Badge`, `StatusBadge`, `PageHeading`, `SearchField`, `Tabs`, `Stat`, `FailureCategoryBadge`, `PipelineStepperRail`, `AgentDigestModal`, `SideStatusCard`, `Sidebar`, `AppHeader`, `RunsTable`, `DashboardPage`, `LogList`, `TestRunsPage`, `StepList`, `RunDetailPage`, `LiveRunPage`, `BugTrackerPage`, `BugDetailPage`, `SpecsPage`, `SuitesPage`, `OfficePage`, `NativeMcpPanel`, `IntegrationsPage`, `SettingsPage`, `NotificationPanel`, `AddProjectModal`, `Operations`, `Landing`.
- Subdirectories:
  - [Components](./components/README.md) — `ErrorBoundary`, `OfficeView`, `OfficeScene`, `OfficeCharacters`, `officeIso`, `useAgentMotion`, `JourneyCanvas`, `TestDetailModal`.
  - [Hooks](./hooks/README.md) — `useTobiState`, `inferFailureCategory`, `inferHealingCandidate`, and state/DTO types.

## Invariants
- `[App.tsx:App]`: The `?view=` query parameter and `localStorage` allowlists restore 12 views; `'landing'` and `'diagnostic'` are omitted and fall back to `'dashboard'`.
- `[App.tsx:Operations]`: Renders the active workspace view inside `<ErrorBoundary key={view}>` to isolate crashes per route view.
- `[App.tsx:DashboardPage]`: Filters UI E2E vs API HTTP tests consistently via `isApiSpecOrTest` across `DashboardPage`, `RunDetailPage`, `SpecsPage`, and `SuitesPage`.
- `[App.tsx:AddProjectModal]`: Contains a `// @ts-ignore` pragma for non-standard `webkitdirectory`/`directory` attributes on the hidden fallback `<input type="file">`.
- `[App.tsx:BugDetailPage]`: Renders an empty-state panel when `tobi.state.bugs` is empty or `selectedBugId` is unmatched. `RunDetailPage`, `BugDetailPage`, and `SuitesPage` are exported for direct Vitest coverage.

## Side Effects
- `[App.tsx:App]`: Reads/writes `localStorage` key `tobitests_current_view` and updates the URL via `window.history.replaceState`.
- `[App.tsx:Operations]`: Reads/writes `localStorage` key `tobi.sidebar.compact`.
- `[App.tsx:AddProjectModal]`: Calls `GET /api/detect-local-ports` on open and invokes `window.showDirectoryPicker` (or hidden directory file input fallback).
- `[App.tsx:AgentDigestModal]`: Calls `tobi.fetchAgentDigest` on open, attaches an `Escape` `keydown` listener, and writes JSON to `navigator.clipboard`.
- `[App.tsx:NativeMcpPanel]`: Writes `opencode.json` MCP config snippet to `navigator.clipboard`.
- `[App.tsx:NotificationPanel]`: Attaches an `Escape` `keydown` listener while open.
- `[main.tsx]`: Renders the React tree into `#root` via `ReactDOM.createRoot`.

## Verification
- Run: `npm run typecheck --prefix web && npm run build --prefix web`
- E2E: `npx playwright test` (from repository root)
