# Your first TypeScript graph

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
