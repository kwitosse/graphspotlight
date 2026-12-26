# GraphSpotlight guide

GraphSpotlight draws interactive node-link graphs on Canvas for React, Vue, Svelte, Angular and plain TypeScript. It handles layout, pan, zoom, drag and selection. The app keeps its data, its panels and its business logic.

This file holds the rules, a complete starter for each framework and copyable recipes for this version. More documentation: https://graphspotlight.dev/docs/

## Before you write code

- The React component is `Graph` from `@graphspotlight/react`. There is no
  `GraphSpotlight`, `GraphCanvas` or `ReactGraph` component.
- Data is `{ nodes, edges }`. A node has `id`, `label` and your record in
  `data`. A fixed place is `position: { x, y }`, not `x` and `y` on the node.
  An edge has `id`, `source`, `target` and `directed: true` for an arrow.
- Nodes and edges have no `color`, `size`, `width` or `type` field. Style them
  with `styleRules`, or with the style attribute shown under "Draw nodes as
  cards".
- Every node ID is unique, and every `source` and `target` names an existing
  node. Otherwise the graph is rejected with an error that names the edge.
- The graph fills its parent. Give the parent or the graph a height, or it stays
  blank.
- Create `graph`, `styleRules`, `viewFilters` and `visuals`
  outside the component or with `useMemo`. An object literal in JSX is new on
  every render and can arrange the graph again.
- Set `graphUpdatePolicy="preserve"` when data is added later.
  Without it, a new `graph` object arranges and frames everything
  again.
- To hide nodes, use `viewFilters` instead of a smaller `graph`. Hidden nodes
  come back in the same place.
- In React, `GraphControls`, `GraphMinimap` and `GraphPanel` go inside `Graph`.
  Groups are the `groups` prop, and `collapsible` opens and closes a tree. Vue
  and Svelte have the same names. Angular has `graphspotlight-controls`,
  `graphspotlight-minimap` and `graphspotlight-panel`.
- For a search field, a filter, a details panel or a right-click menu, put
  `GraphSearch`, `GraphFilter facets={[{ label: 'Team', nodeValue: (node) => node.data?.team }]}`,
  `GraphDetails` or `GraphContextMenu items={(target) => [{ label, onSelect }]}`
  inside `Graph`. Do not build them yourself. Angular has
  `graphspotlight-search`, `-filter`, `-details` and `-context-menu`.
- To show a graph over time, put `GraphTimeline` inside `Graph` with
  `nodeTime={(node) => node.data?.year}` or `edgeTime`. It returns a number, a
  `Date` or a span `{ from, to }`. Angular has `graphspotlight-timeline`. Do not
  filter `graph` by time yourself.
- Node shapes are `circle`, `ellipse`, `square`, `rounded-rect`, `pill`,
  `diamond`, `triangle`, `pentagon`, `hexagon` and `octagon`.
- To keep the boxes of `groups` apart, leave out `layout` or pass
  `createHierarchicalLayout`. Other layouts ignore groups.
- Layouts are functions from `@graphspotlight/layouts`:
  `createForceLayout()`, `createHierarchicalLayout({ direction: 'LR' })`
  (`'TB'`, `'BT'`, `'LR'` or `'RL'`), `createTreeLayout()`,
  `createRadialLayout()`, `createCircularLayout()` and `createGridLayout()`.
  Without a layout, React arranges the nodes with a force layout.
- `<Graph>` has `tooltip` and `highlightNeighbors` for hovered items. Add
  `highlightNeighborsOn="selection"` to keep it after a click. For a
  graph inside a scrolling page, set `interactive={{ wheelAction: 'page' }}`.
- Without React, `createGraphEngine` holds the graph, `CanvasGraphRenderer`
  draws it, and `attachGraphInput` adds pan, zoom, drag and selection.
  `engine.setInteractionState` replaces the whole state, so spread
  `engine.getInteractionState()` into it.
- Names that start with `GRAPHORA_` are current constants, not leftovers.
- Import only from the package name, never from `/dist/` or `/src/`.

## Packages

