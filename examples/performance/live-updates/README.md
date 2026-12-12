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

Browser measurements and assertions about camera, selection, and expanded
groups belong to the follow-up for [#294](https://github.com/kwitosse/graphspotlight/issues/294).
The [performance workbench](../README.md) documents the existing comparison
method for fixture, runtime, and measurement reporting.
