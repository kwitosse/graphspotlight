# Tests

Graphora uses these validation layers:

- Package tests under `tests/*.test.ts` run with Vitest and cover core data
  behavior, renderer contracts, layouts, interactions, and engine orchestration.
- `pnpm site:build` proves all examples and the documentation compile and
  assembles the complete site with validated links, assets and sources.
- Browser QA under `tests/e2e/` runs with Playwright. It builds and serves the
  complete site, fails on page or console errors, verifies that each example
  renders a nonblank Canvas, and exercises the interaction example through real
  pointer input. `pnpm test:e2e:built` uses the existing site without rebuilding.
- `pnpm test:deploy` exercises receiver rejection/activation, archive revision
  validation and safe SSH retry boundaries using local temporary files and a
  fake SSH transport. No test uploads to the VPS.
- `pnpm site:archive` packages the built site and rehearses the real receiver
  against that exact archive before CI makes it available for deployment.

Run from `graph-library/`:

```bash
CI=true pnpm test
CI=true pnpm site:build
CI=true pnpm test:e2e:built
pnpm test:deploy
```

Firefox and WebKit run a curated set of core flows (landing, first graph and
quick start, explorer, keyboard recovery, import playground, image export,
site navigation). They are opt-in so CI minutes stay flat; the manual
`Graphora cross-browser e2e` workflow runs the same command:

```bash
pnpm exec playwright install firefox webkit
GRAPHORA_E2E_BROWSERS=firefox,webkit pnpm test:e2e:built --project firefox --project webkit
```

Clipboard checks go through `tests/e2e/support/clipboard.ts`, because only
Chromium lets a test read the system clipboard. Passing these projects is
engine evidence, not a claim of tested support on real Safari, touch devices
or screen readers.

`tests/core-mutation-properties.test.ts` replays seeded random mutation
sequences against a reference model (IDs, order, adjacency, generated edge
IDs, bounds, versions, events, atomic batch rejection). A failure prints the
seed and steps; replay it with `GRAPHORA_PROPERTY_SEED=<seed>` and soak with
`GRAPHORA_PROPERTY_RUNS=<n>`.

Browser QA is intentionally smoke-level for now. Avoid broad screenshot
baselines or pixel-perfect renderer assertions until visual output is stable
enough to avoid noisy churn.

The complete `pnpm release:check` includes all layers above. Receiver checks
require Python 3.10+ and Bash on Unix (or WSL). Set `GRAPHORA_TEST_PORT` when
running browser checks in concurrent worktrees.
