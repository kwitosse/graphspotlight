# Runtime diagnostics

Read engine state to find out why a graph is not updating or rendering. The read
returns counts and statuses without rendering, picking or evaluating filters.

```ts
import { createGraphDiagnostics } from '@graphspotlight/engine'

const state = engine.getDiagnostics()
const withReports = engine.getDiagnostics({ rendererReports: true })
const diagnostics = createGraphDiagnostics(engine) // disabled; no listener/clock
diagnostics.enable() // counters only; timing remains off
const observed = diagnostics.snapshot()
diagnostics.disable()
diagnostics.dispose()
```

The engine read returns source and committed-view versions/counts, stale/current
view status, mount/destroy state, pending/current rendering, active layout count,
animation/simulation state, motion owners and actual extension registry counts.
It exposes no source IDs, labels, business data, layout names, error objects, DOM
references or worker handles. A stale view keeps last committed counts distinct
from current source counts. After destroy source/view metadata is explicitly
`null`: reads never touch disposed views or report later external store changes
as final engine data. A read inside cleanup can observe cleanup in progress.

Explicit renderer inspection copies only fixed count/status fields from existing
label/crossing/flow reports. It does not paint, refresh reports, measure text or
traverse item arrays. Unsupported, unavailable, thrown, malformed, reentrant and
superseded reads have distinct statuses. These are last-produced facts, not proof
of current physical paint. A getter changing engine state invalidates inspection;
later renderer getters are skipped after detected mutation or destruction.

## Optional observed intervals

```ts
const diagnostics = createGraphDiagnostics(engine, {
  enabled: true,
  timings: true,
  maxEntries: 32 // valid range 1–256
})
console.log(diagnostics.snapshot()) // application-owned action; no polling
diagnostics.reset()
diagnostics.dispose()
```

Timing is independently opt-in: lifecycle-observation wall intervals include
scheduler/observer delays and are neither CPU nor physical-paint measurements.
Only starts actually observed after enable can produce durations. Missing starts,
invalid/throwing clocks or backwards time yield `null`. No duration is compared
with performance budgets. No telemetry, background polling, timer or prototype
instrumentation is installed.

The recorder retains at most `maxEntries` scalar history entries and the same
number of pending intervals, reporting evictions, timing overflow and clock
errors. Disable unsubscribes and clears incomplete intervals. Reset clears
history/counters without canceling jobs. An enabled recorder observes engine
destruction and disposes; a disabled controller has no listener and remains
app-owned until explicitly disposed. Dispose releases engine, clock callback
and unsubscribe references even after cleanup errors. Only already read scalar
state/history remains. No listener can be reacquired after disposal.

The [exploration example](../../vanilla/exploration/index.html)
offers explicit read and record actions in its optional diagnostics section.
React applications can use the same public controller via their engine ref;
there is no second React graph store or mandatory debug UI.

For a support report, use the [synthetic reproduction workflow](../support-reproduction.md).
It checks actual layout outcomes and exports a bounded packet that you review before sharing.

For a bounded application-owned UI, see the
[local integration inspector](../guides/integration-inspector.html). Its known
fixture contributes explicit filter/fill evidence and layout-reason correlation;
the engine scalar snapshot itself does not expose arbitrary style provenance.
