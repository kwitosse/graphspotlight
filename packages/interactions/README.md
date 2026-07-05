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

## Selection State

Selection state is also framework-agnostic and stores node and edge IDs
separately. It does not require edge picking to be implemented, and it does not
own click handling, keyboard shortcuts, selected styling, hover, focus, or drag
state.

```ts
import {
  createSelectionState,
  selectItem,
  toggleSelection
} from '@graphora/interactions'

let selection = createSelectionState()
selection = selectItem(selection, { type: 'node', nodeId: 'a' }).state
selection = toggleSelection(selection, { type: 'edge', edgeId: 'ab' }).state
```

Selection helpers return `{ state, previousState, changed }`, so integrations
can skip redraws for idempotent operations. Selected IDs are duplicate-free,
in deterministic insertion order, and frozen.

Use `selectionToInteractionRenderState(selection)` when a renderer snapshot
needs the selected node and edge arrays. Visual selected styling is still owned
by later styling work.
