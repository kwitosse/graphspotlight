# Performance Examples

Performance examples provide reproducible local evidence for larger graph
scenarios. Their timings are machine-specific and are not performance
guarantees.

Run from the repository root:

```bash
pnpm examples:build:performance-medium
pnpm perf:smoke
pnpm perf:manual
```

## Medium Graph

`medium-graph` defaults to a deterministic 180-node / 290-edge fixture and a
real browser Worker force layout. Query parameters select `nodes`, `density`,
`shape=clustered|dense-hubs`, fixture `seed`, `iterations`, and `layout=main`
for local diagnosis. The page records fixture generation, graph loading,
layout computation, atomic result application, first nonblank Canvas
observation/readiness, pan and zoom render boundaries, asserted node-hit and
full-scene-miss picking, neighborhood-highlight derivation, and its render
boundary. A render boundary ends after the scheduled renderer and two
`requestAnimationFrame` callbacks; it is not a display-paint guarantee.

`perf:manual` runs matching `clustered` and `dense-hubs` fixtures at 1,000 and
5,000 nodes and 1.8 and 3.0 edges per node three times on one built artifact.
It prints JSON Lines with graph shape, seed, counts, hub degree, workload
counts, environment, and median/min/max statistics. Override scenarios with
`--shape`, `--nodes`, `--density`, `--seed`, or `--runs`. CI checks correctness
only; it does not gate machine timings.
