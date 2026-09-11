# Your first vanilla graph

This tutorial creates a Graphora view without a framework. It uses local
workspace packages because Graphora is not published to npm.

<div class="tutorial-preview">
  <iframe src="/vanilla/first-graph/index.html" title="Vanilla tutorial: Gateway, Orders and Database" loading="lazy"></iframe>
  <p>Expected result: three blue nodes in a circle, with arrows from Gateway to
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

## 3. Create, mount, lay out, and destroy the engine

<<< ../../examples/vanilla/first-graph/src/main.ts

The viewport starts with the container's current size. The engine also observes
later container resizes when `ResizeObserver` is available. `runLayout()`
applies all returned positions and fits their bounds with 48 CSS pixels of
padding. `destroy()` disconnects resize observation, cancels pending renders,
unsubscribes engine listeners, and destroys the renderer.

## 4. Run it

The checked-in example can be started from `graph-library/`:

```bash
pnpm exec vite examples/vanilla/first-graph \
  --config examples/vanilla/vite.config.ts
```

## Make your first change

In `src/main.ts`, change the theme's node fill from `#2563eb` to
`#0f766e` and save. Vite refreshes the page: all three nodes become teal,
while their labels and connections stay the same. This changes the default
node color; [item styles](../guides/styling.html) can override individual nodes.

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
