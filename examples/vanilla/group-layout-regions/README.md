# Lay out graph groups in regions

The demo uses three synthetic groups of four services. A chain crosses the
groups so a whole-graph run exposes the difference between arranging the group
members and arranging their frames. The nested variant moves two of Routing's
four members into a child group through the existing `parentId` field.

Build the SDK and run the browser and ELK probes from the repository root.

```sh
pnpm build
node scripts/check-group-layout-regions.mjs /tmp/group-layout-evidence
node scripts/group-layout-elk-pilot.mjs
```

The browser command builds the production example, launches Chromium with
local-only requests, and saves a JSON report and screenshots. Use a
Playwright Chromium installation. To inspect the same output locally, serve
`dist/examples/vanilla/group-layout-regions` and open its `index.html`.
To run the same checks against installed SDK tarballs, copy `index.html` and
`src/` into a standalone consumer with Core, Engine, Layouts, Renderer and
Interactions installed, then pass that directory as the next script argument.

## Placement and interaction

Choose **Force** or **Hierarchical** and compare **Layout whole graph** with
**Apply in regions**. The opt-in placement passes each group's direct members
and internal edges to the chosen SDK layout. It centers the intact result
inside the app's assigned world-space region and validates the full node
bodies before the Engine publishes the positions. The region preflight
rejects identical or overlapping sibling rectangles and child rectangles
outside their parents. The parent also reserves a slot for its nested child.
Before starting the live Engine layout, the demo also validates candidate
membership against source node IDs and applies the proposed grouping to a
disposable Engine built from the source snapshot. That catches SDK identity
collisions without publishing positions or group changes to the live graph.
The last committed view, group selection, and reopen handle stay available
if a layout is rejected. Cross-group edges stay in the live graph.

The demo uses the current `createGroupBackgroundLayer` for Canvas frames and
reads the same rectangles from its SVG primitives. Labelled native group
buttons occupy a separate row above the canvas and wrap on narrow screens.
The existing graph input gets the first chance to resolve each pointer click.
A click on a blank canvas point within four CSS pixels of an outline selects
its group. The Canvas outline contributes the group's rectangle to SVG export.
**Reopen selected group** exercises the public
`createLocalGroupLayoutController` with the same world-space regions and checks
that reopening known members keeps their positions and camera. Group membership,
source edges and the SDK's default layout behavior stay independent of this
example.

The browser checks both layouts with flat and nested regions at 390, 768 and
1280 pixels. It clicks every node center, including `edge-3`, and its incoming
`link-5` edge. It also checks visible group buttons, keyboard and outline
activation, and nested containment. The `?wideCards=1` fixture uses
230-world-unit node widths to exercise a rejected nested layout, preservation
of the selected group, resize, reopen and a subsequent successful flat run.
The `?groupingFault=identity` and `?groupingFault=member` fixtures cover a
colliding source edge ID and an invalid nested member. For both layouts the
browser verifies the error message, keyboard focus, group selection and reopen,
and compares committed coordinates, source version and Canvas pixels.

## Direct ELK pilot

The separate Node probe uses pinned `elkjs` 0.12.1 on the same topology. It runs
ELK Layered with `INCLUDE_CHILDREN` and `ROOT` for both shape and edge
coordinates. It independently reconstructs root-relative positions using
`PARENT` shapes and `CONTAINER` edge sections, then checks every node shape and
section point for agreement. It verifies nested containment, sibling spacing
and room for group headers. The SDK ELK adapter still handles flat layouts.

See the [ELK coordinate system](https://eclipse.dev/elk/documentation/tooldevelopers/graphdatastructure/coordinatesystem.html)
and [ELK hierarchy handling](https://eclipse.dev/elk/reference/options/org-eclipse-elk-hierarchyHandling.html).

## Scope of the experiment

Regions and the nested slot are assigned by the application. Automatic region
packing, general compound transforms, stable incremental placement, exact pins
and semantic ports require separate design. The force and hierarchical layouts
run on each group's internal topology while existing SDK edges connect groups.
Cross-group edges can cross frame outlines and take priority for hits there.
The ELK probe reads edge sections in Node. Rendering compound route
sections, preserving semantic ports and handling multiple sections or junctions
in the SDK are separate integration work.

A follow-up compound adapter can start with explicit opt-in input, stable
source and group IDs, and one validated result for world-space group boxes,
node centers and edge sections. Check the source, view and geometry revisions
before applying the result. Keep frame activation in the application until a
public contract needs to expose expanded-group hits.
