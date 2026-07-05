# Interactions Package

Package name: `@graphora/interactions`

Planned responsibility: pan, zoom, hover, click, drag, selection, keyboard handling, and future editing behaviors.

## Hover State

The first interaction primitive is framework-agnostic hover state. It converts
renderer pick results into immutable hover state without owning selection,
focus, drag, DOM listeners, or React behavior.

```ts
import { createHoverState, updateHoverFromPick } from '@graphora/interactions'

let hover = createHoverState()
const update = updateHoverFromPick(hover, renderer.pick(point, snapshot))

if (update.changed) {
  hover = update.state
}
```

Hover state tracks node and edge targets separately:

- `hoveredNodeId`
- `hoveredEdgeId`

Canvas and miss picks clear hover. Selection, focus, click handling, dragging,
and pointer listener lifecycle are intentionally left to later interaction
tasks.
