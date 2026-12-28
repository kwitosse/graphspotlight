---
title: React Graph Visualization Quickstart
description: Draw an interactive network graph in React with the Graph component. Two files to copy, node selection, and a starter that opens in StackBlitz.
---

# Your first React graph

Draw a small service map with the `Graph` component, select a service and
replace the data with your own.

## 1. Install

For a new app, create one first. In an existing React app, skip this step:

```sh
npm create vite@latest my-graph -- --template react-ts
cd my-graph
```

Then install two packages:

```sh
npm install @graphspotlight/react @graphspotlight/layouts
```

[Open this starter in StackBlitz](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/react)
to try it without installing anything.

To start a new app that already contains the graph from this page, run this instead of
the steps above and below:

```sh
npm create graphspotlight@latest my-graph -- --template react
```

## 2. Draw the graph

These two files are the whole example. In a new app, replace `src/App.tsx`
and add `src/graph.ts`.

`src/App.tsx`:

<<< ../../examples/starters/react/src/App.tsx

`src/graph.ts`:

<<< ../../examples/starters/react/src/graph.ts

Run `npm run dev` and click a service. The text below the graph names the
services it calls. If the graph stays blank, check that the element has a
height and that every node has a unique ID.

Keep the graph object outside the component or memoize it. A new graph object
loads the data and arranges the nodes again.

## 3. Use your own data

Replace the records in `src/graph.ts`. Nodes need an `id` and usually a
`label`; edges need `source` and `target`. Positions are optional. Without a
`layout`, `Graph` arranges the nodes by itself.

An edge to a missing node is an error, and the graph keeps its last valid picture. To
draw the rest instead, set `invalidEdges="skip"`. `onEdgesSkipped` then lists each edge
that was left out, with its id, source and target.

[Common tasks](../guides/common-tasks.md) has short answers for the usual next
steps: color nodes by data, highlight neighbors, center a node, load more data,
switch to dark mode and download a PNG. Continue with
[lesson 2](react-payments.md) to map business records, validate JSON and see how
errors keep the previous graph in place. For files and CSV, use the
[playground](../guides/playground.md).

## A larger example

This version adds a service at runtime, supports light and dark mode and keeps
the selection and camera while data changes. Click the line from Gateway to
Orders, then select **Add Payments**.

<div class="tutorial-preview quick-start">
  <iframe loading="lazy" src="/react/quick-start/embed.html" title="React starter: service dependencies"></iframe>
</div>

[Open the standalone preview](../../react/quick-start/index.html)

::: details Source files
It imports demo data and colors from a shared file in the GraphSpotlight
repository, so read it as a reference instead of copying a single file.

<<< ../../examples/react/quick-start/src/main.tsx

<<< ../../examples/shared/quick-start.ts

<<< ../../examples/react/quick-start/index.html

<<< ../../examples/react/quick-start/src/style.css
:::

The default data update runs the layout and fits again. For incremental updates
that retain positions and camera, use
[the preserve policy](./react-payments.md#data-that-changes-during-rendering).
Controlled viewport and selection remain owned by the parent. For deletions from
an authoritative source, see
[selection cleanup after reconciliation](../concepts/data-reconciliation.md#remove-selections-after-a-source-deletion).
The component takes care of unmounting its graph runtime, including under
StrictMode.

## Open your own context menu

Use `onContextMenu` to receive a node, edge, or canvas event with screen and
world coordinates, the current viewport, and the native browser event. Call
`event.nativeEvent.preventDefault()` when your app handles the menu. The
callback leaves the graph's drag and selection state alone.

Shift+F10 or the Context Menu key requests the menu for the focused item, for
example the one reached with the arrow keys. If no visible item has the focus,
the menu belongs to the last clicked item, as long as it is still at that point,
and otherwise to the canvas. Your app owns the menu and its focus.
The React host editor example shows the interaction in `?demo=context-menu`.

## Observe node drags

Use `onNodeDragLifecycle` when the host needs to distinguish a click, a
completed drag, and an interrupted drag. A drag emits `started` after it
crosses `interactive.dragThresholdPx`. It then emits either `completed` on
pointer release or `cancelled` with a reason. This applies to single nodes and
to selected-node group drags.

The callback installed on pointer down receives both phases, including when
props change mid-gesture. Common cancellation reasons are `graph-updated`,
`escape`, `pointer-cancel`, `lost-pointer-capture`, and `disposed` for unmount
or runtime replacement. Cancellation reports the last drag position. Positions
already published by the drag stay in the SDK store until changed by the host
or another graph update. The event's coordinates use the drag's last
observed viewport. On programmatic cancellation, `nativeEvent` is the last
tracked pointer event.

`onNodeDragEnd` follows every `onNodeDragStart` once, so it is the place to save
positions. After an interrupted drag, the event has a `cancelReason` and
`position` is where the node is now. It is not called when new graph data or an
unmount stops the drag. Use `onNodeDrag` if you also need movement updates.

## Modify selection with a click

Set `modifiedClickSelection` to `'add'` in `interactive` to keep the current
node and edge selection when clicking a node or edge with Control or Command.
Use `'toggle'` to add an unselected target or remove a selected one. The
modifier is read on pointer down. Modified item gestures leave pan and node
drag inactive. Move past the click threshold to suppress the click. Plain
clicks and clicks on the canvas keep their usual behavior, as does Shift
background region selection. With a controlled `selection` prop,
`onSelectionChange` receives one proposed selection per click.
