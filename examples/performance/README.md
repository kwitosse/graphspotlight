# Performance Examples

Performance examples provide reproducible local evidence for larger graph
scenarios. Their timings are machine-specific and are not performance
guarantees.

Run from `graph-library/`:

```bash
pnpm examples:build:performance-medium
pnpm perf:smoke
pnpm perf:manual
```

## Medium Graph

`medium-graph` defaults to a deterministic 180-node / 290-edge fixture and a
real browser Worker force layout. Query parameters select `nodes`, `density`,
`iterations`, and `layout=main` for local diagnosis. The page records fixture
generation, graph loading, layout computation, atomic result application,
first painted nonblank Canvas/readiness, and click-to-highlight response.

`perf:manual` runs 1,000-node and 5,000-node fixtures at 1.8 and 3.0 edges per
node three times, then prints JSON Lines with graph counts, environment, and
median/min/max statistics. Override one scenario with `--nodes`, `--density`,
or `--runs`. CI checks correctness only; it does not gate machine timings.
