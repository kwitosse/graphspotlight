# GraphSpotlight guide

GraphSpotlight draws interactive node-link graphs on Canvas for React, Vue, Svelte, Angular and plain TypeScript. It handles layout, pan, zoom, drag and selection. The app keeps its data, its panels and its business logic.

This file holds the rules, a complete starter without a framework and copyable recipes for this version. More documentation: https://graphspotlight.dev/docs/

Sections, to search for when the file is too long to read at once: Before you write code · Packages · Your first TypeScript graph · 1. Install · 2. Draw the graph · Common tasks · Color nodes by data · Draw busier edges thicker · Open a detail panel on click · Use your own data type · Highlight the neighbors of a node · Show your own tooltip · Open details on double click · Center a node · Filter nodes · Turn a shared value into a node · Collapse a branch · Group nodes · Add zoom buttons and a minimap · Explain colors and sizes with a legend · Let people search, filter and inspect · Show how a graph changed over time · Load more data without moving the graph · Pin nodes so that they stay in place · Route edges again after a drag · Follow live data with the camera · Switch to dark mode · Download a PNG · Offer a list for keyboard and screen reader users · Draw nodes as your own components · Draw nodes as cards · Glide from one layout to another · Arrange only the selected nodes · Edit the graph in React · Show a label for every node · Draw a tree or an org chart

## Before you write code

- The React component is `Graph` from `@graphspotlight/react`. There is no
  `GraphSpotlight`, `GraphCanvas` or `ReactGraph` component.
- Data is `{ nodes, edges }`. A node has `id`, `label` and your record in
  `data`. A fixed place is `position: { x, y }`, not `x` and `y` on the node.
  An edge has `id`, `source` and `target`. It is drawn as an arrow, unless you set
  `directed: false`.
- A `type` on a node gives all nodes of that type one color. `color` and `size`
  on a node and `color` on an edge set the look of that item. There is no `width`,
  `fill` or `shape` field. Use `styleRules`, or the style attribute shown under
  "Draw nodes as cards". The console names such a field once.
- Every node ID is unique, and every `source` and `target` names an existing
  node. Otherwise the graph is rejected with an error that names the edge.
- The graph fills its parent. Give the parent or the graph a height, or it stays
  blank.
- Create `graph`, `styleRules`, `viewFilters` and `visuals`
  outside the component or with `useMemo`. An object literal in JSX is new on
  every render and costs time.
- Set `graphUpdatePolicy="preserve"` when data is added later and known
  nodes must not move. Without it, the layout runs again when nodes or edges
  change, and the camera keeps what a person zoomed to.
  Add `makeRoom` to let nearby nodes move aside for new ones, and for cards
  that open. Do not run the layout again for an open card.
- To keep nodes in place through new layouts and data, use `pinOnDrag` or
  `pinnedNodeIds` with `onPinnedNodesChange`. Do not store and set positions
  yourself. Vue has `v-model:pinned-node-ids`, Angular `[(pinnedNodeIds)]`.
- With a hierarchical layout or `createObstacleRouter()`, set `rerouteOnDrag` so that
  edges lead around nodes again after a drag. Do not run the layout again for that.
- To hide nodes, use `viewFilters` instead of a smaller `graph`. Hidden nodes
  come back in the same place. In Vue, Svelte and Angular, read the changing
  value before you build the predicate, as shown in the starter. The predicate
  runs later, so a value that is only read inside it does not count as used.
- For cards made of your own components, use `renderNode` in React, the `node` slot in
  Vue, the `node` snippet in Svelte and
  `<ng-template graphspotlightNode let-node>` in Angular. Do not build
  layers or renderers for them. To connect edges to rows of a card, such as
  table columns, wrap each row in `GraphRow id="…"` (Angular:
  `[graphspotlightRow]`) and set `sourceRow` and
  `targetRow` in the `attributes` of the edge. Do not compute points yourself.
- In React, `GraphControls`, `GraphMinimap` and `GraphPanel` go inside `Graph`.
  Groups are the `groups` prop, and `collapsible` opens and closes a tree. Vue
  and Svelte have the same names. Angular has `graphspotlight-controls`,
  `graphspotlight-minimap` and `graphspotlight-panel`.
- For a search field, a filter, a details panel or a right-click menu, put
  `GraphSearch`, `GraphFilter facets={[{ label: 'Team', nodeValue: (node) => node.data?.team }]}`,
  `GraphDetails` or `GraphContextMenu items={(target) => [{ label, onSelect }]}`
  inside `Graph`. Do not build them yourself. Angular has
  `graphspotlight-search`, `-filter`, `-details` and `-context-menu`. An entry of the
  menu can also have `icon`, `shortcut`, `checked`, `danger`, and `items` for a
  submenu.
- For a number or a date, set `range: true` on the facet of `GraphFilter`. It shows
  bars and two handles. Do not build a slider.
