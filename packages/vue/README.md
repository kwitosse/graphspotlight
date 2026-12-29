# @graphspotlight/vue

Interactive node-link graphs for Vue 3, drawn on Canvas.

**Stability:** experimental. The API can change in any release.

[Website](https://graphspotlight.dev/) · [Docs](https://graphspotlight.dev/docs/) · [Examples](https://graphspotlight.dev/gallery/) · [GitHub](https://github.com/kwitosse/graphspotlight)

Writing code with an AI assistant? Point it to `GUIDE.md` in this package. It
holds the rules, complete starters and copyable recipes for the installed
version: node colors, edge widths, detail panels, filters, cards, collapsible
branches, live data, dark mode and PNG export.

## Install

```sh
npm install @graphspotlight/vue
```

This is a public alpha. APIs can change between releases, so pin the exact version.

## Draw a graph

```vue
<script setup lang="ts">
import { Graph } from '@graphspotlight/vue'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'database', label: 'Database' }
  ],
  edges: [
    {
      id: 'gateway-orders',
      source: 'gateway',
      target: 'orders',
      directed: true
    },
    {
      id: 'orders-database',
      source: 'orders',
      target: 'database',
      directed: true
    }
  ]
}
</script>

<template>
  <Graph :graph="graph" style="height: 400px" />
</template>
```

The graph fills its parent. Give the parent or `Graph` itself a height, or the
graph stays blank.

Nodes without positions are arranged automatically. Pass a layout from
`@graphspotlight/layouts` to choose another arrangement, or `:layout="null"` to
place the nodes yourself.

## Keyboard and screen reader access

`Graph` contains a visually hidden list of its nodes and edges. Arrow keys move
the focus on the Canvas, Space and Enter select, and Shift with an arrow key
moves a node. Translate its texts with `:item-list`, or pass
`:item-list="false"` if your app has its own keyboard access. See
[the built-in item list](../../docs/concepts/accessibility-and-input.md#built-in-item-list).

## Draw nodes with your own components

```vue
<Graph :graph="graph" style="height: 480px">
  <template #node="{ label, selected }">
    <div :class="['card', { selected }]">{{ label }}</div>
  </template>
</Graph>
```

The graph measures the content and keeps the cards apart. Cards can be dragged, and
their buttons and links keep working. Wrap a row in `GraphRow`, and an edge can connect
to it. See [your own components](../../docs/concepts/vue.md#draw-nodes-with-your-own-components).

## Zoom buttons, minimap, groups and trees

Put `GraphControls`, `GraphMinimap` and `GraphPanel` in the slot of `Graph`.
`groups` draws named boxes that open and close, and `collapsible` does the same
for the branches of a tree. `GraphTimeline` shows the graph at one moment and
plays how it changed. See [zoom buttons, minimap, groups and trees](../../docs/concepts/vue.md#zoom-buttons-minimap-groups-and-trees).

`GraphSearch`, `GraphFilter`, `GraphDetails` and `GraphContextMenu` let people find
nodes, hide some, read their data and open a menu. `GraphExpand` loads the neighbors of a node when someone opens it. `GraphNeighborhood` shows only what is within a few steps of a node. `GraphHiddenNote` with `getHideMenuItems` lets people hide nodes or keep only some, and `GraphStylePicker` lets them choose what colors and sizes show. `GraphGroupPicker` groups nodes by a field of the data, and `getGroupMenuItems` groups a selection. `GraphPathFinder` shows how two nodes are connected, `GraphHistory` goes back and forward through what people did, and `GraphDescription` shows the graph in words. `GraphTable` shows nodes and edges in a table next to the graph. `GraphChanges` shows what changed between two versions. `GraphAnalysis` offers questions such as which nodes connect the others, and shows the answer in the graph. `GraphNotes` lets people write notes and mark them as done. `GraphPopover` shows your own content at a node or edge, and `GraphLoading` a sign while the first layout runs. See
nodes, hide some, read their data and open a menu. `GraphNeighborhood` shows only what is within a few steps of a node. `GraphHiddenNote` with `getHideMenuItems` lets people hide nodes or keep only some, and `GraphStylePicker` lets them choose what colors and sizes show. `GraphPathFinder` shows how two nodes are connected, `GraphHistory` goes back and forward through what people did, and `GraphDescription` shows the graph in words. `GraphTable` shows nodes and edges in a table next to the graph. `GraphPopover` shows your own content at a node or edge, `GraphEdgeLine` and `GraphEdgeContent` let your components draw edges and stand on them, and `GraphLoading` a sign while the first layout runs. See
[search, filter and inspect](../../docs/guides/explore.md).

## Selection and events

A thin Vue 3 binding over the GraphSpotlight engine: one `Graph` component plus the
`useGraphSelector` and `useGraphExtension` composables. It follows the same
lifecycle contract as `@graphspotlight/react` and uses only public engine, renderer
and interaction APIs.

```ts
import { Graph } from '@graphspotlight/vue'
import { createCircularLayout } from '@graphspotlight/layouts'

const layout = createCircularLayout()
const fit = { padding: 24, extent: 'rendered' }
// <Graph :graph="graph" :layout="layout" :fit-to-view-on-layout="fit"
//        style="height: 400px" v-model:selection="selection"
//        @node-click="onNodeClick" />
```

With `graph-update-policy="preserve"`, positions and camera stay when data changes, and
`make-room` lets nearby nodes move aside for new ones. `pin-on-drag` keeps a node where
a person drops it, and `v-model:pinned-node-ids` holds the pins in your state.

See [the Vue binding guide](../../docs/concepts/vue.md) and the runnable
[Vue example](../../examples/vue/basic/src/main.ts).
