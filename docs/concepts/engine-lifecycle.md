# Engine Lifecycle

The engine is the center of the runtime. It owns or accepts a `GraphStore`,
adapts graph snapshots into renderer snapshots, coordinates layout execution,
tracks viewport state, and handles mount/render/resize/teardown lifecycle.

```ts
import { createGraphEngine } from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'

const engine = createGraphEngine({
  graph,
  renderer: new CanvasGraphRenderer(),
  layout: createCircularLayout(),
  viewport: createViewport({ width: 640, height: 360 })
})

engine.mount(container)
await engine.runLayout({ fitToView: true })
```

## Engine-First Flow

1. Create a graph store directly or pass raw graph data to `createGraphEngine`.
2. Provide a renderer, layout, viewport, theme, and interaction styles as
   needed.
3. Mount the engine into an `HTMLElement`.
4. Run a layout or apply positions.
5. Mutate graph data through the engine/store.
6. Update viewport or interaction state through engine methods.
7. Unmount or destroy the engine when the view is no longer needed.

## Rendering

Mounted engines schedule renderer updates through render invalidation. Graph
changes, viewport updates, layout application, interaction changes, and resize
changes request a render. Pending renders are coalesced so repeated updates do
not force immediate draw calls for every small change.

`render()` is still available as an immediate escape hatch for tests and tightly
controlled integrations.

## Layout Execution

`runLayout()` calls the configured layout with the current core graph snapshot,
applies returned positions through `GraphStore.updateNodePosition`, and can fit
the viewport to the resulting bounds.

Use `applyLayoutResult(result)` when the app runs a layout itself. The engine
validates public IDs and internal keys before mutating positions, so stale or
unknown layout results fail clearly instead of partially applying.

## Resize And Teardown

`mount(container)` reads the container size when possible, resizes the renderer,
and schedules the first render. When `ResizeObserver` exists, the engine watches
the container and updates renderer size and viewport dimensions.

`unmount()` and `destroy()` cancel pending renders and disconnect resize
observation. `destroy()` is the final cleanup path.

## Current Boundary

The engine does not implement drawing algorithms, layout algorithms, DOM
interaction listeners, React behavior, or custom command systems. Those belong
to renderer, layouts, interactions, React, or app code.
