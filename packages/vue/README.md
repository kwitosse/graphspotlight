# @graphspotlight/vue

Interactive node-link graphs for Vue 3, drawn on Canvas.

[Website](https://graphspotlight.dev/) · [Docs](https://graphspotlight.dev/docs/) · [Examples](https://graphspotlight.dev/gallery/) · [GitHub](https://github.com/kwitosse/graphspotlight)

## Install

```sh
npm install @graphspotlight/vue@alpha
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
  <div style="height: 400px">
    <Graph :graph="graph" />
  </div>
</template>
```

Nodes without positions are arranged automatically. Pass a layout from
`@graphspotlight/layouts` to choose another arrangement, or `:layout="null"` to
place the nodes yourself.

## Selection and events

A thin Vue 3 binding over the GraphSpotlight engine: one `Graph` component plus the
`useGraphSelector` and `useGraphExtension` composables. It follows the same
lifecycle contract as `@graphspotlight/react` and uses only public engine, renderer
and interaction APIs.

```ts
import { Graph } from '@graphspotlight/vue'
import { createCircularLayout } from '@graphspotlight/layouts'

const layout = createCircularLayout()
// <Graph :graph="graph" :layout="layout" fit-to-view-on-layout
//        v-model:selection="selection" @node-click="onNodeClick" />
```

See [the Vue binding guide](../../docs/concepts/vue.md) and the runnable
[Vue example](../../examples/vue/basic/src/main.ts).
