# @graphspotlight/angular

Experimental Angular component for interactive node-link graphs, drawn on
Canvas. Works with Angular 20.3, 21 and 22.

**Stability:** experimental. The API can change in any release.

[Website](https://graphspotlight.dev/) · [Docs](https://graphspotlight.dev/docs/) · [Examples](https://graphspotlight.dev/gallery/) · [GitHub](https://github.com/kwitosse/graphspotlight)

Writing code with an AI assistant? Point it to `GUIDE.md` in this package. It
holds the rules, starters for each framework and copyable recipes for the
installed version.

## Install

```sh
npm install @graphspotlight/angular
```

Add `@graphspotlight/layouts` to choose a layout, and `@graphspotlight/renderer`
for the dark theme.

This is a public alpha. APIs can change between releases, so pin the exact version.

## Draw a graph

Add `ServiceGraphComponent` to the `imports` of a component and write
`<app-service-graph />` in its template.

```ts
import { Component, signal } from '@angular/core'
import { GraphComponent } from '@graphspotlight/angular'

@Component({
  selector: 'app-service-graph',
  imports: [GraphComponent],
  template: `
    <graphspotlight-graph
      style="height: 400px"
      [graph]="graph"
      ariaLabel="Service dependencies"
      (selectionChange)="selected.set($event.selectedNodeIds.join(', '))"
    />
    <p>Selected: {{ selected() || 'nothing yet' }}</p>
  `
})
export class ServiceGraphComponent {
  readonly graph = {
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
  readonly selected = signal('')
}
```

Nodes without positions are arranged automatically. Give the graph or its parent a height, or the graph stays
blank. Keep `graph` outside of values that change: a new object loads the data
again. The [quickstart](https://graphspotlight.dev/docs/getting-started/angular.html)
adds a layout and your own data.

## Draw nodes with your own components

Import `GraphNodeDirective` and write a template inside the graph:

```html
<graphspotlight-graph [graph]="graph">
  <ng-template graphspotlightNode let-node>
    <div class="card" [class.selected]="node.selected">{{ node.label }}</div>
  </ng-template>
</graphspotlight-graph>
```

The graph measures the content and keeps the cards apart. Cards can be dragged, and
their buttons and links keep working. Mark a row with `[graphspotlightRow]` from
`GraphRowDirective`, and an edge can connect to it. See
[your own components](../../docs/concepts/svelte-angular.md#draw-nodes-with-your-own-components).

## Inputs, outputs and lifecycle

`graph` is a required signal input. Pass a new `RawGraph` object for each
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
graph. `nodeDoubleClick` reports a double click on a node.

`tooltip`, `highlightNeighbors` and `cursorFeedback` control hover feedback.
`[interactive]="{ wheelAction: 'page' }"` lets the mouse wheel scroll the page.

`nodeClick`, `edgeClick`, `canvasClick`, `hoverChange`, `nodeDragStart`,
`nodeDrag`, `nodeDragEnd`, `nodeDragLifecycle`, `panCancel` and `contextMenu` report what people do with the graph.
Keep the selection in your own state with `[(selection)]`. `theme`, `highlight`,
`viewport` and `interactionStyles` change the mounted graph. `[interactive]="false"`
turns all input off. `highlightNeighborsOn` set to `selection` keeps the neighbors of
the selected nodes highlighted. `layoutOptions` applies to every layout run.

The mounted component has `centerOnNode`, `fitToView`, `exportImage` and `exportSvg`. See
[center a node and download an image](../../docs/concepts/svelte-angular.md#center-a-node-and-download-an-image).

`graphUpdatePolicy` set to `preserve` keeps positions and camera when live data
arrives, and `makeRoom` lets nearby nodes move aside for new ones. `pinOnDrag` keeps a
node where a person drops it. `pinnedNodeIds` and `(pinnedNodeIdsChange)` hold the pins in
your state. `layout` takes a layout that your app owns, next to `createLayout`, and
`rendererFactory` draws with another renderer such as WebGL. See
[selection, live data and layouts](../../docs/concepts/svelte-angular.md#selection-clicks-and-menus).

Put `graphspotlight-controls`, `graphspotlight-minimap` and
`graphspotlight-panel` inside the graph. `groups` draws named boxes that open and
close, and `collapsible` does the same for the branches of a tree.
`graphspotlight-timeline` shows the graph at one moment, or during a time range
with `selectSpan`, and plays how it changed.
See [zoom buttons, minimap, groups and trees](../../docs/concepts/svelte-angular.md#zoom-buttons-minimap-groups-and-trees).

`graphspotlight-search`, `graphspotlight-filter`, `graphspotlight-details` and
`graphspotlight-context-menu` let people find nodes, hide some, read their data and
open a menu. `graphspotlight-hidden-note` with `getHideMenuItems` lets people hide nodes or keep only
some, and `graphspotlight-style-picker` choose what colors and sizes show.
`graphspotlight-group-picker` groups nodes by a field of the data, and `getGroupMenuItems` groups a selection.
`graphspotlight-path-finder` shows how two nodes are connected,
`graphspotlight-layout-picker` lets people arrange the graph in another way,
`graphspotlight-history` goes back and forward through what people did, and
`graphspotlight-description` shows the graph in words. `graphspotlight-expand` loads the neighbors of a node when someone opens it. `graphspotlight-merged-edges` draws many edges between the same two nodes as one line. `graphspotlight-neighborhood` shows only what is within a few steps of
a node. `graphspotlight-toolbar` shows buttons at everything that is selected.
`graphspotlight-popover` shows your own content at a node or edge,
`graphspotlight-edge-line` and `graphspotlight-edge-content` let your components
draw edges and stand on them, and
`graphspotlight-loading` a sign while the first layout runs. See [search, filter and inspect](../../docs/guides/explore.md).

`ready` supplies the mounted engine. `graphEvent` forwards engine events.
`selectionChange` supplies the binding's selection, and `viewportChange`
supplies the camera state on graph input. The app owns source data, detail UI
and any validation messages. Canvas drawing and pointer selection belong to
the binding.

`error` reports graph validation, mount and layout failures handled by the
binding. After an invalid update, the previous graph remains loaded. Pass a
corrected graph object. This also works when the first graph was invalid. On input replacement the binding cancels its active layout
and disposes the factory result if it has `dispose()`. On unmount it also
detaches input handlers and destroys the engine. Treat the engine from `ready`
as borrowed for that mount.

This experimental binding renders the Canvas in the browser. A visually hidden
list gives keyboard and screen reader users the nodes and edges. Translate its
texts with `[itemList]`, or turn it off with `[itemList]="false"`. See
[the built-in item list](../../docs/concepts/accessibility-and-input.md#built-in-item-list)
and the
[Svelte and Angular guide](../../docs/concepts/svelte-angular.md).
