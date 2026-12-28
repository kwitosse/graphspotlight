# Your first Angular graph

Draw a small service map with the `GraphComponent`, select a service and
replace the data with your own.

### 1. Install

For a new app, create one first. In an existing Angular app, skip this step:

```sh
npx @angular/cli@latest new my-graph --defaults
cd my-graph
```

Then install two packages:

```sh
npm install @graphspotlight/angular @graphspotlight/layouts
```

[Open this starter in StackBlitz](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/angular)
to try it without installing anything.

To start a new app that already contains the graph from this page, run this instead of
the steps above and below:

```sh
npm create graphspotlight@latest my-graph -- --template angular
```

### 2. Draw the graph

These two files are the whole example. In a new app, replace
`src/app/app.ts` and add `src/app/graph.ts`.

`src/app/app.ts`:

```ts
import { Component, signal } from '@angular/core'
import { GraphComponent } from '@graphspotlight/angular'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { describe, graph } from './graph'

@Component({
  selector: 'app-root',
  imports: [GraphComponent],
  template: `
    <!-- The graph needs a height. Without one it stays blank. -->
    <graphspotlight-graph
      style="height: 70vh"
      [graph]="graph"
      [layout]="layout"
      [fitToViewOnLayout]="fit"
      ariaLabel="Service map"
      (selectionChange)="details.set(describe($event.selectedNodeIds))"
    />
    <p aria-live="polite">{{ details() }}</p>
  `
})
export class App {
  readonly graph = graph
  readonly describe = describe
  // The layout runs again only when its options change.
  readonly layout = createHierarchicalLayout({ nodeSpacing: 100 })
  readonly fit = { padding: 32, extent: 'rendered' } as const
  readonly details = signal(describe([]))
}
```

`src/app/graph.ts`:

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

Run `npm start` and click a service. The text below the graph names the services
it calls.

Keep the graph object and the layout in fields of the component. A new graph
object loads the data and arranges the nodes again. The component needs
Angular 20.3 or newer and works without zone.js.
