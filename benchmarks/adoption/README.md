# Adoption benchmark harness (ADOPT-09)

> Historical benchmark harness. Results apply to the recorded revisions and browser profiles.
> It adds three things to the existing primitive and combined-quality harnesses:

1. **Parse/normalize, Worker layout and payload replay** for Graphora: `JSON.parse`,
   `validateRawGraph`, `createGraphStore` (normalize derived as store load
   minus validate), engine create, mount, Worker layout total, request and
   result replay round trips, apply.
2. **10,000/50,000-node stress tiers** with a clear abort limit.
3. **A comparison with Sigma.js and Cytoscape.js** on byte-identical fixture
   text, verified by SHA-256 per scenario.

These are Chromium lab measurements on one machine. They are not a CI gate, a
supported-size promise or an FPS claim. Physical devices remain open.

## Run

```bash
# once, from the repository root
pnpm install --frozen-lockfile && pnpm build
pnpm --dir benchmarks/adoption install --frozen-lockfile
pnpm --dir benchmarks/adoption build

# smoke: 1,000 nodes, every library, exits 1 on a failed/blank sample or hash mismatch
node benchmarks/adoption/run.mjs --nodes 1000 --runs 1 --warmup 0 --check

# full matrix used for the dated report
node benchmarks/adoption/run.mjs --out results.jsonl
node benchmarks/adoption/run.mjs --libraries graphora --layout worker --out worker.jsonl
node benchmarks/adoption/summarize.mjs results.jsonl worker.jsonl
```

In a cloud container without Playwright's own browser download, pass
`--chromium /opt/pw-browsers/chromium --browser-args --no-sandbox`
(or set `GRAPHORA_CHROMIUM` / `GRAPHORA_BROWSER_ARGS`).

Options: `--libraries graphora,sigma,cytoscape`, `--layout preset,worker`,
`--shapes clustered,dense-hubs`, `--nodes 1000,5000,10000,50000`,
`--density 3`, `--runs 5`, `--warmup 1`, `--stress-from 10000`,
`--stress-runs 3`, `--seed 20260910`, `--budget-ms 120000`,
`--grace-ms 30000`, `--out file.jsonl`, `--screenshots dir`, `--check`.

## Protocol

- **Fixture.** The unchanged deterministic generator from
  `examples/performance/medium-graph/src/fixture.ts` (seed `20260910`,
  clustered or dense-hub shape, density = edges/nodes). Labels are removed
  because no library draws labels here. In `preset` mode every node gets a
  seeded cluster-disc position, so layout algorithms stay out of the
  comparison. The page serializes the fixture once; every library starts from
  that exact text. The runner records the SHA-256 per library and emits a
  `hash-check` record per scenario.
- **Isolation.** Each sample runs in a fresh browser context at 1280 × 800,
  DPR 1, headless Chromium. Normal tiers: one warm-up, five measured samples.
  Stress tiers (≥ 10,000 nodes): no warm-up, three measured samples.
- **Phases.** Each library reports what it actually does:
  Graphora parse → validate → store load → engine create → mount → fit;
  Sigma parse → convert to Graphology serialization → `Graph.import` →
  `new Sigma`; Cytoscape parse → convert to elements → `cytoscape()` →
  `cy.add` → `cy.fit`. `timeToFirstDrawMs` is wall time from parse start to
  the end of the first two-frame boundary and is the comparable headline.
  Pan (24/−16 px) and zoom (×1.12) report three numbers: the two-frame
  JS boundary from the existing primitive harness, the time until the
  library's own render-complete event (Graphora `render:after`, Sigma
  `afterRender`, Cytoscape `render`) and the time of the last render before
  one quiet second ("settled"), with the render count. The settled value
  exposes deferred redraws: Cytoscape first draws a cached viewport texture
  and redraws full detail later.
- **Visibility.** After measuring, a CDP screenshot of the host must contain
  more than 0.2 % pixels that differ from the page background `#f8fafc`,
  otherwise the sample counts as failed. `--screenshots dir` keeps the PNGs.
- **Memory.** Forced GC (CDP `HeapProfiler.collectGarbage`), then V8 used heap
  and DOM counters at three points: fixture ready (baseline), measured (live),
  and after dispose. Only the fixture text is alive at baseline and after
  dispose. The runner polls with plain `evaluate` calls and screenshots
  through CDP because Playwright's `waitForFunction` and locator screenshots
  add page listeners that would show up in the counters.
