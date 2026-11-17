# Incremental await interval diagnostic

Developer-only entry, intentionally outside the example gallery and full-site
build. It invokes the unchanged combined workload exactly once for
1000/Off/expanded/clustered. It omits the original idle25-node reference engine;
its instrumented result is never an acceptance or isolated CPU measurement.

Library, fixture, workload, dependency lock and base compiler/configuration bytes
must match runtime base `d82677c66e7552e709f32fa787ec97aa0b18cb84`. The build
records those hashes, actual compiled-module hashes, its own clean source revision
and an independent artifact hash. Commit the harness before building it.
An explicit `GRAPHORA_DIAGNOSTIC_RUNTIME_REF` full Git SHA can pin a different
declared runtime for a paired diagnostic; the same value is required at build
and invocation. The original default remains d826 for its archived single case.

Only run after an explicitly coordinated browser/build slot:

```sh
pnpm build
pnpm exec vite build examples/performance/incremental-diagnostic --config examples/performance/incremental-diagnostic/vite.config.ts --outDir ../../../dist/diagnostics/incremental-await --emptyOutDir --base ./
node scripts/incremental-await-diagnostic.mjs --port 4192 > /tmp/incremental-diagnostic.jsonl
```

The driver owns its loopback-only static server, browser and one page. It closes
all connections/browser resources in `finally` and asks the page to restore
instrumentation on errors/timeouts. No server or browser is started by building
or loading this entry. The page permits one invocation only.

Public IncrementalLayout/CanvasGraphRenderer/GraphEngine prototypes and the native
Canvas/timer functions are wrapped reversibly. The original layout Promise is
returned unchanged, with an additional scalar settlement observer. Listener
cleanup and every property descriptor are restored, including installation and
workload failures. Reports contain scalars, not graph, snapshot, Canvas, DOM or
Promise references. Arrays are capped at256 and overflow invalidates controls.
Optional reversible Segmenter hooks count native construction/segment calls
globally and per Canvas/layout interval. A single constructor/segment hook probe
precedes the workload identically on both sides, is reported separately and is
removed from workload counters. It is not an additional workload sample. This
allows a legitimate zero-work fast path without mistaking an unhit wrapper for
an optimization; descriptors are restored with the other hooks.

Positive controls require one1025-node layout with25 output positions, actual
Canvas/native-metric/lifecycle hits, successful restoration and no overflow.
Only when all controls pass and exactly six complete zero-delay timer intervals
are observed is yield-wait classification allowed. Any discrepancy stays visible
instead of silently assuming a timer is a solver yield.

The report intersects/merges renderer intervals and yield waits with the public
layout-call interval. Nested/overlapping intervals never count twice. The caller's
unchanged elapsed field is also retained; the settlement observer precedes its
await continuation and adds overhead. Residual time includes setup/ticks/final
validation, other microtasks and observer overhead. No field implies pure CPU,
physical paint or a new timing-budget pass.

Focused non-browser checks:

```sh
pnpm exec vitest run tests/incremental-diagnostic.test.ts --minWorkers=1 --maxWorkers=1
pnpm exec tsc -p examples/performance/incremental-diagnostic --noEmit
```
