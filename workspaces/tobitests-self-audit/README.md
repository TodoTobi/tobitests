# Workspace: TobiTests Self-Audit (`tobitests-self-audit`)

This workspace contains the dogfooding Normalized PRD (`prd-ground-truth.json`), 5-Suite / 84-Test Matrix (`test-matrix.json`), and self-audit scripts used by **TobiTests** to audit its own web dashboard, 2.5D isometric office, and interactive flow map.

## Overview
Groups the dogfooding specification assets (`prd-ground-truth.json`, `test-matrix.json`) and the Python self-audit script package under `./scripts/`. No direct source code files live at this directory level; executable audit generators and Playwright evidence scripts are contained in `./scripts/README.md`.

## Key Assets
- **Ground Truth PRD:** [`prd-ground-truth.json`](./prd-ground-truth.json)
- **Test Matrix (5 Suites, 84 Tests):** [`test-matrix.json`](./test-matrix.json)
- **UI State Snapshot:** [`../../web/public/data/tobitests-state.json`](../../web/public/data/tobitests-state.json)
- **Self-Audit Scripts:** [`scripts/`](./scripts/) (`capture_closeup.py`, `capture_evidence.py`, `capture_full_evidence.py`, `generate_self_audit_data.py`, `record_tobitests_audit.py`, `verify_diagnostic_ui.py`, `verify_journey.py`, `verify_modal_fix.py`, `verify_other_pages.py`)

## Subdirectories & Boundaries
- `scripts`: [`./scripts/README.md`](./scripts/README.md) - Python Playwright evidence-capture, UI verification, video recording, and self-audit JSON state generator scripts (`capture_closeup.py`, `capture_evidence.py`, `capture_full_evidence.py`, `generate_self_audit_data.py`, `record_tobitests_audit.py`, `verify_diagnostic_ui.py`, `verify_journey.py`, `verify_modal_fix.py`, `verify_other_pages.py`).
