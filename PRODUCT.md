# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Developers and QA engineers running TobiTests locally to audit web apps and APIs with autonomous multi-agent Playwright and Chrome DevTools MCP pipelines. They use the dashboard continuously during development and triage sessions on desktop monitors (and occasionally check status on narrower viewports).

## Product Purpose
Provide a single local observability and control center for autonomous E2E QA: monitoring live runs, triaging 3-Oracle defects (`PRODUCT_BUG`, `SELECTOR_FRAGILITY`, `ENV_DRIFT`), inspecting per-step screenshots/videos/traces, browsing generated `.spec.ts` files, configuring BYOA agent orchestration, and watching agents coordinate inside the 2.5D Office and E2E Journey Canvas.

## Positioning
Unlike pixel-only cloud testing agents, TobiTests runs 100% locally with full white-box awareness (routes, schemas, AST, `prd-ground-truth.json`), a 3-Layer Bug Detection Oracle (Playwright DOM, CDP telemetry, HTTP contracts), deterministic `.spec.ts` synthesis with semantic self-healing, and a compact `<4KB` MCP agent digest.

## Operating Context
Runs alongside Vite dev servers (`http://localhost:5180`), target local applications, Playwright Chromium runners, `scripts/tobitests_mcp.py` stdio tools, and the shared blackboard (`web/public/data/antigravity-live.json`). Existing CLI and UI workflows use `data-testid` selectors verified by 47 Playwright E2E tests.

## Capabilities and Constraints
- **Spanish UI copy preserved:** All existing Spanish labels, headings, button text, statuses, and empty states remain intact.
- **Full scope:** Redesign covers shell (sidebar/topbar), Dashboard, Test Runs, Run Detail, Live Run, Bug Tracker, Bug Detail, Test Specs, Suites, Settings, Integrations, Modals, Office chrome, and Landing.
- **Functional & test preservation:** Keep all interactive behaviors, `data-testid` attributes, and the 47 Playwright E2E tests green (including `TC-SHELL-08` hover/focus transitions and `TC-SHELL-09` WCAG AA contrast).
- **Root-relative assets:** Continue serving `/data/*` and `/evidence/*` from `web/public/`.

## Brand Commitments
- **Name:** TobiTests
- **Visual direction (user-pinned):** Dark minimalist desktop aesthetic inspired by Apex Desktop — deep graphite/obsidian layered surfaces, crisp 1px hairline borders, restrained cobalt/electric-blue accent, geometric sans typography (`Geist` + `Geist Mono`), high technical precision and scanability. No warm beige paper backgrounds or serif display headings.

## Evidence on Hand
- Pre-audited demo workspaces: `tobitests` self-audit (`web/public/data/tobitests-state.json`, 84 tests) and `Huellicam (VetConnect)` (`workspaces/vetconnect/`).
- Live captures and `.webm` recordings under `web/public/evidence/`.
- Automated verification suites: 152 `pytest`, 27 Vitest, `tsc --noEmit`, `vite build`, 47 Playwright E2E.

## Product Principles
1. **Precision over ornament:** Surfaces, borders, and typography disappear behind test evidence, status states, and failure diagnostics.
2. **State always pairs color + label/icon:** Never communicate pass/fail/warning/agent status by color alone.
3. **Desktop-grade density and alignment:** Tight structural rhythm, tabular numerals, single-line controls, clear separation between navigation, canvas, and inspector.
4. **Honest evidence:** Empty states direct the next action; code, logs, and captures render on deep obsidian frames without synthetic clutter.

## Accessibility & Inclusion
- WCAG AA contrast (`>= 4.5:1` for body, labels, and logo wordmark; `>= 3:1` for large text) across all dark surfaces.
- Visible keyboard focus rings (`:focus-visible`), `prefers-reduced-motion` support, and responsive collapse down to mobile (`390x844`).
