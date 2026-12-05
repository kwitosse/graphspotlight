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

## Compare layout and drawing on the same fixtures

Build the existing comparison pages and run the workbench from the repository
root. It serves the built files on a local loopback port and writes one JSON
report to standard output.

```bash
pnpm build
pnpm examples:build:layout-comparison
pnpm examples:build:renderer-comparison
node scripts/performance-workbench.mjs > workbench.json
```

The defaults are 144 nodes, seed 20260910, 40 force iterations, 20 pan steps,
one discarded warm-up and three recorded runs per fixture and request.
The fixtures are a rectangular grid, a binary tree and a ring with dense hubs.
The workbench checks that the fixture hash, graph size, labels, force options
and interaction results agree across the comparisons. Use `--nodes`, `--seed`,
`--iterations`, `--frames`, `--warmups`, and `--runs` to reproduce a profile.
`--root` selects another built examples directory.

| Report field | Measurement                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layout`     | CPU main-thread, CPU Worker including transfer, and WebGL2 force requests from the same seeded input. Result application and layout quality are separate fields. The solvers may produce different positions. |
| `draw`       | Pan and zoom times inside the renderer call. Both renderers draw the same CPU-main layout with sparse labels. The figures measure submission with pixel readback disabled.                                    |
| `filter`     | Time to set one node filter and resolve the view, resulting node and edge counts, and separate renderer call times.                                                                                           |
| `highlight`  | Time to derive direct neighbors, resulting node and edge counts, and separate renderer call times.                                                                                                            |

Record the browser, CPU, OS, DPR, fixture hash, built artifact hashes, graphics
request, actual backend and any fallback reason from the report. `--graphics
software` requests Chromium's SwiftShader path. `--graphics disabled` exercises
the CPU layout and Canvas renderer fallbacks. The default leaves Chromium's
graphics selection in place. The report labels recognized software renderers
and preserves unverified renderer strings. These are local measurements of
the reported browser paths. They cannot establish physical hardware
acceleration, display frame rates or sustained performance.

The packed-consumer check copies both page sources into a temporary project,
installs SDK archives offline, typechecks against the installed declarations
and builds without workspace aliases. It drives every fixture in Chromium
with WebGL disabled and checks both fallbacks and the actual interaction output.

```bash
node scripts/check-performance-workbench-consumer.mjs
```
