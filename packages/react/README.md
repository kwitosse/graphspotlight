# React Package

## Start from the installed package

Import `Graph` and `GraphRef` from `@graphspotlight/react`. Its `package.json`
points to the public `dist/index.d.ts`; follow that declaration and its
re-exports for the exact props and callbacks in your installed version. Do
not import `dist/` paths directly. With a private preview, install the React,
core, engine, interactions, layouts, and renderer tarballs from the same
revision together. Match the documentation to the supplied `revision.txt`
or the source revision in `candidate.json`. Read the exact installed version
from this package's `package.json`.

The [preview install guide](https://github.com/kwitosse/graphspotlight/blob/main/docs/getting-started/isolated-consumers.md#lock-a-versioned-react-preview-with-npm)
lists every required tarball and the npm lockfile setup. Repository source links
require access to the matching source.

Give the graph host a nonzero height and width. Use stable node and edge IDs.
In a host app, keep the detail panel in app state and connect it with
`onSelectionChange`. Read `selectedNodeIds` or `selectedEdgeIds` there and map
back to the app's records. Check a real selection in the browser, not only a
successful typecheck.

`GraphResultList` binds the same framework-independent native presenter from
interactions. It accepts structural result state and an activation callback;
computation and selection stay outside. See [graph investigations](https://github.com/kwitosse/graphspotlight/blob/main/docs/concepts/graph-investigations.md)
and the React Explorer (`examples/react/explorer/`).

Package name: `@graphspotlight/react`

Planned responsibility: a thin React binding over the graph engine, focused on lifecycle, props, refs, and ergonomic event callbacks.

`createReactHtmlNodeLayer` adapts injected `createRoot`/`renderCard` callbacks to
the shared measured HTML-card lifecycle. Geometry, virtualization, input isolation
and measurement ownership stay framework-independent. See
[measured HTML nodes](https://github.com/kwitosse/graphspotlight/blob/main/docs/concepts/measured-html-nodes.md) and the
runnable React/vanilla example (`examples/react/html-nodes/`).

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

The [React integration guide](https://github.com/kwitosse/graphspotlight/blob/main/docs/getting-started/react.md) documents the options and callbacks.

Minimal usage:

```tsx
import * as React from 'react'
import { Graph } from '@graphspotlight/react'
import { createCircularLayout } from '@graphspotlight/layouts'

const graph = {
  nodes: [
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' }
  ],
  edges: [{ id: 'a-b', source: 'a', target: 'b', directed: true }]
}
const layout = createCircularLayout()

export function BasicGraph(): React.ReactElement {
  return (
    <Graph
      graph={graph}
      layout={layout}
      fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      style={{ width: '100%', height: 320 }}
    />
  )
}
```

The [React examples](https://github.com/kwitosse/graphspotlight/blob/main/examples/react) show the component in use.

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

## Source selectors and scoped extensions

`useGraphSelector(engine, selector, { isEqual? })` reads a pure selection from
the source snapshot (or null before connection). It uses React's external-store
subscription path and caches by engine, source version and selector identity.
The default comparison is `Object.is`; pass an equality function for equivalent
object selections. Unrelated source updates do not rerender the component when
its selected value stays equal. This first hook selects source state only.

```tsx
const count = useGraphSelector(
  engine,
  (snapshot) => snapshot?.nodes.length ?? 0
)

const factory = useCallback(
  () => ({
    id: 'source-observer',
    category: 'behavior' as const,
    activate({ engine, onCleanup }) {
      onCleanup(
        engine.on('graph:changed', (event) => console.log(event.version))
      )
    }
  }),
  []
)
useGraphExtension(engine, factory, { enabled: true })
```

Obtain the existing engine through `onReady`/`GraphRef.getEngine()`; neither hook
creates another engine or store. Stabilize a pure selector when useful and
stabilize the factory with `useCallback` to retain its installation. Each effect
setup must create a fresh extension instance. Enabled changes delegate to the
existing handle; replacement, engine destruction and unmount release it through
the engine's resource scope. Server rendering invokes pure selectors but never
subscribes or invokes extension factories. Supply matching initial state for
hydration. The callback example (`examples/react/callbacks/`)
demonstrates both hooks under StrictMode.

## Supported versions and render cost

Checked consumers (installed tarballs, 2026-11-27,
ADOPT-14 evidence):
React and React DOM 18.3.1, 19.0.0 and 19.3.1; Node.js 20, 22 and 24 for
server rendering and headless engine use; TypeScript 5.0 through 7.0 with
`moduleResolution` `Bundler` or `NodeNext`. TypeScript 4.9 works only with
`NodeNext`. The peer range is `^18.3.1 || ^19.0.0`; React 20 is not claimed
until a consumer check covers it.

Camera and hover changes do not rerender React: pan, zoom and pointer moves stay
inside the engine. `onHoverChange` fires once per hover target change, not per
pointer move. `onViewportChange` fires once per camera input event (wheel tick,
drag move). Mirroring either in parent state rerenders that parent and `<Graph>`
itself on each call (a cheap prop refresh; the engine is not rebuilt). Keep such
readouts in a small child component, or wrap app-owned panels in `React.memo`,
so details that do not depend on the camera stay untouched.

## Boundary Guardrails

Pointer gestures delegate to the same `@graphspotlight/interactions` controller as
vanilla DOM: single-touch node drag/pan, anchored two-touch pinch, cancellation
and optional long press. Use `interactive={{ touchOwnership: 'page' }}` to leave
browser scrolling/pinch untouched; graph ownership is the default. `onLongPress`
exposes an application menu/detail intent and renders no UI. Controlled selection
proposes changes through `onSelectionChange` until the parent supplies a new
selection. Nested forms/HTML layers retain pointer and wheel ownership. Physical
touch-device verification remains separate from Chromium emulation.

An accepted pointer press focuses the graph without scrolling, so keyboard
commands reach the graph after a mouse click or tap. HTML overlay controls keep
their native focus behavior. Use `focusOnPointerDown={false}` when the host owns
focus.

With `graphUpdatePolicy="preserve"`, equivalent graph snapshots keep the active
gesture and current node positions. Updates to a held target cancel its click
or drag. A region selection or group drag can defer a refresh until release
while it uses a captured snapshot. If another update arrives first, only the
latest graph is applied.

Set `interactive={{ edgeAutoPan: { edgeZonePx: 40, speedPxPerSecond: 720 } }}`
to pan during node drags and region selection near the surface edge. Defaults
apply when either option is omitted. Drag and region anchors remain tied to the
world while the camera moves.

React must stay an adapter over the engine. Do not implement graph
normalization, layout algorithms, renderer drawing, style resolution, viewport
math, or interaction algorithms in this package.

If wrapper implementation needs a missing runtime hook, prefer adding that hook
to the owning package instead of hiding it in React.

### Context menus and drag ownership

`onContextMenu` is a request to the host, not a menu implementation. Keyboard
requests (Menu key or Shift+F10) prefer the visible, in-view focused item, then
the last valid pointer-click target, then the canvas. Pointer requests still
hit-test at the pointer. To enable drag rollback or defer source refreshes, see
the [interaction policy guide](../interactions/README.md#drag-cancellation-live-data-and-region-input).
