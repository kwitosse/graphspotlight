# Incremental layout

Use `createIncrementalLayout` when adding neighbors or rearranging a small part
of an existing view. Positioned nodes remain hard anchors by default; missing
positions are seeded near visible neighbors and refined with a local force pass.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createIncrementalLayout } from '@graphspotlight/layouts'

const layout = createIncrementalLayout({
  movableNodeKeys: ['new-service', 'related-service'],
  controlledNodeKeys: ['gateway'],
  stabilityStrength: 0.2,
  iterations: 80
})
const engine = createGraphEngine({ graph, renderer, layout })
await engine.runLayout()
```

All nodes outside the movable subset remain exact anchors. `fixedNodeKeys` and
`controlledNodeKeys` override movable membership. A fixed node with no position
rejects the run. Keys absent from the current visible graph are ignored, so
filters and collapsed groups do not require rewriting all constraints.

`stabilityStrength` is a soft attraction to prior coordinates, from zero to one.
It does not guarantee a maximum displacement or route quality. New nodes use
deterministic neighbor-frontier placement; disconnected nodes seed near `origin`.
Collision forces are approximate. Use measured no-overlap or routing as separate
explicit stages when those stronger outcomes are required.

`regions` constrain sets of node keys to rectangles in world coordinates. Supply
group/application bounds explicitly. Overlapping regions intersect; measured
node dimensions and padding shrink the valid center area. A rectangle too small
for a node, or a fixed point outside its rectangle, fails before applying any
result. The solver never silently moves controlled coordinates to resolve a
conflict. This is not an automatic nested-group packing algorithm.

The result contains only released node patches, with bounds for the complete
visible arrangement. Source store records are never mutated by the layout.
Engine application preserves hidden source positions and writes synthetic group
positions only to view-owned memory. Expanding groups restores their members;
explicitly release those members for a subsequent local layout. The composable
filters example includes “Arrange Frontend and keep Web in place” after expansion.

Runs yield every eight ticks, allowing `cancel()`, `dispose()`, newer runs and
`setOptions()` to supersede pending computation. This is chunked CPU work on the
calling thread. `runLayout()` additionally rejects results if source data, view
filters or collapsed groups change during computation. Use the engine boundary
for asynchronous application rather than applying a result to an unchecked newer
snapshot. Camera state remains unchanged unless fitting is explicitly requested.

For canonical ID ordering and verified hard displacement/world-axis constraints,
opt into the [stable incremental profile](./stable-incremental-layout.md).
`stabilityStrength` alone remains a soft force.
