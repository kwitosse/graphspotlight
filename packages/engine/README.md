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

Layout integration is still intentionally narrow for the V0.1 orchestration
slice:

```ts
import type { GraphEngineRenderer, GraphEngineLayout } from '@graphora/engine'
```

Dedicated renderer, layout, interaction, viewport, and React work should extend
their own packages rather than expanding this package into an application SDK.
