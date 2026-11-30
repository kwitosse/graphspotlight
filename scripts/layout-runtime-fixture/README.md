# Layout runtime diagnostic

Run from the repository root after a fresh `pnpm build` and
`pnpm exec playwright install chromium`:

```sh
GRAPHORA_LAYOUT_SAMPLES=7 GRAPHORA_LAYOUT_INSTRUMENT=0 \
  node scripts/layout-runtime-diagnostic.mjs
GRAPHORA_LAYOUT_SAMPLES=7 node scripts/layout-runtime-diagnostic.mjs
GRAPHORA_LAYOUT_CANCELLATION=1 GRAPHORA_LAYOUT_SIZE_PAYLOAD=1 \
  node scripts/layout-runtime-diagnostic.mjs
```

Use the same diagnostic sources, Node and Chromium in each checkout. The
driver creates a production Vite artifact in a temporary directory, starts
a loopback preview server and closes both the browser and server. It writes
line-delimited JSON with sample and build provenance. Installations and
builds should finish before comparative sampling.

Each sample group visits a fresh page, runs 48 iterations for movable
work, repeats on the resulting graph, then adds one neighbor in an atomic
batch and explicitly requests layout. The graph starts at 1,000 nodes and
1,800 edges. Default Incremental starts fully positioned. Set
`GRAPHORA_LAYOUT_INITIAL_MOVABLE=1 GRAPHORA_LAYOUT_MODES=incremental`
to begin with one unpositioned node and distinguish cold solver work from
the fully protected repeat. Other defaults are the same in both profiles.

The phase-light run still measures the public layout call, Engine apply,
render lifecycle and native Chromium pointer events. Worker internals and
timer wrappers are enabled only for attribution. The separate cancellation
probe uses a diagnostic-only broadcast immediately before calling the real
solver. Its native `terminate()` observation is scoped to the owned dedicated
Worker. Generic shared transports own request cancellation and resource
lifetime according to their application protocol.

- `start` to `end` is the leading Engine job call through settlement. The
  small graph mutation happens beforehand.
- `layoutStart` to `layoutEnd` wraps the actual layout await.
  `incrementalComputeMs` includes intervening yields and render work. The
  attribution run separately counts and times calls to D3's `simulation.tick()`;
  this excludes setup, region clamping, waits, result construction and apply.
- Worker initiation to module-ready includes startup and can overlap caller
  operations. Request preparation includes cloning DTO fields and listener
  setup. `postStart` to `postEnd` is the synchronous browser enqueue call.
  Entry after the later of post return and module-ready includes remaining
  dispatch and decode. Worker entry to reply is solver and result creation.
  Reply to main-thread receipt includes reply serialization and delivery.
- Main-thread receipt to layout settlement includes transport validation,
  cleanup and Promise continuation. Engine checks precede the separately
  observed atomic apply interval. Main-thread Force await contains
  synchronous solver work on that same thread.
- The pointer event timestamp and handler timestamp measure browser input
  dispatch, including events handled after layout settlement. Intersect
  render and yield spans when estimating overlap. Summing intersecting
  spans or independent phase medians would overstate total cost.
- Page CDP heap samples bracket the job and are sensitive to garbage
  collection and render work. Request sizing uses a separate JSON byte
  proxy for payload size, with an additional serialization pass.
  Neither counter attributes peak native structured clone or Worker heap.

This fixture is scoped to its own workload. Historical Off acceptance,
cross-device coverage and release gates retain their original protocols.
