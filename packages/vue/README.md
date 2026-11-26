# Vue Package

Package name: `@graphora/vue`

A thin Vue 3 binding over the Graphora engine: one `Graph` component plus the
`useGraphSelector` and `useGraphExtension` composables. It follows the same
lifecycle contract as `@graphora/react` and uses only public engine, renderer
and interaction APIs.

```ts
import { Graph } from '@graphora/vue'
import { createCircularLayout } from '@graphora/layouts'

const layout = createCircularLayout()
// <Graph :graph="graph" :layout="layout" fit-to-view-on-layout
//        v-model:selection="selection" @node-click="onNodeClick" />
```

See [the Vue binding guide](../../docs/concepts/vue.md) and the runnable
[Vue example](../../examples/vue/basic/src/main.ts).
