---
title: Write a Custom Graph Layout
description: Write your own layout as a plain TypeScript object that reads a snapshot and returns positions, synchronously or in a worker.
---

# Author a custom layout

A custom layout is an ordinary TypeScript object implementing `GraphLayout`.
It reads an immutable snapshot and returns a plain result, synchronously or as a
promise. It does not create a store, engine, renderer, registry or React component.
The consuming application owns execution and publication.

```ts
import type { GraphLayout } from '@graphspotlight/layouts'

const legacy: GraphLayout = {
  name: 'keep-current',
  run(snapshot) {
    return { positions: [], bounds: snapshot.bounds }
  }
}
```

The engine and React also accept a shorter result. Annotate the layout with
`CustomGraphLayout` to leave out the `key` of each position and the `bounds`:

```ts
import type { CustomGraphLayout } from '@graphspotlight/layouts'

const diagonal: CustomGraphLayout = {
  name: 'diagonal',
  run(snapshot) {
    return {
      positions: snapshot.nodes.map(({ id }, index) => ({
        id,
        position: { x: index * 80, y: index * 60 }
      }))
    }
  }
}
```

The engine derives each key from the `id` and computes the bounds from all placed
nodes. Return `key` and `bounds` if other code runs the layout without an engine,
for example a pipeline stage or a layout Worker.

The optional second argument adds renderer-neutral world-space measurements,
effective output requests and, for an opted-in author, an abort signal. Existing
one-argument layouts remain valid. `LayoutInput` accepts public Core snapshots
with or without adjacency and has an optional typed `view` identity when an
engine supplies a transformed visible view.

## Start with domain accessors

The compiled reference module at `examples/shared/custom-layouts.ts` is
application-owned teaching code, **not an additional GraphSpotlight package API**.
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
`GraphLayout`. Their source and compiler fixture under `examples/shared/`
contain no Engine, React or private package imports. They are a bounded example,
not a replacement for specialized DAG, force, routing or incremental algorithms.

## Supply measured bodies explicitly

Configure the measured object on the application's existing engine, then install
current geometry and run it:

```ts
import { createGraphEngine } from '@graphspotlight/engine'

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

## Make room for open groups

When groups are open, `context.groups` lists them. Without open groups it is
undefined. Each entry has these fields:

- `id` and, inside another open group, `parentId`
- `nodeKeys`: all nodes in the box, including those of groups inside it
- `padding`: the room that the box needs around these nodes, with its border,
  name and button

This layout gives every group a row of its own:

```ts
const rows: CustomGraphLayout = {
  name: 'rows',
  run(snapshot, context) {
    const groups = context?.groups ?? []
    return {
      positions: snapshot.nodes.map(({ id, key }, index) => ({
        id,
        position: {
          x: index * 80,
          y: 160 * groups.findIndex((group) => group.nodeKeys.includes(key))
        }
      }))
    }
  }
}
```

Set `capabilities.groups` to `true` together with `nodeGeometry: 'optional'` when
the layout needs node sizes to keep boxes apart. The engine then measures the
nodes before a run with open groups. The layout has to return the `provenance` of
that geometry. A layout pipeline passes the groups to its stages, and
`createLayoutWorkerInput` copies them for a Worker.

### Recognize closed groups

A closed group is a single node of the snapshot. `context.closedGroups` tells you
which nodes these are. Without closed groups it is undefined. Each entry has these
fields:

- `id`, `label` and, inside an open group, `parentId`
- `nodeKey`: the `key` of the node that stands for the group
- `memberKeys`: all nodes inside, which are not part of the snapshot

This layout puts closed groups in a row of their own and leaves more room around
the ones with many members:

```ts
const groupsFirst: CustomGraphLayout = {
  name: 'groups-first',
  run(snapshot, context) {
    const members = new Map(
      context?.closedGroups?.map(({ nodeKey, memberKeys }) => [
        nodeKey,
        memberKeys.length
      ])
    )
    const next = { groups: 0, nodes: 0 }
    return {
      positions: snapshot.nodes.map(({ id, key }) => {
        const size = members.get(key)
        const row = size === undefined ? 'nodes' : 'groups'
        const x = next[row]
        next[row] += 80 + 4 * (size ?? 0)
        return { id, position: { x, y: row === 'groups' ? 0 : 160 } }
      })
    }
  }
}
```

A pipeline and `createLayoutWorkerInput` pass these on as well.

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

People and applications can [pin nodes](./common-tasks.md#pin-nodes-so-that-they-stay-in-place)
in the engine. Your layout does not have to know: after the run, the engine moves
the picture to the pins and other nodes out of the way. To arrange the other nodes
around them yourself, read `context.fixedNodes`. It lists the `id`, `key` and
`position` of each pinned node in view. Return these positions unchanged.

The reference has pins of its own. Its typed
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
guards. A late result cannot simply be applied to newer accepted state. The per-call `startLayout` API owns its own execution handles. The examples and
installed consumer here use the configured `runLayout` and do not introduce a
second runner or cancel API.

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