- `@graphspotlight/react`: `Graph`, `GraphCompanion` and hooks. Installs the five below.
- `@graphspotlight/engine`: graph state, camera, layout runs, filters and style rules.
- `@graphspotlight/renderer`: Canvas drawing, themes, custom visuals and image export.
- `@graphspotlight/layouts`: all built-in layouts.
- `@graphspotlight/interactions`: pointer, keyboard, selection and highlight helpers.
- `@graphspotlight/core`: graph types and validation.
- `@graphspotlight/vue`: `Graph` for Vue 3, with the same props in kebab case.
- `@graphspotlight/svelte`: `Graph` for Svelte.
- `@graphspotlight/angular`: `Graph` for Angular.
- `@graphspotlight/analytics`: paths, centrality and communities.
- `@graphspotlight/adapter-neo4j`: turn Neo4j and Cypher results into a graph.
- `@graphspotlight/adapter-csv`: import CSV tables. Also `adapter-graphml`, `adapter-gexf`.
- `@graphspotlight/adapter-diagram`: open Mermaid flowcharts and Graphviz DOT files.
- `@graphspotlight/layer-minimap`: an overview map.
- `@graphspotlight/renderer-webgl`: WebGL drawing for very large graphs.

## Your first React graph

Draw a small service map with the `Graph` component, select a service and
replace the data with your own.

### 1. Install

In an existing React app:

```sh
npm install @graphspotlight/react @graphspotlight/layouts
```

For a new app, run `npm create vite@latest my-graph -- --template react-ts`
first and install the packages inside `my-graph`.

[Open this starter in StackBlitz](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/react)
to try it without installing anything.

### 2. Draw the graph

These three files are the whole example. Copy them into `src/`.

`src/main.tsx`:

```tsx
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Graph } from '@graphspotlight/react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { describe, graph } from './graph'
import './style.css'

// The layout runs again only when its options change.
const layout = createHierarchicalLayout({ nodeSpacing: 100 })

function App() {
  const [details, setDetails] = useState(describe([]))
  return (
    <>
      <Graph
        className="graph"
        graph={graph}
        layout={layout}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        ariaLabel="Service map"
        onSelectionChange={({ selectedNodeIds }) =>
          setDetails(describe(selectedNodeIds))
        }
      />
      <p className="details" aria-live="polite">
        {details}
      </p>
    </>
  )
}

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
```

`src/graph.ts`:

```ts
/** Replace these records with your own. Keep the IDs stable and unique. */
export const graph = {
  nodes: [
    { id: 'web', label: 'Web shop' },
    { id: 'gateway', label: 'Gateway' },
    { id: 'checkout', label: 'Checkout' },
    { id: 'catalog', label: 'Catalog' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' },
    { id: 'database', label: 'Database' }
  ],
  edges: [
    ['web', 'gateway'],
    ['gateway', 'checkout'],
    ['gateway', 'catalog'],
    ['checkout', 'orders'],
    ['checkout', 'payments'],
    ['orders', 'database'],
    ['catalog', 'database']
  ].map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}

const label = (id: unknown) =>
  graph.nodes.find((node) => node.id === id)?.label ?? String(id)

/** Text for the panel next to the graph. */
export function describe(selectedIds: readonly unknown[]): string {
  if (selectedIds.length === 0) return 'Select a service.'
  return selectedIds
    .map((id) => {
      const calls = graph.edges
        .filter((edge) => edge.source === id)
        .map((edge) => label(edge.target))
      return `${label(id)} calls ${calls.join(' and ') || 'no other service'}.`
    })
    .join(' ')
}
```

`src/style.css`:

```css
body {
  margin: 0;
  font-family: system-ui, sans-serif;
}

/* The graph needs a height. Without one the canvas stays blank. */
.graph {
  width: 100%;
  height: 70vh;
}

.details {
  padding: 1rem;
}
```

Run `npm run dev` and click a service. The text below the graph names the
services it calls. If the graph stays blank, check that the element has a
height and that every node has a unique ID.

Keep the graph object outside the component or memoize it. A new graph object
loads the data and arranges the nodes again.

## Your first TypeScript graph

Draw a small service map on a Canvas, select a service and replace the data with
your own. You work with the DOM directly and need no UI framework.

### 1. Install

```sh
npm install @graphspotlight/core @graphspotlight/engine \
  @graphspotlight/interactions @graphspotlight/layouts \
  @graphspotlight/renderer
```

For a new app, run `npm create vite@latest my-graph -- --template vanilla-ts`
first and install the packages inside `my-graph`.

[Open this starter in StackBlitz](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/vanilla)
to try it without installing anything.

### 2. Draw the graph

These four files are the whole example.

`src/main.ts`:

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  createSelectionState,
  selectionToInteractionRenderState
} from '@graphspotlight/interactions'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { describe, graph } from './graph'
import './style.css'

const container = document.querySelector<HTMLElement>('#graph')!
const details = document.querySelector<HTMLElement>('#details')!

const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph,
  renderer,
  layout: createHierarchicalLayout({ nodeSpacing: 100 })
})
engine.mount(container)

