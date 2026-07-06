# Tests

Graphora currently uses three validation layers:

- Package tests under `tests/*.test.ts` run with Vitest and cover core data
  behavior, renderer contracts, layouts, interactions, and engine orchestration.
- `pnpm examples:build` proves the vanilla examples compile against public
  `@graphora/*` package entrypoints after the packages are built.
- Browser QA under `tests/e2e/` runs with Playwright. It builds and serves the
  vanilla examples, fails on page or console errors, verifies that each example
  renders a nonblank Canvas, and exercises the interaction example through real
  pointer input.

Run from `graph-library/`:

```bash
CI=true pnpm test
CI=true pnpm examples:build
CI=true pnpm test:e2e
```

Browser QA is intentionally smoke-level for now. Avoid broad screenshot
baselines or pixel-perfect renderer assertions until visual output is stable
enough to avoid noisy churn.
