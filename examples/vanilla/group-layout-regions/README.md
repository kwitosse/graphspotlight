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
local-only requests, and saves one JSON report and six screenshots. Use a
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
bodies before the Engine publishes the positions. An oversized result fails
without applying any group positions. The parent also reserves a slot for its
nested child. Cross-group edges stay in the live graph.

The demo uses the current `createGroupBackgroundLayer` for Canvas frames and
reads the same rectangles from its SVG primitives. An app-owned HTML layer
places labelled buttons in the headers and pointer hit areas along the frame
borders. Nodes inside the frames remain available to the existing graph input.
The overlay reports the app's group ID. The header is a native HTML control.
The Canvas outline contributes the group's rectangle to SVG export.
**Reopen selected group** exercises the public
`createLocalGroupLayoutController` with the same world-space regions and checks
that reopening known members keeps their positions and camera. Group membership,
source edges and the SDK's default layout behavior stay independent of this
example.

The browser checks all 12 rendered node bodies per run, including their
transitive membership in the nested parent. It also checks the visible headers,
keyboard and pointer activation of the group controls, and Canvas node picking.
Nested containment is intentional. Frames of unrelated groups must be disjoint.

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
This experiment does not guarantee that cross-group edges avoid other frames or
headers. The ELK probe reads edge sections in Node. Rendering compound route
sections, preserving semantic ports and handling multiple sections or junctions
in the SDK are separate integration work.

A follow-up compound adapter can start with explicit opt-in input, stable
source and group IDs, and one validated result for world-space group boxes,
node centers and edge sections. Check the source, view and geometry revisions
before applying the result. Keep frame activation in the application until a
public contract needs to expose expanded-group hits.
