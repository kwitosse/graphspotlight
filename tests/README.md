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

Browser QA is intentionally smoke-level for now. Avoid broad screenshot
baselines or pixel-perfect renderer assertions until visual output is stable
enough to avoid noisy churn.

The complete `pnpm release:check` includes all layers above. Receiver checks
require Python 3.10+ and Bash on Unix (or WSL). Set `GRAPHORA_TEST_PORT` when
running browser checks in concurrent worktrees.
