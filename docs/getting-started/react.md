# Your first React graph

Show a three-service graph with the `Graph` component and inspect one of its
dependencies. Use this in a React app.

## 1. Display a graph

Gateway connects to Orders, which connects to Database. In the assembled docs preview, try the graph
below, then [install the npm alpha and run these files in your app](./isolated-consumers.md#run-the-starter-in-a-new-project).

<div class="tutorial-preview quick-start">
  <iframe src="/react/quick-start/embed.html" title="React starter: service dependencies"></iframe>
</div>

[Open the standalone preview](../../react/quick-start/index.html)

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
owned by the parent. For deletions from an authoritative source, see
[selection cleanup after reconciliation](../concepts/data-reconciliation.md#remove-selections-after-a-source-deletion).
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

## Open host-owned context actions

Use `onContextMenu` to receive a node, edge, or canvas event with screen and
world coordinates, the current viewport, and the native browser event. Call
`event.nativeEvent.preventDefault()` when your app handles the menu. The
callback leaves the graph's drag and selection state alone.

With focus on the graph, Shift+F10 or the Context Menu key opens actions for
the last clicked item if it is still hittable at the remembered point.
Otherwise it opens canvas actions. Your app owns the menu and its focus.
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

The existing `onNodeDragStart`, `onNodeDrag` and `onNodeDragEnd` callbacks
retain their pointer-based behavior. Use `onNodeDragLifecycle` to track the
gesture and `onNodeDrag` if you also need movement updates.

## Modify selection with a click

Set `modifiedClickSelection` to `'add'` in `interactive` to keep the current
node and edge selection when clicking a node or edge with Control or Command.
Use `'toggle'` to add an unselected target or remove a selected one. The
modifier is read on pointer down. Modified item gestures leave pan and node
drag inactive. Move past the click threshold to suppress the click. Plain
clicks and clicks on the canvas keep their usual behavior, as does Shift
background region selection. With a controlled `selection` prop,
`onSelectionChange` receives one proposed selection per click.
