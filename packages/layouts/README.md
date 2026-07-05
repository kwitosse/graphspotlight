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
import { createCircularLayout } from '@graphora/layouts'

const store = createGraphStore({
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
})
const layout = createCircularLayout({ radius: 160 })
const result = layout.run(store.snapshot())

console.log(result.positions)
console.log(result.bounds)
```

The default circular layout uses center `{ x: 0, y: 0 }`, radius `100`, start
angle `0`, and counterclockwise ordering. Multi-node graphs are positioned in
snapshot order. Empty graphs return no positions and `bounds: null`; a
single-node graph is placed at the configured center.

Layout results are intended to be applied by engine/store integration in later
work. This package only computes positions.
