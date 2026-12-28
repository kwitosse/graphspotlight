---
title: Angular Graph Visualization Quickstart
description: Draw an interactive network graph in a standalone Angular component. Two files to copy, node selection, and a starter that opens in StackBlitz.
---

# Your first Angular graph

Draw a small service map with the `GraphComponent`, select a service and
replace the data with your own.

## 1. Install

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

## 2. Draw the graph

These two files are the whole example. In a new app, replace
`src/app/app.ts` and add `src/app/graph.ts`.

`src/app/app.ts`:

<<< ../../examples/starters/angular/src/app/app.ts

`src/app/graph.ts`:

<<< ../../examples/starters/angular/src/app/graph.ts

Run `npm start` and click a service. The text below the graph names the services
it calls.

Keep the graph object and the layout in fields of the component. A new graph
object loads the data and arranges the nodes again. The component needs
Angular 20.3 or newer and works without zone.js.

## 3. Use your own data

Replace the records in `src/app/graph.ts`. Nodes need an `id` and usually a
`label`; edges need `source` and `target`. Positions are optional: a layout
places the nodes, and without a `layout` the graph arranges them by itself.

An edge to a missing node is an error, and the graph keeps its last valid picture. To
draw the rest instead, set `invalidEdges="skip"`. `(edgesSkipped)` then lists each edge
that was left out, with its id, source and target.

If the graph stays blank or an edge is refused, see
[troubleshooting](../troubleshooting.md).

## 4. Build for production

A new Angular app stops its build above 1 MB of JavaScript before compression.
Angular, the graph and a hierarchical layout together are slightly above that, about
280 KB as a compressed download. Raise the limit once:

```sh
npx ng config "projects.my-graph.architect.build.configurations.production.budgets[0].maximumError" 2MB
```

Then run `npm run build`. An existing app often has a higher limit already.

## Next steps

- [Common tasks](../guides/common-tasks.md): color nodes by data, highlight
  neighbors, load more data and download a PNG. The code there is for React. The
  props have the same names in Angular.
- [Angular guide](../concepts/svelte-angular.md): events, `[(selection)]`, live data,
  groups and the minimap.
- [Let people search, filter and inspect](../guides/explore.md) with ready-made parts.
- [Choose a layout](../guides/layouts.md) that fits your data.
