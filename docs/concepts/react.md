---
title: 'React Graph Component: Props and Refs'
description: 'Use the Graph component in React: style, filter and open nodes, center a node, save an image, change the layout or theme, handle hover and wheel.'
---

# React binding

Use the `<Graph />` component to mount a graph in React. GraphSpotlight owns the
mounted graph view; your application keeps the data, callbacks and surrounding UI
state.

The React package is a thin adapter over `GraphEngine`.

## Responsibilities

React owns:

- the root `div`
- engine and renderer creation
- prop updates
- callback delivery
- ref access

The engine, renderer, layouts, and interactions still own graph normalization,
layout execution, drawing, picking, viewport math, and interaction state
helpers.

## Minimal API

```tsx
import { createCircularLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'database', label: 'Database' }
  ],
  edges: [
    { id: 'gateway-orders', source: 'gateway', target: 'orders' },
    { id: 'orders-database', source: 'orders', target: 'database' }
  ]
}
const layout = createCircularLayout()

export function ServiceMap() {
  return (
    <Graph
      graph={graph}
      layout={layout}
      fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      onSelectionChange={({ selectedNodeIds }) => {
        console.log(selectedNodeIds)
      }}
      style={{ height: 400 }}
    />
  )
}
```

- The graph fills its parent when that has a height. A height from `style` or
  `className` wins. Without either, the graph stays blank.
