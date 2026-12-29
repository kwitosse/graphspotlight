# @graphspotlight/svelte

Experimental Svelte component for interactive node-link graphs, drawn on
Canvas. Built for Svelte 5.

**Stability:** experimental. The API can change in any release.

[Website](https://graphspotlight.dev/) · [Docs](https://graphspotlight.dev/docs/) · [Examples](https://graphspotlight.dev/gallery/) · [GitHub](https://github.com/kwitosse/graphspotlight)

Writing code with an AI assistant? Point it to `GUIDE.md` in this package. It
holds the rules, starters for each framework and copyable recipes for the
installed version.

## Install

```sh
npm install @graphspotlight/svelte
```

Add `@graphspotlight/layouts` to choose a layout, and `@graphspotlight/renderer`
for the dark theme.

This is a public alpha. APIs can change between releases, so pin the exact version.

## Draw a graph

Use this as `App.svelte` in a Svelte 5 app.

```svelte
<script lang="ts">
  import { Graph } from '@graphspotlight/svelte'

  const graph = {
    nodes: [
      { id: 'gateway', label: 'Gateway' },
      { id: 'orders', label: 'Orders' },
      { id: 'database', label: 'Database' }
    ],
    edges: [
      { id: 'a', source: 'gateway', target: 'orders', directed: true },
      { id: 'b', source: 'orders', target: 'database', directed: true }
    ]
  }
  let selected = $state('')
</script>

<div style="height: 400px">
  <Graph
    {graph}
    ariaLabel="Service dependencies"
    onselectionChange={(state) => (selected = state.selectedNodeIds.join(', '))}
  />
</div>
<p>Selected: {selected || 'nothing yet'}</p>
```

Nodes without positions are arranged automatically. Give the parent of `Graph` a height, or the graph stays
blank. Keep `graph` outside of values that change: a new object loads the data
again. The [quickstart](https://graphspotlight.dev/docs/getting-started/svelte.html)
adds a layout and your own data.

## Draw nodes with your own components

```svelte
<Graph {graph}>
  {#snippet node({ label, selected })}
    <div class={['card', { selected }]}>{label}</div>
  {/snippet}
</Graph>
```

The graph measures the content and keeps the cards apart. Cards can be dragged, and
their buttons and links keep working. Wrap a row in `GraphRow`, and an edge can connect
to it. See [your own components](../../docs/concepts/svelte-angular.md#draw-nodes-with-your-own-components).

## Props, callbacks and lifecycle

`graph` is a required `RawGraph` prop. Pass a new graph object for each
replacement. Without a layout, the component
arranges nodes that have no positions. If you supply positions, it brings
the whole nodes into view. `fitToViewOnLayout` takes other fit options, or `false`
to leave the camera alone. `followNewNodes` keeps new nodes of live data in view
until a person moves the camera.
`ariaLabel` names the graph region and defaults to
`Graph`. Use `createLayout` to provide a factory that returns a fresh layout,
such as an app-configured Worker layout.

`styleRules` styles nodes and edges from their data, `viewFilters` hides some of
them and `edgeAnchors` sets where edges attach. Changes apply to the mounted
graph. `onnodeDoubleClick` reports a double click on a node.

`tooltip`, `highlightNeighbors` and `cursorFeedback` control hover feedback.
`interactive={{ wheelAction: 'page' }}` lets the mouse wheel scroll the page.

`onnodeClick`, `onedgeClick`, `oncanvasClick`, `onhoverChange`, `onnodeDragStart`,
`onnodeDrag`, `onnodeDragEnd` and `oncontextMenu` report what people do with the graph.
Keep the selection in your own state with `bind:selection`. `theme`, `highlight`,
`viewport` and `interactionStyles` change the mounted graph. `interactive={false}`
turns all input off. `highlightNeighborsOn` set to `selection` keeps the neighbors of
the selected nodes highlighted. `layoutOptions` applies to every layout run.

The mounted component has `centerOnNode`, `fitToView`, `exportImage` and `exportSvg`. See
[center a node and download an image](../../docs/concepts/svelte-angular.md#center-a-node-and-download-an-image).

`graphUpdatePolicy` set to `preserve` keeps positions and camera when live data
arrives, and `makeRoom` lets nearby nodes move aside for new ones. `pinOnDrag` keeps a
node where a person drops it. `pinnedNodeIds` and `onpinnedNodesChange` hold the pins in
your state. `layout` takes a layout that your app owns, next to `createLayout`, and
`rendererFactory` draws with another renderer such as WebGL. See
[selection, live data and layouts](../../docs/concepts/svelte-angular.md#selection-clicks-and-menus).

Put `GraphControls`, `GraphMinimap` and `GraphPanel` inside `Graph`. `groups`
draws named boxes that open and close, and `collapsible` does the same for the
branches of a tree. `GraphTimeline` shows the graph at one moment and plays how
it changed. See [zoom buttons, minimap, groups and trees](../../docs/concepts/svelte-angular.md#zoom-buttons-minimap-groups-and-trees).

`GraphSearch`, `GraphFilter`, `GraphDetails` and `GraphContextMenu` let people find
nodes, hide some, read their data and open a menu. `GraphExpand` loads the neighbors of a node when someone opens it. `GraphNeighborhood` shows only what is within a few steps of a node. `GraphHiddenNote` with `getHideMenuItems` lets people hide nodes or keep only some, and `GraphStylePicker` lets them choose what colors and sizes show. `GraphGroupPicker` groups nodes by a field of the data, and `getGroupMenuItems` groups a selection. `GraphPathFinder` shows how two nodes are connected, `GraphHistory` goes back and forward through what people did, and `GraphDescription` shows the graph in words. `GraphTable` shows nodes and edges in a table next to the graph. `GraphChanges` shows what changed between two versions. `GraphAnalysis` offers questions such as which nodes connect the others, and shows the answer in the graph. `GraphNotes` lets people write notes and mark them as done. `GraphPopover` shows your own content at a node or edge, and `GraphLoading` a sign while the first layout runs. See
nodes, hide some, read their data and open a menu. `GraphNeighborhood` shows only what is within a few steps of a node. `GraphHiddenNote` with `getHideMenuItems` lets people hide nodes or keep only some, and `GraphStylePicker` lets them choose what colors and sizes show. `GraphPathFinder` shows how two nodes are connected, `GraphHistory` goes back and forward through what people did, and `GraphDescription` shows the graph in words. `GraphTable` shows nodes and edges in a table next to the graph. `GraphPopover` shows your own content at a node or edge, `GraphEdgeLine` and `GraphEdgeContent` let your components draw edges and stand on them, and `GraphLoading` a sign while the first layout runs. See
[search, filter and inspect](../../docs/guides/explore.md).

`onready` supplies the mounted engine. `ongraphEvent` forwards engine events.
`onselectionChange` supplies the binding's selection, and `onviewportChange`
supplies the camera state on graph input. The app owns source data, detail UI
and any validation messages. Canvas drawing and pointer selection belong to
the binding.

`onerror` reports graph validation, mount and layout failures handled by the
binding. After an invalid update, the previous graph remains loaded. Pass a
corrected graph object. This also works when the first graph was invalid. On input replacement the binding cancels its active layout
and disposes the factory result if it has `dispose()`. On unmount it also
detaches input handlers and destroys the engine. Treat the engine from
`onready` as borrowed for that mount.

The experimental binding can render a named container on the server. Canvas
drawing starts when the component mounts in the browser. A visually hidden list
then gives keyboard and screen reader users the nodes and edges. Translate its
texts with `itemList`, or turn it off with `itemList={false}`. See
[the built-in item list](../../docs/concepts/accessibility-and-input.md#built-in-item-list)
and the
[Svelte and Angular guide](../../docs/concepts/svelte-angular.md).
