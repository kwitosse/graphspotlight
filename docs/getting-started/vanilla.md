---
title: 'TypeScript Network Graph on Canvas: Quickstart'
description: Mount an interactive node-link graph on Canvas without a UI framework. Four files to copy, node selection, and a StackBlitz starter.
---

# Your first TypeScript graph

Draw a small service map on a Canvas, select a service and replace the data with
your own. You work with the DOM directly and need no UI framework.

## 1. Install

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

## 2. Draw the graph

These four files are the whole example.

`src/main.ts`:

<<< ../../examples/starters/vanilla/src/main.ts

`src/graph.ts`:

<<< ../../examples/starters/vanilla/src/graph.ts

`src/style.css`:

<<< ../../examples/starters/vanilla/src/style.css

`index.html`:

<<< ../../examples/starters/vanilla/index.html

Run `npm run dev` and click a service. The text below the graph names the
services it calls. If the graph stays blank, check that the element has a
height and that every node has a unique ID.

Each package has one job. The engine holds the graph and its state,
the renderer draws it, a layout places the nodes and `attachGraphInput` adds
panning, zooming, dragging and selection. Call the function it returns and
`engine.destroy()` when you remove the graph.

## 3. Use your own data

Replace the records in `src/graph.ts`. Nodes need an `id` and usually a
`label`; edges need `source` and `target`. Positions are optional, because
`engine.runLayout()` computes them.

An edge to a missing node is an error. To draw the rest instead, pass your data
through `skipInvalidEdges(data)` from `@graphspotlight/core`. It returns the valid
`graph` and lists the `skippedEdges` with id, source and target.

[Common tasks](../guides/common-tasks.md) has short answers for the usual next
steps: color nodes by data, highlight neighbors, center a node, load more data,
switch to dark mode and download a PNG. Continue with
[lesson 2](vanilla-payments.md) to map business records, validate JSON and see
how errors keep the previous graph in place. For files and CSV, use the
[playground](../guides/playground.md).

## A larger example

This version adds a service at runtime, supports light and dark mode and keeps
the selection and camera while data changes. Click the line from Gateway to
Orders, then select **Add Payments**.

<div class="tutorial-preview quick-start">
  <iframe loading="lazy" src="/vanilla/quick-start/embed.html" title="Vanilla starter: service dependencies"></iframe>
</div>

[Open the standalone preview](../../vanilla/quick-start/index.html)

::: details Source files
It imports demo data and colors from a shared file in the GraphSpotlight
repository, so read it as a reference instead of copying a single file.

<<< ../../examples/vanilla/quick-start/src/main.ts

<<< ../../examples/vanilla/quick-start/src/mount-graph.ts

<<< ../../examples/shared/quick-start.ts

<<< ../../examples/vanilla/quick-start/index.html

<<< ../../examples/vanilla/quick-start/src/style.css
:::

Its `load()` helper keeps the camera and loads records with explicit positions.
Run a layout separately if updated data needs placement. The theme is a
construction option, so the example mounts a new engine when the page switches
between light and dark, and keeps the data and the selection.
