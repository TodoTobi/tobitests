# Design System — TobiTests (Obsidian Precision Desktop)

## Direction
Inspired by minimalist dark desktop command centers (**Apex Desktop** aesthetic): layered graphite/obsidian surfaces, crisp 1px translucent hairline borders, restrained cobalt focus/selection accent, and geometric `Geist` typography. Evidence (`.png`, `.webm`, `.spec.ts`, CDP logs) sits inside recessed `#08090C` frames while UI chrome stays quiet and high-contrast.

## Color Tokens (`web/src/index.css`)
`color-scheme: dark;`

### Surfaces
| Token | Value | Role |
|---|---|---|
| `--workspace` | `#0B0C0F` | Main application canvas |
| `--sidebar-bg` | `#0E1015` | Persistent desktop left rail |
| `--bg` | `#111318` | Primary panels, cards, table frames |
| `--bg-elevated` | `#151820` | Modals and floating overlays |
| `--bg-alt` | `#161920` | Table headers, toolbars, media bars, digest rail |
| `--surface-secondary` | `#1B1F28` | Secondary buttons, scope switcher track, inputs |
| `--nav-selected` | `#1E2430` | Active navigation item, active tabs/toggles |
| Recessed evidence well | `#08090C` | Code viewer, console logs, screenshot/video stage |

### Lines & Focus
| Token | Value | Role |
|---|---|---|
| `--border` | `rgba(255, 255, 255, 0.08)` | Default 1px structural hairline |
| `--border-strong` | `rgba(255, 255, 255, 0.16)` | Hover/focused panel and modal border |
| `--border-focus` | `#6EA2FF` | Input and keyboard focus ring |

### Brand, Actions & Text
| Token | Value | Role |
|---|---|---|
| `--brand` | `#4F8BFF` | Active tab underline, row indicator, current pipeline step |
| `--link` / `--accent` | `#7AACFF` | Interactive links, active icons, MCP identifiers |
| `--primary` | `#F3F4F6` | High-contrast primary CTA fill |
| `--primary-ink` | `#0B0C0F` | Text inside primary CTA buttons |
| `--text` | `#F3F4F6` | Primary text and headings |
| `--text-secondary` | `#B8C0CE` | Supporting copy and table details |
| `--text-muted` | `#8E97A8` | Secondary labels and metadata |
| `--placeholder` | `#858EA0` | Input placeholders and quiet timestamps |

### Semantic States
Always paired with an icon or text label, never color alone:
- **Success / Passed:** `--success: #34D399`, `--success-bg: rgba(16, 185, 129, 0.12)`, `--success-line: rgba(52, 211, 153, 0.28)`
- **Warning / Selector Fragility:** `--warning: #FBBF24`, `--warning-bg: rgba(245, 158, 11, 0.12)`, `--warning-line: rgba(251, 191, 36, 0.28)`
- **Danger / Product Bug / Failed:** `--danger: #F87171`, `--danger-bg: rgba(239, 68, 68, 0.13)`, `--danger-line: rgba(248, 113, 113, 0.30)`
- **Agent / Env Drift / Live:** `--agent: #6EA2FF`, `--agent-bg: rgba(79, 139, 255, 0.13)`, `--agent-line: rgba(110, 162, 255, 0.30)`

## Typography
- **Display & Body:** `Geist` (`400..700`), tight tracking (`-0.025em` on headings, `-0.035em` on `.heading-xl`).
- **Mono:** `Geist Mono` (`400..600`) for code, run IDs, routes, timings, locators, and logs.
- **Numerals:** `font-variant-numeric: tabular-nums` on `.stat-value`, `.table .num`, `.rate`, `.dur`, `.log-time`, `.ts-health-ring strong`.

## Layout, Radii & Elevation
- **Shell:** `256px` sticky sidebar (`64px` compact) + `56px` frosted translucent topbar (`rgba(11, 12, 15, 0.84)` + `backdrop-filter: blur(14px)`).
- **Radii:** `6px` (`--radius-sm`), `8px` (`--radius-md`), `10px` (`--radius-lg`), `12px` (`--radius-xl`).
- **Shadows:** Specular top inset hairline (`inset 0 1px 0 rgba(255, 255, 255, 0.04–0.08)`) paired with soft dark drop shadow.
- **Responsive breakpoints:** Desktop `1280px+` (compact `.env-chip` stays visible); single-column grids under `1100px`; drawer sidebar and hidden `.env-chip` under `860px`; hide secondary topbar chips under `640px`.

## Browser Surfaces & Motion
- `::selection` tinted with `--selection`; `caret-color: var(--link)`; `:focus-visible` uses `2px solid var(--link)` with `2px` offset.
- Custom slim dark scrollbars (`7px`, `rgba(255, 255, 255, 0.14)` thumb).
- Transitions kept crisp (`120ms–200ms`); `prefers-reduced-motion: reduce` disables animations and transitions.

## Component Coverage
All views inherit the Obsidian Precision tokens: `web/src/index.css` (shell, Dashboard, Command Deck, 8-step Pipeline Rail, Tables, Test Runs, Run Detail, Live Run, Bug Tracker, Bug Detail, Test Specs, Suites, Settings, Integrations, TestDetailModal, Modals, Drawers, Landing), `web/src/components/office.css` (`La Oficina` viewport, HUD, inspector, roster bar, terminal), `web/src/views/shared.tsx`, `web/src/views/RunViews.tsx`, and `web/src/views/ShellModals.tsx`.
