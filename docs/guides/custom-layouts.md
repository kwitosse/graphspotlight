# Author a custom layout

A custom layout is an ordinary TypeScript object implementing `GraphLayout`.
It reads an immutable snapshot and returns a plain result, synchronously or as a
promise. It does not create a store, engine, renderer, registry or React component.
The consuming application owns execution and publication.

```ts
import type { GraphLayout } from '@graphora/layouts'

const legacy: GraphLayout = {
  name: 'keep-current',
  run(snapshot) {
    return { positions: [], bounds: snapshot.bounds }
  }
}
```

The optional second argument adds renderer-neutral world-space measurements,
effective output requests and, for an opted-in author, an abort signal. Existing
one-argument layouts remain valid. `LayoutInput` accepts public Core snapshots
with or without adjacency and has an optional typed `view` identity when an
engine supplies a transformed visible view.

## Start with domain accessors

The compiled reference module at `examples/shared/custom-layouts.ts` is
application-owned teaching code, **not an additional Graphora package API**.
Copy it into your application to compare a small preset with a measured layout:

```ts
import type { LaneLayoutOptions } from './custom-layouts.js'
import {
  createAccessorLaneLayout,
  createMeasuredLaneLayout,
  createAsyncMeasuredLaneLayout
} from './custom-layouts.js'

interface Deployment {
  environment: string
  rolloutOrder: number
}

const options: LaneLayoutOptions<Deployment> = {
  lane: (node) => node.data?.environment ?? 'unassigned',
  order: (node) => node.data?.rolloutOrder ?? 0,
  rowGap: 24,
  laneGap: 64,
  controlledNodeKeys: ['gateway']
}

const preset = createAccessorLaneLayout(options)
const measured = createMeasuredLaneLayout(options)
const cooperative = createAsyncMeasuredLaneLayout(
  options,
  () => new Promise<void>((resolve) => setTimeout(resolve, 0))
)
```

The preset uses explicit 80-by-40 cells. The measured variants use actual body
width/height and asymmetric padding, so a tall deployment reserves more row
space and a wide deployment expands its lane. Environment, order and normalized
key determine ordering, using stable code-unit comparison instead of locale
sorting. Each accessor runs once per node. Edges and source domain data stay
unchanged.

Keep accessors pure and captured configuration stable for a run. If a callback's
external configuration changes, use the same explicit app-owned abort/restart
policy as for changed pins; a source-version token cannot detect arbitrary
mutable closure state.

