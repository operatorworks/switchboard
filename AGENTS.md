# Agent instructions

## Run before pushing (local-first CI)

CI minutes are a budget. Run the gate locally and push only when it passes. Do heavy runs on the Spark (`ssh spark`), not the shared box.

- Full gate, same command CI runs in "Linux package checks": `npm ci && npm run verify` (lint, type checks, tests, build, package and AG-UI checks, native compiler).
- Faster loop while editing: `npm run lint && npm run check && npm test`.
- Docker-backed gates (`npm run test:native-isolated`, `node spikes/codex-native/qualify.mjs`) mirror the other CI jobs; run them only when you touched native or Codex fixture code.

## CI triggers

- CI runs on pull requests and on pushes to `main`. Plain branch pushes do not start CI, so open a draft PR to get CI on a branch.
- A new push to a PR cancels that PR's in-flight run.
