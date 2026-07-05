# Engine Package

Package name: `@graphora/engine`

Responsibility: framework-agnostic runtime orchestration for Graphora.

The engine creates or accepts a `GraphStore`, exposes core graph selectors and
event subscriptions, coordinates renderer and layout lifecycle hooks, and
owns teardown cleanup. It does not implement rendering, layout algorithms,
interactions, viewport math, or React behavior.

## Minimal Usage

```ts
import { createGraphEngine } from '@graphora/engine'

const engine = createGraphEngine({
  graph: {
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ source: 'a', target: 'b' }]
  }
})

engine.on('graph:changed', (event) => {
  console.log(event.version)
})

engine.mount(container)
engine.loadGraph({ nodes: [{ id: 'next' }] })
engine.destroy()
```

Renderer integrations use the public `GraphRenderer` contract from
`@graphora/renderer`. `GraphEngineRenderer` remains as a compatibility type
alias, not a separate renderer API. The engine adapts core graph snapshots into
renderer-ready `RenderSnapshot` values before calling `renderer.render`.

Layout integrations use the public `GraphLayout` contract from
`@graphora/layouts`. `GraphEngineLayout` remains as a compatibility type alias,
not a separate engine-owned layout API. Layout execution is explicit:

```ts
import { createGraphEngine } from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'

const engine = createGraphEngine({
  graph: {
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ source: 'a', target: 'b' }]
  },
  layout: createCircularLayout()
})

await engine.runLayout({ fitToView: true })
```

`runLayout()` calls the configured layout with the current graph snapshot,
applies the returned positions through `GraphStore.updateNodePosition`, and
returns the applied result metadata. `applyLayoutResult(result)` is available
when callers run a layout themselves. It validates that every result node still
exists by public id and internal key before mutating the store, so stale or
unknown layout results fail clearly instead of partially applying.

Viewport state can be read or updated without reaching into the renderer:

```ts
const viewport = engine.getViewport()

engine.setViewport({
  center: { x: viewport.center.x, y: viewport.center.y },
  zoom: 2
})
```

Dedicated renderer, layout, interaction, viewport, and React work should extend
their own packages rather than expanding this package into an application SDK.