The factories retain concrete sync/async return types while satisfying
`GraphLayout`. Their [source and compiler fixture](https://github.com/kwitosse/graph-tool-research/tree/main/graph-library/examples/shared)
contain no Engine, React or private package imports. They are a bounded example,
not a replacement for specialized DAG, force, routing or incremental algorithms.

## Supply measured bodies explicitly

Configure the measured object on the application's existing engine, then install
current geometry and run it:

```ts
import { createGraphEngine } from '@graphora/engine'

const engine = createGraphEngine({ graph, layout: measured })
engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))
await engine.runLayout() // no camera fitting unless explicitly requested
```

The author module imports only public layout contracts and optional core types;
`createGraphEngine` belongs to the consuming application. An existing HTML-node
integration can already supply runtime body measurements to the engine. An
application can also explicitly call `updateNodeMeasurements` before creating
geometry. A layout must not reach into DOM or a renderer to invent measurements.
This example arranges node bodies; it does not promise screen-sized label
separation at every zoom or font readiness.

Declare `capabilities.nodeGeometry:'required'` when measurements are essential.
The engine rejects missing coverage before invoking the layout. The reference
also validates direct calls using public `freezeLayoutGeometrySnapshot`, checks
graph/view identity and exact owner coverage, and returns the supplied geometry
provenance. Style and metric revisions matter even if the source version stays
the same. Ordinary Core snapshots have no visible-view identity.

## Preserve IDs, partial patches and complete bounds

Copy each input node's `id` **and** `key` verbatim. Keys normalize Core lookup
identity, but result validation requires the exact owner tuple. A numeric ID
must remain numeric in the result; an empty string ID/key is valid. Do not use
truthy-key checks, array indexes or labels as identity.

`positions` is a patch. Omitted owners retain accepted coordinates; no position
is deleted. Hidden source positions remain untouched, and visible synthetic
groups are separate owners rather than instructions to move all their members.
Do not infer source ownership from an ID match.

Bounds describe the **whole final arrangement**, including retained positioned
nodes. The measured reference unions body rectangles plus all four padding
sides. A distant controlled node therefore still enlarges the bounds even
though it is absent from the position patch. Width and height must equal the
corresponding coordinate differences, and all intermediate arithmetic must remain
finite. Empty measured graphs return `positions:[]` and `bounds:null`.

The engine checks finite coordinates, duplicate/unknown owners, consistent bounds
and current provenance before publication. It does not prove that a finite,
consistent bound contains every body or that an arrangement has no overlaps.
The reference tests complete padded coverage independently. Legacy position-only
layouts retain their center/point-bounds behavior. Route and label extents do
not automatically enlarge those bounds.

## Hard pins belong to the application

`LayoutRunContext` has no generic pin policy. The reference's own typed
`fixedNodeKeys` and `controlledNodeKeys` are application options. They override
automatic placement, are copied before work, and are omitted from the patch.
An active pin without a position rejects. Unknown pin keys are ignored when
they are absent from the current visible view.

Arbitrary pinned coordinates can conflict with domain lanes. Hard coordinates
win; this example does not claim globally collision-free output around them.
If needed, explicitly compose [measured separation](./layouts.md) with fixed
keys and handle residual/work-limit diagnostics. Do not move a controlled node
silently to improve layout quality.

## Run async work through the existing engine boundary

The asynchronous reference declares `abortSignal:true`, checks that per-run
signal around each yield and uses an application-supplied yielding function.
It yields after the first record and then every 128 record steps. Node input is
capped at 10000 by default and 100000 at most; pin inputs and geometry labels have
separate 100000-entry ceilings. Geometry freezing and primitive sorting are
bounded-input synchronous phases, not preemptible phases. Arbitrary accessor
execution or a never-settling foreign yield remains application-owned work.

Use configured `engine.runLayout()` to obtain source/view/geometry and newer-run
guards. A late result cannot simply be applied to newer accepted state. The
per-call `startLayout` API requires the separately integrated LAY-01 engine
slice and owns its own execution handles. The examples and installed consumer
here use baseline configured `runLayout` and do not depend on that slice or
introduce a second runner/cancel API.

If application-owned pins or control policy change during a run, explicitly
invalidate that application's job and run again with newly captured options.
The example accepts the existing `context.signal`; an app wrapper can combine
its own AbortSignal with the engine's signal and retire only its own work. Do
not abort or dispose a shared layout object as if it were engine-owned.
Merely starting a drag without changing coordinates is not a generic pin
guarantee of the baseline `runLayout` contract.

Calling `layout.run(snapshot, context)` directly remains useful for pure
computation and author tests. Following it later with an unchecked
`engine.applyLayoutResult(result)` is a manual application boundary, not guarded
async orchestration. The author code never writes source positions itself.

## Optional routes and label stages

The reference returns positions only and declares no route/label capabilities.
Default output requests ignore those stages. Unsupported required output rejects
before author work; supported requested stages must return explicit replace or
clear updates. Omission and clear mean different things. Inspect the effective
request passed by the engine: optional stages without geometry can be downgraded
to ignored.

See [layout stage ownership](../concepts/layout-artifacts.md),
[incremental layout](../concepts/incremental-layout.md) and
[worker execution](./layouts.md). The existing offline artifact consumer compiles
and runs the same sync/async author module outside the monorepo using installed
package roots, rather than source aliases or private validator imports.

The [archived installed-consumer report](../evidence/custom-layout-authoring-2026-11-18/consumer-report.json)
records clean revision `669fdc68`, Node 22.23.5 and pnpm 11.7.0, with 14 fresh
guarded imports and 31 actual tarballs. The unchanged example module and compiler
fixture pass strict NodeNext against installed declarations without skipLibCheck.
Actual sync/async execution verifies numeric/empty IDs, partial patches, measured
full bounds, retained pins and explicit app cancellation. The async yield has a
positive control; cancellation leaves source coordinates/version unchanged.
Default TypeScript DOM declarations are present, so this is a guarded Node runtime
and installed-types proof, not a DOM-free declaration or browser certification.