const detach = attachGraphInput(container, engine, renderer, {
  onSelectionChange(selection) {
    engine.setInteractionState(
      selectionToInteractionRenderState(createSelectionState(selection))
    )
    details.textContent = describe(selection.selectedNodeIds)
  }
})
void engine.runLayout({ fitToView: { padding: 32, extent: 'rendered' } })

// Release the canvas and its listeners when Vite replaces this module.
import.meta.hot?.dispose(() => {
  detach()
  engine.destroy()
})
```

`src/graph.ts`:

```ts
/** Replace these records with your own. Keep the IDs stable and unique. */
export const graph = {
  nodes: [
    { id: 'web', label: 'Web shop' },
    { id: 'gateway', label: 'Gateway' },
    { id: 'checkout', label: 'Checkout' },
    { id: 'catalog', label: 'Catalog' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' },
    { id: 'database', label: 'Database' }
  ],
  edges: [
    ['web', 'gateway'],
    ['gateway', 'checkout'],
    ['gateway', 'catalog'],
    ['checkout', 'orders'],
    ['checkout', 'payments'],
    ['orders', 'database'],
    ['catalog', 'database']
  ].map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}

const label = (id: unknown) =>
  graph.nodes.find((node) => node.id === id)?.label ?? String(id)

/** Text for the panel next to the graph. */
export function describe(selectedIds: readonly unknown[]): string {
  if (selectedIds.length === 0) return 'Select a service.'
  return selectedIds
    .map((id) => {
      const calls = graph.edges
        .filter((edge) => edge.source === id)
        .map((edge) => label(edge.target))
      return `${label(id)} calls ${calls.join(' and ') || 'no other service'}.`
    })
    .join(' ')
}
```

`src/style.css`:

```css
body {
  margin: 0;
  font-family: system-ui, sans-serif;
}

/* The graph needs a height. Without one the canvas stays blank. */
.graph {
  width: 100%;
  height: 70vh;
}

.details {
  padding: 1rem;
}
```

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>GraphSpotlight starter</title>
  </head>
  <body>
    <div id="graph" class="graph" role="img" aria-label="Service map"></div>
    <p id="details" class="details" aria-live="polite">Select a service.</p>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

Run `npm run dev` and click a service. The text below the graph names the
services it calls. If the graph stays blank, check that the element has a
height and that every node has a unique ID.

Each package has one job. The engine holds the graph and its state,
the renderer draws it, a layout places the nodes and `attachGraphInput` adds
panning, zooming, dragging and selection. Call the function it returns and
`engine.destroy()` when you remove the graph.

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

## Common tasks

Short answers for the first things most graph views need, in React and plain
TypeScript. The snippets expect your own `graph`, or `services` and `edges` to
build it from. `Service` and `Call` are the types of your node and edge records
in `data`. The TypeScript snippets use the `engine` and `renderer` from the
[quickstart](https://graphspotlight.dev/docs/getting-started/vanilla.html). In Vue, use the same props in kebab
case and the same methods on the template ref.

### Color nodes by data

Pass rules that read your record. Colors change in place when you pass new
rules. Keep the object outside the component or memoize it:

```tsx
import { Graph, type GraphStyleRules } from '@graphspotlight/react'

const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'slow',
      when: (node) => node.data?.status === 'slow',
      appearance: { node: { fill: '#d97706' } }
    },
    {
      id: 'down',
      when: (node) => node.data?.status === 'down',
      appearance: { node: { fill: '#dc2626' } }
    }
  ]
}

function ServiceMap() {
  return <Graph graph={graph} styleRules={styleRules} style={{ height: 400 }} />
}
```

With an engine, import the type from `@graphspotlight/engine` and call
`engine.setStyleRules(styleRules)`. See
[style rules](https://graphspotlight.dev/docs/guides/styling.html#apply-ordered-rules-without-changing-graph-data) for
their order, and [scales and legends](https://graphspotlight.dev/docs/concepts/style-scales.html) for value
ranges.

### Draw busier edges thicker

An edge with `directed: true` already has an arrowhead. A style rule can return
a style computed from the record, here a width between 1 and 7:

```tsx
const styleRules: GraphStyleRules<Service, Call> = {
  edges: [
    {
      id: 'traffic',
      appearance: (edge) => ({
        edge: { strokeWidth: 1 + 6 * ((edge.data?.requests ?? 0) / 1000) }
      })
    }
  ]
}
```

Nodes and edges can share one `styleRules` object.

### Open a detail panel on click

```tsx
const [selected, setSelected] = useState<string>()
const service = services.find(({ id }) => id === selected)

<Graph
  graph={graph}
  onSelectionChange={({ selectedNodeIds }) =>
    setSelected(selectedNodeIds[0]?.toString())
  }
  style={{ height: 400 }}
