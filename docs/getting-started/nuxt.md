---
title: Use GraphSpotlight in Nuxt
description: Draw an interactive network graph in a Nuxt page with server rendering. Load the data with useFetch and draw it in the browser.
---

# GraphSpotlight in Nuxt

Use the Vue component directly in a page. It needs no `<ClientOnly>` and no
plugin. The server sends an empty, labelled graph area, and the browser draws the
graph into it.

## 1. Install

```sh
npm install @graphspotlight/vue @graphspotlight/layouts
```

## 2. Draw the graph

`server/api/graph.ts` returns the data. Replace it with your own query:

```ts
export default defineEventHandler(() => ({
  nodes: [
    { id: 'web', label: 'Web shop' },
    { id: 'orders', label: 'Orders' },
    { id: 'database', label: 'Database' }
  ],
  edges: [
    { id: 'a', source: 'web', target: 'orders', directed: true },
    { id: 'b', source: 'orders', target: 'database', directed: true }
  ]
}))
```

`app/pages/index.vue` draws it:

```vue
<script setup lang="ts">
import {
  Graph,
  GraphControls,
  type GraphSelectionState
} from '@graphspotlight/vue'
import { createHierarchicalLayout } from '@graphspotlight/layouts'

const { data: graph } = await useFetch('/api/graph')
const selection = shallowRef<GraphSelectionState>()
const layout = createHierarchicalLayout({ nodeSpacing: 100 })
const fit = { padding: 32, extent: 'rendered' } as const
</script>

<template>
  <div>
    <Graph
      v-if="graph"
      v-model:selection="selection"
      :graph="graph"
      :layout="layout"
      :fit-to-view-on-layout="fit"
      aria-label="Service map"
      style="height: 480px"
    >
      <GraphControls />
    </Graph>
    <p>Selected: {{ selection?.selectedNodeIds.join(', ') || 'nothing' }}</p>
  </div>
</template>
```

A new Nuxt project shows a welcome page. Replace `app/app.vue` with:

```vue
<template>
  <NuxtPage />
</template>
```

## Good to know

- Set the height on `Graph` itself.
- With `definePageMeta({ keepalive: true })`, the selection stays when people
  leave the page and come back.
- A layout worker needs a browser. Create it in `onMounted` and dispose it in
  `onBeforeUnmount`:

```vue
<script setup lang="ts">
import { Graph } from '@graphspotlight/vue'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'

const { data: graph } = await useFetch('/api/graph')
const layout = shallowRef<ReturnType<typeof createBrowserWorkerForceLayout>>()
onMounted(() => {
  layout.value = createBrowserWorkerForceLayout({ seed: 1 })
})
onBeforeUnmount(() => layout.value?.dispose())
</script>

<template>
  <Graph v-if="graph" :graph="graph" :layout="layout" style="height: 480px" />
</template>
```

[The Vue guide](../concepts/vue.md) describes all properties and events. Checked
with Nuxt 4.7 and Vue 3.5 in development and production.
