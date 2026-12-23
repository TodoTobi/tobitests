---
version: 1
slug: "web-src-index-css"
primary_target: "web/src/index.css"
related_targets: ["web/src/components/office.css","web/src/views/ShellModals.tsx"]
---

# Surface Brief: TobiTests Web App

## Scope & Mode
Full-product visual redesign in **operate** mode (desktop-first web dashboard, responsive down to mobile `390x844`), covering shell, Dashboard, Test Runs, Run Detail, Live Run, Bug Tracker, Bug Detail, Test Specs, Suites, Settings, Integrations, Modals, Office chrome, and Landing.

## Direction contract
- THESIS: Replace the warm beige / serif editorial look with an Apex Desktop-inspired **Obsidian Precision** control center — layered graphite surfaces, crisp 1px translucent hairline borders, and disciplined technical density where test evidence and failure states command immediate attention.
- OWN-WORLD: Palette `#0B0C0F` (workspace), `#0E1015` (sidebar), `#111318` (panels), `#161920` (alt/toolbars), `#1B1F28` (secondary controls), `#4F8BFF` / `#7AACFF` (cobalt accent), `#F3F4F6` (primary text/CTA with `#0B0C0F` ink), `#B8C0CE` / `#8E97A8` (secondary/muted text), `#34D399` / `#FBBF24` / `#F87171` (semantic states). Single clean geometric sans family (`Geist`) paired with `Geist Mono` for code, IDs, timings, and locators. Crisp `6px–12px` radii, inner top hairline highlights, zero pastel blobs, zero serif headings.
- STORY: Engineers open TobiTests and immediately read pass/fail health, active pipeline step (1–8), agent status, and 3-Oracle triage without visual noise; evidence (`.png`, `.webm`, `.spec.ts`, CDP logs) sits naturally on recessed `#08090C` frames.
- FIRST VIEWPORT: Persistent `256px` obsidian sidebar (logo, project switcher, Operations + Quality nav, compact system status bar) + `56px` frosted translucent topbar (breadcrumbs, global scope switcher, environment chip, live run button, notifications, profile) + Dashboard command deck (health ring, 3-Oracle triage pills, MCP digest panel) + 8-step horizontal pipeline rail + 4-column tabular stat strip + recent runs/bugs/agents/activity grid.
- FORM: User-pinned Apex Desktop Obsidian Precision system (Operate mode), refined with strict structural discipline from catalog challengers (`variable-font-specimen` scale clarity, `digital-design-canon-metro-typographic-tiles` flat surface restraint). `seed:51b81f85563dea3f`.
- FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
