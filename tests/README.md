# Tests

GraphSpotlight uses these validation layers:

- Package tests under `tests/*.test.ts` run with Vitest and cover core data
  behavior, renderer contracts, layouts, interactions, and engine orchestration.
- `pnpm site:build` proves all examples and the documentation compile and
  assembles the complete site with validated links, assets and sources.
- Browser QA under `tests/e2e/` runs with Playwright. It builds and serves the
  complete site, fails on page or console errors, verifies that each example
  renders a nonblank Canvas, and exercises the interaction example through real
  pointer input. `pnpm test:e2e:built` uses the existing site without rebuilding.
- `pnpm test:e2e:deployment:built` and `pnpm test:e2e:recovery` exercise the
  built site locally, including fallback routes and recovery behavior.
- `pnpm consumer:first-graph:check` verifies actual SDK tarballs in an
  isolated React and Vanilla browser consumer.

Run from the repository root after installing both workspaces and the pinned
Playwright Chromium browser:

```bash
pnpm test
pnpm site:build
pnpm test:e2e:built
pnpm test:e2e:deployment:built
pnpm test:e2e:recovery
```

Firefox and WebKit run a curated set of core flows (landing, first graph and
quick start, explorer, keyboard recovery, import playground, image export,
site navigation). Run them explicitly when changing those flows:

```bash
pnpm exec playwright install firefox webkit
GRAPHORA_E2E_BROWSERS=firefox,webkit pnpm test:e2e:built --project firefox --project webkit
```

The story checks run there with `GRAPHORA_STORYBOOK_ALL=1`:

```bash
GRAPHORA_STORYBOOK_ALL=1 pnpm storybook:smoke --project firefox --project webkit
```

The manual GitHub workflow `verify.yml` runs every browser test and every story
check in both browsers with `cross_browser`. Firefox offers WebGL only with a
display, so tests tagged `@webgl` run there in a visible window. Use
`pictureSettled()` before comparing canvas pictures.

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

The complete `pnpm release:check` includes the unit, build and browser suites.
The manual GitHub verification workflow runs a smaller check set. Set
`GRAPHORA_TEST_PORT` when running browser checks in concurrent worktrees.
