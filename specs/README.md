# Specs

## Overview
Groups the Playwright end-to-end test suite directory and its shared fixture contract package. Direct `*.spec.ts` files in this directory are test files and are excluded from contract indexing.

## Subdirectories & Boundaries
- Fixtures: [./fixtures/README.md](./fixtures/README.md) - Playwright auto-fixture (`tobi.ts`) providing Layer 1 telemetry capture, virtual ghost cursor injection, human-paced interaction helpers, snapshot/JSONL attachments, and strict L1 error enforcement.
