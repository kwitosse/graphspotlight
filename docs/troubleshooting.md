---
title: 'Troubleshooting: Blank or Overlapping Graphs'
description: 'Fix common problems with a graph: a blank canvas, overlapping nodes, missing packages, rejected layouts and input that does not respond.'
---

# Troubleshooting

Fix common problems: unresolved packages, a blank Canvas, rejected layouts and
unresponsive input. These checks cover the npm alpha and local source checkouts.

## The package cannot be resolved

Run examples from the repository root with its checked-in Vite
configuration:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm exec vite examples/vanilla/basic \
  --config examples/vanilla/vite.config.ts
```

Use `examples/react/vite.config.ts` for a React example. For an app outside
the checkout, follow the [npm alpha instructions](getting-started/isolated-consumers.md#run-the-starter-in-a-new-project).
On E404, use `npm view @graphspotlight/core version` to check whether your
configured registry has the package. For a private tarball install, check that
all required tarballs come from the same revision and were installed together.

## The Canvas is blank or has the wrong size

Give the graph container an explicit height before mounting. The engine reads
`clientWidth` and `clientHeight`, then uses `ResizeObserver` for later changes
when the browser provides it.

```css
#graph {
  width: 100%;
  height: 480px;
}
```

The console says so when the element still has no height shortly after mounting.
`height: 100%` only works when every element around it has a height too.

If you see `Viewport padding must leave positive width and height.`, the
available width or height is too small for the requested fit padding. This can
happen when your code calls `fitToView()` while the container is hidden or very
small. For 36 pixels of padding on each side, both dimensions must exceed 72 CSS
pixels.

A graph can start in a hidden tab, dialog or accordion. The React, Vue, Svelte
and Angular components fit it as soon as the container gets a size, unless you
set a camera or turn fitting off.

A graph with its own positions can lie outside the first view. The React, Vue,
Svelte and Angular components bring it into view, unless you set a camera or
turn fitting off. When you create the engine yourself, call this after mounting:

```ts
import { frameInitialGraph } from '@graphspotlight/engine'

engine.mount(container)
frameInitialGraph(engine)
```

Also check that the graph has nodes, the container exists, and a renderer was
given to `createGraphEngine()`.

## A message about the graph or a missing name

A graph is an object with a `nodes` list and an `edges` list. While your data is
still loading, pass an empty graph. The components also accept `undefined` or
`null` and stay empty until a graph arrives. When you load data again, they keep the
last graph in the meantime. To clear it, pass an empty graph.

```ts
const empty = { nodes: [], edges: [] }
```

The most common mistakes and what to change:

| You see                                                     | Change                                                                                |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| An empty Canvas and a console message about a missing graph | Pass the graph as `graph`, not as separate `nodes` and `edges`                        |
| Nodes but no edges                                          | Name the list `edges` instead of `links`, and use `source` and `target` in every edge |
| Nodes without names                                         | Put the name in `label` instead of `name` or `title`                                  |
| `… does not reference an existing node`                     | Add the missing node or remove the edge                                               |
| A message about `layout`                                    | Pass a layout object such as `createForceLayout()`, not its name or class             |

## Only one node is visible

Nodes without positions start at the origin, so they cover each other. The
React, Vue, Svelte and Angular components arrange such a graph automatically
unless you pass a layout, `null` or at least one position. When you create
the engine yourself, start a layout after mounting:

```ts
import { startInitialLayout } from '@graphspotlight/engine'

