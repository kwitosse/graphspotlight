---
title: Vue 3 Graph Component
description: 'Render an interactive network graph in Vue 3: install, props, events, composables and adding data. Includes notes on Vue 2.7.'
---

# Vue binding

`@graphspotlight/vue` is a thin Vue 3 adapter over `GraphEngine`, built on the same
public engine, renderer and interaction contracts as the
[React adapter](./react.md). It adds no graph behavior of its own.

Use `Graph` when a Vue application wants GraphSpotlight to own the mounted graph view
while the app owns data, selection state and the surrounding UI.

For a first graph, follow the [Vue quickstart](../getting-started/vue.md).

## Install

```sh
npm install @graphspotlight/vue @graphspotlight/layouts
```

## Minimal usage

The package ships render-function components, so it works with or without
single-file components and needs no Vue compiler at runtime.

```vue
<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { createCircularLayout } from '@graphspotlight/layouts'
import {
  Graph,
  useGraphSelector,
  type GraphExpose,
  type GraphSelectionState
} from '@graphspotlight/vue'

const graph = shallowRef({
  nodes: [
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' }
  ],
  edges: [{ source: 'a', target: 'b', directed: true }]
})
const layout = createCircularLayout()
const fit = { padding: 24, extent: 'rendered' } as const
const selection = shallowRef<GraphSelectionState>()
const view = shallowRef<GraphExpose | null>(null)
const nodeCount = useGraphSelector(
  computed(() => view.value?.engine ?? null),
  (snapshot) => snapshot?.nodes.length ?? 0
)
</script>

<template>
  <Graph
    ref="view"
    :graph="graph"
    :layout="layout"
    :fit-to-view-on-layout="fit"
    v-model:selection="selection"
    style="height: 480px"
    @node-click="(event) => console.log(event.nodeId)"
  />
  <p>{{ nodeCount }} nodes</p>
</template>
```

The graph fills its parent when the parent has a height. A height on `Graph`
itself wins. `extent: 'rendered'` also makes room for the labels and the full size of
the nodes. `fit-to-view-on-layout` without a value does the same. With options but no
`extent`, only the node centers are fitted, so outer nodes can be cut off.

Without a `layout`, nodes that have no positions are arranged with a force
layout. Pass `:layout="null"` to place them yourself.

If your nodes have their own positions, the component brings them into view when
it is first shown. After a `layout` that you pass, it does so when a node would be
cut off. Later data updates with `graph-update-policy="preserve"` do not move the
camera. Set `fitToViewOnLayout` to choose the padding, or to `false` to leave the
camera alone. A `viewport` or
`defaultViewport` wins.