- Keep `graph` outside the component or memoize it. A new object reloads the data.
  Built-in layouts and themes can be created inline. See
  [change the layout or theme](#change-the-layout-or-theme).
- `extent: 'rendered'` also makes room for the labels and the full size of the
  nodes. `fitToViewOnLayout` without options does the same. With options but no
  `extent`, only the node centers are fitted, so outer nodes can be cut off.
- The fit stops at zoom 1.25, or at zoom 2 with options, so that a few nodes do
  not fill the view. Set `maxZoom` for another limit.

`selection` can be controlled by the application. `defaultSelection` seeds
uncontrolled selection. `ref` exposes engine-backed helpers such as
`fitToView`, `centerOnNode`, `exportImage`, `exportSvg`, `runLayout`, `setViewport`, `render`, and selection updates.

If your nodes have their own positions, the component brings them into view when
it is first shown. After a `layout` that you pass, it does so when a node would be
cut off. The whole graph also stays in view when its container gets wider or
narrower. Once a person zooms or pans, neither new data nor another size changes what
they look at. Data updates with `graphUpdatePolicy="preserve"` never move the camera. Set `fitToViewOnLayout` to choose the padding, or to `false` to leave the
camera alone. A `viewport` or
`defaultViewport` wins.

`fitToView({ nodeIds })` shows only some nodes. With `followNewNodes`, the camera
[follows live data](../guides/common-tasks.md#follow-live-data-with-the-camera)
until a person moves it. `onViewportChange` gets a second argument that tells who
moved the camera: `'user'`, `'app'` or `'layout'`. The buttons of `GraphControls`
count as `'user'`, the methods of the `ref` as `'app'`. `'layout'` means that a
layout fitted the graph or that a tree was arranged again around the pressed
node. Following does not call it.

## Style, filter and open nodes

Install `@graphspotlight/engine` and `@graphspotlight/core` for the types:

```tsx
import { useMemo } from 'react'
import type { GraphId, RawGraph } from '@graphspotlight/core'
import type { GraphStyleRules, GraphViewFilter } from '@graphspotlight/engine'
import { Graph } from '@graphspotlight/react'

interface Service {
  team: string
  failing: boolean
}

const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'failing',
      when: (node) => node.data?.failing === true,
      appearance: { node: { fill: '#dc2626' } }
    }
  ]
}

export function TeamMap(props: {
  graph: RawGraph<Service>
  team: string
  openDetails: (id: GraphId) => void
}) {
  const { graph, team, openDetails } = props
  const viewFilters = useMemo<GraphViewFilter<Service>[]>(
    () => [
      {
        id: 'team',
        kind: 'node-filter',
        predicate: (node) => node.data?.team === team
      }
    ],
    [team]
  )
  return (
    <Graph
      graph={graph}
      styleRules={styleRules}
      viewFilters={viewFilters}
      onNodeDoubleClick={({ nodeId }) => openDetails(nodeId)}
      style={{ height: 400 }}
    />
  )
}
```

- `styleRules` sets colors, sizes and labels from your data. See
  [ordered rules](../guides/styling.md#apply-ordered-rules-without-changing-graph-data).
- `viewFilters` hides nodes and edges and leaves `graph` as it is. When a filter
  reveals nodes that have no position yet, the layout runs again.
- `viewProjection={bridgeHiddenNodes()}` connects visible nodes that are linked
  through hidden ones. See [shared values](../guides/shared-values.md#hide-nodes-and-connect-their-neighbors).
- `labels` sets when labels are drawn. By default, labels that would cover each
  other are hidden until you zoom in. The mode `all` always draws
  [every label](../guides/common-tasks.md#show-a-label-for-every-node). The options
  belong to the default renderer. With your own `rendererFactory`, pass them to that
  renderer. An object written inline is fine here.
- `edgeAnchors` returns the points where an edge starts and ends, for example
  ports. For rows of a card, use
  [`GraphRow`](#connect-edges-to-rows-inside-a-card) instead.
- `onNodeDoubleClick` runs after the two `onNodeClick` calls of the same double
  click.

Changes to these props keep the current engine. Keep their references stable
with `useMemo` or define them outside the component. A new reference on every
render applies them again each time.

## Zoom buttons, minimap and your own content

Put the parts you need inside `Graph`:

```tsx
import {
  Graph,
  GraphControls,
  GraphMinimap,
  GraphPanel
} from '@graphspotlight/react'

;<Graph graph={graph} style={{ height: 400 }}>
  <GraphPanel position="top-left">12 services</GraphPanel>
  <GraphControls />
  <GraphMinimap />
</Graph>
```

- `GraphControls` zooms in and out and shows the whole graph. Pass `labels` to
  translate the names, and children to add your own buttons. `showMove` adds a
  button that [moves nodes without dragging](./accessibility-and-input.md#move-nodes-without-dragging),
  and `showFullScreen` one that shows the graph with its panels in full screen.
- `GraphMinimap` shows an overview. Drag in it to move the camera. Its colors
  follow the theme. When the graph is fitted, its nodes stay clear of the minimap.
- `GraphPanel` places any content in a corner: `top-left`, `top-right`,
  `bottom-left` or `bottom-right`.
- `GraphTimeline` adds a slider with a play button and shows the graph as it was
  at one moment, or during a time range with `selectSpan`. Say when nodes or edges
  exist with `nodeTime` or `edgeTime`. See
  [the timeline guide](../guides/timeline.md).
- `GraphLegend` explains colors, sizes and lines from your style scales or your own
  entries. Pointing at an entry highlights its nodes, and a click hides them. See
  [scales and legends](style-scales.md#show-a-legend).
- `GraphSearch`, `GraphFilter`, `GraphDetails` and `GraphContextMenu` let people
  find nodes, hide some, read their data and open a menu. `GraphExpand` loads the
  neighbors of a node when someone opens it. `GraphNeighborhood`
  shows only what is within a few steps of a node. `GraphHiddenNote` with
  `getHideMenuItems` lets people hide nodes or keep only some, and `GraphStylePicker`
  lets them choose what colors and sizes show. `GraphGroupPicker` groups nodes by a field of the data, and `getGroupMenuItems` groups a selection. `GraphPathFinder` shows how two
  nodes are connected, `GraphHistory` goes back and forward through what people
  did, and `GraphDescription` shows the graph in words. `GraphTable` shows nodes and
  edges in a table next to the graph, and `GraphChanges` what changed between two
  versions. `GraphAnalysis` offers questions such as which
  nodes connect the others, and shows the answer in the graph. `GraphPatternFinder` finds more places like some nodes, or shapes such as triangles. `GraphNotes` lets people write notes and work through them. `GraphLayoutPicker` lets people choose another layout. `GraphSavedViews` saves how the graph looks under a name and opens it again. `GraphEventTimeline` shows when each edge
  [happened](../guides/timeline.md#see-every-event-next-to-the-graph). `GraphPopover` shows your own content at a node or edge, and
  `GraphLoading` a sign while the first layout runs. See
  [search, filter and inspect](../guides/explore.md).
- `GraphEdgeLine` lets your own component draw an edge as SVG, and `GraphEdgeContent`
  puts HTML on it, for example a button. See
  [your own edges](custom-canvas-visuals.md#your-own-edges).
- `GraphGrid` shows dots or lines behind the graph. See
  [show a grid](../guides/editing.md#show-a-grid-behind-the-graph).
- `useGraphView()` returns the view to your own components inside `Graph`, with
  the same methods as the ref. It is null until the graph is ready.
- To place the controls, the minimap, the legend or the timeline somewhere else, pass them
  the view from `onReady` as `view`.

The minimap needs the Canvas renderer, which is the default. With the WebGL
renderer it stays empty, and `onError` reports why.

## Group nodes

Pass `groups` to draw named boxes around nodes. Each box has a button that
closes the group into one node and opens it again:

```tsx
const groups = [
  { id: 'shop', label: 'Shop', nodeIds: ['orders', 'payments'] },
  { id: 'data', label: 'Databases', parentId: 'shop', nodeIds: ['orders-db'] }
]

;<Graph
  graph={graph}
  groups={groups}
  defaultCollapsedGroupIds={['data']}
  style={{ height: 400 }}
/>
```

- `parentId` puts a group inside another one. A node can belong directly to one
  group only.
- The automatic arrangement keeps the members of a group together. Cards and
  the boxes of open groups do not overlap. The same is true with
  `layout={createHierarchicalLayout()}`. Wrap other layouts in
  [`createGroupedLayout`](nested-groups.md#layouts-and-open-groups), otherwise
  boxes can overlap.
- A group opens where its closed node was. The others only make room and keep
  their order. The same is true when a filter shows a few more nodes.
- `style` on a group gives it its own color, border and text. `summary` adds a
  second line to the closed group, for example a total. See
  [the look of a group](nested-groups.md#give-a-group-its-own-look).
- Groups that you add later are arranged the same way, as long as a layout has
  placed the nodes. Nodes that your app has placed stay where they are.
- To keep the closed groups in your state, use `collapsedGroupIds` with
  `onCollapsedGroupsChange`.
- `groupBackground` sets the room around the members and the colors. `false`
  draws no boxes. `collapseControls={false}` removes the buttons.
- `collapseOnClick` also opens and closes a group with a click on its box or its
  node.
- `onNodeClick` contains `groupId` when someone clicks a closed group.

See [nested groups](nested-groups.md) for how connections of a closed group are
merged.

## Open and close a tree

Set `collapsible` to give every node with children a button:

```tsx
import { createTreeLayout } from '@graphspotlight/layouts'

const layout = createTreeLayout()

;<Graph
  graph={graph}
  layout={layout}
  collapsible
  defaultCollapsedNodeIds={['sales']}
  style={{ height: 400 }}
/>
```

- Edges point from parent to child. If yours point the other way, use
  `collapsible="incoming"` and `createTreeLayout({ traversal: 'incoming' })`.
- The `layout` you pass runs again after each change, and the node you pressed
  stays in place. Without a `layout`, or with `rearrangeOnCollapse={false}`, the
  other nodes do not move.
- `collapseOnClick` also opens and closes a branch with a click on its node.
- To keep the closed nodes in your state, use `collapsedNodeIds` with
  `onCollapsedNodesChange`.
- A node with several parents stays visible while one of them is open.

The boxes and buttons need the Canvas renderer. With WebGL, groups and branches
still open and close through the props. [Vue](vue.md#zoom-buttons-minimap-groups-and-trees)
and [Svelte and Angular](svelte-angular.md#zoom-buttons-minimap-groups-and-trees)
have the same parts.

## Draw nodes with your own components

`renderNode` returns the content of a node. The graph measures it, arranges the
cards without overlaps and ends the edges at their border:

```tsx
<Graph
  graph={graph}
  renderNode={({ label, data, selected }) => (
    <div className={selected ? 'card selected' : 'card'}>
      <strong>{label}</strong>
      <button onClick={() => restart(data)}>Restart</button>
    </div>
  )}
  style={{ height: 600 }}
/>
```

- The content is rendered inside your component, so context, state and event
  handlers work as usual. A new function on every render moves nothing.
- Dragging, clicking, hovering and the wheel work on the whole card. Buttons,
  links, form fields and elements with `data-graphspotlight-control` keep the pointer
  for themselves. Text in a card cannot be selected.
- The wheel scrolls a list with `overflow: auto` inside a card and zooms the graph
  everywhere else. See [lists inside cards](interactions.md#lists-inside-cards).
- Layouts get the measured size with a padding of 16. Pass `measureNodes` in
  `layoutOptions` for another one. The camera frames the cards at the start and
  after a layout, unless the app sets a `viewport`, a `defaultViewport` or
  `fitToViewOnLayout={false}`.
- A card that opens to show more covers its neighbors, unless you set `makeRoom`. See
  [make room for open cards](#make-room-for-open-cards).
- Up to 200 cards are all in the document. In a larger graph, those near the visible
  area come first, and the rest counts with the largest size seen first. While nobody
  moves the camera, the cards around it follow in small steps. Cards stay in the
  document until there are more than 1,000, so do not count on a component to unmount
  when it leaves the view.
- In a graph with more than 200 cards, the browser skips those far outside of the view
  once the camera has rested for a second. They keep their state and come back before
  the camera gets there. Until then, the Tab key and the search of the browser do not
  find them. A card with the focus is never skipped.
- When the Tab key reaches a button outside of the view, the camera moves just far
  enough to show its card, and `onViewportChange` runs.
- Cards share elements in groups of up to 32, so that a change in one card leaves the
  rest of the page alone. Do not build on the elements around a card, for example with
  a CSS selector.
- While the camera moves, new cards appear a few at a time, and the edges move with
  the cards. The Canvas shows a picture of them in the meantime: SVG for built-in
  edges with up to 5,000 of them, or else pixels. SVG also stays when the camera rests,
  until something other than the pointer changes the edges or edges with names are
  there. The Canvas then draws them itself again.
- The Canvas still draws the edges, the boxes of groups and closed groups.
  [Image export](bitmap-export.md) leaves the cards out.
- It needs the Canvas renderer. For cards without React, or with full control over
  the layer, see [measured HTML nodes](measured-html-nodes.md).

### Make room for open cards

With `makeRoom`, the other nodes move aside when a card grows, with an animation, and
back when it shrinks:

```tsx
<Graph
  graph={graph}
  makeRoom
  renderNode={({ label, data }) => (
    <details className="card">
      <summary>{label}</summary>
      <button onClick={() => restart(data)}>Restart</button>
    </details>
  )}
  style={{ height: 600 }}
/>
```

- In layers, all layers behind the card move on together, and edges keep their bends.
  Elsewhere only the nodes in the way move.
- The top edge of the card stays, so the button that opened it stays under the pointer.
- Pinned nodes stay, and a pinned card grows to both sides. A node that someone moves
  while the card is open stays where they put it.
- The first size of a card, for example in new data, does not count as growing. A new
  layout run has room for the cards as they are at that time.
- The moved places are in the graph data of the engine and in saved views while a card is open. Your
  own positions can stay as they are: a graph that you pass again does not pull the
  nodes back.
- It works the same with `make-room` in Vue, `makeRoom` in Svelte, `[makeRoom]="true"`
  in Angular, and for nodes with a size of their own in your data. Without a framework,
  pass `makeRoom: true` to `createGraphEngine()` or call `engine.setMakeRoom(true)`.

### Connect edges to rows inside a card

For a database schema or the columns of a data pipeline, lead each line from row to
row. Wrap the rows in `GraphRow`, and name them in the attributes of the edge:

```tsx
import { Graph, GraphRow } from '@graphspotlight/react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'

interface Table {
  columns: string[]
}

const layout = createHierarchicalLayout<Table>({
  direction: 'LR',
  edgeRouting: 'orthogonal'
})
const graph = {
  nodes: [
    { id: 'orders', data: { columns: ['id', 'customer_id'] } },
    { id: 'customers', data: { columns: ['id', 'name'] } }
  ],
  edges: [
    {
      source: 'orders',
      target: 'customers',
      attributes: { sourceRow: 'customer_id', targetRow: 'id' }
    }
  ]
}

export const Schema = () => (
  <Graph<Table>
    graph={graph}
    layout={layout}
    renderNode={({ id, data }) => (
      <div className="table">
        <strong>{id}</strong>
        {data?.columns.map((name) => (
          <GraphRow key={name} id={name} className="column">
            {name}
          </GraphRow>
        ))}
      </div>
    )}
    style={{ height: 600 }}
  />
)
```

- A line ends at the side of the card, beside its row. It follows when the card
  changes its size, when rows move, and when the content of a card scrolls. If a row
  is not there, for example in a closed card, the line ends at the border of the card.
- The rows are at the left and right sides, so the directions `LR` and `RL` suit them
  best. Lines have right angles. With the edge shape `curve-horizontal`, they bend.
- A click on a row highlights everything that leads to it and everything that it leads
  to, across all cards. A second click, the Escape key or a click elsewhere ends that.
  Rows on the path have the attribute `data-on-path`, and the selected one has
  `data-selected`. `GraphRow` has no look of its own, so style them:

  ```css
  .column[data-on-path] {
    background: #e0e7ff;
  }
  .column[data-selected] {
    font-weight: 700;
  }
  ```

- `onSelectedRowChange(row, path)` tells your app which rows, nodes and edges are on
  the path. With `selectedRow`, your app decides which row is selected. The path is
  highlighted instead of the `highlight` prop.
- With the keyboard, select the card first. The Tab key then reaches its rows, and
  Enter selects one. `selectable={false}` makes a row only a place for lines.
- `edgeAnchors` still wins for the edges that it returns points for.

<a href="../../storybook/?path=/story/card-rows--columns-of-tables" target="_self">The
Storybook example</a> closes and opens tables. The
[database schema template](../../templates/index.html#database-schema) is a finished
view to copy.

## Center a node and save an image

```tsx
import type { GraphRef } from '@graphspotlight/react'

const view = useRef<GraphRef>(null)

// Moves to the node in 300 ms. Returns false when the node is not visible.
view.current?.centerOnNode('orders', { zoom: 1.2, durationMs: 300 })

// Opens closed groups and branches around the node first.
view.current?.centerOnNode('orders-db', { reveal: true })

// `dataUrl` holds a PNG of the whole graph.
const image = view.current?.exportImage({ scope: 'graph', scale: 'fit' })

// `svg` holds the same picture as a vector document.
const vector = view.current?.exportSvg({ scope: 'graph', scale: 'fit' })
```

Pass `reducedMotion: true` to skip the animation for people who prefer less
motion. HTML layers are not part of the image. See
[bitmap export](bitmap-export.md) and [SVG export](svg-export.md) for all
options.

`getEngine()`, `getRenderer()` and `getElement()` return the parts that companion
packages need, for example `createEdgeEditing` from `@graphspotlight/editing`. They
return `null` before the graph is mounted.

## Change the layout or theme

A new `theme` or `interactionStyles` prop restyles the mounted graph. Zoom,
selection and moved nodes stay as they are. The same is true for a built-in
layout with unchanged options, so you can create it inline.

To let nodes glide to the places of a new layout, set `animate`:

```tsx
<Graph graph={graph} layout={layout} layoutOptions={{ animate: true }} />
```

See [layout animation](layout-animation.md) for what moves and when nothing does.

- When the layout options change, the new layout runs. With
  `graphUpdatePolicy="preserve"` it starts from the current positions, otherwise
  from those in `graph`.
- Without a `layout`, new data keeps the picture recognizable: nodes stay close
  to where they were. After a small change, only nodes near it move.
- Memoize layouts that take functions, such as `accessors` or `metric`, and your
  own layouts. GraphSpotlight cannot compare functions, so a new layout object
  runs again. A custom layout can set `configurationKey` to opt in.
- When you set `layout` back to `undefined`, the automatic arrangement runs, so that
  open groups do not stay on top of each other. If your data has positions, those
  count instead. `layout={null}` leaves everything where it is.
- A [pinned node](../guides/common-tasks.md#pin-nodes-so-that-they-stay-in-place)
  stays in place in every layout.
- With `rerouteOnDrag`, [edges lead around nodes again](../guides/common-tasks.md#route-edges-again-after-a-drag)
  after someone has dragged one.
- To run the same layout again, call `ref.current.runLayout()`. Without a
  `layout`, this runs the automatic one, which can move every node.
- A layout or simulation that you start in `onReady` replaces the first run of
  the `layout` prop.
- A theme that changes node sizes does not move nodes. Call `runLayout()` if you
  need new spacing.
- Keep `rendererFactory` stable. A new function replaces the renderer and
  rebuilds the graph view.

## Hover and mouse wheel

```tsx
<Graph
  graph={graph}
  tooltip
  highlightNeighbors
  interactive={{ wheelAction: 'page' }}
  style={{ height: 400 }}
/>
```

- `tooltip` shows the label of the hovered node or edge, unless a node's whole name
  is already visible. Pass a function to
  return your own content, or `null` for no tooltip. See
  [the example](../guides/common-tasks.md#show-your-own-tooltip).
- `highlightNeighbors` highlights the neighbors of the hovered node and dims the
  rest. Use `"outbound"` or `"inbound"` to follow one direction.
- `highlightNeighborsOn` set to `"selection"` does this for the selected nodes,
  so that it stays after a click. `"both"` follows the pointer and the selection.
- `wheelAction` sets what the mouse wheel does: `'zoom'` (default), `'pan'` or
  `'page'`. See [mouse wheel and trackpad](interactions.md#mouse-wheel-and-trackpad).
- The cursor changes over nodes and edges and while panning. Turn this off with
  `cursorFeedback={false}` or set your own `style.cursor`.

## Current limits

- `GraphEdgeLine`, `GraphEdgeContent`, `createReactHtmlNodeLayer` and `createReactEdgeOverlayLayer`
  render React content over the Canvas. Canvas image and SVG exports leave this content out.
- Context menus and lasso selection come from `@graphspotlight/interactions`.
  Your app connects them and renders its own menu.
