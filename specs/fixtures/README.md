# Playwright Test Fixtures (`specs/fixtures`)

## Overview
Provides the shared Playwright test harness in `tobi.ts` extending `@playwright/test` with an automatic `tobi` fixture (`{ auto: true }`). It captures Layer 1 runtime telemetry (navigation, console, page errors, network lifecycle, WebSockets, hung requests, steps, snapshots, and touch markers), injects a visual virtual cursor for E2E recordings, exposes human-paced interaction helpers, writes `tobi-telemetry.jsonl` per test, and enforces strict Layer 1 error checks by default.

## Interface
- `[tobi.ts:TobiEvent]`: Exported discriminated union of telemetry event records (`clock`, `step-start` | `step-end`, `console`, `pageerror`, `request`, `response`, `requestfailed`, `hung`, `websocket`, `snap`, `navigation`, `touch`).
- `[tobi.ts:Tobi]`: Exported fixture interface exposing:
  - `events: TobiEvent[]`
  - `step<T>(title: string, fn: () => Promise<T>): Promise<T>`
  - `snap(name: string): Promise<void>`
  - `touch: (target: string) => void`
  - `allowPageErrors(): void`
  - `humanMove(x: number, y: number, steps?: number): Promise<void>`
  - `humanClick(target: Locator | string, options?: { delayBefore?: number; delayAfter?: number }): Promise<void>`
  - `humanType(target: Locator | string, text: string, options?: { delayPerChar?: number }): Promise<void>`
- `[tobi.ts:test]`: Exported Playwright `test` instance created via `baseTest.extend<{ tobi: Tobi }>` with `{ auto: true }`.
- `[tobi.ts:expect]`: Re-exported `expect` from `@playwright/test`.

## Invariants
- `[tobi.ts:test]`: The `tobi` fixture activates automatically (`{ auto: true }`) for every test importing `test` from `tobi.ts`.
- `[tobi.ts:events]`: `events` is always initialized at index 0 with `{ t: 0, type: 'clock', epochMs: Date.now() }`; subsequent `t` values are elapsed milliseconds computed as `Math.round(performance.now() - t0)`.
- `[tobi.ts:requestIdCounter]`: Request IDs start at `1` and increment on each `request` event; `response` and `requestfailed` reuse tracked IDs from `requestMap` or emit `0` if untracked.
- `[tobi.ts:framenavigated]`: `navigation` events are logged only when `frame === page.mainFrame()`.
- `[tobi.ts:installCursor]`: The injected cursor script is idempotent per window/document via `window.__tobiCursorInstalled` and `#tobi-virtual-cursor` existence checks.
- `[tobi.ts:snap]`: `snapCounter` starts at `1`, `name` is sanitized by replacing `/[^a-z0-9_-]/gi` with `_` to form the PNG filename `snap-${count}-${safeName}.png`, `testInfo.attach` receives the raw `` `snap-${count}-${name}` `` attachment name, and `{ t: now(), type: 'snap', name, file: filePath }` is appended to `events`.
- `[tobi.ts:step]`: `step()` always logs `step-start`, runs `fn` inside `baseTest.step(title, fn)`, logs `step-end` (including `error` on rejection), and rethrows caught errors.
- `[tobi.ts:humanMove]`: Defaults `steps` to `10`.
- `[tobi.ts:humanClick]`: Resolves `.first()`, waits for `visible` (`timeout: 8000`), moves mouse with `steps: 8` to a randomized target inside `[0.45, 0.55]` of the element bounding box, delays `delayBefore` (default `60` ms), holds `mousedown` for `40` ms, delays `delayAfter` (default `40` ms), and falls back to `loc.click()` when `boundingBox()` returns `null`.
- `[tobi.ts:humanType]`: Resolves string targets via `page.locator(target).first()` (or `target.first()`), waits for `visible` (`timeout: 8000`), calls `humanClick(loc)` (which re-checks visibility), and invokes `pressSequentially` with `delayPerChar` (default `50` ms).
- `[tobi.ts:pendingRequests]`: During teardown, any request not removed by `requestfailed` or `requestfinished` with elapsed time `> 3000` ms emits a `hung` event.
- `[tobi.ts:TOBI_STRICT_L1]` / `[tobi.ts:allowPageErrors]`: Strict L1 enforcement is active by default unless `process.env.TOBI_STRICT_L1 === '0'` or `allowPageErrors()` is called (which sets `strictPageErrors = false`, disabling both `pageerror` and `status >= 500` checks). When enabled, any `pageerror` or any `response` with `status >= 500` matching `baseURL` origin (or any valid-URL origin when `baseURL` is empty or unparseable) throws an `Error` listing up to 5 sample violations.

## Side Effects
- `[tobi.ts:page.route]`: Intercepts and aborts requests matching `**/api/stream*`, `**/api/antigravity/live`, and `**/data/antigravity-live.json` via `route.abort()`.
- `[tobi.ts:page.addInitScript]`: Sets `window.__tobiCursorInstalled = true`, appends `<style id="tobi-cursor-styles">` to `document.head` and `<div id="tobi-virtual-cursor">` to `document.documentElement` (deferring `installCursor` via `DOMContentLoaded` when `document.readyState === 'loading'`), registers a capturing passive `mousemove` listener that adds class `active` and updates `#tobi-virtual-cursor` `style.transform`, and registers a capturing passive `mousedown` listener that creates and removes `.tobi-click-ripple` DOM elements after `400` ms.
- `[tobi.ts:test]`: Registers `page` listeners for `framenavigated`, `console`, `pageerror`, `request`, `response`, `requestfailed`, `requestfinished`, and `websocket` (plus `ws.on('close')`).
- `[tobi.ts:humanMove]`, `[tobi.ts:humanClick]`, `[tobi.ts:humanType]`: Dispatches synthetic mouse movements, `mousedown`/`mouseup` (or fallback `click`), and sequential keyboard input on the page.
- `[tobi.ts:snap]`: Writes PNG screenshots to `testInfo.outputPath('snap-${count}-${safeName}.png')` and attaches them via `testInfo.attach` with `contentType: 'image/png'`.
- `[tobi.ts:fs.writeFileSync]`: Synchronously writes `tobi-telemetry.jsonl` to `testInfo.outputPath('tobi-telemetry.jsonl')` and attaches it via `testInfo.attach('tobi-telemetry', { path, contentType: 'application/x-ndjson' })`.
- `[tobi.ts:TOBI_STRICT_L1]`: Always writes and attaches `tobi-telemetry.jsonl` first, then reads `process.env.TOBI_STRICT_L1` during teardown and throws `[Tobi Strict Policy L1]` when strict violations are found.

## Verification
- Run: `npx playwright test`
