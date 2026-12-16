# Live graph updates

This host recipe applies telemetry and topology changes to a GraphSpotlight
store. The host owns the transport, source cursor, clock, and scheduling.
The synthetic source models a ring of 24 stations and 24 explicitly
identified links. Every simulated tick offers eight samples, with 80 at
regular spikes. Some ticks also remove and recreate a station and its links.

Run the deterministic recipe from the repository root with Node and the
locked workspace dependencies installed.

```sh
pnpm exec esbuild examples/performance/live-updates/run.ts --bundle --platform=node --format=esm --tsconfig=tsconfig.base.json --outfile=dist/live-updates/run.mjs
node dist/live-updates/run.mjs
pnpm exec tsc --project examples/performance/live-updates/tsconfig.json
pnpm exec vitest run tests/live-updates.test.ts --maxWorkers=1 --minWorkers=1
```

The executable matches the resulting graph against the synthetic authority
and prints its feed cursor, SDK version, peak backlog, coalescing and
recovery counts, and simulated recovery duration. Its 16 ms clock and
snapshot delay are fixture inputs.

## Driving the buffer from a host

1. Use one ordered feed and one writer for the streamed topology and data
   per store. An authoritative producer assigns unique, increasing
   positive safe-integer sequences, starting at 1. Retransmission of a
   sequence means retransmission of the same event. Validate and decode
   incoming messages into the recipe types at the transport boundary.
   Treat enqueued messages and their payloads as immutable. A feed with a
   new sequence namespace needs a new buffer and cancellation of the
   previous buffer's requests.
2. Pass each event to `buffer.receive(event)`. Call `buffer.step()` on
   the host scheduler. A batch result includes the source sequence range,
   coalesced count, and the SDK's mutation summary. Each step scans at
   most `eventsPerStep` events and calls `applyBatch` at most once.
   The transient operations list, telemetry map, and draft payload maps
   each hold at most `eventsPerStep` entries. The SDK's single batch can
   still do graph-sized work, including adjacency updates and cascades.
   A domain transaction expressed as several events can span steps.
3. A `request-snapshot` result gives the exact object to return to
   `buffer.acceptSnapshot(request, snapshot)` or
   `buffer.rejectSnapshot(request)`. Request a freshly captured full
   graph with a cursor that identifies precisely the source history it
   represents. `minimumCursor` gives the minimum acceptable cursor at
   request time. Further arrivals can raise that minimum while the
   request is in flight. Use the deadline with a monotonic clock and
   cancel the transport on timeout, reset, or teardown. Schedule calls
   outside synchronous SDK observers. Snapshot application is one
   graph-sized `reconcileGraph` transaction which preserves existing
   positions for compatible IDs. Bound individual messages, graph size,
   and any transport-side queue in the host.
4. Render `buffer.status()` as feed and store state. `current` means the
   accepted snapshot plus all observed consecutive events are reflected
   in the store. `draining` means consecutive deltas remain.
   `recovering` means the retained graph needs a new authority snapshot.
   `blocked` means automatic snapshot attempts stopped or the stream
   had an invalid sequence position. A successful SDK write does not
   acknowledge that every observer, view, or renderer caught up.
   After fixing the source or transport, call `reset()` for the same
   stream, then let `step()` request a fresh snapshot. A reset retains
   the last confirmed cursor and invalidates older request objects.

Only station load and link throughput are last-value samples. The
recipe matches IDs within their respective node and edge namespaces
using the store's numeric/string normalization. Every topology operation
ends a coalescing segment. Telemetry copies all untouched fields from
the current payload, including a new payload when the same ID was
removed and recreated in the batch. Invalid ordered mutations fail the
entire batch. A thrown error after the SDK version advances leaves the
source cursor unconfirmed and requests a new snapshot.

The capacity counts every waiting source event in a single queue,
including the tail received during recovery. When the queue overflows or
a gap is observed, it discards the old queue, raises the snapshot floor,
and starts a new consecutive tail at the incoming event.
`discardedEvents` counts tracked events explicitly abandoned (also on
reset or a failed batch); missing sequence numbers count as a gap
incident in `gaps`. `coveredBySnapshotEvents` counts still-retained
events whose sequences are supplied by an accepted snapshot.
`coalescedEvents` counts samples elided in successfully applied batches.
The request deadline and recovery status show the retry state and the
last completed recovery.

## Browser acceptance

Build the four public SDK packages used by the example and the local page.
Install Playwright Chromium if needed. The check uses a loopback server and
prints a summary. It writes a JSON report under `dist/` by default.

```sh
pnpm exec tsc -b packages/engine packages/interactions
pnpm exec vite build examples/performance/live-updates --config examples/performance/vite.config.ts --outDir ../../../dist/live-updates-browser --emptyOutDir --base ./
pnpm exec playwright install chromium
node examples/performance/live-updates/browser-check.mjs
GRAPHSPOTLIGHT_LIVE_TEST_TAIL_STALL=1 node examples/performance/live-updates/browser-check.mjs dist/live-updates-tail-stall.json
```

Set `GRAPHORA_CHROMIUM` to use an existing Chromium executable. To explore
the page manually, run `pnpm exec vite preview --outDir dist/live-updates-browser`
and open the printed local URL.

The browser run starts with 49 stations and 49 links. A Worker produces
30 ticks at a nominal 48 ms interval regardless of renderer scheduling.
The scenario includes one deliberate sequence gap and three bursts. Each
burst has 80 samples plus ordered topology events. A separate sequential
reducer applies every source event and supplies the final reference. The
Worker allows at most three unacknowledged transport packets. The
optional tail-stall run pauses the display thread for 600 ms and verifies
that the announced completion cursor triggers a bounded snapshot recovery
when the final transport packets are lost.

A real Canvas renderer draws throughput and station load. Playwright
changes the camera and a retained node's position, selects the inspection
station, follows a named control with Tab and Enter, and hovers repeatedly
while the feed runs. The check exercises filters and grouping separately
and checks camera, position, selection, panel and the open group across
compatible updates and full snapshots. The host opts in to pruning
selected and focused IDs against the source store following each successful
write. The removal of the inspection station clears its selection, focus
and details. IDs reused within one batch or inside a gap require a distinct
application identity when separate lifetimes matter.

The report includes graph size, nominal and observed rates, browser and
device context, buffer high-water mark, transport loss, snapshot attempts,
per-episode recovery and timing sample counts. Batch latency starts at the
oldest covered event's JS ingress and ends at the exact-version
`render:after`. A snapshot sample runs from request to the first draw
covering its committed version. A render may cover that version together
with later deltas. The report identifies both versions and counts skipped
exact matches. Input latency starts at trusted pointer or key capture in
the page and ends when the matching hover or focus is drawn. One Enter is
reported as a single observation. The following animation-frame callback
provides a second scheduling boundary. Both boundaries measure browser
work with `performance.now()`. They give no physical paint or device-wide
latency guarantee. Times are machine-dependent, while correctness gates
check the graph, scene state, bounded queues, and completed observations.

The [performance workbench](../README.md) documents the existing comparison
method for fixture, runtime, and measurement reporting.