- **Worker layout and replay.** `layoutTotalMs` measures the actual
  `createBrowserWorkerForceLayout` run on the main thread, from before the
  snapshot through delivery of the layout result. The page captures the SDK
  request and reply, then replays their payloads through a warmed echo Worker.
  Both replay intervals use main-thread `performance.now()` from just before
  posting until the reply has been read. They include structured cloning,
  scheduling and message handling on both legs.
  - `requestReplayRoundTripMs` includes the full request out and a small
    acknowledgement back. `requestPostMessageMs` measures the synchronous
    call inside that interval.
  - `resultReplayRoundTripMs` includes a small command out and the full result
    back. The result is preloaded and acknowledged before this timer starts.
  - The two replays are independent of the layout run. Worker compute remains
    unmeasured.
- **Historical JSONL.** Earlier `requestTransferMs` and `resultTransferMs`
  subtracted timestamps from different clocks and could produce negative
  durations. `layoutWorkerDerivedMs` also used these estimates. The report
  labels all three as unreliable legacy values. Use the original
  `layoutTotalMs` for end-to-end layout and collect fresh samples for either
  round trip.
- **Abort limit.** Each page has a budget (default 120 s) checked between
  phases. The runner adds a hard limit (budget + 30 s) for synchronous phases
  that cannot yield. A sample that exceeds either limit ends its cell with
  status `aborted` (or `unresponsive`) and names the phase; larger sizes of
  the same library/layout/shape/density are recorded as
  `skipped-after-abort` instead of running.
- **Statistics.** Median, min, max and `spreadRatio = (max − min) / median`.
  p95 stays `null` below 20 measured samples. Failed, aborted and warm-up
  samples stay in the JSONL.

## Long-session soak

`soak.mjs` checks whether repeated use accumulates resources. Each cycle adds
nodes and edges, writes labels that were never used before, runs a Worker force
layout, picks, selects, pans and zooms, filters, groups and restores the source
graph.

```bash
pnpm build && pnpm --dir benchmarks/adoption build
node benchmarks/adoption/soak.mjs                     # new view every cycle
node benchmarks/adoption/soak.mjs --mode session      # one view for all cycles
node benchmarks/adoption/soak.mjs --renderer webgl --nodes 300
node benchmarks/adoption/soak.mjs --mode session --minutes 60 \
  --max-heap-kib-per-cycle 4 --out soak.json
node benchmarks/adoption/soak.mjs --inject-leak       # must exit 1
```

The default 40 cycles take about a minute. After every cycle the runner forces
garbage collection and records V8 heap, DOM nodes, listeners, Workers and host
children. It exits 1 when, after `--warmup` cycles, a count rises above its
first settled value, the median pairwise heap slope exceeds
`--max-heap-kib-per-cycle`, or anything survives the final dispose.
`--inject-leak` retains a snapshot, a graph copy and a listener per cycle to
prove that the check can fail.

The result covers JavaScript heap and browser objects in Chromium. It does not
measure GPU memory, decoded images, frame rate, heat or battery. `cycleMs` is
context only: on a shared or GPU-less host it says nothing about user devices,
and WebGL there runs in SwiftShader. Speed claims need a physical device.

## Fairness notes

- Sigma renders through WebGL2. Headless Chromium here uses SwiftShader
  (software). The environment record names the WebGL renderer string. Sigma's
  numbers on a real GPU are expected to differ more than the Canvas 2D
  libraries' numbers.
- Settings that differ from library defaults are listed in each sample's
  `libraryInfo.settings`: Sigma `renderLabels: false`; Cytoscape
  `curve-style: haystack` (the straight-edge option from its performance
  guide). All other renderer options stay at defaults.
- Picking is measured only for Graphora. Sigma 4 picks through a private GPU
  readback and Cytoscape through its internal renderer; neither has a public
  synchronous point query. Those cells say `n/a` with the reason.
- Layout is not compared. The Graphora Worker layout runs separately with
  `--layout worker` (force seed 82, 90/120 iterations as in the primitive
  harness).
- The comparison covers ingestion, first draw, pan/zoom, dispose and memory.
  Interaction quality, label placement, styling depth and API ergonomics are
  out of scope.

## Files

- `src/fixture.ts`: shared fixture, positions and SHA-256.
- `src/common.ts`: page protocol (`window.__ADOPTION__`), budget, boundaries.
- `src/graphora.ts`, `src/sigma.ts`, `src/cytoscape.ts`: one page per library.
- `src/transfer.ts`, `src/echo-worker.ts`: Worker payload replay probe.
- `soak.mjs`, `soak-analysis.mjs`, `src/soak.ts`: long-session soak; the verdict
  is unit-tested in `tests/adoption-soak.test.ts`.
- `run.mjs`: runner. `summarize.mjs`: Markdown tables. `stats.mjs`: summaries
  (unit-tested in `tests/adoption-benchmark.test.ts`).
- `results/`: dated raw JSONL behind the published report.
