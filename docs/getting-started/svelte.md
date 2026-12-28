---
title: Svelte Graph Visualization Quickstart
description: Draw an interactive network graph in Svelte 5 with the Graph component. Two files to copy, node selection, and a starter that opens in StackBlitz.
---

# Your first Svelte graph

Draw a small service map with the `Graph` component, select a service and
replace the data with your own.

## 1. Install

For a new app, create one first. In an existing Svelte app, skip this step:

```sh
npm create vite@latest my-graph -- --template svelte-ts
cd my-graph
```

Then install two packages:

```sh
npm install @graphspotlight/svelte @graphspotlight/layouts
```

[Open this starter in StackBlitz](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/svelte)
to try it without installing anything.

To start a new app that already contains the graph from this page, run this instead of
the steps above and below:

```sh
npm create graphspotlight@latest my-graph -- --template svelte
```

## 2. Draw the graph

These two files are the whole example. In a new app, replace
`src/App.svelte` and add `src/graph.ts`.

`src/App.svelte`:

<<< ../../examples/starters/svelte/src/App.svelte

`src/graph.ts`:

<<< ../../examples/starters/svelte/src/graph.ts

Run `npm run dev` and click a service. The text below the graph names the services
it calls.

Keep the graph object and the layout outside of values that change. A new graph
object loads the data and arranges the nodes again.

## 3. Use your own data

Replace the records in `src/graph.ts`. Nodes need an `id` and usually a
`label`; edges need `source` and `target`. Positions are optional: a layout
places the nodes, and without a `layout` the graph arranges them by itself.

An edge to a missing node is an error, and the graph keeps its last valid picture. To
draw the rest instead, set `invalidEdges="skip"`. `onedgesSkipped` then lists each edge
that was left out, with its id, source and target.

If the graph stays blank or an edge is refused, see
[troubleshooting](../troubleshooting.md).

## Next steps

- [Common tasks](../guides/common-tasks.md): color nodes by data, highlight
  neighbors, load more data and download a PNG. The code there is for React. The
  props have the same names in Svelte.
- [Svelte guide](../concepts/svelte-angular.md): events, `bind:selection`, live data,
  groups and the minimap.
- [SvelteKit](./sveltekit.md): the same graph with server rendering.
- [Let people search, filter and inspect](../guides/explore.md) with ready-made parts.
- [Choose a layout](../guides/layouts.md) that fits your data.
