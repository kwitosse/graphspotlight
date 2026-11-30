# Your first React graph

## 1. Display a graph

Gateway connects to Orders, which connects to Database. In the assembled docs preview, try the graph
below, then [run these exact files in your app](./isolated-consumers.md#run-the-starter-in-a-new-project).

<div class="tutorial-preview quick-start">
  <iframe src="/react/quick-start/embed.html" title="React starter: service dependencies"></iframe>
</div>

[Open the standalone preview](../../react/quick-start/index.html) · [Download these source files](../../react/quick-start/source.tar)

## 2. Show the selected dependency

Click the line from Gateway to Orders. The inspector reads **Gateway → Orders**.
You can also activate **Inspect Gateway → Orders** with the keyboard. Give
the graph host a height. For a blank canvas, check that the host's width and
height are greater than zero and that the graph has nodes with valid IDs.

<<< ../../examples/react/quick-start/src/main.tsx

Keep static graph, layout and theme objects outside the component. Parent
renders and click handlers can change without remounting the graph. The default
data update runs layout and fits again. For incremental updates that retain
positions and camera, use [the preserve policy](./react-payments.md#data-that-changes-during-rendering).
The starter supplies positions for the new node. With unpositioned data,
call `view.current?.runLayout()` when you want to recompute placement. A real layout
change can run layout and fit again. Controlled viewport and selection remain
owned by the parent.
The component takes care of unmounting its graph runtime, including under StrictMode.

::: details HTML and CSS
<<< ../../examples/react/quick-start/index.html

<<< ../../examples/react/quick-start/src/style.css
:::

## 3. Load your data

Select **Add Payments**. The new directed edge from Orders is visible while
the original Gateway → Orders selection and camera stay in place. The sample
supplies coordinates and keeps the existing IDs. For your own data, replace
the shared records and give nodes and edges stable IDs. The app owns data
fetching, domain rules, and the HTML inspector. GraphSpotlight paints the graph and
reports and displays selection.

<<< ../../examples/shared/quick-start.ts

Continue with [lesson 2](react-payments.md) to map business records, validate
JSON and see how errors keep the previous graph in place. For files and CSV,
use the [own-data playground](../guides/csv-import.md).

## 4. Color by data

Change a node's `data.kind` to `storage`. The example maps that value to teal when building
the node attributes. Try `service` to get the default blue again.

[Style rules and priorities](../guides/styling.md) · [Camera and input](../guides/interactions.md)