- To let people hide nodes or keep only some, use
  `GraphContextMenu items={(target, engine) => getHideMenuItems(engine, target)}` and
  `GraphHiddenNote`. In code, call `engine.hideItems({ nodeIds })`, `showOnlyItems`,
  `showAllItems` or `undoHide`. Angular has `graphspotlight-hidden-note`.
- To let people choose what colors and sizes show, put
  `GraphStylePicker fields={[{ label: 'Team', nodeValue: (node) => node.data?.team }]}`
  inside `Graph`, with `fields` outside the component. It brings its legend. Angular has
  `graphspotlight-style-picker`.
- To let people group nodes by a field, put
  `GraphGroupPicker fields={[{ label: 'Team', nodeValue: (node) => node.data?.team }]}`
  inside `Graph`. For groups from a selection, add `getGroupMenuItems(engine, target)` to
  the `items` of `GraphContextMenu`. Do not compute `groups` for this yourself. Angular
  has `graphspotlight-group-picker`.
- When the same two nodes have many edges, such as payments or calls, put
  `GraphMergedEdges` inside `Graph`. It draws one line with the number, and a double click
  shows each edge. For a sum, pass `amount={(edge) => edge.data?.amount}`. Do not merge the
  edges in your data. Angular has `graphspotlight-merged-edges`.
- To let people select everything with the same value, add
  `getSelectMenuItems(engine, target)` to the `items` of `GraphContextMenu`. To let them
  save a picture as PNG, SVG or PDF, add `getDownloadMenuItems(engine, target)`.
- To let people find how two nodes are connected, put `GraphPathFinder` inside `Graph`.
  Do not write your own path search. For back and forward through opened groups, filters
  and moves of the view, put `GraphHistory` inside. Angular has
  `graphspotlight-path-finder` and `graphspotlight-history`.
- To let people choose the layout, put `GraphLayoutPicker` inside `Graph`. It brings its
  layouts, moves the nodes and goes back to the original. Do not write a select with
  `runLayout` for this. `layouts` changes the list. Angular has
  `graphspotlight-layout-picker`.
- To let people save how the graph looks under a name and open it again, put
  `GraphSavedViews defaultViews={stored} onViewsChange={store}` inside `Graph`. The views
  are plain JSON. `defaultViewId` opens one from a link. Do not store the camera or the
  filter yourself. Angular has `graphspotlight-saved-views`.
- To load the neighbors of a node when someone opens it, put
  `GraphExpand load={async ({ node, signal }) => ({ nodes, edges })}` inside `Graph`. It
  has the buttons, the double click, paging with `next`, closing and errors. Do not merge
  the answers into `graph` yourself. Angular has `graphspotlight-expand`.
- To show the data as a table, put `GraphTable view={view}` next to `Graph`, with `view`
  from `onReady`, in a parent with a height. It sorts, shares the selection and saves
  CSV. Do not connect a grid library yourself. Angular has `graphspotlight-table`.
- To show what changed between two versions of a graph, put `GraphChanges before={earlier}`
  inside `Graph`, with `earlier` as the old data or an `engine.snapshot()`, defined outside
  the component. Do not merge both versions or color the differences yourself. Angular has
  `graphspotlight-changes`.
- To let people analyze the graph, put
  `GraphAnalysis questions={[createConnectorsQuestion(), createGroupsQuestion()]}` inside
  `Graph`, with the list outside the component and the questions from
  `@graphspotlight/analytics`. It brings the legend, the first ten and a way to stop. Do not
  build a menu of metrics. Angular has `graphspotlight-analysis`.
- To let people find more places like some nodes, put
  `GraphPatternFinder find={findPatternInSlices} shapes={[createTriangleSearch()]}` inside
  `Graph`, with the list outside the component and the functions from
  `@graphspotlight/analytics`. For the result alone, use `findPattern(graph, pattern)`. Do
  not write your own search for subgraphs. Angular has `graphspotlight-pattern-finder`.
- To let people write notes on the graph, put
  `GraphNotes notes={notes} types={types} author={name}` inside `Graph`, with `notes` from
  `createGraphAnnotations()`, created once. Store `notes.capture()` in `notes.subscribe`. Do
  not make nodes for notes or build a list yourself. Angular has `graphspotlight-notes`.
- To show when events such as payments, calls or logins happened, put
  `GraphEventTimeline view={view}` next to `Graph` in the same way. One edge is one
  event, with its date in `data` or from `edgeTime`. Do not build your own chart.
  Angular has `graphspotlight-event-timeline`.
- `Graph` already describes itself to screen readers in English. To translate that text,
  pass `description={{ text: (summary) => string }}`. `GraphDescription` shows it.
- To show only what is within some steps of a node, upstream or downstream, put
  `GraphNeighborhood nodeId={nodeId} steps={2} direction="out"` inside `Graph`.
  `nodeId={null}` ends it. Do not collect the nodes for `viewFilters` yourself.
  Angular has `graphspotlight-neighborhood`.
