# React Package

`GraphResultList` binds the same framework-independent native presenter from
interactions. It accepts structural result state and an activation callback;
computation and selection stay outside. See [graph investigations](../../docs/concepts/graph-investigations.md)
and the [React Explorer](https://graphora.194.164.194.141.sslip.io/react/explorer/).

Package name: `@graphora/react`

Planned responsibility: a thin React binding over the graph engine, focused on lifecycle, props, refs, and ergonomic event callbacks.

`createReactHtmlNodeLayer` adapts injected `createRoot`/`renderCard` callbacks to
the shared measured HTML-card lifecycle. Geometry, virtualization, input isolation
and measurement ownership stay framework-independent. See
[measured HTML nodes](../../docs/concepts/measured-html-nodes.md) and the
[runnable React/vanilla example](https://graphora.194.164.194.141.sslip.io/react/html-nodes/).

## V0.1 API

The first public component is `<Graph />`.

It:

- create a `CanvasGraphRenderer` by default
- create and mount a `GraphEngine`
- load raw graph input through engine APIs
- pass layouts, theme input, and interaction styles through public engine and
  renderer contracts
- apply a controlled `highlight` prop through a dedicated interaction update
  without remounting the engine or replacing hover and selection state
- wire React DOM events into public interaction helpers
- expose callback props for graph events, viewport changes, selection, hover,
  clicks, and node drag
- expose a small ref for engine-backed operations such as `runLayout`,
  `fitToView`, `setViewport`, `render`, and selection updates
- destroy the engine during unmount, including React Strict Mode cleanup paths

The detailed contract lives in `product/specs/react-api-design.md`.

Minimal usage:

```tsx
import { Graph } from '@graphora/react'
import { createCircularLayout } from '@graphora/layouts'

export function BasicGraph() {
  return (
    <Graph
      graph={{
        nodes: [
          { id: 'a', label: 'Alpha' },
          { id: 'b', label: 'Beta' }
        ],
        edges: [{ source: 'a', target: 'b', directed: true }]
      }}
      layout={createCircularLayout()}
      fitToViewOnLayout
    />
  )
}
```

Real React examples and callback docs are tracked separately in `TASK-062`.

For filtered or otherwise derived graph props, opt into spatial-memory updates:

```tsx
<Graph graph={visibleGraph} layout={layout} graphUpdatePolicy="preserve" />
```

With `preserve`, graph prop changes retain positions by normalized node ID and
leave the viewport unchanged. Incoming finite `node.position` values remain
authoritative. Newly seen nodes receive deterministic positions near known
neighbors. The cache lives only for the mounted component instance and survives
renderer recreation; call `ref.current?.clearPositionMemory()` to clear it.
Changing the `layout` prop or calling `runLayout()` remains an explicit relayout,
and controlled `viewport` props remain authoritative. Omitting the policy keeps
the existing `relayout` behavior for graph prop changes.

## Boundary Guardrails

Pointer gestures delegate to the same `@graphora/interactions` controller as
vanilla DOM: single-touch node drag/pan, anchored two-touch pinch, cancellation
and optional long press. Use `interactive={{ touchOwnership: 'page' }}` to leave
browser scrolling/pinch untouched; graph ownership is the default. `onLongPress`
exposes an application menu/detail intent and renders no UI. Controlled selection
proposes changes through `onSelectionChange` until the parent supplies a new
selection. Nested forms/HTML layers retain pointer and wheel ownership. Physical
touch-device verification remains separate from Chromium emulation.

React must stay an adapter over the engine. Do not implement graph
normalization, layout algorithms, renderer drawing, style resolution, viewport
math, or interaction algorithms in this package.

If wrapper implementation needs a missing runtime hook, prefer adding that hook
to the owning package instead of hiding it in React.
