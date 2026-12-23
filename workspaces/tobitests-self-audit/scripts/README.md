# Self-Audit Scripts

## Overview
Python utility scripts under `workspaces/tobitests-self-audit/scripts/` that generate TobiTests dogfooding dashboard state JSON and drive Playwright Chromium sessions to capture screenshot and video evidence for TobiTests (and legacy VetConnect routes) on local dev servers.

Test file `test_add_project.py` matches `test_*.*` and is excluded from this contract.

## Interface
- `capture_closeup.py:run` — Async Playwright entry point (`__main__`-guarded) that opens `http://localhost:5173`, selects `La Oficina`, captures the full-page office view (`among-us-enterprise-office.png`), clicks `Foco: Antigravity`, zooms twice, and captures `.iso-viewport`.
- `capture_evidence.py:run_evidence_capture` — Async Playwright entry point (`__main__`-guarded) that captures `/`, `/login`, `/client/dashboard`, and `/terms` on `http://localhost:5173`.
- `capture_full_evidence.py:main` — Async Playwright entry point (`__main__`-guarded) that signs in to `http://localhost:5173/login` as tutor and doctor accounts, navigates tutor (`/client/pets`, `/client/consultations`, `/client/messages`), doctor (`/vet/prescriptions`, `/vet/patients`, `/vet/queue`), and public (`/privacy`, `/terms`, `/call/telemed-session-781`) routes, and saves evidence screenshots.
- `generate_self_audit_data.py:generate_self_audit` — Synchronous generator (`__main__`-guarded) that builds the TobiTests self-audit state object (`project`, `metrics`, `runs`, `officeAgents`, `liveRun`, `bugs`, `specs`, `suites`) and writes JSON snapshots.
- `record_tobitests_audit.py:run_real_tobitests_audit` — Async Playwright recorder (`__main__`-guarded) that traverses Landing, Dashboard, Bug Tracker, `BUG-01` detail, `La Oficina`, Test Specs, Live Run, and Settings on `http://localhost:5173`, capturing screenshots and a `.webm` recording.
- `verify_diagnostic_ui.py:verify_ui` — Async Playwright verifier (`__main__`-guarded) that opens `http://localhost:5174/#dashboard`, opens `Diagnostic Studio` from the desktop sidebar (`aside.sidebar` last match), and optionally clicks `Snapshot Real`.
- `verify_journey.py:verify` — Async Playwright verifier (`__main__`-guarded) that enters the workspace on `http://localhost:5173/`, opens `Mapa de Flujos`, dispatches wheel zoom on `.journey-canvas-viewport`, and toggles `Maximizar Tablero`.
- `verify_modal_fix.py:main` — Synchronous Playwright verifier (`__main__`-guarded, using `sync_playwright`) that opens `Test Runs` on `http://localhost:5173`, selects the first run row and `.test-result`, logs modal badge/alert/button text, clicks `.btn-run-test-primary`, and logs updated status/alert text.
- `verify_other_pages.py:verify_other_pages` — Async Playwright verifier (`__main__`-guarded) that opens `http://localhost:5174/#dashboard` and navigates to `Bug Tracker` and `La Oficina` via the desktop sidebar (`aside.sidebar` last match).

