---
title: Graph Engine Lifecycle
description: How the engine connects graph data, renderer and layouts, and how mount, render, resize and teardown work.
---

# Engine lifecycle

The engine connects a `GraphStore` to a renderer and layouts and manages mount, render, resize and teardown. Use it directly, or through the framework bindings, whenever a graph has to be shown or driven.

It owns or accepts the store, adapts graph snapshots into renderer snapshots, coordinates layout execution and tracks viewport state.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const engine = createGraphEngine({
  graph,
  renderer: new CanvasGraphRenderer(),
  layout: createCircularLayout(),
  viewport: createViewport({ width: 640, height: 360 })
})

engine.mount(container)
await engine.runLayout({ fitToView: true })
```

Applications can observe engine work without mixing it into the core graph
mutation stream:

```ts
const unsubscribe = engine.onAnyLifecycle((event) => {
  status.textContent = event.type
})

engine.onLifecycle('layout:completed', (event) => {
  console.log(
    `Applied ${event.appliedNodeCount} nodes at v${event.appliedVersion}`
  )
})
```

## Typical engine flow

1. Create a graph store directly or pass raw graph data to `createGraphEngine`.
2. Provide a renderer, layout, viewport, theme, and interaction styles as
   needed.
3. Mount the engine into an `HTMLElement`.
4. Run a layout or apply positions.
5. Mutate graph data through the engine/store.
6. Update viewport or interaction state through engine methods.
7. Unmount or destroy the engine when the view is no longer needed.

## Rendering

### Test engine state without Canvas

Omit the renderer when testing graph data, viewport state, selection or
logical focus. A DOM emulator such as jsdom can host the optional native
companion beside this engine. Engine state and companion controls are
available without a Canvas context.

```ts
import {
  createGraphExploration,
  attachGraphCompanion
} from '@graphspotlight/interactions'

const engine = createGraphEngine({ graph, resizeObserverFactory: null })
engine.resize({ width: 640, height: 360 })
const exploration = createGraphExploration(engine)
const detach = attachGraphCompanion(itemsElement, exploration)
// Exercise the native controls, then release test resources.
detach()
exploration.destroy()
engine.destroy()
```

Supply a viewport size explicitly when the emulator has no layout. Tests of
Canvas drawing, pixel output and renderer-backed picking need a renderer.
`CanvasGraphRenderer.mount()` requires a real 2D context and throws if
`getContext('2d')` returns null. Use a browser for those checks. The SDK
regression uses Happy DOM with a null 2D context and verifies both paths.

Mounted engines schedule renderer updates through render invalidation. Graph
changes, viewport updates, layout application, interaction changes, and resize
changes request a render. Pending renders are coalesced so repeated updates do
not force immediate draw calls for every small change.

`render()` is still available as an immediate escape hatch for tests and tightly
controlled integrations.

One requested frame emits `render:scheduled`. Further invalidations join that
frame, and `render:before`/`render:after` expose the complete set of reasons.
An immediate `render()` consumes pending reasons and cancels the scheduled
handle. Rendering never starts layout work. Errors while creating the immutable
render snapshot or drawing emit `render:error` and still propagate to the
caller or scheduler.

## Layout execution

`runLayout()` calls the configured layout with the current core graph snapshot,
applies returned positions atomically through the store's bulk position update,
and can fit the viewport to the resulting bounds.

Use `applyLayoutResult(result)` when the app runs a layout itself. The engine
validates public IDs and internal keys before mutating positions, so stale or
unknown layout results fail clearly instead of partially applying.

Each `layout:started` has one terminal event: `layout:completed`,
`layout:stale`, `layout:cancelled`, or `layout:error`. Newer runs cancel older
runs, graph mutations make pending results stale, and destroy cancels them.
These transitions settle the public `runLayout()` promise promptly. GraphSpotlight
cannot stop arbitrary work hidden behind an adapter promise, so that computation
may continue, but a late result cannot apply and a late rejection is consumed.

A stopped run rejects with an error named `AbortError`. Its `reason` is
`cancelled`, `superseded`, `graph-changed`, `view-changed`, `geometry-changed` or
`destroyed`. The layouts reject the same way when used without an engine. Use the
type guard to keep these apart from real failures:

```ts
import { isLayoutAbortError } from '@graphspotlight/engine'

try {
  await engine.runLayout()
} catch (error) {
  if (!isLayoutAbortError(error)) showError(error)
}
```

Layout positions publish atomically. Core position and graph events occur
before `layout:completed`; its `appliedVersion` identifies that publication.
Viewport fitting is computed and installed before position events, so a
subscriber that changes the viewport during publication keeps its newer value.

## Listeners and reentrant calls

Lifecycle listeners are notifications. Their exceptions go to the optional
`lifecycleObserverErrorHandler`; without one, the platform reporter or an
asynchronous throw makes the failure visible while engine state continues.

A listener may mutate graph or viewport state, start another layout, render,
unmount, or destroy. Reentrant layout starts wait until the current event has
reached its subscribers. Reentrant `render()` does not recurse, and mutations
during a draw request one later coalesced frame. Unmount or destroy during
`render:before` prevents the renderer call. `engine:destroyed` is delivered
once as the final lifecycle event, after required layout terminal delivery.

## Resize and teardown

`mount(container)` reads the container size when possible, resizes the renderer,
and schedules the first render. When `ResizeObserver` exists, the engine watches
the container and updates renderer size and viewport dimensions.

`unmount()` and `destroy()` cancel pending renders and disconnect resize
observation. `destroy()` is the final cleanup path.

Renderer cleanup failures propagate after all cleanup attempts and the final
destroy notification. Calling `destroy()` again is a no-op.

## What the engine does not do

The engine does not implement drawing algorithms, layout algorithms, DOM
interaction listeners, React behavior or custom command systems. It owns explicit
[simulation transactions](./continuous-simulation.md); the numerical session and
optional Worker remain in the layouts package.

Layouts that declare `capabilities.abortSignal:true` receive an engine-owned
`LayoutRunContext.signal`, bound before Started fanout. Stale inputs,
supersession, destroy and error abort before terminal observers. Reentrant abort
listeners cannot duplicate a terminal or deliver it after `engine:destroyed`.
Successful completion releases controller ownership without cancellation. Legacy
layouts allocate no controller and keep their existing context shape. Worker
transports must remove the signal from their wire DTO; GraphSpotlight's concrete force
adapter does so and releases the listener on every terminal path.