engine.mount(container)
startInitialLayout(engine)
```

With a layout configured on the engine, run and fit it instead:

```ts
await engine.runLayout({ fitToView: { padding: 48 } })
```

## Nodes overlap after a layout

The built-in layouts reserve the size of each node. Nodes can still overlap when
your own code draws them larger than their size. Reserve more room with a padding:

```ts
await engine.runLayout({ measureNodes: { padding: 12 } })
```

In React and Vue, pass the same object as `layoutOptions`. The force layout uses
sizes only when a node has a size attribute or when you set `measureNodes`. Your
own layouts get sizes only with `measureNodes`. For a small graph with labels, use `createForceLayout({ spacing: 'labels' })`.

## Group boxes overlap

Boxes of open groups overlap, or contain nodes that belong to nobody. Tree,
radial, constrained DAG, force and other layouts do not know about groups. Leave
out `layout`, or use `createHierarchicalLayout()`. Both
[make room for the boxes](concepts/nested-groups.md#layouts-and-open-groups). If
you added the groups after the layout, run it again.

## A layout run is rejected

The engine rejects a result if another layout superseded it or graph data
changed while an async run was in progress. Catch the rejection and run the
layout again against the current graph if that matches the application action.
Do not apply a stale result manually.

Changing the view filters or groups also ends a run you started with
`engine.runLayout()`. Its nodes keep the positions they had, so nodes without
positions stay on one point. Set the filters first, or start the layout again
after the change. The `layout` prop of the framework components does this for you.

## Long edges run behind other nodes

The hierarchical layout [bends long edges](guides/layouts.md#long-edges) around
the nodes between their ends. After a drag, run the layout again to refresh the
edges of the moved node.

The tree layout leads its edges around the cards as well, and so do some
[diagram layouts](concepts/diagram-layouts.md#curved-and-bent-edges). Other
built-in layouts return node positions only. Add a
[routing stage after the layout](guides/layouts.md#route-around-measured-obstacles),
or use the [ELK Layered adapter](guides/layouts.md#use-the-optional-elk-layered-adapter),
which places and routes in one run.

Force layout runs on the main thread by default. The browser Worker adapter can
move that computation off-thread, but its owner must call `dispose()` when the
layout is no longer used.

## React reloads or relayouts unexpectedly

Do not create `graph`, `rendererFactory`, your own layouts or layouts with
callbacks inline. Define static values outside the component or memoize
state-derived values. A new `graph` object is a data update, and a new
`rendererFactory` rebuilds the runtime. Built-in layouts without callbacks run
again only when their options change. A new `theme` or `interactionStyles` object
only restyles the graph.

By default, a new `graph` object moves nothing if it connects the same nodes as
before. With a layout of your own, its data has to be equal too, because the layout
can read it. When nodes or edges change, the layout runs again, and the camera
keeps what a person zoomed to. For filters and live data, consider
`graphUpdatePolicy="preserve"`, which moves no known node.

## Pointer input does nothing

In vanilla code, call `attachGraphInput(container, engine, renderer)` after the
engine and renderer use that same container. Keep the returned disposer and call
it before `engine.destroy()`. Check that another overlay is not intercepting
pointer events and that the container has a nonzero size.

The React `Graph` component enables its standard pointer behaviors by default.
Check the `interactive` prop if some behaviors were disabled.

## Labels disappear while zooming

`CanvasGraphRenderer` hides ordinary labels that would overlap. Below a zoom of
0.35 it only shows the names of large nodes and of a few important ones. Below a
zoom of 1 it shows edge labels only in graphs of up to 200 edges, where the edge
is long enough. Set
`labels.minZoom` and `labels.edgeMinZoom` for exact limits, `label.priority` in
a style to choose which names come first, or `labels: { mode: 'all' }` to draw
every visible label. Selected, focused, hovered, highlighted and dragged
items receive priority. `label.visible: false` always hides a label.

## Image export fails

Canvas export requires a mounted `CanvasGraphRenderer` that has rendered at
least one snapshot. `exportImage()` copies the current viewport by default.
Use `exportImage({ scope: 'graph' })` to export the whole rendered view,
including content outside the viewport, or `exportImage({ scope: 'selection' })`
to export the current visible selection. Filters and grouping remain in effect.
See [bitmap export](./concepts/bitmap-export.html) for selection IDs, layers, and
size limits.

Requested JPEG or WebP may fall back to PNG when the browser lacks an encoder;
inspect the returned `type`.

## A screen reader cannot reach graph items

The React, Vue, Svelte and Angular components include a hidden list of nodes
and edges. It is missing when `itemList` is `false` or the React component has
`role="img"`. In plain TypeScript, call `attachGraphItemList`. Up to 100 items are
in the page at once, so add a companion list with search for large graphs. Details
and commands stay in your app. Current browser checks do not constitute screen-reader
or physical-touch certification. See
[accessibility and input](./concepts/accessibility-and-input.html).

## Get help or report a problem

Open a [GitHub issue](https://github.com/kwitosse/graphspotlight/issues) with the
bug report or documentation template. Include the package version, the browser,
the smallest example that shows the problem and any console output. See
[contributing](./contributing.html).

Do not post suspected vulnerabilities or credentials in a public issue. The
current security policy directs reporters to the private maintainer channel
until private vulnerability reporting is configured.

Use the [API reference](./api/reference/index.html) to check exact signatures,
or compare behavior with the [live examples](./examples/).
