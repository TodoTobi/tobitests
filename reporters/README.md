# Reporters

## Overview
Custom Playwright test reporter package that captures filtered step-level execution telemetry (title, category, depth, start timestamp, duration, and error message) from Playwright test runs and writes the results to `<cwd>/test-results/tobi-steps.json`.

## Interface
- `[tobi-steps-reporter.ts:RecordedStep]` - Exported interface defining a recorded step payload (`title: string`, `category: string`, `depth: number`, `startEpochMs: number`, `durationMs: number`, `error?: string | null`).
- `[tobi-steps-reporter.ts:RecordedTest]` - Exported interface defining a recorded test payload (`file: string`, `title: string`, `retry: number`, `startEpochMs: number`, `steps: RecordedStep[]`).
- `[tobi-steps-reporter.ts:TobiStepsReporter]` - Default-exported class implementing Playwright's `Reporter` interface (`@playwright/test/reporter`):
  - `[tobi-steps-reporter.ts:onStepBegin]` - Records step start timestamp in memory for non-ignored steps (`step.startTime.getTime()` with `Date.now()` fallback).
  - `[tobi-steps-reporter.ts:onStepEnd]` - Filters ignored steps, reconciles retry attempts per test key, computes step depth and duration, extracts error messages, appends a `RecordedStep` entry, falls back to `step.startTime.getTime()` (or `Date.now()`) when absent from `activeSteps`, and deletes `step` from `activeSteps` on normal completion.
  - `[tobi-steps-reporter.ts:onEnd]` - Serializes collected entries as `Record<string, RecordedTest>` keyed by `` `${path.basename(test.location.file)}::${test.title}` `` and writes them to `<cwd>/test-results/tobi-steps.json`.

## Invariants
- `[tobi-steps-reporter.ts:isIgnoredStep]` / `[tobi-steps-reporter.ts:NOISE_REGEX]` - Steps whose `title` matches `NOISE_REGEX` (`create\s+context`, `create\s+page`, `create\s+request\s+context`, `close\s+context`, `close\s+page`, `close\s+browser`, `dispose\s+request\s+context`, `launch\s+browser`, `attach`, `before\s+hooks`, `after\s+hooks`, `fixture`, `worker\s+cleanup`, case-insensitive prefix match with `\s+` between words), whose `category` is `'hook'`, `'fixture'`, or `'attach'`, or that have an ancestor step with `category === 'pw:api'` or `'expect'` are excluded from `activeSteps` and recorded output.
- `[tobi-steps-reporter.ts:onStepEnd]` - Test records are keyed strictly by `` `${path.basename(test.location.file)}::${test.title}` `` while `RecordedTest.file` stores the full `test.location.file`. `RecordedTest.startEpochMs` initializes to `result.startTime ? result.startTime.getTime() : Date.now()`.
- `[tobi-steps-reporter.ts:onStepEnd]` - Only the highest observed `result.retry` attempt per test key is retained; encountering a higher retry resets `steps` and replaces the record, while steps from a lower retry are discarded after removing the entry from `activeSteps`.
- `[tobi-steps-reporter.ts:calculateDepth]` - Step `depth` counts only ancestor steps whose `category === 'test.step'`.
- `[tobi-steps-reporter.ts:onStepEnd]` - `durationMs` defaults to `0` when `typeof step.duration !== 'number'`, and `error` is normalized to `step.error.message || String(step.error)` when `step.error` is truthy or `null` otherwise.

## Side Effects
- `[tobi-steps-reporter.ts:tests]` / `[tobi-steps-reporter.ts:activeSteps]` - Mutates in-memory `Map` state during `onStepBegin` and `onStepEnd` to track active steps and accumulated test records across a test run.
- `[tobi-steps-reporter.ts:onEnd]` - Synchronously creates `<cwd>/test-results` via `fs.mkdirSync(outDir, { recursive: true })` if the directory does not exist.
- `[tobi-steps-reporter.ts:onEnd]` - Synchronously writes (creating or overwriting) `<cwd>/test-results/tobi-steps.json` as UTF-8 formatted JSON (`JSON.stringify(payload, null, 2)`) via `fs.writeFileSync`.

## Verification
- Run: `npx playwright test`