## Invariants
- `[capture_closeup.py:run]`: Guarded by `if __name__ == "__main__":` (safe to import without launching Chromium).
- `[capture_closeup.py:run]`, `[capture_evidence.py:run_evidence_capture]`, `[capture_full_evidence.py:main]`, `[record_tobitests_audit.py:run_real_tobitests_audit]`, `[verify_journey.py:verify]`, `[verify_modal_fix.py:main]`: Hardcode target base URL `http://localhost:5173` with no CLI flag or environment variable override.
- `[verify_diagnostic_ui.py:verify_ui]`, `[verify_other_pages.py:verify_other_pages]`: Hardcode target base URL `http://localhost:5174/#dashboard` with no CLI flag or environment variable override.
- `[capture_evidence.py:run_evidence_capture]`, `[capture_full_evidence.py:main]`: Target VetConnect routes (`/client/*`, `/vet/*`, `/privacy`, `/terms`, `/call/telemed-session-781`) rather than TobiTests dashboard views, despite living under `workspaces/tobitests-self-audit/scripts/`.
- `[generate_self_audit_data.py:generate_self_audit]`: Emits 5 suites totaling 84 tests (`18 + 18 + 16 + 16 + 16`) with `TC-OFFICE-13` as the sole failure (`failedTests: 1`, `openBugs: 1`, `passRate: "98.8%"`) corresponding to `BUG-01`.
- `[generate_self_audit_data.py:generate_self_audit]`: Defines 5 entries in `officeAgents` (`orchestrator`, `explorer`, `telemetry`, `writer`, `opencode`), while the embedded `tobitests-office.spec.ts` snippet in `specs` asserts `expect(page.locator('.character')).toHaveCount(4)`.
- `[verify_modal_fix.py:main]`: Reconfigures `sys.stdout` encoding to `utf-8` at module import time.
- `[capture_closeup.py:run]`, `[capture_evidence.py:run_evidence_capture]`, `[capture_full_evidence.py:main]`, `[generate_self_audit_data.py:generate_self_audit]`, `[record_tobitests_audit.py:run_real_tobitests_audit]`, `[verify_diagnostic_ui.py:verify_ui]`, `[verify_journey.py:verify]`, `[verify_modal_fix.py:main]`, `[verify_other_pages.py:verify_other_pages]`: Use relative output paths (`web/public/evidence/...`, `web/src/data/...`, `web/public/data/...`) and must be executed from the repository root; only `capture_full_evidence.py` and `record_tobitests_audit.py` call `os.makedirs(..., exist_ok=True)` before writing.

## Side Effects
- `[capture_closeup.py:run]`: Launches Chromium, navigates `http://localhost:5173`, and writes `web/public/evidence/runs/among-us-enterprise-office.png` and `web/public/evidence/runs/among-us-enterprise-closeup.png`.
- `[capture_evidence.py:run_evidence_capture]`: Launches headless Chromium, navigates `http://localhost:5173`, and writes `web/public/evidence/runs/01-landing-audit.png`, `02-login-inspection.png`, `03-rbac-guard-redirect.png`, and `web/public/evidence/bugs/bug-01-divergence-evidence.png`.
- `[capture_full_evidence.py:main]`: Creates `web/public/evidence/runs` and `web/public/evidence/bugs`; launches headless Chromium; submits hardcoded demo tutor/doctor credentials to `http://localhost:5173/login`; writes `web/public/evidence/runs/05-tutor-dashboard.png` through `14-terms-compliance.png` plus `web/public/evidence/bugs/bug-02-prescription-sync.png`, `bug-03-telemedicine-timeout.png`, and `bug-04-queue-state.png`.
- `[generate_self_audit_data.py:generate_self_audit]`: Overwrites `web/src/data/tobi-state.json` and `web/public/data/tobi-state.json` with UTF-8 JSON.
- `[record_tobitests_audit.py:run_real_tobitests_audit]`: Creates `web/public/evidence/runs`, `web/public/evidence/bugs`, `web/public/evidence/videos`, and `web/public/evidence/videos/temp`; records Chromium video; writes `tobi-01-landing.png` through `tobi-07-settings.png` and `tobi-bug-01-detail.png`; copies the recorded `.webm` to both `web/public/evidence/videos/tobitests-self-audit.webm` and `web/public/evidence/videos/tobitests-bug-01-replay.webm`; removes `web/public/evidence/videos/temp` with `shutil.rmtree` (exceptions suppressed).
- `[verify_diagnostic_ui.py:verify_ui]`: Launches headless Chromium, navigates `http://localhost:5174/#dashboard`, and writes `./web/public/evidence/diagnostic-studio-remodeled.png` and (if `Snapshot Real` exists) `./web/public/evidence/diagnostic-studio-snapshot-view.png`.
- `[verify_journey.py:verify]`: Launches headless Chromium, navigates `http://localhost:5173/`, dispatches mouse wheel scroll, and writes `web/public/evidence/runs/journey-wheel-zoomed.png` and (if `Maximizar Tablero` is visible) `web/public/evidence/runs/journey-maximized.png`.
- `[verify_modal_fix.py:main]`: Launches headless Chromium, navigates `http://localhost:5173`, clicks `.btn-run-test-primary` to trigger test rerun UI state, prints DOM text to stdout, and writes `web/public/evidence/runs/modal-step-3-fixed.png` and `web/public/evidence/runs/modal-rerun-fixed.png`.
- `[verify_other_pages.py:verify_other_pages]`: Launches headless Chromium, navigates `http://localhost:5174/#dashboard`, and writes `./web/public/evidence/page-bug-tracker.png` and `./web/public/evidence/page-office.png`.

## Verification
- Run: `python -m pytest -q`
