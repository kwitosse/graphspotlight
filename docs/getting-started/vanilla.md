# Your first Vanilla graph

Show a three-service graph on a Canvas and inspect one of its dependencies.
Use this when you work with the DOM directly, without a UI framework.

## 1. Display a graph

Gateway connects to Orders, which connects to Database. In the assembled docs preview, try the graph
below, then [install the npm alpha and run these files in your app](./isolated-consumers.md#run-the-starter-in-a-new-project).

<div class="tutorial-preview quick-start">
  <iframe src="/vanilla/quick-start/embed.html" title="Vanilla starter: service dependencies"></iframe>
</div>

[Open the standalone preview](../../vanilla/quick-start/index.html)

## 2. Show the selected dependency

Click the line from Gateway to Orders. The inspector reads **Gateway → Orders**.
You can also activate **Inspect Gateway → Orders** with the keyboard. Give
the graph host a height. For a blank canvas, check that the host's width and
height are greater than zero and that the graph has nodes with valid IDs.

<<< ../../examples/vanilla/quick-start/src/main.ts

::: details How Vanilla mounts and cleans up
The helper attaches pointer input, lays out missing positions in a circle and
fits all nodes on mount. `load()` keeps the camera and loads records with
explicit positions. Run layout separately if updated data needs placement. The
engine observes container resizes. Call `dispose()` to cancel pending work,
remove the input binding and release the canvas. The theme is a construction
option, so the starter mounts a new engine with `darkColors` when the page
switches between light and dark, and keeps the data and selected dependency.

<<< ../../examples/vanilla/quick-start/src/mount-graph.ts
:::

::: details HTML and CSS
<<< ../../examples/vanilla/quick-start/index.html

<<< ../../examples/vanilla/quick-start/src/style.css
:::

## 3. Load your data

Select **Add Payments**. The new directed edge from Orders is visible while
the original Gateway → Orders selection and camera stay in place. The sample
supplies coordinates and keeps the existing IDs. For your own data, replace
the shared records and give nodes and edges stable IDs. The app owns data
fetching, domain rules, and the HTML inspector. GraphSpotlight paints the graph and
reports and displays selection.

<<< ../../examples/shared/quick-start.ts

Continue with [lesson 2](vanilla-payments.md) to map business records, validate
JSON and see how errors keep the previous graph in place. For files and CSV,
use the [own-data playground](../guides/csv-import.md).

## 4. Color by data

Change a node's `data.kind` to `storage`. The example maps that value to teal when building
the node attributes. Try `service` to get the default blue again.

[Style rules and priorities](../guides/styling.md) · [Camera and input](../guides/interactions.md)