With `follow-new-nodes`, the camera
[follows live data](../guides/common-tasks.md#follow-live-data-with-the-camera)
until a person moves it. `fitToView({ nodeIds })` on the handle shows only some
nodes.

## Load data and add to it

Start with an empty graph, replace it when the data arrives and add to it later:

```vue
<script setup>
import { onMounted, shallowRef } from 'vue'
import { Graph } from '@graphspotlight/vue'

const network = shallowRef({ nodes: [], edges: [] })
onMounted(async () => {
  network.value = await loadNetwork()
})
async function addNeighbors(id) {
  const more = await loadNeighbors(id)
  network.value = {
    nodes: [...network.value.nodes, ...more.nodes],
    edges: [...network.value.edges, ...more.edges]
  }
}
</script>

<template>
  <Graph
    :graph="network"
    graph-update-policy="preserve"
    style="height: 480px"
    @node-click="(event) => addNeighbors(event.nodeId)"
  />
</template>
```

`loadNetwork` and `loadNeighbors` are your own functions. Known nodes, the
selection and the camera stay as they are. `v-model:selection` holds
`selectedNodeIds` and `selectedEdgeIds`. In TypeScript, type the empty graph:
`shallowRef<RawGraph<Device>>({ nodes: [], edges: [] })`. `RawGraph`,
`GraphStyleRules`, `GraphViewFilter` and the other types of the properties come from
`@graphspotlight/vue`.

[Common tasks](../guides/common-tasks.md) covers colors, highlights, filters and
PNG export.

## Draw nodes with your own components

Fill the `node` slot of `Graph`. It draws every node:

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { Graph } from '@graphspotlight/vue'
import { createHierarchicalLayout } from '@graphspotlight/layouts'

const layout = createHierarchicalLayout()
const graph = {
  nodes: [
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' }
  ],
  edges: [{ source: 'orders', target: 'payments' }]
}
const restarts = ref<Record<string, number>>({})
</script>

<template>
  <Graph :graph="graph" :layout="layout" style="height: 480px">
    <template #node="{ id, label, selected }">
      <div :class="['card', { selected }]">
        <strong>{{ label }}</strong>
        <button @click="restarts[id] = (restarts[id] ?? 0) + 1">
          Restart ({{ restarts[id] ?? 0 }})
        </button>
      </div>
    </template>
  </Graph>
</template>
```

- The slot gets `id`, `label`, `data`, `selected` and more of the node. Keep what
  changes, such as a status, in your state and leave `graph` as it is. The card then
  updates in place and nothing moves.
- Dragging, clicking, hovering and the wheel work on the whole card. Buttons, links,
  form fields and elements with `data-graphspotlight-control` keep the pointer for
  themselves.
- The wheel scrolls a list with `overflow: auto` inside a card and zooms the graph
  everywhere else. See [lists inside cards](interactions.md#lists-inside-cards).
- The graph measures each card, keeps the cards apart in the layout and ends the edges
  at their border. If a card changes its size, the edges follow. The layout does not
  run again for that. With `make-room`, the other nodes
  [move aside](react.md#make-room-for-open-cards), and back when the card shrinks.
- Closed groups stay drawn nodes. An [exported image](bitmap-export.md), SVG or PDF shows
  a box of the same size with the `label` or `id` of the node in place of a card. The cards need the Canvas renderer, which is the default.
- Up to 200 cards are all in the document. In a larger graph, those near the visible
  area come first, and those around it follow while the camera rests. Cards stay in the
  document until there are more than 1,000. Once the camera has rested for a second,
  the browser skips those far outside of the view. They keep their state, but the Tab
  key and the search of the browser do not find them until the camera comes closer.

To lead edges to the rows of a card, for example from column to column of a database
schema, wrap each row in `GraphRow` and name the rows in the edge:

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { Graph, GraphRow, type GraphRowTarget } from '@graphspotlight/vue'
import { createHierarchicalLayout } from '@graphspotlight/layouts'

const layout = createHierarchicalLayout({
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
const row = ref<GraphRowTarget | null>(null)
</script>

<template>
  <Graph
    v-model:selected-row="row"
    :graph="graph"
    :layout="layout"
    style="height: 480px"
  >
    <template #node="{ id, data }">
      <div class="table">
        <strong>{{ id }}</strong>
        <GraphRow v-for="name in data.columns" :id="name" :key="name">
          {{ name }}
        </GraphRow>
      </div>
    </template>
  </Graph>
</template>
```

A click on a row highlights everything that leads to it and that it leads to.
`@selected-row-change` reports the row and its path. Rows on the path have the
attribute `data-on-path`, and the selected one has `data-selected`.
`:selectable="false"` makes a row only a place for lines. More is in
[connect edges to rows](react.md#connect-edges-to-rows-inside-a-card). See
[the example](../../vue/node-cards/index.html).

## Zoom buttons, minimap, groups and trees

Put `GraphControls`, `GraphMinimap` and `GraphPanel` in the slot of `Graph`:

```vue
<script setup lang="ts">
import { ref } from 'vue'
import {
  Graph,
  GraphControls,
  GraphMinimap,
  GraphPanel
} from '@graphspotlight/vue'

const groups = [
  { id: 'shop', label: 'Shop', nodeIds: ['orders', 'payments'] },
  { id: 'data', label: 'Databases', parentId: 'shop', nodeIds: ['orders-db'] }
]
const closed = ref<readonly string[]>(['data'])
</script>

<template>
  <Graph
    :graph="graph"
    :groups="groups"
    v-model:collapsed-group-ids="closed"
    style="height: 480px"
  >
    <GraphPanel position="top-left">{{ groups.length }} groups</GraphPanel>
    <GraphControls />
    <GraphMinimap />
  </Graph>
</template>
```

- `groups` draws named boxes. A button closes each box into one node and opens
  it again. `groupBackground` sets the room and the colors.
- `collapsible` gives every node with children a button that hides its branch.
  Set `collapsible="incoming"` when edges point from child to parent. The
  `layout` you pass runs again after each change, and the node you pressed stays
  in place.
- `v-model:collapsed-group-ids` and `v-model:collapsed-node-ids` keep closed
  items in your state. Without them the graph keeps track itself, starting from
  `default-collapsed-group-ids` and `default-collapsed-node-ids`.
- `:collapse-controls="false"` removes the buttons.
- `collapse-on-click` also opens and closes a group or a branch with a click on its box
  or node. `:rearrange-on-collapse="false"` leaves all other nodes where they are.
- `GraphControls` takes `labels` to translate its names, and its slot adds your
  own buttons. `show-move` adds a button that
  [moves nodes without dragging](./accessibility-and-input.md#move-nodes-without-dragging).
- `GraphTimeline` adds a slider with a play button along the bottom and shows
  the graph as it was at one moment. Say when items exist with `node-time` or
  `edge-time`, for example `:node-time="(node) => node.data?.year"`. A function
  returns a number, a `Date` or a span such as `{ from: 2019, to: 2023 }`.
  `@time-change` reports the moment, with dates in milliseconds. A template ref
  gives `play()`, `pause()` and `setTime()`. It works with every renderer. With
  `select-span`, two handles choose
  [a time range](../guides/timeline.md#select-a-time-range), and `@span-change`
  reports its start and end.
- `GraphLegend` explains colors, sizes and lines, for example
  `:sections="[{ title: 'Kind', scale: colors, nodeValue: (n) => n.data?.kind }]"`.
  Pointing at an entry highlights its nodes, and a click hides them. See
  [scales and legends](style-scales.md#show-a-legend).
- `useGraphView()` returns the handle of the surrounding graph to your own
  components in the slot. To place the controls, the minimap, the legend or the timeline
  somewhere else, pass them the handle from the `ready` event as `view`.

The minimap, the boxes and the collapse buttons need the Canvas renderer, which
is the default. See
[the example with all parts](../../vue/building-blocks/index.html) and
[nested groups](nested-groups.md).

## Search, filter, details and a menu

Put these parts in the slot of `Graph` too. `facets` and `menu` come from your
script:

```vue
<template>
  <Graph :graph="graph" style="height: 480px">
    <GraphSearch />
    <GraphFilter :facets="facets" />
    <GraphDetails v-slot="{ item }">
      <template v-if="item.type === 'node'">{{ item.node.data.team }}</template>
    </GraphDetails>
    <GraphContextMenu :items="menu" />
  </Graph>
</template>
```

- `facets` is a list such as
  `[{ label: 'Team', nodeValue: (node) => node.data?.team }]`.
- `menu` is a function that gets the node, the edge or the background and returns
  entries such as `{ label: 'Open', onSelect: () => {} }`. Entries can also have icons,
  submenus and shortcuts, see [context menu](../guides/explore.md#context-menu).
- Without a slot, `GraphDetails` lists the texts and numbers in `data`.
- `@result`, `@hidden-change`, `@ranges-change` and `@item-change` report what people
  do. A template ref gives `focus()` for the search, and `getHidden()`, `setHidden()`,
  `getRanges()` and `setRanges()` for the filter.
- `<GraphHiddenNote />` tells how many items people have hidden and undoes it. Add the
  entries of `getHideMenuItems` to the context menu.
- `<GraphStylePicker :fields="fields" />` lets people choose what colors and sizes
  show. `@choice-change` reports it.
- `<GraphGroupPicker :fields="fields" />` lets people group nodes by a field.
  `@grouping-change` reports it, and a template ref gives `getGrouping()` and
  `setGrouping()`. Add the entries of `getGroupMenuItems` to the context menu for groups
  from a selection.
- `<GraphNeighborhood :node-id="nodeId" :steps="2" direction="out" />` shows only
  what is within two steps of a node. `null` shows the whole graph again.
- `<GraphExpand :load="load" />` loads the neighbors of a node when someone opens it.
  `@opened-change` reports them, and a template ref gives `open()`, `close()` and
  `getOpened()`. See [open neighbors](../guides/explore.md#open-neighbors).
- `<GraphGrid />` shows dots or lines behind the graph. See
  [show a grid](../guides/editing.md#show-a-grid-behind-the-graph).
- `<GraphPathFinder />` finds the paths between two nodes. `@path-change` reports them,
  and a template ref gives `open()` and `close()`.
- `<GraphHistory />` goes back and forward through what a person did. A template ref
  gives `back()`, `forward()`, `goTo()`, `clear()`, `getState()` and `setState()`.
- `<GraphLayoutPicker />` lets people arrange the graph in another way and go back.
  `@choice-change` reports the choice. A template ref gives `getChoice()` and `setChoice()`.
- `<GraphSavedViews />` saves how the graph looks under a name and opens it again.
  `@views-change` reports the views, so that you can store them. A template ref gives
  `save()`, `open()`, `getViews()` and `setViews()`.
- `<GraphDescription />` shows the graph in words. Screen readers get the text also
  without it. `:description` of `Graph` changes it.
- `<GraphTable :view="view" />` shows nodes and edges in a table next to the graph. The
  view comes from the `ready` event.
- `<GraphChanges :before="earlier" />` shows what changed since an earlier version.
  `@changes-change` reports the IDs, and a template ref gives `next()`, `previous()`
  and `setVersion()`.
- `<GraphAnalysis :questions="questions" />` offers questions such as which nodes connect
  the others, and shows the answer in the graph. `@answer-change` reports it. A template
  ref gives `ask()` and `getQuestion()`.
- `<GraphPatternFinder :find="findPatternInSlices" />` finds more places like the selected
  nodes, or shapes such as triangles. `@match-change` reports them. A template ref gives
  `open()` and `close()`.
- `<GraphNotes :notes="notes" />` shows the notes from `createGraphAnnotations()` in the
  graph and in a list. A template ref gives `goTo()` and `add()`.
- `<GraphMergedEdges />` draws many edges between the same two nodes as one line that
  opens on a double click. See
  [merge parallel edges](../guides/explore.md#merge-parallel-edges).
- `<GraphToolbar :items="buttons">` shows buttons at everything that is selected, with
  the same entries as `GraphContextMenu`.
- `<GraphEventTimeline :view="view" />` shows
  [when each edge happened](../guides/timeline.md#see-every-event-next-to-the-graph).
  It emits `rangeChange` and `pinnedChange`.
- `<GraphPopover v-slot="{ item }">` keeps your own content at the selected node or
  edge, or at the one in `node-id` or `edge-id`. `@close` reports that a person
  closed it.
- `<GraphEdgeLine v-slot="{ edge }">` lets your own component draw an edge as SVG, and
  `<GraphEdgeContent v-slot="{ edge }">` puts HTML on it, for example a button. See
  [your own edges](custom-canvas-visuals.md#your-own-edges).
- `<GraphLoading />` shows a sign while the first layout of a large graph runs.

All options are in [search, filter and inspect](../guides/explore.md).

## Lifecycle

- **Mount:** one engine and one `CanvasGraphRenderer` (or `rendererFactory()`)
  per mounted host `div`. `ready` fires with the exposed handle.
- **Prop updates:** a new `graph` reference is loaded into the same engine. It
  is arranged again if it connects other nodes than before, and the camera keeps what
  a person zoomed to (`graphUpdatePolicy: 'preserve'` arranges and fits only the
  first data, then keeps positions and viewport and places new nodes next to
  their neighbors). Without a `layout`, the new arrangement stays close to the
  old one. All other props except `rendererFactory` update in place, so
  zoom, selection and moved nodes stay. A built-in layout runs again only when
  its options change. See
  [change the layout or theme](react.md#change-the-layout-or-theme).
- **Recreation:** a new `rendererFactory` recreates the engine, exactly as in
  React. Keep its reference stable.
- **Resize:** the engine's own `ResizeObserver` follows the host size.
- **Dispose:** unmounting removes every DOM listener and destroys the engine. If
  application code destroys the engine directly, the component releases its
  runtime and the handle returns `null`.

## Props, events and handle

Props mirror the React `GraphProps` without the callback props: `graph`,
`graphUpdatePolicy`, `layout`, `layoutOptions`, `fitToViewOnLayout`,
`followNewNodes`, `makeRoom`, `overview`, `pinnedNodeIds`, `pinOnDrag`, `rerouteOnDrag`, `theme`,
`interactionStyles`, `interactionStyleMode`, `styleRules`, `edgeAnchors`,
`viewFilters`, `viewProjection`, `groups`, `collapsedGroupIds`, `defaultCollapsedGroupIds`,
`groupBackground`, `collapsible`, `collapsedNodeIds`, `defaultCollapsedNodeIds`,
`collapseControls`, `collapseOnClick`, `rearrangeOnCollapse`, `focusOnPointerDown`, `highlight`, `viewport`, `defaultViewport`, `selection`,
`defaultSelection`, `interactive`, `cursorFeedback`, `highlightNeighbors`,
`tooltip`, `itemList`, `selectedRow`, `rendererFactory` and `ariaLabel`. A `tooltip` function returns text
or a DOM element.

Callbacks become Vue events: `ready`, `graph-event`, `viewport-change`,
`update:selection` (for `v-model:selection`), `selection-change`,
`update:collapsed-group-ids`, `update:collapsed-node-ids`, `update:pinned-node-ids`,
`update:selected-row`, `selected-row-change`,
`region-change`, `hover-change`, `node-click`, `node-double-click`, `edge-click`, `canvas-click`,
`node-drag-start`, `node-drag`, `node-drag-end`, `node-drag-lifecycle`,
`drag-group-reject`, `pan-cancel`, `double-click-zoom-lifecycle`,
`long-press`, `context-menu` and `error`. Long-press detection only runs while a `long-press`
listener is attached. The second argument of `viewport-change` tells who moved the
camera: `'user'`, `'app'` or `'layout'`. Without an `error` listener, failures go to the
console and the last valid graph stays.

`node-drag-lifecycle` tells how a drag ended: its `phase` is `started`, `completed` or
`cancelled`, with the `reason`. `pan-cancel` gives the reason when a move of the view
stops early.

A press on the graph takes the keyboard focus, so that shortcuts work. Set
`:focus-on-pointer-down="false"` when the focus should stay where it is, for example in
a search field.

`node-click` carries `groupId` when the node stands for a closed group.

`context-menu` fires for a right click, a long press and the menu key. Its `type` is
`node:context-menu`, `edge:context-menu` or `canvas:context-menu`, with `nodeId` or
`edgeId`. Call `event.nativeEvent.preventDefault()` and show your own menu at
`event.screenPoint`. `@contextmenu` without the hyphen is still the plain DOM event.

An invalid graph is reported and the last valid one stays. If the first graph is
invalid, the component starts as soon as valid data arrives.

With a `selection` prop the component is controlled: user input emits
`update:selection` and the view only changes when the owner commits it.

A template ref exposes `engine` (reactive), `getEngine`, `getViewport`,
`setViewport`, `fitToView`, `centerOnNode`, `exportImage`, `exportSvg`, `runLayout`, `clearPositionMemory`, `render`,
`getSelection`, `setSelection` and `clearSelection`. Without a `layout`,
`runLayout` runs the automatic one, which can move every node.

## Result list

`GraphResultList` shows search hits, a path or other results as a list of
buttons with messages for screen readers. It has the same props as in React. It is
new in `0.1.0-alpha.8`.
Pressing a row emits `activate` with its node or edge, and your app decides what
happens:

```vue
<script setup lang="ts">
import { ref } from 'vue'
import {
  Graph,
  GraphResultList,
  type ExplorationTarget,
  type GraphInstance,
  type GraphResultListState
} from '@graphspotlight/vue'

const graph = {
  nodes: [
    { id: 'orders', label: 'Orders' },
    { id: 'stock', label: 'Stock' }
  ],
  edges: [{ source: 'orders', target: 'stock' }]
}
const view = ref<GraphInstance | null>(null)
const results = ref<GraphResultListState>({
  status: 'ready',
  message: '1 service found',
  rows: [
    {
      key: 'stock',
      target: { type: 'node', nodeId: 'stock' },
      label: 'Stock',
      description: 'Called by Orders',
      available: true,
      unavailableReason: null
    }
  ]
})
function show(target: ExplorationTarget) {
  if (target.type !== 'node') return
  view.value?.setSelection({ selectedNodeIds: [target.nodeId] })
  view.value?.centerOnNode(target.nodeId)
}
</script>

<template>
  <Graph ref="view" :graph="graph" style="height: 400px" />
  <GraphResultList :state="results" label="Services" @activate="show" />
</template>
```

Set `available: false` and a reason for a row that the graph hides. Without an
`activate` listener, all buttons are disabled. For a plain search field with
suggestions, use [`GraphSearch`](../guides/explore.md) instead.
<a href="../../storybook/?path=/story/vue-result-list--find-services" target="_self">Try it with a small service map</a>.

## Composables

- `useGraphSelector(engine, selector, { isEqual })` returns a shallow ref that
  only changes when the selected value changes. `engine` may be a ref, getter
  or plain value; the subscription follows it and ends with the component scope
  or the engine.
- `useGraphExtension(engine, factory, { enabled })` installs a fresh extension
  per engine/factory, toggles it from a reactive `enabled` and disposes it with
  the scope.

## Current limits

There is no Vue counterpart yet for the measured HTML node layer. Separate experimental [Svelte and Angular bindings](svelte-angular.md)
share the same engine.

Runnable example: [Vue graph binding](../../vue/basic/index.html).

## Vue 2.7 with the standalone SDK

Vue 2.7.16 apps can use the public graph engine, Canvas renderer and DOM input
adapter directly. The `@graphspotlight/vue` binding declares Vue `>=3.3`.

The example in `examples/vue/standalone-2.7/` uses Vue render functions. Its
`mounted` hook creates the engine and attaches input. It keeps those objects
outside Vue's reactive data and stores the displayed selection in reactive
state. When the source changes, the example calls `updateGraph(nextGraph)` on the
DOM input handle. Camera controls call `engine.setViewport`.

The same engine supplies `createGraphExploration` and `attachGraphCompanion`.
The sibling DOM companion provides searchable node and edge names, native
focus buttons and selection checkboxes, and a polite live status. Both Canvas
selection and companion actions update the engine. Vue keeps the selection
summary in sync with exploration state. Each mount installs a new minimap
plugin in the app-owned overview container. `beforeDestroy` disposes the input,
companion, exploration subscriptions and minimap before destroying the engine.

### Install and run the example

Use Node.js 22.13+ and npm. Copy the example outside the SDK workspace and pass
the directory containing `core`, `engine`, `interactions`, `layouts`,
`renderer` and `layer-minimap` tarballs from the same SDK build.

```sh
consumer_dir="$(mktemp -d)"
cp -R examples/vue/standalone-2.7/. "$consumer_dir"
cd "$consumer_dir"
node install-sdk.mjs /absolute/path/to/sdk-tarballs
npm install --strict-peer-deps --ignore-scripts
npm run build
npm run dev
```

Click a node or press Space on its selection checkbox. Tab to a focus button
to focus the named graph item. **Update graph** changes the target label and
**Wider view** zooms out. **Unmount graph** removes the Canvas, companion and
minimap, and **Mount graph** attaches a fresh engine and overview to the same
app-owned container.

From an installed SDK checkout, run `pnpm exec playwright install chromium`
once, then `node scripts/check-vue27-consumer.mjs`. The check builds and packs
the six SDK packages and installs them with Vue 2.7.16 in a fresh npm project.
Chromium checks source and viewport updates, named controls, selection and
focus, live status attributes, keyboard minimap navigation and cleanup over
25 unmount/remount cycles. This verifies browser semantics. Screen-reader speech
and device-specific assistive behavior require a separate check. The installed
consumer has neither React nor a GraphSpotlight framework binding.
