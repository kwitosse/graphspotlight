# Your first vanilla graph

This tutorial creates a Graphora view without a framework. It uses local
workspace packages because Graphora is not published to npm.

If you received preview tarballs, start with the
[standalone installation](./isolated-consumers.md#install-a-supplied-preview-in-your-app)
and then use the source snippets on this page.

<div class="tutorial-preview">
  <iframe src="/vanilla/first-graph/index.html" title="Vanilla tutorial: Gateway, Orders and Database" loading="lazy"></iframe>
  <p>Expected result: a records form and three blue nodes in a circle, with arrows from Gateway to
  Orders and from Orders to Database.</p>
  <a href="../../vanilla/first-graph/index.html" target="_self">Open the live Vanilla tutorial</a>
</div>

::: info Preview availability
Requires repository access, Node.js 22.13+ and pnpm 11.7.0 for local setup.
Packages are not published to npm. [Project status](../project-status.html).
:::

## 1. Prepare the workspace

From an authorized source checkout:

```bash
cd graph-library
pnpm install --frozen-lockfile
pnpm build
```

The workspace already contains this runnable tutorial. The files below are
included directly from its source; you can run them without copying. Inspect
`examples/vanilla/first-graph/index.html`, `examples/vanilla/first-graph/src/style.css`, and
`examples/vanilla/first-graph/src/main.ts` using the three snippets below. Keep the
checked-in `examples/vanilla/vite.config.ts`; it resolves the local workspace
packages.

## 2. Give the graph a real size

The renderer reads the container dimensions when it mounts. A container with no
height produces no useful drawing area.

<<< ../../examples/vanilla/first-graph/index.html

<<< ../../examples/vanilla/first-graph/src/style.css

## 3. Map, mount, interact, and clean up

<<< ../../examples/vanilla/first-graph/src/main.ts

The viewport starts with the container's current size. The engine also observes
later container resizes when `ResizeObserver` is available. `runLayout()`
applies all returned positions and fits their bounds with 48 CSS pixels of
padding. `destroy()` disconnects resize observation, cancels pending renders,
unsubscribes engine listeners, and destroys the renderer. The recipe first calls
the `attachGraphInput` disposer and removes its form listener. The same cleanup
runs on page exit and Vite hot replacement.

## 4. Run it

The checked-in example can be started from `graph-library/`:

```bash
pnpm exec vite examples/vanilla/first-graph \
  --config examples/vanilla/vite.config.ts
```

## Map your own domain records

Both tutorials use this same small application module. It maps `services` and
`dependencies` through the public `createRawGraphFromRecords` helper; Graphora
does not require you to rename your domain fields.

<<< ../../examples/shared/first-own-graph.ts

Edit the JSON in the form, then select **Load records**. For example, add
`{"key":"payments","name":"Payments"}` to `services` and
`{"from":"orders","to":"payments"}` to `dependencies`. A successful load
replaces the graph and runs the layout. Click a node or connection: its ID appears
below the form. Clicking the background clears that result.

Errors appear beside the form and keep the previous valid graph. IDs must be
strings or finite numbers; numeric `1` and string `"1"` refer to the same ID, so
they cannot be separate nodes. Every dependency endpoint must match a service
key. Try an object as a key, a duplicate key, or an unknown `to` value to see the
validation feedback. `{"services":[],"dependencies":[]}` is valid: it clears the
canvas and shows **No services loaded**. Invalid JSON and malformed records are
also rejected before the view changes. See [graph data](../concepts/graph-data.html)
for ID and data-serialization limits.

This form is a small application recipe. For files, CSV/TSV, configurable mappings
and downloadable recipes, use the [own-data playground](../guides/csv-import.html)
and [data guide](../guides/data.html).

## Make your first change

Change `themes.blue` to `themes.teal` in the main source and save. Vite
refreshes the page: all three nodes become teal. To choose your own default color,
edit the shared theme's `node.fill`. [Item styles](../guides/styling.html) can
override individual nodes.

Your graph should show **Gateway → Orders → Database**. If the canvas is empty,
check the container height and browser console; see
[blank canvas troubleshooting](../troubleshooting.html).

## Continue with your own graph

- [Load your own data](../guides/data.html): replace the sample nodes and edges.
- [Choose a layout](../guides/layouts.html): change how nodes are arranged.
- [Style nodes and edges](../guides/styling.html): encode meaning with color.
- [Add interactions](../guides/interactions.html): select, drag, pan and zoom.

For exact methods and option types, use `GraphEngine`, `CanvasGraphRenderer`,
and `RawGraph` in the [API reference](../api/reference/index.html).