- For a grid of dots or lines behind the graph, put `GraphGrid` inside `Graph`, with the
  same `size` as `snapDrag: { grid }`. Do not draw it with CSS: it would not follow the
  camera. Angular has `graphspotlight-grid`.
- To show your own content at a node or edge, put `GraphPopover` inside `Graph`,
  with a function `(item) => …` as child. It opens for the selected item, or for
  `nodeId` or `edgeId`. Do not position an element yourself. For a sign while a large graph
  gets its first layout, add `GraphLoading`. Angular has `graphspotlight-popover`
  and `-loading`.
- For buttons at the selected nodes or edges, put
  `GraphToolbar items={(items) => [{ label, icon, onSelect }]}` inside `Graph`. It takes
  the same entries as `GraphContextMenu`. Do not position buttons yourself. Angular has
  `graphspotlight-toolbar`.
- For a button, badge or field on the lines, put `GraphEdgeContent` inside `Graph`,
  with a function `(edge) => …` as child. `when={(edge) => edge.hovered || edge.selected}`
  shows it only on the line that people look at. Do not place elements over the graph
  yourself. Angular has `graphspotlight-edge-content` with
  `<ng-template graphspotlightEdge let-edge>`.
- To draw edges with your own component, put `GraphEdgeLine` inside `Graph`, with a
  function `(edge) => <path d={edge.path} fill="none" stroke="teal" />` as child.
  `when` limits it to some edges. HTML goes into `GraphEdgeContent` next to it. Angular
  has `graphspotlight-edge-line` with `<ng-template graphspotlightEdgeLine let-edge>`
  and `<svg:path [attr.d]="edge.path" />`.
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
- On a circle, rings or a dendrogram, set `theme={{ label: { placement: 'outside' } }}`
  so that names stand around it. Do not place or rotate labels yourself.
- `<Graph>` has `tooltip` and `highlightNeighbors` for hovered items. `tooltip`
  alone shows nothing for a node whose name is visible. Pass a function for more. Add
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
- `@graphspotlight/editing`: draw connections, undo and redo, move edges, clipboard. Install it extra.
- `@graphspotlight/adapter-neo4j`: turn Neo4j and Cypher results into a graph.
- `@graphspotlight/adapter-csv`: import CSV tables. Also `adapter-graphml`, `adapter-gexf`.
- `@graphspotlight/adapter-diagram`: open Mermaid flowcharts and Graphviz DOT files.
- `@graphspotlight/event-timeline`: events over time in rows, next to the graph.
- `@graphspotlight/standalone`: all of it in one file, for a page without a build step.
- `@graphspotlight/layer-minimap`: an overview map.
- `@graphspotlight/renderer-webgl`: WebGL drawing for very large graphs.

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

To start a new app that already contains the graph from this page, run this instead of
the steps above and below:

