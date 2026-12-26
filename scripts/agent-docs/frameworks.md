## Vue, Svelte and Angular starters

The props have the same names and values as in React. The recipes below use React
or plain TypeScript. Each starter here shows how the same thing is written in the
other frameworks. All of them use this module:

```ts
// service-graph.ts
import type { RawGraph } from '@graphspotlight/core'
import type { GraphStyleRules } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'

export interface Service {
  readonly status: 'ok' | 'down'
}

export const graph: RawGraph<Service> = {
  nodes: [
    { id: 'gateway', label: 'Gateway', data: { status: 'ok' } },
    { id: 'orders', label: 'Orders', data: { status: 'down' } }
  ],
  edges: [
    {
      id: 'gateway-orders',
      source: 'gateway',
      target: 'orders',
      directed: true
    }
  ]
}

export const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'status',
      appearance: (node) => ({
        node: { fill: node.data?.status === 'down' ? '#dc2626' : '#16a34a' }
      })
    }
  ]
}

export const layout = createHierarchicalLayout({
  direction: 'LR',
  rankSpacing: 160
})
```

### Vue

Install `@graphspotlight/vue`, `@graphspotlight/core`, `@graphspotlight/engine` and
`@graphspotlight/layouts`. The graph fills its parent, so give the parent or `Graph` itself a height.

```vue
<script setup lang="ts">
import { ref, useTemplateRef } from 'vue'
import {
  Graph,
  GraphControls,
  GraphMinimap,
  type GraphExpose
} from '@graphspotlight/vue'
import { graph, layout, styleRules } from './service-graph'

const view = useTemplateRef<GraphExpose>('view')
const selected = ref('')
</script>

<template>
  <Graph
    ref="view"
    :graph="graph"
    :layout="layout"
    :style-rules="styleRules"
    :fit-to-view-on-layout="{ padding: 24, extent: 'rendered', maxZoom: 1.25 }"
    graph-update-policy="preserve"
    highlight-neighbors
    highlight-neighbors-on="selection"
    style="height: 400px"
    @node-click="({ nodeId }) => (selected = String(nodeId))"
    @canvas-click="selected = ''"
  >
    <GraphControls />
    <GraphMinimap />
  </Graph>
  <button @click="view?.centerOnNode('orders')">Show orders</button>
  <p>Selected: {{ selected || 'nothing yet' }}</p>
</template>
```

To filter, read the ref before the predicate. Otherwise Vue does not notice that
the filter depends on it:

```ts
import { computed, ref } from 'vue'
import type { GraphViewFilter } from '@graphspotlight/vue'
import type { Service } from './service-graph'

const statuses = ref<Service['status'][]>(['ok', 'down'])

const viewFilters = computed<GraphViewFilter<Service>[]>(() => {
  const shown = [...statuses.value]
  return [
    {
      id: 'status',
      kind: 'node-filter',
      predicate: (node) => shown.includes(node.data!.status)
    }
  ]
})
```

Pass it as `:view-filters="viewFilters"`.

### Svelte 5

Install `@graphspotlight/svelte`, `@graphspotlight/core`, `@graphspotlight/engine` and
`@graphspotlight/layouts`. The graph fills its parent, so give the parent a height.
Events are callback props in the form `onnodeClick`.

```svelte
<script lang="ts">
  import {
    Graph,
    GraphControls,
    GraphMinimap,
    type GraphHandle
  } from '@graphspotlight/svelte'
  import { graph, layout, styleRules } from './service-graph'

  let view = $state<GraphHandle>()
  let selected = $state('')
</script>

<div style="height: 400px">
  <Graph
    bind:this={view}
    {graph}
    {layout}
    {styleRules}
    fitToViewOnLayout={{ padding: 24, extent: 'rendered', maxZoom: 1.25 }}
    graphUpdatePolicy="preserve"
    highlightNeighbors
    highlightNeighborsOn="selection"
    onnodeClick={({ nodeId }) => (selected = String(nodeId))}
    oncanvasClick={() => (selected = '')}
  >
    <GraphControls />
    <GraphMinimap />
  </Graph>
</div>
<button onclick={() => view?.centerOnNode('orders')}>Show orders</button>
<p>Selected: {selected || 'nothing yet'}</p>
```

To filter, read the state before the predicate, inside `$derived.by`, and pass the
result as `{viewFilters}`:

```ts
import type { GraphViewFilter } from '@graphspotlight/svelte'
import type { Service } from './service-graph'

let statuses = $state<Service['status'][]>(['ok', 'down'])

const viewFilters = $derived.by((): GraphViewFilter<Service>[] => {
  const shown = [...statuses]
  return [
    {
      id: 'status',
      kind: 'node-filter',
      predicate: (node) => shown.includes(node.data!.status)
    }
  ]
})
```

### Angular

Install `@graphspotlight/angular`, `@graphspotlight/core`, `@graphspotlight/engine` and
`@graphspotlight/layouts`. The graph fills its parent, so give the parent a height.
Keep objects such as fit options in fields of the component.

```ts
import { Component, signal, viewChild } from '@angular/core'
import {
  GraphComponent,
  GraphControlsComponent,
  GraphMinimapComponent
} from '@graphspotlight/angular'
import { graph, layout, styleRules } from './service-graph'

@Component({
  selector: 'app-service-graph',
  imports: [GraphComponent, GraphControlsComponent, GraphMinimapComponent],
  template: `
    <div style="height: 400px">
      <graphspotlight-graph
        [graph]="graph"
        [layout]="layout"
        [styleRules]="styleRules"
        [fitToViewOnLayout]="fit"
        graphUpdatePolicy="preserve"
        [highlightNeighbors]="true"
        highlightNeighborsOn="selection"
        (nodeClick)="selected.set($event.nodeId.toString())"
        (canvasClick)="selected.set('')"
      >
        <graphspotlight-controls />
        <graphspotlight-minimap />
      </graphspotlight-graph>
    </div>
    <button (click)="view().centerOnNode('orders')">Show orders</button>
    <p>Selected: {{ selected() || 'nothing yet' }}</p>
  `
})
export class ServiceGraphComponent {
  readonly view = viewChild.required(GraphComponent)
  readonly selected = signal('')
  readonly graph = graph
  readonly layout = layout
  readonly styleRules = styleRules
  readonly fit = { padding: 24, extent: 'rendered', maxZoom: 1.25 } as const
}
```

To filter, read the signal before the predicate, inside `computed`, and pass the
result as `[viewFilters]="viewFilters()"`:

```ts
import { computed, signal } from '@angular/core'
import type { GraphViewFilter } from '@graphspotlight/angular'
import type { Service } from './service-graph'

export class ServiceGraphComponent {
  readonly statuses = signal<Service['status'][]>(['ok', 'down'])
  readonly viewFilters = computed((): GraphViewFilter<Service>[] => {
    const shown = this.statuses()
    return [
      {
        id: 'status',
        kind: 'node-filter',
        predicate: (node) => shown.includes(node.data!.status)
      }
    ]
  })
}
```
