---
title: Svelte 5 and Angular Graph Components
description: Render a node-link graph in Svelte 5 or in a standalone Angular component. Both bindings are experimental and share one engine.
---

# Svelte and Angular bindings

Render a graph in Svelte 5 or Angular with the shared GraphSpotlight engine. Both
bindings are experimental.

Your application owns the graph data. Give the component a sized parent.

For a first graph, follow the [Svelte](../getting-started/svelte.md) or
[Angular](../getting-started/angular.md) quickstart.

## Svelte 5

Import `Graph` from `@graphspotlight/svelte` into a Svelte 5 application. Pass
`graph` and an optional `onselectionChange` callback.

```svelte
<Graph {graph} onselectionChange={(selection) => console.log(selection)} />
```

[Open the Svelte example](../../svelte/basic/index.html).

## Angular

Import `GraphComponent` from `@graphspotlight/angular` in your standalone
component. Use the `graphspotlight-graph` selector. The component uses signal
inputs and works with zoneless change detection.

```html
<graphspotlight-graph [graph]="graph()" (selectionChange)="select($event)" />
```

[Open the Angular example](../../angular/basic/index.html).

Both components accept `styleRules`, `viewFilters`, `viewProjection` and `edgeAnchors`, as in
[React](react.md#style-filter-and-open-nodes). A double click on a node calls
`onnodeDoubleClick` in Svelte and emits `nodeDoubleClick` in Angular.

Both components include [a hidden list of the nodes and edges](./accessibility-and-input.md#built-in-item-list)
for keyboard and screen reader users. Set `itemList` to translate its texts or
to turn it off.

Both also accept `tooltip`, `highlightNeighbors`, `highlightNeighborsOn`, `cursorFeedback` and
`interactive`, for example `{ wheelAction: 'page' }`. See
[hover and mouse wheel](react.md#hover-and-mouse-wheel).

## Selection, clicks and menus

`selection` holds the selected nodes and edges in your own state. The events tell
your application what was pressed.

In Svelte:

```svelte
<script lang="ts">
  import { Graph, type GraphProps } from '@graphspotlight/svelte'

  let selection = $state.raw<GraphProps['selection']>()
</script>

<Graph
  {graph}
  bind:selection
  onnodeClick={({ nodeId, data }) => openDetails(nodeId, data)}
  oncontextMenu={(event) => {
    event.nativeEvent.preventDefault()
    if (event.type === 'node:context-menu') openMenu(event.nodeId, event.screenPoint)
  }}
/>
```

In Angular:

```html
<graphspotlight-graph
  [graph]="graph()"
  [(selection)]="selection"
  (nodeClick)="openDetails($event.nodeId, $event.data)"
  (contextMenu)="openMenu($event)"
/>
```

`openDetails` and `openMenu` are your own functions. In Angular, `selection` is a
signal such as `signal<SelectionStateInput>({})`. The type comes from
`@graphspotlight/interactions`. The types of the other inputs, such as
`GraphStyleRules`, `GraphViewFilter` and `RawGraph`, come from the binding itself.

| Svelte                                           | Angular                                    | When                                                                                                |
| ------------------------------------------------ | ------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `onnodeClick`, `onedgeClick`, `oncanvasClick`    | `nodeClick`, `edgeClick`, `canvasClick`    | A click. A closed group also carries `groupId`.                                                     |
| `onnodeDoubleClick`                              | `nodeDoubleClick`                          | A double click on a node                                                                            |
| `onhoverChange`                                  | `hoverChange`                              | The pointer moved to another item, or to nothing                                                    |
| `onnodeDragStart`, `onnodeDrag`, `onnodeDragEnd` | `nodeDragStart`, `nodeDrag`, `nodeDragEnd` | A person moves a node                                                                               |
| `onnodeDragLifecycle`                            | `nodeDragLifecycle`                        | A drag started, was completed or was cancelled, with the reason                                     |
| `onpanCancel`                                    | `panCancel`                                | A move of the view stopped early, with the reason                                                   |
| `ondoubleClickZoomLifecycle`                     | `doubleClickZoomLifecycle`                 | A zoom after a double click started, was completed or was cancelled                                 |
| `oncontextMenu`                                  | `contextMenu`                              | A right click, a long press or the menu key                                                         |
| `onlongPress`                                    | `longPress`                                | A touch that stays in place, with the item in `target`                                              |
| `onregionChange`                                 | `regionChange`                             | Each step of a [region selection](../guides/interactions.md#refine-selection-with-a-bounded-region) |
| `ondragGroupReject`                              | `dragGroupReject`                          | A drag of several nodes that cannot start, with the reason                                          |

The payloads are the same as in [React](react.md).

- `defaultSelection` sets what is selected at first when the graph keeps track
  itself.
- A set `selection` in Angular only changes when your application changes it. In
  Svelte without `bind:`, a click changes what the graph shows until you pass a
  new value. A [function binding](https://svelte.dev/docs/svelte/bind#Function-bindings)
  can decline a change.
- `highlight` emphasizes nodes and edges and dims the rest. `theme` and
  `interactionStyles` change the look and keep positions and camera.
- `labels` sets when labels are drawn, for example `{ mode: 'all' }` for
  [every label](../guides/common-tasks.md#show-a-label-for-every-node). `visuals`
  [draws nodes and edges yourself](custom-canvas-visuals.md).
- `interactive` set to `false` turns all pointer and touch input off.
- A press on the graph takes the keyboard focus. Set `focusOnPointerDown` to `false`
  when the focus should stay where it is, for example in a search field.

## Live data

By default, a new `graph` that connects the same nodes moves nothing. Other data is
arranged again, and the camera keeps what a person zoomed to. Without your own
layout, nodes stay close to where they were. For data that changes while people look
at it, set `graphUpdatePolicy` to `'preserve'`. Known nodes, the
selection and the camera stay as they are, and new nodes appear next to their
neighbors, [in the direction of the edges](../guides/common-tasks.md#load-more-data-without-moving-the-graph):

```svelte
<Graph {graph} graphUpdatePolicy="preserve" />
```

```html
<graphspotlight-graph [graph]="graph()" graphUpdatePolicy="preserve" />
```

Add `makeRoom` to [move nearby nodes aside](../guides/common-tasks.md#make-room-for-new-nodes)
where a new node finds no good place. With `pinOnDrag`, a node
[stays where a person drops it](../guides/common-tasks.md#pin-nodes-so-that-they-stay-in-place),
also in a new layout. `pinnedNodeIds` keeps the pins in your state, together with
`onpinnedNodesChange` in Svelte or as `[(pinnedNodeIds)]` in Angular.
`rerouteOnDrag` [leads edges around nodes again](../guides/common-tasks.md#route-edges-again-after-a-drag)
after a drag.

`viewport` moves the camera whenever its value changes, and `defaultViewport` sets
only the first one. In Angular, `[(viewport)]` keeps your state in line. In Svelte,
update it in `onviewportChange`.

If a new graph is invalid, the last valid one stays. While your data loads again and
`graph` is `undefined` or `null`, the graph on screen stays too. To clear it, pass
`{ nodes: [], edges: [] }`. This also works for the first
graph: the component starts as soon as valid data arrives.

## Center a node and download an image

The mounted component has `centerOnNode`, `fitToView`, `exportImage` and `exportSvg`.

In Svelte:

```svelte
<script lang="ts">
  import { Graph, type GraphHandle } from '@graphspotlight/svelte'

  let view = $state<GraphHandle>()

  function download() {
    const image = view?.exportImage({ scope: 'graph', scale: 'fit', padding: 24 })
    if (!image) return
    const link = document.createElement('a')
    link.href = image.dataUrl
    link.download = 'graph.png'
    link.click()
  }
</script>

<Graph bind:this={view} {graph} />
<button onclick={() => view?.centerOnNode('orders', { durationMs: 200 })}>
  Show orders
</button>
<button onclick={download}>Download PNG</button>
```

In Angular, read the component with `viewChild`:

```ts
import { viewChild } from '@angular/core'
import { GraphComponent } from '@graphspotlight/angular'

// In your component class:
readonly view = viewChild.required(GraphComponent)

showOrders() {
  this.view().centerOnNode('orders', { durationMs: 200 })
}
```

`exportImage` returns the same object as in
[React](../guides/common-tasks.md#download-a-png). `exportSvg` returns a
[vector document](svg-export.md).

## Draw nodes with your own components

In Svelte, write a snippet named `node` inside `Graph`. It draws every node:

```svelte
<script lang="ts">
  import { Graph, type GraphNodeContent } from '@graphspotlight/svelte'
  import { createHierarchicalLayout } from '@graphspotlight/layouts'

  const layout = createHierarchicalLayout()
  const graph = {
    nodes: [
      { id: 'orders', label: 'Orders' },
      { id: 'payments', label: 'Payments' }
    ],
    edges: [{ source: 'orders', target: 'payments' }]
  }
  let restarts = $state<Record<string, number>>({})
</script>

<Graph {graph} {layout}>
  {#snippet node({ id, label, selected }: GraphNodeContent)}
    <div class={['card', { selected }]}>
      <strong>{label}</strong>
      <button onclick={() => (restarts[id] = (restarts[id] ?? 0) + 1)}>
        Restart ({restarts[id] ?? 0})
      </button>
    </div>
  {/snippet}
</Graph>
```

In Angular, import `GraphNodeDirective` next to `GraphComponent` and write a template
inside the graph. `restart` and `restarts` belong to your component:

```html
<graphspotlight-graph [graph]="graph()" [layout]="layout">
  <ng-template graphspotlightNode let-node>
    <div class="card" [class.selected]="node.selected">
      <strong>{{ node.label }}</strong>
      <button (click)="restart(node.id)">
        Restart ({{ restarts()[node.id] ?? 0 }})
      </button>
    </div>
  </ng-template>
</graphspotlight-graph>
```

- The card gets `id`, `label`, `data`, `selected` and more of the node. Keep what
  changes, such as a status, in your state and leave `graph` as it is. The card then
  updates in place and nothing moves.
- Dragging, clicking, hovering and the wheel work on the whole card. Buttons, links,
  form fields and elements with `data-graphspotlight-control` keep the pointer for
  themselves.
- The wheel scrolls a list with `overflow: auto` inside a card and zooms the graph
  everywhere else. See [lists inside cards](interactions.md#lists-inside-cards).
- The graph measures each card, keeps the cards apart in the layout and ends the edges
  at their border. If a card changes its size, the edges follow. The layout does not
  run again for that. With `makeRoom`, the other nodes
  [move aside](react.md#make-room-for-open-cards), and back when the card shrinks.
- Closed groups stay drawn nodes. An [exported image](bitmap-export.md), SVG or PDF shows
  a box of the same size with the `label` or `id` of the node in place of a card. The cards need the Canvas renderer, which is the default.
- Up to 200 cards are all in the document. In a larger graph, those near the visible
  area come first, and those around it follow while the camera rests. Cards stay in the
  document until there are more than 1,000. Once the camera has rested for a second,
  the browser skips those far outside of the view. They keep their state, but the Tab
  key and the search of the browser do not find them until the camera comes closer.

To lead edges to the rows of a card, for example from column to column of a database
schema, name the rows in the `attributes` of the edge, such as
`{ sourceRow: 'customer_id', targetRow: 'id' }`. In Svelte, wrap each row in
`<GraphRow id={column}>`. In Angular, import `GraphRowDirective` and write
`<div [graphspotlightRow]="column">`.

A click on a row highlights everything that leads to it and that it leads to. To keep the
row in your state, use `selectedRow` with `onselectedRowChange` in Svelte or
`[(selectedRow)]` in Angular. The Svelte callback gets the path as its second
argument, and Angular reports it in `(selectedRowPathChange)`. More is in
[connect edges to rows](react.md#connect-edges-to-rows-inside-a-card).

Open the example with table cards in [Svelte](../../svelte/node-cards/index.html) or
[Angular](../../angular/node-cards/index.html).

## Zoom buttons, minimap, groups and trees

Put the zoom buttons, the minimap and your own content inside the graph.
`groups` draws named boxes that close into one node.

In Svelte:

```svelte
<script lang="ts">
  import { Graph, GraphControls, GraphMinimap, GraphPanel } from '@graphspotlight/svelte'

  const groups = [
    { id: 'shop', label: 'Shop', nodeIds: ['orders', 'payments'] }
  ]
  let closed = $state.raw<readonly string[]>([])
</script>

<Graph
  {graph}
  {groups}
  collapsedGroupIds={closed}
  oncollapsedGroupsChange={(ids) => (closed = ids)}
>
  <GraphPanel position="top-left">Services</GraphPanel>
  <GraphControls />
  <GraphMinimap />
</Graph>
```

In Angular, import `GraphControlsComponent`, `GraphMinimapComponent` and
`GraphPanelComponent` next to `GraphComponent`:

```html
<graphspotlight-graph
  [graph]="graph()"
  [groups]="groups"
  [(collapsedGroupIds)]="closed"
>
  <graphspotlight-panel position="top-left">Services</graphspotlight-panel>
  <graphspotlight-controls />
  <graphspotlight-minimap />
</graphspotlight-graph>
```

- `collapsible` gives every node with children a button that hides its branch.
  Use `'incoming'` when edges point from child to parent. The layout
  you pass runs again after each change, and the node you pressed stays in
  place.
- `collapseOnClick` also opens and closes a group or a branch with a click on its box
  or node. `rearrangeOnCollapse` set to `false` leaves all other nodes where they are.
- To keep the closed nodes in your state, use `collapsedNodeIds` with
  `oncollapsedNodesChange` in Svelte or `[(collapsedNodeIds)]` in Angular.
- Without your own state, the graph keeps track itself, starting from
  `defaultCollapsedGroupIds` and `defaultCollapsedNodeIds`.
- `groupBackground` sets the room and the colors of the boxes.
  `collapseControls` set to `false` removes the buttons.
- `fitToViewOnLayout` changes how the graph is framed after a layout. With
  `{ extent: 'rendered', padding: 24 }`, labels and whole nodes fit into the view.
  It also applies to a graph with its own positions. `false` leaves the camera alone.
- `followNewNodes` moves the camera along with
  [live data](../guides/common-tasks.md#follow-live-data-with-the-camera) until a
  person moves it. Combine it with `graphUpdatePolicy` set to `preserve`,
  because the default frames the whole graph after each update.
- `engine.fitToView({ nodeIds })` shows only some nodes.
- `onviewportChange` in Svelte gets a second argument that tells who moved the
  camera: `'user'`, `'app'` or `'layout'`. Angular outputs have one value only, so
  `viewportChange` does not tell.
- `GraphTimeline` in Svelte and `graphspotlight-timeline`
  (`GraphTimelineComponent`) in Angular add a slider with a play button along
  the bottom and show the graph as it was at one moment. Say when items exist
  with `nodeTime` or `edgeTime`. A function returns a number, a `Date` or a span
  such as `{ from: 2019, to: 2023 }`. `ontimeChange` in Svelte and
  `(timeChange)` in Angular report the moment, with dates in milliseconds. The
  component has `play()`, `pause()` and `setTime()`. With `selectSpan`, two handles
  choose [a time range](../guides/timeline.md#select-a-time-range), and
  `onspanChange` or `(spanChange)` reports its start and end.
- `GraphLegend` in Svelte and `graphspotlight-legend` (`GraphLegendComponent`) in
  Angular explain colors, sizes and lines through `sections`. Pointing at an entry
  highlights its nodes, and a click hides them. See
  [scales and legends](style-scales.md#show-a-legend).
- `getGraphEngine()` in Svelte and `injectGraphEngine()` in Angular give your own
  components inside the graph its engine. It is null until the graph is ready.
- To place the controls, the minimap, the legend or the timeline somewhere else, pass them
  the engine from the ready event as `engine`.

Open the example with all parts in [Svelte](../../svelte/building-blocks/index.html)
or [Angular](../../angular/building-blocks/index.html). See
[nested groups](nested-groups.md) for how connections of a closed group are
merged.

## Search, filter, details and a menu

Put these parts inside the graph too. In Svelte:

```svelte
<Graph {graph}>
  <GraphSearch />
  <GraphFilter {facets} />
  <GraphDetails />
  <GraphContextMenu items={menu} />
</Graph>
```

In Angular:

```html
<graphspotlight-graph [graph]="graph">
  <graphspotlight-search />
  <graphspotlight-filter [facets]="facets" />
  <graphspotlight-details />
  <graphspotlight-context-menu [items]="menu" />
</graphspotlight-graph>
```

- `facets` is a list such as
  `[{ label: 'Team', nodeValue: (node) => node.data?.team }]`.
- `menu` is a function that gets the node, the edge or the background and returns
  entries such as `{ label: 'Open', onSelect: () => {} }`. Entries can also have icons,
  submenus and shortcuts, see [context menu](../guides/explore.md#context-menu).
- The details list the texts and numbers in `data`. For your own content, pass a
  `children` snippet in Svelte, which gets the item. In Angular, put the content
  inside the element, set `[fields]="false"` and read the item from `(itemChange)`.
- `onresult`, `onhiddenChange` and `onitemChange` in Svelte, and `(result)`,
  `(hiddenChange)` and `(itemChange)` in Angular, report what people do.
- The search has `focus()`. The filter has `getHidden()`, `setHidden()`, `getRanges()`
  and `setRanges()`.
- `<GraphHiddenNote />` in Svelte and `<graphspotlight-hidden-note />` in Angular tell
  how many items people have hidden and undo it. Add the entries of
  `getHideMenuItems` to the context menu.
- `<GraphStylePicker {fields} />` in Svelte and
  `<graphspotlight-style-picker [fields]="fields" />` in Angular let people choose what
  colors and sizes show.
- `<GraphGroupPicker {fields} />` in Svelte and
  `<graphspotlight-group-picker [fields]="fields" />` in Angular let people group nodes
  by a field. `ongroupingChange` and `(groupingChange)` report it. Add the entries of
  `getGroupMenuItems` to the context menu for groups from a selection.
- `<GraphNeighborhood {nodeId} steps={2} />` in Svelte and
  `<graphspotlight-neighborhood [nodeId]="nodeId" [steps]="2" />` in Angular show
  only what is within two steps of a node. `null` shows the whole graph again.
- `<GraphExpand {load} />` and `<graphspotlight-expand [load]="load" />` load the neighbors
  of a node when someone opens it. See [open neighbors](../guides/explore.md#open-neighbors).
- `<GraphGrid />` and `<graphspotlight-grid />` show dots or lines behind the graph. See
  [show a grid](../guides/editing.md#show-a-grid-behind-the-graph).
- `<GraphPathFinder />` and `<graphspotlight-path-finder />` find the paths between two
  nodes. `onpathChange` and `(pathChange)` report them.
- `<GraphHistory />` and `<graphspotlight-history />` go back and forward through what a
  person did. They have `back()`, `forward()`, `goTo()`, `clear()`, `getState()` and
  `setState()`.
- `<GraphLayoutPicker />` and `<graphspotlight-layout-picker />` let people arrange the
  graph in another way and go back. `onchoiceChange` and `(choiceChange)` report the
  choice. They have `getChoice()` and `setChoice()`.
- `<GraphSavedViews />` and `<graphspotlight-saved-views />` save how the graph looks under
  a name and open it again. `onviewsChange` and `(viewsChange)` report the views, so that
  you can store them. They have `save()`, `open()`, `getViews()` and `setViews()`.
- `<GraphTable {engine} />` and `<graphspotlight-table [engine]="engine" />` show nodes
  and edges in a table next to the graph. The engine comes from `onready` and `(ready)`.
- `<GraphChanges before={earlier} />` and `<graphspotlight-changes [before]="earlier" />`
  show what changed since an earlier version. They have `next()`, `previous()` and
  `setVersion()`. `onchangesChange` and `(changesChange)` report the IDs.
- `<GraphAnalysis {questions} />` and `<graphspotlight-analysis [questions]="questions" />`
  offer questions such as which nodes connect the others, and show the answer in the
  graph. `onanswerChange` and `(answerChange)` report it, and `ask(questionId)` asks from
  your own button.
- `<GraphPatternFinder find={findPatternInSlices} />` and
  `<graphspotlight-pattern-finder [find]="find" />` find more places like the selected
  nodes, or shapes such as triangles. `onmatchChange` and `(matchChange)` report them,
  and `open(target)` starts from your own button.
- `<GraphNotes {notes} />` and `<graphspotlight-notes [notes]="notes" />` show the notes
  from `createGraphAnnotations()` in the graph and in a list. They have `goTo()` and `add()`.
- `<GraphResultList state={results} label="Services" onactivate={show} />` and
  `<graphspotlight-result-list [state]="results" label="Services" (activate)="show($event)" />`
  show search hits, a path or other results as a list of buttons, also outside the graph.
  A press reports the node or edge, and your app decides what happens. See
  [ordered results](graph-investigations.md).
- `<GraphEventTimeline {engine} />` and
  `<graphspotlight-event-timeline [engine]="engine" />` show
  [when each edge happened](../guides/timeline.md#see-every-event-next-to-the-graph).
  Svelte has `onrangeChange` and `onpinnedChange`, Angular `(rangeChange)` and
  `(pinnedChange)`.
- `<GraphDescription />` and `<graphspotlight-description />` show the graph in words.
  Screen readers get the text also without them. `description` of the graph changes it.
- `<GraphMergedEdges>` in Svelte and `<graphspotlight-merged-edges>` in Angular draw many
  edges between the same two nodes as one line that opens on a double click. See
  [merge parallel edges](../guides/explore.md#merge-parallel-edges).
- `<GraphToolbar>` in Svelte and `<graphspotlight-toolbar>` in Angular show buttons at
  everything that is selected, with the same entries as the context menu.
- `<GraphPopover>` in Svelte and `<graphspotlight-popover>` in Angular keep your own
  content at the selected node or edge, or at the one in `nodeId` or `edgeId`. The
  content works as in the details. `onclose` and `(closed)` report that a person
  closed it.
- `<GraphEdgeLine>` in Svelte and `<graphspotlight-edge-line>` in Angular let your own
  component draw an edge as SVG. `<GraphEdgeContent>` and
  `<graphspotlight-edge-content>` put HTML on it, for example a button. See
  [your own edges](custom-canvas-visuals.md#your-own-edges).
- `<GraphLoading />` and `<graphspotlight-loading />` show a sign while the first
  layout of a large graph runs.

All options are in [search, filter and inspect](../guides/explore.md).

## Choose a layout

Pass a layout as `layout`, for example `createTreeLayout()` from
`@graphspotlight/layouts`. Your application owns it. The component runs it and never
disposes it, so several graphs can share one. Setting an equal layout again does
not run it.

For a layout with a Worker, pass a `createLayout` function instead. The component
owns the layout that the function returns. It cancels an unfinished run and
disposes the layout when the function changes or the component unmounts.

`layoutOptions` applies to every run. For nodes that are larger than the default
circles, `{ measureNodes: { padding: 12 } }` makes geometry-aware layouts leave
room for them.

If both are set, `createLayout` wins. `null` leaves placement to you.

## Draw with WebGL

`rendererFactory` returns the renderer. Keep the function outside the Svelte
component or in an Angular field, because a new function creates the graph again.

```ts
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

const createRenderer = () => createGraphRenderer({ renderer: 'webgl' })
```

The minimap, the boxes and the collapse buttons need the Canvas renderer, which is
the default.