/>
```

A click on the empty background clears the selection, so the panel closes.
`onSelectionChange` also reports keyboard selection. `onNodeClick` and
`onCanvasClick` report pointer clicks only. Give the panel a fixed place beside
or above the graph. If it changes the width of the graph, the visible part
shifts.

### Use your own data type

`Graph` in React takes the type of `node.data` from `graph`. With an engine,
name the type on the engine and on the renderer. Otherwise `node.data` is
`unknown`:

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const renderer = new CanvasGraphRenderer<Service>()
const engine = createGraphEngine<Service>({ graph, renderer })
```

### Highlight the neighbors of a node

Set `highlightNeighbors` to highlight them while the pointer is over a node. The
rest is dimmed. `tooltip` shows the label of the hovered node or edge:

```tsx
<Graph graph={graph} highlightNeighbors tooltip style={{ height: 400 }} />
```

With an engine, pass the same options to `attachGraphInput`:

```ts
import { attachGraphInput } from '@graphspotlight/interactions'

attachGraphInput(container, engine, renderer, {
  highlightNeighbors: true,
  tooltip: true
})
```

Use `'outbound'` or `'inbound'` instead of `true` to follow one direction.

To keep the neighbors of the selected node highlighted after a click, set
`highlightNeighborsOn`. It works with groups and filters, and a click on the
empty background clears it:

```tsx
<Graph
  graph={graph}
  highlightNeighbors
  highlightNeighborsOn="selection"
  style={{ height: 400 }}
/>
```

`"both"` also follows the pointer. In Vue the property is
`highlight-neighbors-on`. Svelte, Angular and `attachGraphInput` use the same
name as React.

To highlight something else, such as a path, pass its IDs. Everything else is
dimmed while a highlight is set:

```tsx
const path = {
  highlightedNodeIds: ['gateway', 'orders'],
  highlightedEdgeIds: ['gateway-orders']
}

<Graph graph={graph} highlight={path} style={{ height: 400 }} />
```

With an engine, `setInteractionState` replaces the whole state, so spread the
current one:

```ts
engine.setInteractionState({
  ...engine.getInteractionState(),
  highlightedNodeIds: ['gateway', 'orders'],
  highlightedEdgeIds: ['gateway-orders']
})
```

### Show your own tooltip

Pass a function as `tooltip`. `item.type` tells whether it describes a node or an
edge, and your record is in `data`. Return `null` for no tooltip:

```tsx
import { Graph, type GraphTooltipItem } from '@graphspotlight/react'

const tooltip = (item: GraphTooltipItem<Service, Call>) =>
  item.type === 'node:tooltip'
    ? `${item.node.label}: ${item.node.data?.status}`
    : `${item.edge.data?.requests} requests per minute`

<Graph graph={graph} tooltip={tooltip} style={{ height: 400 }} />
```

In React the function can return any React content. Everywhere else it returns
text or a DOM element. Text can have several lines, separated by `\n`.

### Open details on double click

```tsx
<Graph
  graph={graph}
  onNodeDoubleClick={({ nodeId, data }) => openDetails(nodeId, data)}
  style={{ height: 400 }}
/>
```

In TypeScript, pass `onNodeDoubleClick` to `attachGraphInput`.

### Center a node

In React, keep the view from `<Graph ref={view}>` with
`const view = useRef<GraphRef<Service>>(null)`:

```ts
view.current?.centerOnNode('orders', { zoom: 1.2, durationMs: 200 })
```

Vue has the same method on the template ref, Svelte on `bind:this` and Angular on
the component from `viewChild(GraphComponent)`.

With an engine, move the camera to the position of the node. This version also
selects it, for example after a search:

```ts
function selectAndCenter(id: string) {
  const node = engine.snapshot().nodes.find((item) => item.id === id)
  if (!node?.position) return false
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: [id],
    selectedEdgeIds: []
  })
  engine.animateViewport({ center: node.position, zoom: 1.2 })
  return true
}
```

To show the whole graph again, call `fitToView` on the view in React or on the
engine:

```ts
engine.fitToView({ padding: 24, extent: 'rendered' })
```

To show only some nodes, pass their ids. Whole nodes and labels fit into the
view, at zoom 1.25 at most. Set `maxZoom` for another limit. Hidden and unknown
ids are ignored, and a closed group stands for its members:

```ts
engine.fitToView({ nodeIds: ['orders', 'stock'], padding: 40 })
```

To move there smoothly, animate to the same view:

```ts
const target = engine.getFitViewport({ nodeIds: ['orders', 'stock'] })
engine.animateViewport(target, { durationMs: 300 })
```

### Filter nodes

