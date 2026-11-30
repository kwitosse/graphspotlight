# Vue Package

Package name: `@graphspotlight/vue`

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
