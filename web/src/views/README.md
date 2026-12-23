# Web Application Views (`web/src/views/`)

## Overview
Modular view and shell components extracted from `web/src/App.tsx` so `App.tsx` remains a thin routing/layout shell (`Operations`, `App`, and re-exports for direct Vitest coverage).

## Modules
- `[shared.tsx]`: Shared types (`AppView`, `Tobi`, `NavItem`, `IconName`, `Tone`, `ButtonProps`, `Diagnostic`, `BugWithDiag`, `StepItem`, `TestItem`), navigation metadata (`navGroups`, `settingsItem`, `resolveActiveNavLabel`), helpers (`isApiSpecOrTest`, `diagOf`, `severityTone`, `PIPELINE_STEPS`, `resolveSuiteOptions`), and UI primitives (`ScopeSwitcherBar`, `Icon`, `Logo`, `Button`, `Badge`, `StatusBadge`, `PageHeading`, `SearchField`, `Tabs`, `Stat`, `Severity`, `FailureCategoryBadge`, `PipelineStepperRail`, `RunsTable`, `LogList`, `StepList`).
- `[RunViews.tsx]`: Execution views (`DashboardPage`, `TestRunsPage`, `RunDetailPage`, `LiveRunPage`).
- `[BugViews.tsx]`: Defect tracking and diagnostic views (`BugTrackerPage`, `BugDetailPage`).
- `[WorkspaceViews.tsx]`: Workspace, spec, suite, office wrapper, and configuration views (`SpecsPage`, `SuitesPage`, `OfficePage`, `NativeMcpPanel`, `IntegrationsPage`, `SettingsPage`).
- `[ShellModals.tsx]`: Navigation shell, modals, drawers, and public landing (`AgentDigestModal`, `SideStatusCard`, `Sidebar`, `AppHeader`, `NotificationPanel`, `AddProjectModal`, `Landing`).

## Invariants
- `[shared.tsx]`: Preserves exact component prop signatures consumed by `OfficeView` (`Badge`, `Button`, `Icon`, `PageHeading`).
- `[RunViews.tsx:RunDetailPage]` / `[BugViews.tsx:BugDetailPage]` / `[WorkspaceViews.tsx:SuitesPage]`: Re-exported by `web/src/App.tsx` for direct Vitest regression coverage.
- `[RunViews.tsx:DashboardPage]`: Shares `isApiSpecOrTest` across `DashboardPage`, `RunDetailPage`, `SpecsPage`, and `SuitesPage` for consistent `frontend` / `backend` / `fullstack` scope filtering.

## Verification
- Run: `npm test --prefix web && npm run typecheck --prefix web && npm run build --prefix web`
