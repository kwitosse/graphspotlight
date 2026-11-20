# Your first Vanilla graph

## 1. Display a graph

Gateway connects to Orders, which connects to Database. Try the live graph
here with no install, then [run these exact files in your app](./isolated-consumers.md#run-the-starter-in-a-new-project).

<div class="tutorial-preview quick-start">
  <iframe src="/vanilla/quick-start/embed.html" title="Vanilla starter: service dependencies"></iframe>
</div>

[Open the standalone preview](../../vanilla/quick-start/index.html) · [Download these source files](../../vanilla/quick-start/source.tar)

## 2. Respond to a node

Click a node to see its ID. With the keyboard, tab to **Inspect Orders** and
press Enter to read the same details. The graph container has an explicit height.

<<< ../../examples/vanilla/quick-start/src/main.ts

::: details How Vanilla mounts and cleans up
The helper attaches pointer input, lays out missing positions in a circle and
fits all nodes. Explicit positions are kept, including in mixed input. The
engine observes container resizes. Call `dispose()` to cancel pending work,
remove the input binding and release the canvas.

<<< ../../examples/vanilla/quick-start/src/mount-graph.ts
:::

::: details HTML and CSS
<<< ../../examples/vanilla/quick-start/index.html

<<< ../../examples/vanilla/quick-start/src/style.css
:::

## 3. Load your data

Select **Add Payments** to add a service and a directed connection from Orders.
In your app, replace the nodes and edges in the shared data file. Give each
node a unique ID and reference those IDs in the edges. Update the example's
Payments connection and **Inspect Orders** shortcut to use IDs from your data.

<<< ../../examples/shared/quick-start.ts

Continue with [lesson 2](vanilla-payments.md) to map business records, validate
JSON and see how errors keep the previous graph in place. For files and CSV,
use the [own-data playground](../guides/csv-import.md).

## 4. Color by data

Change a node's `data.kind` to `storage`. The example maps that value to teal when building
the node attributes. Try `service` to get the default blue again.

[Style rules and priorities](../guides/styling.md) · [Camera and input](../guides/interactions.md)