Pass a filter that keeps the nodes you want to see. Their edges are hidden for
you, and nodes return to their old place when you show them again:

```tsx
import { useMemo } from 'react'
import { Graph, type GraphViewFilter } from '@graphspotlight/react'

function TeamMap({ team }: { team?: string }) {
  const viewFilters = useMemo<GraphViewFilter<Service>[]>(
    () =>
      team === undefined
        ? []
        : [
            {
              id: 'team',
              kind: 'node-filter',
              predicate: (node) => node.data?.team === team
            }
          ],
    [team]
  )
  return (
    <Graph graph={graph} viewFilters={viewFilters} style={{ height: 400 }} />
  )
}
```

With an engine, call `engine.setViewFilters(viewFilters)`. `engine.viewSnapshot()`
then returns the visible nodes, and `engine.snapshot()` still returns all of them.
The camera stays
where it is, so call `fitToView` to frame the visible nodes. See
[filtered views](https://graphspotlight.dev/docs/concepts/composable-views.html).

### Collapse a branch

In React, set `collapsible`. Every node with children gets a button that hides
or shows everything below it. Edges point from parent to child:

```tsx
import { createTreeLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'

const layout = createTreeLayout()

function OrgChart() {
  return (
    <Graph
      graph={graph}
      layout={layout}
      collapsible
      defaultCollapsedNodeIds={['sales']}
      style={{ height: 400 }}
    />
  )
}
```

Use `collapsible="incoming"` and `createTreeLayout({ traversal: 'incoming' })`
when edges point from child to parent. To keep the closed nodes in your state,
pass `collapsedNodeIds` and `onCollapsedNodesChange`.

`Graph` has the same props in
[Vue](https://graphspotlight.dev/docs/concepts/vue.html#zoom-buttons-minimap-groups-and-trees) and in
[Svelte and Angular](https://graphspotlight.dev/docs/concepts/svelte-angular.html#zoom-buttons-minimap-groups-and-trees).

Without a component, hide the branches with a filter:

```ts
import { createTreeCollapseFilter } from '@graphspotlight/engine'

engine.setViewFilters([createTreeCollapseFilter(['sales'])])
```

### Group nodes

In React, pass `groups`. Each group is drawn as a named box with a button that
closes it into one node:

```tsx
const groups = [
  { id: 'shop', label: 'Shop', nodeIds: ['orders', 'payments'] },
  { id: 'data', label: 'Data', parentId: 'shop', nodeIds: ['orders-db'] }
]

function GroupedMap() {
  return <Graph graph={graph} groups={groups} style={{ height: 400 }} />
}
```

The automatic arrangement and `createHierarchicalLayout` keep the groups apart.
Other layouts that you pass do not know the groups, so their boxes can overlap and
contain nodes of other groups. See
[layouts and open groups](https://graphspotlight.dev/docs/concepts/nested-groups.html#layouts-and-open-groups).

`defaultCollapsedGroupIds` closes groups at first. To keep them in your state,
pass `collapsedGroupIds` and `onCollapsedGroupsChange`. With an engine, call
`engine.setViewGroups`. See [nested groups](https://graphspotlight.dev/docs/concepts/nested-groups.html).

### Add zoom buttons and a minimap

In React, put the parts inside `Graph`:

```tsx
import { Graph, GraphControls, GraphMinimap } from '@graphspotlight/react'

function MapWithControls() {
  return (
    <Graph graph={graph} style={{ height: 400 }}>
      <GraphControls />
      <GraphMinimap />
    </Graph>
  )
}
```

`GraphPanel` places your own content in a corner. The same three parts exist for
[Vue](https://graphspotlight.dev/docs/concepts/vue.html#zoom-buttons-minimap-groups-and-trees) and for
[Svelte and Angular](https://graphspotlight.dev/docs/concepts/svelte-angular.html#zoom-buttons-minimap-groups-and-trees).

Without a component, `attachGraphControls(element, engine)` from
`@graphspotlight/engine` adds the zoom buttons to an element, and
[the minimap plugin](https://graphspotlight.dev/docs/concepts/minimap.html) adds the overview.

Both lie on top of the graph. When the graph is fitted, the camera keeps its nodes
out from under the minimap. For the zoom buttons or your own panels, reserve room,
for example:

```tsx
<Graph
  graph={graph}
  fitToViewOnLayout={{
    extent: 'rendered',
    padding: { top: 24, right: 24, bottom: 24, left: 60 }
  }}
/>
```

### Explain colors and sizes with a legend

In React, put `GraphLegend` inside `Graph`:

```tsx
import { Graph, GraphLegend } from '@graphspotlight/react'
import { createCategoricalStyleScale } from '@graphspotlight/renderer'

const colors = createCategoricalStyleScale({
  categories: ['ok', 'slow', 'down'],
  colors: ['#059669', '#d97706', '#dc2626'],
  missing: '#64748b'
})
const styleRules = {
  nodes: [
    {
      id: 'status',
      appearance: (node: { data?: { status: string } }) => ({
        node: { fill: colors.map(node.data?.status) }
      })
    }
  ]
}

function MapWithLegend() {
  return (
    <Graph graph={graph} styleRules={styleRules} style={{ height: 400 }}>
      <GraphLegend<{ status: string }>
        sections={[{ scale: colors, nodeValue: (node) => node.data?.status }]}
      />
    </Graph>
  )
}
```

Pointing at an entry highlights its nodes, and a click hides them. The legend also
explains sizes and lines, and exists for Vue, Svelte, Angular and plain JavaScript.
See [scales and legends](https://graphspotlight.dev/docs/concepts/style-scales.html#show-a-legend).

### Let people search, filter and inspect

In React, put the parts you need inside `Graph`:

```tsx
import {
  Graph,
  GraphDetails,
  GraphFilter,
  GraphSearch
} from '@graphspotlight/react'

const facets = [
  {
    label: 'Team',
    nodeValue: (node: { data?: { team: string } }) => node.data?.team
  }
]

function TeamGraph() {
  return (
    <Graph graph={graph} style={{ height: 480 }}>
      <GraphSearch />
      <GraphFilter facets={facets} />
      <GraphDetails />
    </Graph>
  )
}
```

The search jumps to a node, the filter hides values, and the details open for the
selected node. `GraphContextMenu` adds a right-click menu. See
[search, filter and inspect](https://graphspotlight.dev/docs/guides/explore.html).

### Show how a graph changed over time

In React, put `GraphTimeline` inside `Graph` and say when each node exists:

```tsx
import { Graph, GraphTimeline } from '@graphspotlight/react'

function TeamHistory() {
  return (
    <Graph graph={graph} style={{ height: 400 }}>
      <GraphTimeline<{ joined: number }>
        nodeTime={(node) => node.data?.joined}
      />
    </Graph>
  )
}
```

People can drag the slider or press play. Nodes keep their places. Without a
component, call `attachGraphTimeline(element, engine, options)` from
`@graphspotlight/engine`. See [the timeline guide](https://graphspotlight.dev/docs/guides/timeline.html).

### Load more data without moving the graph

Set `graphUpdatePolicy="preserve"` in React or
`graph-update-policy="preserve"` in Vue. The first data is arranged and
fitted. Later updates keep the camera, the selection and every known position,
and new nodes appear next to their neighbors, on the nearest free spot. New
nodes can land outside the visible area, so offer a button that shows the whole
graph.

```tsx
<Graph graph={graph} graphUpdatePolicy="preserve" style={{ height: 400 }} />
```

Change the graph by creating a new object, for example
`{ nodes: [...graph.nodes, ...more.nodes], edges: [...graph.edges, ...more.edges] }`.
See [update data](https://graphspotlight.dev/docs/concepts/data-reconciliation.html).

With an engine, let a controller place the new nodes and add them in one batch.
Nothing else moves:

```ts
import { createLayoutUpdateController } from '@graphspotlight/engine'

createLayoutUpdateController(engine, { mode: 'new-nodes', insertion: {} })

engine.store.applyBatch([
  { type: 'add-node', node: { id: 'reviews', label: 'Reviews' } },
  {
    type: 'add-edge',
    edge: { id: 'reviews-orders', source: 'reviews', target: 'orders' }
  }
])
```

Create the controller once. A node that a filter hides gets its place when it is
shown. Without a controller or a `position`, new nodes are drawn at the origin, on
top of each other. See [layout updates](https://graphspotlight.dev/docs/concepts/layout-updates.html).

New nodes follow these rules:

- **Direction.** If at least three edges have a direction and most of them point
  the same way, as in a tree or a layered graph, new nodes continue that way.
  From left to right, a new caller lands to the left of its target and a new
  dependency to the right of its source. A node between two others lands between
  them, and a chain grows on. In other pictures, new nodes use the space around
  their neighbors.
- **Undirected edges.** Edges with `directed: false` have no say in this.
- **Labels.** Each new node keeps room for its label below. The width is an
  estimate for the default font at zoom 1 and ends at 200 pixels, so a very long
  label can still reach over another node.
- **Size.** Cards and other nodes with a `graphora:nodeSize` attribute, and nodes
  measured with `updateNodeMeasurements`, get the room they need. Set the
  attribute too when `styleRules` draw nodes much larger than the default radius
  of 16.
- **Groups.** A new node stays out of the boxes of open groups that it does not
  belong to. A new member gets a place in the box of its group, and the box grows
  if it is full. Known nodes never move, so a box that grows between close
  neighbors can still enclose one of them.

### Follow live data with the camera

When new nodes can land outside the view, turn on `followNewNodes`. It works the
same in React, Vue, Svelte and Angular:

```tsx
<Graph graph={graph} graphUpdatePolicy="preserve" followNewNodes />
```

- The camera moves only when a new node is out of view, and only as far as
  needed. It zooms out when the new nodes do not fit, and never zooms in.
- It waits until the update is arranged. More nodes can arrive during a move.
- When people prefer reduced motion, the camera jumps.
- It pauses as soon as a person drags the background, zooms or uses the minimap
  or keyboard list. It continues when the whole graph is shown, with the button
  in `GraphControls` or `fitToView()` without `nodeIds`. Turning the option off
  and on, or loading a graph with other nodes, also ends the pause.
- With a `viewport` from your app, nothing is followed. `defaultViewport` is fine.
- A layout that fits the graph, for example with `fitToViewOnLayout`, decides the
  camera for that update.

Change the defaults with an object:

```tsx
<Graph
  graph={graph}
  graphUpdatePolicy="preserve"
  followNewNodes={{ padding: 40, durationMs: 400, maxZoom: 1.5 }}
/>
```

`maxZoom` lets a move also zoom out when the camera is closer than that.

For a "Follow" button of your own, turn the option off when a person moves the
camera. The second argument of `onViewportChange` is `'user'`, `'app'` or
`'layout'`:

```tsx
import { useState } from 'react'
import { Graph, type GraphProps } from '@graphspotlight/react'

export function LiveGraph({ graph }: Pick<GraphProps, 'graph'>) {
  const [following, setFollowing] = useState(true)
  return (
    <>
      <button disabled={following} onClick={() => setFollowing(true)}>
        Follow
      </button>
      <Graph
        graph={graph}
        graphUpdatePolicy="preserve"
        followNewNodes={following}
        onViewportChange={(viewport, source) => {
          if (source === 'user') setFollowing(false)
        }}
        style={{ height: 400 }}
      />
    </>
  )
}
```

With an engine, create the follower yourself and tell it when a person moves the
camera:

```ts
import { createNewNodeFollower } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'

const follower = createNewNodeFollower(engine)
follower.update(true)
attachGraphInput(container, engine, renderer, {
  onViewportChange: () => follower.pause()
})
```

### Switch to dark mode

Pass another theme. The camera, dragged nodes and selection stay as they are:

```tsx
import { Graph } from '@graphspotlight/react'
import {
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME
} from '@graphspotlight/renderer'

;<Graph
  graph={graph}
  theme={dark ? GRAPHORA_DARK_THEME : GRAPHORA_LIGHT_THEME}
  style={{ height: 400 }}
/>
```

With an engine, call `engine.setTheme(theme)`.

The built-in colors for hover, focus, selection and highlighting follow the
theme's background, so they stay readable in dark mode.

The background around the graph belongs to your page. The
[styling guide](https://graphspotlight.dev/docs/guides/styling.html) lists what a theme can change.

### Download a PNG

In React, use the view from `<Graph ref={view}>`:

```ts
function download() {
  const image = view.current?.exportImage({
    scope: 'graph',
    scale: 'fit',
    pixelRatio: 2,
    padding: 24
  })
  if (!image) return
  const link = document.createElement('a')
  link.href = image.dataUrl
  link.download = 'graph.png'
  link.click()
}
```

`scope: 'graph'` exports the whole graph, not only the visible part.
`scale: 'fit'` makes a large graph smaller instead of failing at the size limit.
Vue has the same method on the template ref, Svelte on `bind:this` and Angular on
the component from `viewChild(GraphComponent)`. For a vector file, call
`exportSvg()` instead. It takes the same scope and padding, and its result also
has a `dataUrl`. For a PDF, see [PDF export](https://graphspotlight.dev/docs/concepts/pdf-export.html). In
TypeScript, call
`renderer.exportImage()` with the same options. HTML around
the graph, such as a legend, is not part of the image. The current selection and
highlight are. See [image export](https://graphspotlight.dev/docs/concepts/bitmap-export.html) for sizes and
limits.

### Offer a list for keyboard and screen reader users

```tsx
import { useState } from 'react'
import { Graph, GraphCompanion, type GraphRef } from '@graphspotlight/react'

function ServiceMapWithList() {
  const [view, setView] = useState<GraphRef<Service, Call> | null>(null)
  return (
    <>
      <Graph graph={graph} onReady={setView} style={{ height: 400 }} />
      <GraphCompanion view={view} label="Services" selectionMode="single" />
    </>
  )
}
```

`Service` and `Call` are the types of your node and edge data. Use plain
`GraphRef` without them. The list shares its selection with the graph. See the
[companion list](https://graphspotlight.dev/docs/concepts/graph-companion.html) for the TypeScript version.

### Draw nodes as cards

Give each node a size and the `rounded-rect` shape, leave out `label`, and draw
the text with a visual. Layouts, edges and clicks use the size of the card:

```tsx
import { Graph, type GraphListItem } from '@graphspotlight/react'
import { createTreeLayout } from '@graphspotlight/layouts'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  GRAPHORA_STYLE_ATTRIBUTE,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'

const width = 150
const height = 56

const graph = {
  nodes: people.map((person) => ({
    id: person.id,
    data: person,
    attributes: {
      [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width, height },
      [GRAPHORA_STYLE_ATTRIBUTE]: {
        shape: 'rounded-rect',
        fill: '#ffffff',
        stroke: '#94a3b8'
      }
    }
  })),
  edges: people
    .filter((person) => person.managerId !== null)
    .map((person) => ({
      id: person.id,
      source: person.managerId!,
      target: person.id
    }))
}

const cardText: CanvasNodeVisual<Person> = {
  bounds: () => ({
    minX: -width / 2,
    minY: -height / 2,
    maxX: width / 2,
    maxY: height / 2
  }),
  // The origin is the center of the node.
  draw(context, { node }) {
    if (!node.data) return
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillStyle = '#0f172a'
    context.font = 'bold 14px system-ui, sans-serif'
    context.fillText(node.data.name, 0, -9, width - 16)
    context.fillStyle = '#475569'
    context.font = '12px system-ui, sans-serif'
    context.fillText(node.data.role, 0, 11, width - 16)
  },
  hitTest: () => true
}

const visuals = { node: () => cardText }
const layout = createTreeLayout<Person>({ nodeGap: 24, levelGap: 48 })
// Names the nodes for keyboard and screen reader users.
const itemList = {
  itemLabel: (item: GraphListItem<Person>) =>
    item.type === 'node' ? (item.node.data?.name ?? '') : 'reports to'
}

<Graph
  graph={graph}
  layout={layout}
  visuals={visuals}
  itemList={itemList}
  style={{ height: 600 }}
/>
```

With an engine, pass `visuals` to `new CanvasGraphRenderer({ visuals })`. `Graph` in
Vue has no `visuals` prop. Create that renderer in its `rendererFactory`. For
cards made of HTML, with links or inputs inside, see
[measured HTML nodes](https://graphspotlight.dev/docs/concepts/measured-html-nodes.html).

### Show a label for every node

Labels that would cover each other are hidden until you zoom in. Give the layout more
room. Labels are wide, so what helps is space from left to right:

- `createHierarchicalLayout({ direction: 'LR', rankSpacing: 160 })` when the layers
  run from left to right. `rankSpacing` is the distance between layers.
- `createHierarchicalLayout({ nodeSpacing: 100 })` when they run from top to bottom.
  `nodeSpacing` is the distance inside a layer.

You can also draw all labels, even where they overlap. In React, set `labels`:

```tsx
<Graph graph={graph} labels={{ mode: 'all' }} style={{ height: 400 }} />
```

With an engine, pass the same options to the renderer, as in
`new CanvasGraphRenderer({ labels: { mode: 'all' } })`. Change them later with
`renderer.setLabels()`. In Vue, Svelte and Angular, create that renderer in a
stable `rendererFactory`.

### Draw a tree or an org chart

A tree layout follows the edge direction. If your edges point from a person to
their manager, pass `traversal: 'incoming'` so that the manager ends up on top.
Leave room for the labels with `nodeGap` and `levelGap`:

```ts
import { createTreeLayout } from '@graphspotlight/layouts'

const layout = createTreeLayout({
  direction: 'TB',
  traversal: 'incoming',
  nodeGap: 95,
  levelGap: 110
})
```

Fit the view after the layout, or the lowest row can end up outside of it. In
React:

```tsx
import { createTreeLayout } from '@graphspotlight/layouts'

const layout = createTreeLayout({ direction: 'TB', traversal: 'incoming' })

<Graph
  graph={graph}
  layout={layout}
  fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
  style={{ height: 400 }}
/>
```

With an engine, pass the layout to `createGraphEngine` and run it:

```ts
await engine.runLayout({ fitToView: { padding: 24, extent: 'rendered' } })
```