```sh
npm create graphspotlight@latest my-graph -- --template typescript
```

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
    // The second argument keeps highlighted neighbors, if you turn them on.
    engine.setInteractionState(
      selectionToInteractionRenderState(
        createSelectionState(selection),
        engine.getInteractionState()
      )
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

## Common tasks

Short answers for the first things most graph views need, in React and plain
TypeScript. The snippets expect your own `graph`, or `services` and `edges` to
build it from. `Service` and `Call` are the types of your node and edge records
in `data`. The TypeScript snippets use the `engine` and `renderer` from the
[quickstart](https://graphspotlight.dev/docs/getting-started/vanilla.html). In Vue, use the same props in kebab
case and the same methods on the template ref.

### Color nodes by data

Give nodes a `type`, and each type gets a color of its own, which also suits a dark
page. `type`, `kind`, `category`, `group`, `class` or `role` in `data` works too:

```ts
const graph = {
  nodes: [
    { id: 'api', label: 'API', type: 'service' },
    { id: 'orders', label: 'Orders', type: 'database' },
    { id: 'legacy', label: 'Legacy', color: '#dc2626', size: 48 }
  ],
  edges: [{ source: 'api', target: 'orders' }]
}
```

`color` and `size` set the look of one node. Nodes with many more links than others are
drawn larger. Types get no colors when the theme, a style rule or most of your nodes
set one, because then colors already mean something. The same is true for sizes. To
turn both off, pass a style rule that sets `fill` and `radius` for every node. The values
of the built-in themes do not count as a choice of your own.

For everything else, pass rules that read your record. Colors change in place when you pass new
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

An edge has an arrowhead unless you set `directed: false`. A style rule can return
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

Arrowheads grow with the line, up to 24 pixels. Return `arrow: { size: 8 }` with
the width to keep them all the same size.

For crow's feet, UML relations and arrowheads of your own, return a
[`startMarker` or `endMarker`](https://graphspotlight.dev/docs/concepts/styling.html#choose-arrowheads), for example
`endMarker: { shape: 'crow-zero-or-many' }`.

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
rest is dimmed. `tooltip` shows the label of the hovered node or edge, unless a
node's whole name is already visible:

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

A node inside a closed group or branch has no place, and the call returns
`false`. In React, `reveal` opens whatever hides the node first, for example for a
search field:

```ts
view.current?.centerOnNode('orders-db', { reveal: true, durationMs: 200 })
```

The camera waits until the opened part is arranged. This also works when your state
holds the closed groups: the graph asks for the change through
`onCollapsedGroupsChange`, so you need no effect or timer.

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

A selected node stays selected while a filter hides it, and `onSelectionChange` is not
called. If your details panel should close then, check the node with the same condition.

With an engine, call `engine.setViewFilters(viewFilters)`. `engine.viewSnapshot()`
then returns the visible nodes, and `engine.snapshot()` still returns all of them.
The camera stays
where it is, so call `fitToView` to frame the visible nodes. See
[filtered views](https://graphspotlight.dev/docs/concepts/composable-views.html).

### Turn a shared value into a node

`connectSharedValues` adds a node for each value that at least two nodes have, such
as an address, and connects it to them. The given graph stays as it is:

```tsx
import { connectSharedValues } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'

const withTeams = connectSharedValues<Service>(graph, {
  id: 'team',
  nodeValue: (node) => node.data?.team
})

function ServicesByTeam() {
  return <Graph graph={withTeams} style={{ height: 400 }} />
}
```

`mergeNeighbors` goes the other way and puts nodes into the data of their neighbors.
To hide nodes and connect their neighbors directly, add a filter and
`viewProjection={bridgeHiddenNodes()}`. See [shared values](https://graphspotlight.dev/docs/guides/shared-values.html).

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
when edges point from child to parent. A click arranges the tree again and keeps the
clicked node in place. `collapseOnClick` also opens and closes a branch with
a click on its node, and `rearrangeOnCollapse={false}` leaves all other
nodes where they are. To keep the closed nodes in your state,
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

Add `collapseOnClick` to open and close a group with a click anywhere on
its box or its node. In a `collapsible` tree, a click on a node with children does
the same.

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

Pointing at an entry highlights its nodes, and a click hides them. For entries that
only explain, pass `items: [{ label: 'ok', color: '#059669' }]` in place of `scale`. The legend also
explains sizes and lines. Vue and Svelte have the same component, Angular has
`graphspotlight-legend`. See [scales and legends](https://graphspotlight.dev/docs/concepts/style-scales.html#show-a-legend).

Without a component, give the engine an empty element and the same sections. Do this
before you mount the graph if the legend takes space from it:

```ts
import { attachGraphLegend } from '@graphspotlight/engine'

attachGraphLegend(element, engine, {
  sections: [{ scale: colors, nodeValue: (node) => node.data?.status }]
})
```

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
selected node. `GraphContextMenu` adds a right-click menu, and `GraphToolbar` shows buttons at the selection. `GraphExpand` loads the neighbors of a node when someone opens it. `GraphNeighborhood` shows only what is within a few steps of a node. `GraphHiddenNote` with `getHideMenuItems` lets people hide nodes or keep only some, and `GraphStylePicker` lets them choose what colors and sizes show. `GraphGroupPicker` groups nodes by a field of the data, and `getGroupMenuItems` groups a selection. `GraphLayoutPicker` lets people arrange the graph in another way and go back. `GraphMergedEdges` draws many edges between the same two nodes as one line, and `getSelectMenuItems` selects everything with the same value. `GraphPathFinder` shows how two nodes are connected, `GraphHistory` goes back and forward through what people did, and `GraphDescription` shows the graph in words. `GraphTable` shows nodes and edges in a table next to the graph. `GraphChanges` shows what changed between two versions. `GraphAnalysis` offers questions such as which nodes connect the others, and shows the answer in the graph. `GraphPatternFinder` finds more places like some nodes, or shapes such as triangles. `GraphNotes` lets people write notes and mark them as done. `GraphSavedViews` saves how the graph looks under a name and opens it again. `GraphEventTimeline` shows when each edge happened. `GraphPopover` shows your own content at a node or edge, `GraphEdgeLine` and `GraphEdgeContent` let your components draw edges and stand on them, and `GraphLoading` a sign while the first layout runs. See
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

People can drag the slider or press play. Nodes keep their places. Add `selectSpan`
to [choose a time range](https://graphspotlight.dev/docs/guides/timeline.html#select-a-time-range) instead. Without a
component, call `attachGraphTimeline(element, engine, options)` from
`@graphspotlight/engine`. See [the timeline guide](https://graphspotlight.dev/docs/guides/timeline.html).

### Load more data without moving the graph

Without any option, a new `graph` object that connects the same nodes moves nothing.
When nodes or edges change, the layout runs again, and the camera keeps what a person
zoomed to. To keep every known node in its place as well, set `graphUpdatePolicy="preserve"` in React or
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
See [update data](https://graphspotlight.dev/docs/concepts/data-reconciliation.html), and
[live data](https://graphspotlight.dev/docs/guides/live-data.html) for many updates per second.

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
  if it is full. Known nodes do not move, so a box that grows between close
  neighbors can still enclose one of them.
- **Crossings.** Among the free places nearby, a new node takes one whose edges
  cross no other node, if there is one.

#### Draw the rest when an edge is broken

By default, one edge to a missing node or with a repeated id rejects the graph, so
that mistakes in your data do not go unnoticed. When edges come from logs or other
teams, draw everything else and show what is missing:

```tsx
import { Graph, type SkippedEdge } from '@graphspotlight/react'

function LogGraph() {
  const [skipped, setSkipped] = useState<readonly SkippedEdge[]>([])
  return (
    <>
      <Graph
        graph={graph}
        invalidEdges="skip"
        onEdgesSkipped={setSkipped}
        style={{ height: 400 }}
      />
      {skipped.map(({ index, id, source, target, issues }) => (
        <p key={index}>
          {id}: {source} to {target}. {issues[0].message}
        </p>
      ))}
    </>
  )
}
```

`onEdgesSkipped` runs once for each new list, and with an empty list when the next
graph has no broken edges. Without it, the console names the first one. Vue calls it
`@edges-skipped`, Svelte `onedgesSkipped` and Angular `(edgesSkipped)`. Without a
framework, call `skipInvalidEdges(graph)` from `@graphspotlight/core` first. Mistakes
in nodes are always errors.

#### Make room for new nodes

In a crowded graph, every free place next to a neighbor can be taken. Set `makeRoom`
to move the nearby nodes aside then, with an animation:

```tsx
<Graph
  graph={graph}
  graphUpdatePolicy="preserve"
  makeRoom
  style={{ height: 400 }}
/>
```

Nodes move only as far as needed, and an open group moves as a whole. Pinned nodes,
a node that is being dragged and nodes with a `position` in your data stay. In Vue
it is `make-room`, in Svelte `makeRoom` and in Angular `[makeRoom]="true"`. Without a
framework, pass `{ makeRoom: true }` to `prepare()` of
`createGraphPositionMemory()`.

### Pin nodes so that they stay in place

A pinned node keeps its place in every new layout and when data changes. With
`pinOnDrag`, people pin a node by dragging it:

```tsx
import type { GraphId } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useState } from 'react'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' }
  ],
  edges: [
    { id: 'a', source: 'gateway', target: 'orders' },
    { id: 'b', source: 'gateway', target: 'payments' }
  ]
}

export function PinnedServices() {
  const [pinned, setPinned] = useState<readonly GraphId[]>(['gateway'])
  return (
    <>
      <button type="button" onClick={() => setPinned([])}>
        Unpin all
      </button>
      <Graph
        graph={graph}
        pinnedNodeIds={pinned}
        onPinnedNodesChange={setPinned}
        pinOnDrag
        style={{ height: 400 }}
      />
    </>
  )
}
```

- People can still drag a pinned node. It then stays at the new place.
- The [hierarchical layout](https://graphspotlight.dev/docs/guides/layouts.html#pinned-nodes-in-the-hierarchical-layout),
  the force layout and a running simulation arrange the other nodes around the
  pins. Every other layout runs as usual. The picture is then moved to the pins, and
  nodes that would be covered move aside.
- A pinned member takes the rest of its open group along.
- A small pin marks the node. Change it with `pin` in the
  [theme](https://graphspotlight.dev/docs/guides/styling.html#mark-pinned-nodes), or turn it off with `pin: false`. Cards
  from `renderNode` have none unless you set `pin`. `pinned` tells your card to draw
  its own.
- A `position` that your data sets for a pinned node still wins.
- [Saved views](https://graphspotlight.dev/docs/concepts/saved-views.html) keep the pins.

In Vue, use `v-model:pinned-node-ids`, in Svelte `pinnedNodeIds` with
`onpinnedNodesChange`, and in Angular `[(pinnedNodeIds)]`. An engine has `pinNodes(ids)`,
`unpinNodes(ids)`, `isNodePinned(id)` and `getPinnedNodeIds()`. It reports changes as
the lifecycle event `pins:changed`. The example with a menu entry to pin and unpin is
<a href="../../storybook/?path=/story/react-building-blocks--pins" target="_self">in
Storybook</a>.

### Route edges again after a drag

Layouts such as the hierarchical one lead edges around nodes. When someone moves a
node, its edges become straight lines, and some then cross other nodes. With
`rerouteOnDrag`, they get new routes as soon as the drag ends:

```tsx
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'

const layout = createHierarchicalLayout()
const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway' },
    { id: 'orders', label: 'Orders' },
    { id: 'payments', label: 'Payments' }
  ],
  edges: [
    { id: 'a', source: 'gateway', target: 'orders', directed: true },
    { id: 'b', source: 'orders', target: 'payments', directed: true },
    { id: 'c', source: 'gateway', target: 'payments', directed: true }
  ]
}

export function Services() {
  return (
    <Graph
      graph={graph}
      layout={layout}
      rerouteOnDrag
      style={{ height: 400 }}
    />
  )
}
```

- A line that the moved node covers makes way too. It goes back once the node is gone.
- No node moves, and all other lines stay as they are. Undo brings back the old lines.
- The new lines look like those of the layout, with right angles or without.
- Moving with the keyboard or with the button of `showMove` counts as well. Moves in
  your own code do not.
- A layout without edge routes, such as the force layout, keeps its straight lines.

It works the same in all four frameworks, and `engine.setRerouteOnDrag(true)` turns it
on without one. For other distances, pass
[router options](https://graphspotlight.dev/docs/concepts/obstacle-routing.html#after-a-drag). Try it
<a href="../../storybook/?path=/story/react-building-blocks--reroute-on-drag" target="_self">in
Storybook</a>.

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

The graph follows your page: on a dark background it is dark, and it changes with
the page. This works with a `dark` class as in Tailwind CSS and shadcn/ui, and with
`color-scheme: light dark` in your CSS, which follows the system.

A theme that names a color looks the same on every page. Switch such a theme
yourself. The camera, dragged nodes and selection stay as they are:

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

To let people save the graph from its context menu as PNG, SVG or PDF, add
[`getDownloadMenuItems`](https://graphspotlight.dev/docs/guides/explore.html#context-menu). For your own button in React, use the view from `<Graph ref={view}>`:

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
`exportSvg()` instead. It takes the same scope, scale and padding, and its result also
has a `dataUrl`. For a PDF, see [PDF export](https://graphspotlight.dev/docs/concepts/pdf-export.html). In
TypeScript, call
`renderer.exportImage()` with the same options. HTML around
the graph, such as a legend, is not part of the image. The current selection and
highlight are. See [image export](https://graphspotlight.dev/docs/concepts/bitmap-export.html) for sizes and
limits. To save a moving graph, see [video export](https://graphspotlight.dev/docs/concepts/video-export.html). To make
the picture on a server, for an e-mail or a report, see
[pictures on a server](https://graphspotlight.dev/docs/guides/server-images.html).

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

### Draw nodes as your own components

In React, pass `renderNode` and return any content. The graph measures it, keeps the
cards apart and ends the edges at their border:

```tsx
import { Graph, type GraphNodeRender } from '@graphspotlight/react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'

const layout = createHierarchicalLayout({ direction: 'TB' })

const renderNode: GraphNodeRender<Service> = ({ label, data, selected }) => (
  <div className={selected ? 'card card-selected' : 'card'} style={{ width: 180 }}>
    <strong>{label}</strong>
    <p>{data?.team}</p>
    <a href={`/services/${data?.id}`}>Open</a>
  </div>
)

<Graph
  graph={graph}
  layout={layout}
  renderNode={renderNode}
  style={{ height: 600 }}
/>
```

- Drag, click and hover work on the whole card. Buttons, links and form fields
  keep their own clicks.
- The function runs inside your component, so it can use its state. Keep what
  changes, such as a status, in state and leave `graph` as it is. The card then
  updates in place and nothing moves.
- The layout knows the size of the cards, and the camera frames them. You need no
  `rendererFactory`, layer, size or `fitToViewOnLayout`.
- For cards that open to show more, set `makeRoom`. The other nodes then move aside, and
  back when the card closes. See
  [make room for open cards](https://graphspotlight.dev/docs/concepts/react.html#make-room-for-open-cards).
- A closed group stays a drawn node. An exported image, SVG
  or PDF shows a box with the name of the node in place of each card.
- To lead lines to single rows, such as the columns of a table, wrap each row in
  `<GraphRow id="customer_id">` and give the edge
  `attributes: { sourceRow: 'customer_id', targetRow: 'id' }`. A click on a row
  highlights its path. See
  [rows inside a card](https://graphspotlight.dev/docs/concepts/react.html#connect-edges-to-rows-inside-a-card).
- It is made for up to a few hundred nodes. For more, draw the text on the Canvas as
  in the next recipe.

Vue has the `node` slot, Svelte the `node` snippet, and Angular a template with
`graphspotlightNode`. They work in the same way:

```vue
<Graph :graph="graph" :layout="layout" style="height: 600px">
  <template #node="{ label, selected }">
    <div :class="['card', { selected }]">{{ label }}</div>
  </template>
</Graph>
```

```svelte
<Graph {graph} {layout}>
  {#snippet node({ label, selected })}
    <div class={['card', { selected }]}>{label}</div>
  {/snippet}
</Graph>
```

```html
<graphspotlight-graph [graph]="graph" [layout]="layout">
  <ng-template graphspotlightNode let-node>
    <div class="card" [class.selected]="node.selected">{{ node.label }}</div>
  </ng-template>
</graphspotlight-graph>
```

Rows are `GraphRow` in Vue and Svelte too, and `[graphspotlightRow]="'customer_id'"` in
Angular. See [Vue](https://graphspotlight.dev/docs/concepts/vue.html#draw-nodes-with-your-own-components) and
[Svelte and Angular](https://graphspotlight.dev/docs/concepts/svelte-angular.html#draw-nodes-with-your-own-components).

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

`Graph` in Vue, Svelte and Angular takes the same `visuals`. With an engine, pass them
to `new CanvasGraphRenderer({ visuals })`. For
cards made of HTML, with links or inputs inside, see
[measured HTML nodes](https://graphspotlight.dev/docs/concepts/measured-html-nodes.html).

### Glide from one layout to another

Set `animate` in `layoutOptions`. Nodes move from where they are to their new
places, together with the camera:

```tsx
import { createForceLayout, createTreeLayout } from '@graphspotlight/layouts'

const layouts = { tree: createTreeLayout(), network: createForceLayout() }

function SwitchableMap() {
  const [name, setName] = useState<keyof typeof layouts>('tree')
  return (
    <>
      <button onClick={() => setName(name === 'tree' ? 'network' : 'tree')}>
        Switch layout
      </button>
      <Graph
        graph={graph}
        layout={layouts[name]}
        layoutOptions={{ animate: true }}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered', maxZoom: 1.25 }}
        style={{ height: 400 }}
      />
    </>
  )
}
```

Pass `{ durationMs: 600 }` for another speed. Vue, Svelte and Angular have the same
option. With an engine, call
`engine.runLayout({ animate: true, fitToView: true })`. People who prefer reduced
motion see the result at once. See
[layout animation](https://graphspotlight.dev/docs/concepts/layout-animation.html) for the details.

### Arrange only the selected nodes

Pass `nodeIds` to a layout. Here, a button puts the selected nodes in a circle, and
all others stay exactly where they are:

```tsx
import { createCircularLayout } from '@graphspotlight/layouts'
import { Graph, type GraphId, type GraphRef } from '@graphspotlight/react'

const circle = createCircularLayout()

function TidyMap() {
  const ref = useRef<GraphRef>(null)
  const [selected, setSelected] = useState<readonly GraphId[]>([])
  const arrange = () =>
    ref.current?.getEngine()?.startLayout(circle, {
      nodeIds: selected,
      animate: true
    })
  return (
    <>
      <button onClick={arrange}>Arrange in a circle</button>
      <Graph
        ref={ref}
        graph={graph}
        onSelectionChange={(next) => setSelected(next.selectedNodeIds)}
        style={{ height: 400 }}
      />
    </>
  )
}
```

Any layout works. [Arrange a part of the graph](https://graphspotlight.dev/docs/guides/layouts.html#arrange-a-part-of-the-graph)
explains where the nodes end up. The
<a href="../../storybook/?path=/story/arrange-part--arrange-selected-nodes-only" target="_self">example with a lasso</a>
also has an undo button.

### Edit the graph in React

`@graphspotlight/editing` draws connections and keeps the steps for undo and redo.
This editor moves, connects, copies, adds and deletes nodes:

```tsx
import { Graph, useGraphSelector, type GraphRef } from '@graphspotlight/react'
import {
  createEdgeEditing,
  createEditCommands,
  createEditHistory,
  type EditCommand,
  type EditCommands,
  type EditHistory
} from '@graphspotlight/editing'
import { installGraphExtension } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { useEffect, useRef, useState } from 'react'

// Outside the component: a new object would load the graph again and drop edits.
const steps = {
  nodes: [
    { id: 'order', label: 'Order' },
    { id: 'check', label: 'Check stock' },
    { id: 'pay', label: 'Payment' },
    { id: 'ship', label: 'Shipping' }
  ],
  edges: [
    { id: 'order-check', source: 'order', target: 'check', directed: true },
    { id: 'check-pay', source: 'check', target: 'pay', directed: true }
  ]
}
const buttons: readonly (readonly [EditCommand, string])[] = [
  ['undo', 'Undo'],
  ['redo', 'Redo'],
  ['duplicate', 'Duplicate'],
  ['delete', 'Delete']
]
const layout = createHierarchicalLayout({ direction: 'LR', rankSpacing: 160 })

export function GraphEditor() {
  const [view, setView] = useState<GraphRef | null>(null)
  const history = useRef<EditHistory | null>(null)
  const commands = useRef<EditCommands | null>(null)

  // The engine holds the edited graph. Read it from there, for example to save.
  const engine = view?.getEngine() ?? null
  const nodeCount = useGraphSelector(engine, (graph) => graph?.nodes.length)
  const edgeCount = useGraphSelector(engine, (graph) => graph?.edges.length)

  useEffect(() => {
    const renderer = view?.getRenderer()
    const container = view?.getElement()
    if (!engine || !renderer || !container) return
    const edits = createEditHistory(engine.store)
    history.current = edits
    const editing = installGraphExtension(
      engine,
      createEdgeEditing({
        renderer,
        container,
        history: edits,
        installAnchors: false,
        gestures: {
          // Shift and drag from one node to another draws a connection.
          createFromNode: (_node, event) => event.shiftKey,
          // The commands below remove nodes and connections.
          delete: false
        }
      }),
      { enabled: true }
    )
    // Records every move, and copies, pastes and deletes what is selected.
    const edit = createEditCommands(engine, {
      history: edits,
      pasteOffset: { x: 0, y: 70 }
    })
    commands.current = edit
    // Ctrl or Cmd with Z, Y, C, X, V, D and A, and Delete.
    edit.bindKeys(document.body)
    return () => {
      edit.dispose()
      editing.dispose()
      commands.current = null
      edits.dispose()
      history.current = null
    }
  }, [view, engine])

  function addStep() {
    const center = view?.getViewport()?.center
    if (!engine || !center) return
    // The middle of the view, or the next free place below it.
    const position = { ...center }
    const isTaken = () =>
      engine.store
        .getNodes()
        .some(
          ({ position: other }) =>
            other && Math.hypot(other.x - position.x, other.y - position.y) < 60
        )
    while (isTaken()) position.y += 70
    const node = { id: crypto.randomUUID(), label: 'New step', position }
    history.current?.apply('Add step', [{ type: 'add-node', node }])
  }

  return (
    <div>
      <button type="button" onClick={addStep}>
        Add step
      </button>
      {buttons.map(([command, name]) => (
        <button
          key={command}
          type="button"
          onClick={() => commands.current?.run(command)}
        >
          {name}
        </button>
      ))}
      <output>
        {nodeCount} steps, {edgeCount} connections
      </output>
      <Graph
        ariaLabel="Order process"
        graph={steps}
        layout={layout}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered', maxZoom: 1.25 }}
        onReady={setView}
        style={{ height: 420 }}
      />
    </div>
  )
}
```

With your own records in `data`, name their types: `GraphRef<Service, Call>`,
`EditHistory<Service, Call>` and `createEdgeEditing<Service, Call>`.

`graph` is only the start. After an edit, read the current nodes and edges from
`engine.snapshot()` or with `useGraphSelector`, and do not pass them back as `graph`.

### Show a label for every node

Labels that would cover each other are hidden until you zoom in. Give the layout more
room. Labels are wide, so what helps is space from left to right:

- `createHierarchicalLayout({ direction: 'LR', rankSpacing: 160 })` when the layers
  run from left to right. `rankSpacing` is the distance between layers.
- `createHierarchicalLayout({ nodeSpacing: 100 })` when they run from top to bottom.
  `nodeSpacing` is the distance inside a layer.

You can also draw all labels, even where they overlap. Set `labels`:

```tsx
<Graph graph={graph} labels={{ mode: 'all' }} style={{ height: 400 }} />
```

It is `:labels` in Vue, `labels` in Svelte and `[labels]` in Angular. With an engine,
pass the same options to the renderer, as in
`new CanvasGraphRenderer({ labels: { mode: 'all' } })`, and change them later with
`renderer.setLabels()`.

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

For an org chart, use `createOrgChartLayout`. It places assistants beside the line
and large teams below each other or in two columns, so the chart stays narrow:

```ts
import { createOrgChartLayout } from '@graphspotlight/layouts'

const layout = createOrgChartLayout<{ assistant?: boolean }>({
  assistant: 'assistant'
})
```

Here, edges point from the manager to the person. If they point the other way, name
the manager with `parentId`. Each team can have
[its own shape](https://graphspotlight.dev/docs/concepts/structural-layouts.html#organization-charts).

For a family with partners, children and siblings, use
[`createFamilyTreeLayout`](https://graphspotlight.dev/docs/concepts/structural-layouts.html#family-trees).

A strict tree gives every node at most one parent. If a person has two managers,
or the graph has a cycle, the layout fails and names the edge. Pass
`mode: 'spanning'` to draw such a graph. It places each node below one of its
parents and draws the other edges across the tree:

```ts
import { createTreeLayout } from '@graphspotlight/layouts'

const layout = createTreeLayout({ mode: 'spanning', direction: 'TB' })
```

When the first layout fails, the framework components report the error and use
the automatic layout, so that the nodes do not lie on one point.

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
