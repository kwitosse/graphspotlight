# Your first React graph

## 1. Display a graph

Gateway connects to Orders, which connects to Database. Try the live graph
here with no install, then [run these exact files in your app](./isolated-consumers.md#run-the-starter-in-a-new-project).

<div class="tutorial-preview quick-start">
  <iframe src="/react/quick-start/index.html" title="React starter: service dependencies"></iframe>
</div>

[Open the standalone preview](../../react/quick-start/index.html) · [Download these source files](../../react/quick-start/source.tar)

## 2. Respond to a node

Click a node to see its ID. With the keyboard, tab to **Inspect Orders** and
press Enter to read the same details. The graph container has an explicit height.

<<< ../../examples/react/quick-start/src/main.tsx

Keep static graph, layout and theme objects outside the component. Parent
renders and click handlers can change without remounting the graph. The default
data update runs layout and fits again. For incremental updates that retain
positions and camera, use [the preserve policy](./react-payments.md#data-that-changes-during-rendering).
A theme-only change under that policy also retains selection. A real layout
change can run layout and fit again. Controlled viewport and selection remain
owned by the parent.
The component takes care of unmounting its graph runtime, including under StrictMode.

::: details HTML and CSS
<<< ../../examples/react/quick-start/index.html

<<< ../../examples/react/quick-start/src/style.css
:::

## 3. Load your data

Select **Add Payments** to add a service and a directed connection from Orders.
In your app, replace the nodes and edges in the shared data file. Give each
node a unique ID and reference those IDs in the edges. Update the example's
Payments connection and **Inspect Orders** shortcut to use IDs from your data.

<<< ../../examples/shared/quick-start.ts

Continue with [lesson 2](react-payments.md) to map business records, validate
JSON and see how errors keep the previous graph in place. For files and CSV,
use the [own-data playground](../guides/csv-import.md).

## 4. Color by data

Change a node's `data.kind` to `storage`. The example maps that value to teal when building
the node attributes. Try `service` to get the default blue again.

[Style rules and priorities](../guides/styling.md) · [Camera and input](../guides/interactions.md)
