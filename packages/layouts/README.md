# Layouts Package

Package name: `@graphora/layouts`

Responsibility: renderer-independent layout interfaces, built-in layout
implementations, and future async or worker-backed layout execution.

## Public Contract

Layouts consume immutable graph snapshots from `@graphora/core` and return plain
layout result objects. They do not mutate `GraphStore`, mount DOM nodes, or
depend on renderer, interaction, or React packages.

```ts
import { createGraphStore } from '@graphora/core'
import { createCircularLayout, createForceLayout } from '@graphora/layouts'

const store = createGraphStore({
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  edges: [{ source: 'a', target: 'b' }]
})
const layout = createCircularLayout({ radius: 160 })
const result = layout.run(store.snapshot())

console.log(result.positions)
console.log(result.bounds)

const forceLayout = createForceLayout({
  iterations: 120,
  linkDistance: 80,
  chargeStrength: -120,
  center: { x: 0, y: 0 }
})
const forceResult = forceLayout.run(store.snapshot())
```

The default circular layout uses center `{ x: 0, y: 0 }`, radius `100`, start
angle `0`, and counterclockwise ordering. Multi-node graphs are positioned in
snapshot order. Empty graphs return no positions and `bounds: null`; a
single-node graph is placed at the configured center.

The force layout runs a bounded `d3-force` simulation behind the same public
`LayoutResult` contract. It uses existing node positions as initial positions
when available, deterministic fallback positions otherwise, and graph edges as
link forces. The V0.1 option surface is intentionally small:

- `iterations`: fixed simulation ticks, default `120`
- `center`: target center, default `{ x: 0, y: 0 }`
- `linkDistance`: desired linked-node distance, default `80`
- `chargeStrength`: many-body strength, default `-120`
- `centerStrength`: x/y centering strength, default `0.08`
- `collisionRadius`: optional collision radius, default `0`
- `seed`: deterministic random source seed, default `1`

Layout results are intended to be applied by engine/store integration in later
work. This package only computes positions.
