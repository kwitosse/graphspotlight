# GraphSpotlight release notes

The current npm alpha is `0.1.0-alpha.11`. All 27 SDK packages share this
version. Source-checkout manifests use `0.0.0` for
workspace builds. See [project status](docs/project-status.md) and
[release policy](docs/releases.md).

## 0.1.0-alpha.11

Published on January 2, 2027. All 27 packages carry an npm provenance
attestation.

**What looks or behaves differently without a change in your code**

- **Colors:** nodes are colored by their `type`. Without one, `kind`, `category`,
  `group`, `class` or `role` in `data` counts. This needs at least two different values
  and at most 20. Colors turn off when your theme has a node color of its own, or when a style
  rule or most of the nodes set one.
- **Sizes:** nodes with many more links than others are larger, up to 1.8 times. Sizes
  turn off in the same way. Graphs with more than 10,000 nodes get neither.
- **New data:** a new `graph` object no longer resets the view. If it connects the same
  nodes, nothing moves. Otherwise the layout runs again, and the camera keeps what a
  person zoomed or panned to. Small changes to a small graph also move fewer nodes: with
  one new node next to 40, 3 others moved instead of 33.
- **Dark mode:** a graph whose theme names no color is dark on a dark page and light on a
  light one, and changes with the page.
- **Size of the container:** the whole graph stays in view when its container gets wider
  or narrower, until a person zooms or pans, or your code moves the camera. This has no
  switch.

To keep the graph as it was in alpha.10:

```tsx
import { Graph } from '@graphspotlight/react'
import { GRAPHORA_LIGHT_THEME } from '@graphspotlight/renderer'

const graph = {
  nodes: [
    { id: 'api', label: 'API' },
    { id: 'orders', label: 'Orders' }
  ],
  edges: [{ source: 'api', target: 'orders' }]
}

// One color and one size for all nodes.
const styleRules = {
  nodes: [
    { id: 'plain', appearance: { node: { fill: '#3f63f2', radius: 16 } } }
  ]
}

export const App = () => (
  <Graph
    graph={graph}
    theme={GRAPHORA_LIGHT_THEME} // Light on every page.
    styleRules={styleRules}
    graphUpdatePolicy="relayout" // New data arranges everything again.
    style={{ height: 480 }}
  />
)
```

**On phones**

- A tap or a long press up to about 20 pixels beside a small node selects it, and edges
  need less aim too. A mouse works as before.
- A finger may move twice the `dragThresholdPx` before a tap becomes a drag, so 8 pixels
  by default. If you set a larger value for fingers, you can halve it.
- A minimap without a size of its own takes at most about a third of the width. With
  `compact`, the minimap plugin is 180 by 120 pixels by default.
- The legend and the style picker start as a button when they would cover more than about
  a seventh of a graph below 480 pixels.
- In a Sankey diagram below 480 pixels, names next to the bars break into lines. Set
  `maxWidth` in the label style to choose where.
- iPhones no longer zoom into the page when people tap a list in `GraphNotes` or rename an
  item.

**New**

- **`overview`** opens a graph with more than 200 nodes as closed groups with names and
  colors. Say what to group by with `groupBy`, or let the library find linked nodes. It is
  off unless you set it. See
  [the guide](docs/guides/large-graphs.md#start-with-an-overview).
- A node can have a `type`, a `color` and a `size`, and an edge a `color`. See
  [the guide](docs/guides/common-tasks.md#color-nodes-by-data).
- In Vue, a `ref` on a control and its slots have types.

**Also changed**

- `createOverviewGroups` gives no two groups the same name. The IDs stay the same.
- The first download of `Graph` grows from 208 to 214 KB, and that of `SlimGraph` from 196
  to 202 KB, measured with Vite, minified and gzipped.
- The controls of React, Vue, Svelte and Angular now share one description in the engine.
  Names, props, events and methods stay the same.

## 0.1.0-alpha.10

Published on December 30, 2026. All 27 packages carry an npm provenance
attestation. The new one is `@graphspotlight/standalone`.

**Default pictures change**

Saved positions stay as they are. Graphs that are arranged for the first time can look
different after the update:

- The radial layout puts linked nodes close together on their rings, so far fewer edges
  cross. In our test graphs with 100 nodes and 129 edges, it was about a tenth. Pass
  `placement: 'even'` for the rings as they were before.
- Without `rootId`, the radial layout starts at the node with the most neighbors. Until
  now, it took the first ID in the alphabet. Pass `rootId` to keep the old middle.
- In the hierarchical layout, open groups make way for edges between other groups, and
  groups that lead to each other in a circle follow each other. For that, up to a tenth
  of all edges point against the direction. Lines with right angles or at 45 degrees
  keep out of groups they do not belong to.
- Node names of more than 48 characters continue on the next line, up to three lines.
  `maxLines: 1` keeps them on one line.
- Plain nodes, such as circles, other shapes and icons, stop growing at twice their size
  when people zoom in, so crowded places pull apart. Cards, nodes with a picture or a size
  of their own and closed groups keep growing, and nothing changes up to a zoom of 2. This
  also holds for exports with a `scale` over 2. Pass `maxSize: 0` in the node style of the
  theme for the old behavior. In WebGL, each step of a zoom beyond 2 takes up to a
  quarter more computing time.
- More than five edges between the same two nodes stay closer together.
- The number on a closed group or branch moves to the other side of its node or gets
  smaller where it would cover a name.

**Changed behavior**

- Pinching on a trackpad zooms as far as the fingers move, about five times as far as
  before. If you set `pinchZoomSensitivity` to make up for the slow zoom, remove it.
- When the graph moves under a resting mouse, hover, highlight and tooltip change to what
  is under the mouse now.
- The wheel scrolls a list inside an HTML card. The graph zooms again when the list is at
  its end and the wheel has paused.
- In Vue, Svelte and Angular, a press on the graph takes the keyboard focus, as in React.
  Set `focusOnPointerDown` to `false` to keep it in a search field next to the graph.
- On a graph that is as narrow as a phone, the lists for views, layouts, notes, changes
  and filters start closed, also with `defaultOpen`.
- The radial layout takes longer for graphs that are not trees, about 0.06 seconds with
  100 nodes and 0.2 with 2,000. The hierarchical layout with open groups takes up to
  about a sixth longer.
- **TypeScript:** `GraphHistoryPart` has the new values `layout` and `view`. A `switch`
  that covers every value needs them too.

**New**

- **Without a build step:** `@graphspotlight/standalone` has everything for a graph in one
  file that a page loads from a CDN with one `import`. See
  [the guide](docs/getting-started/without-build.md).
- **Room between crowded nodes:** `maxSize` in a node style or style rule sets how large a
  node gets in pixels when people zoom in. See
  [the guide](docs/concepts/rendering-and-layouts.md).
- **Room for cards that open:** with `makeRoom`, the other nodes now also move aside when a
  card or a node grows, and go back when it shrinks.
- `GraphLayoutPicker` lets people arrange a graph in another way and go back to the
  original. See [the guide](docs/guides/explore.md#let-people-choose-the-layout).
- `GraphSavedViews` lets people save how the graph looks under a name and open it again.
  Your app stores the views as JSON. See
  [the guide](docs/guides/explore.md#saved-views).
- `GraphMergedEdges` draws all edges in one direction between two nodes as one line that
  gets wider with their number or amount. With `bothWays`, edges in both directions become
  one line with two arrowheads. See
  [the guide](docs/guides/explore.md#merge-parallel-edges).
- **Context menu:** `getSelectMenuItems` selects everything with the same value, and
  `getDownloadMenuItems` saves the graph as PNG, SVG or PDF.
- **Vue, Svelte and Angular** have the options that only React had: `collapseOnClick`,
  `rearrangeOnCollapse`, `focusOnPointerDown`, `nodeDragLifecycle`, `panCancel` and
  `doubleClickZoomLifecycle`. `GraphResultList` is new in Svelte and Angular.
- `imagesWithoutCors: true` shows node images from servers that do not let other websites
  read them. Exports leave these images out and list them.
- The tree, radial, concentric, circle pack and constrained DAG layouts take any number
  for `maxNodes` and `maxEdges`. The defaults stay as they were.

The new controls are available for React, Vue, Svelte and Angular, and without a
framework as a function with `attach` in front, for example `attachGraphSavedViews`.

**Faster**

We measured these against alpha.9 on a computer without a graphics card:

- The automatic layout takes about 45 % less time for graphs with 100 nodes, for example
  0.07 instead of 0.13 seconds, and about a third less with 200. The pictures stay the
  same.

Also, the code takes about 0.4 MB less memory in apps built with esbuild.

**Fixed**

- Nodes that are your own components no longer disappear in an exported image, SVG or PDF.
  A box with their name stands in their place.
- A graph loads when the data has `null` or a number as a label, as databases return them.
- A graph that is mounted in a hidden tab or dialog is shown as a whole once it appears.
- Downloads from the menu show the names of all nodes in large graphs.
- A panel in a corner no longer covers the title of an open group after a fit.
- Names on wide edges no longer look struck out.
- A node no longer stays highlighted when the pointer jumps from it onto a panel.
- In `createForceLayout` with more than 5,000 nodes, the ends of a star no longer lie on
  one point.
- In WebGL, one very long name no longer slows down all others, and names stay at their
  nodes on very large canvases.
- `estimateBetweenness` and `estimateEdgeBetweenness` no longer return `NaN` in graphs with
  a huge number of shortest paths.
- Layouts in a worker start when the library comes from another address than the page.
- Pressing the right button during a drag opens no menu.

## 0.1.0-alpha.9

Published on December 30, 2026. All 26 packages carry an npm provenance
attestation.

This is the largest update so far. It has 26 packages. The new one is
`@graphspotlight/event-timeline`.

**Default pictures change**

Saved positions stay as they are. Graphs that are arranged for the first time can look
different after the update:

- A graph that brings its own positions is shown as a whole at the start. Until now,
  the React and Vue components only moved the camera when no node was visible. Pass
  `defaultViewport` or `:fit-to-view-on-layout="false"` to keep the old view.
- The automatic layout fills the view. It turns the first picture to the shape of the
  view and packs separate parts into it, so nodes and names are larger. On a phone, the
  picture is high instead of wide.
- The automatic layout draws links more equally long. Trees have almost no crossing
  lines, graphs with few links per node have fewer, and the leaves of a node stand in
  rows.
- Graphs with up to 100 nodes make room for their names. In our three test graphs with
  50 to 68 nodes, 98 to 100 % of the names show in a view of 1200 × 700, before it
  was 25 to 58 %. A name at the side of the view moves inward instead of being cut off.
- The hierarchical layout arranges open groups with a method of its own. Edges cross
  less often and rarely pass through a foreign group, but these pictures get taller.
- A tree that would be more than ten times as wide as high stacks the childless nodes of
  a parent, so that nodes and names are large enough to read. Pass
  `leafPlacement: 'row'` to keep them next to each other.
- Trees sort siblings by the numbers in their IDs, so `p6` stands before `p10`.
  `siblingOrder: 'data'` takes the order of your nodes.
- `createForceLayout` and `createForceAtlasLayout` draw graphs with more than 5,000
  nodes differently, with neighbors closer together.
- When you close the groups that you opened, the automatic layout brings the overview
  back as it was, unless somebody moved a node.

**Changed behavior**

- `fitToView()` without options shows whole nodes with their names. Until now, it cut off
  nodes at the border. Pass `{ padding: 0 }` to keep the old fit.
- Panels in the same corner stand below each other in the order in which you write them.
  The first picture and every fit keep nodes out from under them.
- On a map, `worldPolicy` follows the map, so the graph also shows on a map that repeats
  the world, as MapLibre does by default.
- Twelve helpers that only our own packages used are no longer public. No guide
  mentioned them. From `renderer`: `DEFAULT_VIEWPORT_STATE` (use `createViewport()`),
  `pathAnchorCandidates`, `pickRenderLabel` (use `pickLabel` of a renderer),
  `samplePath`, `HALO_OPACITY`, `strokedEdgeGeometry` and `trimsEdgeStroke`. From
  `layouts`: `isRightAngledPicture`, `rerouteEdges` and `resolveObstacleRouterOptions`
  (use `createObstacleRouter`). From `interactions`: `createGraphInputEvents` and
  `resolveGraphInputPolicy` (use `attachGraphInput`).
- Canvas and WebGL keep finished parts of the picture. A drawing of your own that uses
  state from outside the graph needs `renderer.invalidateVisuals()` after that state
  changes. Until now, the next hover often updated it by chance.
- If you draw arrowheads yourself from `resolveEdgeMarkerGeometries`, handle the new
  `kind: 'path'`.
- Every graph describes itself to screen readers in a few sentences. `description`
  changes or removes the text.
- Components as nodes sit in small groups inside their layer. Do not build styles on the
  elements around them.
- **TypeScript:** `items` of `attachGraphContextMenu` is optional and can return a
  promise.
- The automatic layout takes longer for small graphs, because it looks for a better
  picture. In our measurements it was about 0.07 instead of 0.02 seconds with 50 nodes
  and 0.34 instead of 0.15 with 200. The page stays responsive meanwhile. Graphs with
  1,000 and more nodes take about as long as before.

**New controls**

They are available for React, Vue, Svelte and Angular, and without a framework as a
function with `attach` in front, for example `attachGraphTable`. Their code loads only in
apps that use them.

- `GraphTable` shows nodes and edges in a table next to the graph. Both share filters
  and the selection, and people save the rows as CSV. See
  [the guide](docs/guides/explore.md#table-next-to-the-graph).
- `GraphExpand` lets people open the neighbors of a node. Your `load` function brings
  them, and everything else stays in its place.
- `GraphPathFinder` finds the paths between two nodes, or what connects several with
  `connectNodes`.
- `GraphPatternFinder` finds more places like some nodes, for example two customers who
  share an address and an account. See
  [the guide](docs/guides/explore.md#find-more-places-like-this).
- `GraphAnalysis` lets people ask which nodes connect the others, which must not fail or
  which belong together, and explains the answer in one sentence. See
  [the guide](docs/guides/explore.md#ask-questions-about-the-graph).
- `GraphChanges` shows what changed between two versions of a graph. See
  [the guide](docs/guides/explore.md#changes-between-two-versions).
- `GraphHistory` goes back and forward through what a person did.
- `GraphNotes` lists the notes on a graph, with a type, an author and a state, open or
  done. Stored notes keep working. See [the guide](docs/guides/explore.md#notes).
- `GraphEventTimeline` shows when each edge happened, in a timeline next to the graph.
  Without a framework, it is in the new package `@graphspotlight/event-timeline`. See
  [the guide](docs/guides/timeline.md#see-every-event-next-to-the-graph).
- `GraphGroupPicker` groups nodes by a field of the data or by selection.
- `GraphToolbar` shows buttons at whatever is selected. `GraphContextMenu` has icons,
  shortcuts, check marks and submenus.
- `GraphGrid` shows dots or lines behind the graph, and `GraphDescription` shows the
  description of the graph to everyone.
- `showFullScreen` of `GraphControls` adds a button for full screen.

**New layouts**

- `createOrthogonalLayout` draws right-angled edges for database schemas and network
  plans. `createOrgChartLayout` draws organization charts, and `createFamilyTreeLayout`
  family trees. `createSankeyLayout` and `createChordLayout` show amounts.
- `createOrganicLayout` follows rules, such as nodes on one line or one type close
  together, and draws stars, chains and rings as clear shapes.
- `createAutoLayout` chooses between layers and the usual picture.
- `createLaneTableLayout` and `attachLaneEditing` make tables of lanes that people can
  change.
- `createCircularLayout({ circles: 'parts' })` gives each ring of a network a circle of
  its own. See [the guide](docs/guides/layouts.md#one-circle-per-part).
- `compactness` brings the nodes of the automatic layout closer together. The
  hierarchical layout arranges the other nodes around pinned ones.
- `sharedLines` leads edges of one node along one line, `lines: 'curved'` in soft curves
  around nodes and `'octilinear'` at 45 degrees.
- `runLayout` and its relatives take `nodeIds` to arrange only a part of the graph.
  `tidyWhenIdle` cleans up a picture after many updates while nobody uses it.

**More that is new**

- **Own components:** Vue, Svelte and Angular draw nodes with your components, as React
  does. `GraphEdgeLine` and `GraphEdgeContent` do the same for edges.
- **Pictures on a server:** `@graphspotlight/engine/server` makes SVG, PNG, JPEG and WebP
  without a browser.
- **Maps:** a graph can lie on Leaflet, Mapbox, deck.gl or any other flat web map, and
  `edgeRoute` draws edges along their real route.
- **Drawing on a graph:** `attachGraphDrawing` draws lines, areas, arrows and distances
  with a mouse, a pen or a finger.
- **Video:** `recordGraph` saves a moving graph as MP4 or WebM.
- **Look:** more arrowheads for UML and data models, several styles in one label, badges
  on edges, a lens and watermarks for exports.
- **WebGL:** icons, images, badges, dashes, own node shapes and all ready-made edge
  styles are drawn on the GPU.
- **Analysis:** `connectNodes`, `findBackbone`, `suggestEdges`, `findPattern`,
  `findSimilarNodes`, `eigenvectorCentrality`, `analyzeClustering`,
  `estimateEdgeBetweenness` and `analyzeBipartite`.
- **Data:** `invalidEdges: 'skip'` draws the rest of a graph when an edge is broken.
  `connectSharedValues` turns shared values into nodes, and `bridgeHiddenNodes` connects
  nodes that are linked through hidden ones. `prepareGraph` reads a very large graph in
  short steps.
- **Editing:** `createHandleKeys` makes the handles of the editor usable with the
  keyboard. `rightAngles` keeps edges right-angled, and people can move their straight
  parts.
- **Messages:** errors about an unknown option name it and those that are allowed.

**Faster**

We measured these against alpha.8 on a computer without a graphics card:

- Changing one node of a graph with 10,000 nodes and 20,000 edges through the `graph`
  prop in React takes about 0.05 instead of 0.8 seconds, and adding five nodes about 0.2
  instead of 0.8. Pass the `data` of unchanged items as the same object. See
  [the guide](docs/guides/live-data.md) for the fastest way in each framework.
- The first picture of that graph on Canvas appears about a fifth sooner.
- The hierarchical layout takes about 30 to 50 % less time with 200 to 2,000 nodes, and
  about 6 instead of 29 seconds with 20,000.
- `createForceLayout` takes about 7 instead of 116 seconds for 100,000 nodes, and
  `createForceAtlasLayout` about 11 instead of 29.
- `shortestPath` takes about half the time.

Also:

- Large graphs on Canvas need less memory. They pan and zoom as a finished picture that
  gets sharp again at rest.
- WebGL keeps a graph with a million nodes moving.
- Many components as nodes move with much less work.
- Large graphs stop the page for a much shorter time while they load or are arranged.

**Fixed**

- The Angular types of `graphspotlight-timeline` work in apps without `skipLibCheck`.
- A graph in a flexible column, such as `1fr`, gets narrower again with the window.
- An edge under the pointer or in the selection is painted above the others.
- When the Tab key reaches a button in a card outside of the view, the camera moves to
  it.
- A small file in the graph data can no longer take gigabytes of memory on a server that
  makes pictures.
- Closing a graph in Vue no longer throws an error while a field of a control has the
  focus. In Angular, `nodeDragEnd` also arrives when the graph closes during a drag.
- The number on a closed group no longer covers the button of the group around it.

## 0.1.0-alpha.8

Published on December 28, 2026. All 25 packages carry an npm provenance
attestation.

**Default pictures change**

Saved positions stay as they are. Graphs that are arranged for the first time can look
different after the update:

- The default layout crosses fewer edges in most graphs with up to 2,000 nodes. Large
  trees gain the most.
- The hierarchical layout crosses fewer edges and draws larger graphs with shorter edges
  on less area. Graphs that cross no edges look as before.
- Arrows on wide edges are wider than the line. A rule that highlights an edge with a
  wider line also makes its arrow larger. `arrow: { size: 8 }` keeps the size.
- Names no longer appear and vanish while the camera moves. Where nodes are crowded,
  fewer names show than before.

**Changed behavior**

- Most graphs take longer in the hierarchical layout. In our measurements with 1,000
  nodes it was about 15 to 65 % longer, for example 0.42 instead of 0.25 seconds.
  Trees are much faster. `createBrowserWorkerHierarchicalLayout()` keeps the page
  responsive meanwhile.
- The button of a closed group or branch names the hidden nodes, for example
  "Databases +5". Tests that look for the exact old name need an update. When a filter
  hides some of its nodes, the button shows `+12/340`.
- In a focused graph, letters jump to a node by its name. If your app uses single letters
  as shortcuts there, call `preventDefault()` in your handler.
- With `dragSelectedNodes`, Shift and an arrow key move the whole selection.
- The page no longer scrolls when a person turns the wheel while holding a node or the
  background.
- The code for `regionSelection` loads when an app turns it on. A drag before it is there
  selects nothing and reports a rejected region with the reason `loading`.
- In large graphs, `optimizeModularity` can put some nodes in another group than before.

**New**

- **Calm changes:** when new data changes little, the automatic layout moves only the
  nodes near the change. A group opens where its closed node was.
  `createInitialLayout()` does the same with `previousPositions`.
- **Overview of very large graphs:** `createOverviewGroups` makes nested groups from your
  own names or from the edges. `showAmount: true` shows how much a group holds.
- **Search into closed groups:** `GraphSearch` and `GraphDetails` have `openGroups`.
- **Editing:** `createEditCommands` has copy, cut, paste, duplicate, delete, select all,
  undo and redo with keys that you can replace. Undo works again after a layout.
- **Tools:** `createGraphInputModes` switches between a select tool, a hand tool and your
  own. `selectBehind` selects what lies beneath, and `engine.pickAll(point)` lists it.
- **Dragging:** `snapDrag` lines nodes up with their neighbors, equal gaps or a grid.
  `panInertia` lets the graph glide on after a pan. Both are off by default.
- **Edge routes:** `createObstacleRouter()` finds a way around nodes for nearly every
  edge, also in large pictures. `ends: 'separate'` gives each edge its own place at a
  node, and `fixedBends` keeps bends that a person has set.
- **Hierarchical layout in a Worker:** `createBrowserWorkerHierarchicalLayout()`.
  `findLayoutRuleConflicts()` names nodes for which a rule could not be kept.
- **Keyboard:** Alt with the arrow keys walks along the connections of a node, and Shift
  with Space selects a range. Translate the new `connectionDescription` of `itemList`.
- **PDF pages:** `exportGraphPdf()` continues a large graph on several pages with
  `pages: { format: 'a4' }`.
- **Exports:** SVG and PDF files are sharper, show all labels of the whole graph and
  accept `scale: 'fit'`.
- **Vue, Svelte and Angular:** `Graph` takes `labels` and `visuals` like in React. Svelte
  and Angular also report long presses and the steps of a region selection.
- **Vue:** `GraphResultList` is a list of search hits, a path or other results with
  messages for screen readers. See [Result list](docs/concepts/vue.md#result-list).
- **Data that still loads:** `graph` can be `undefined` or `null`. The graph stays empty,
  or keeps the last picture when data loads again. Messages about wrong data say what to
  change.
- **Hidden nodes:** `GraphHiddenNote` has `filtered` and also counts nodes that filters
  take away.
- A guide for [moving from Sigma.js](docs/migrations/sigma.md) converts the Graphology
  graph behind a view. Its example runs before and after the move.

**Faster**

- Hovering, selecting and dragging in large Canvas graphs repaint only what changes.
- Single changes to a large graph no longer copy the whole graph.
- WebGL draws many labels on the GPU.
- Repeated paths and PageRank on the same data, and finding groups in large graphs, take
  less time.

**Fixed**

- With `activation: 'background'` for region selection, a click on the background calls
  the click handler and clears the selection.
- The first drag with a finger selects a region, also when the app turned on
  `regionSelection` just before.
- Wrapped labels break where readers of Chinese, Japanese, Thai, Lao, Khmer and Burmese
  expect it, and after the hyphen in names such as `payment-gateway`.

## 0.1.0-alpha.7

Published on December 27, 2026. All 25 packages carry an npm provenance
attestation.

**Default pictures change**

Saved positions stay as they are. Everything else can look different after the update:

- The hierarchical, tree, radial, concentric, circular, grid, constrained DAG and
  circle pack layouts know the size of your nodes without `measureNodes`, so cards no
  longer overlap. In the hierarchical, tree, radial, concentric and constrained DAG
  layouts, `rankSpacing`, `nodeSpacing`, `levelGap`, `nodeGap` and `ringGap` are now the
  free space between nodes. If your values include the node size, subtract it, or the
  graph becomes larger and your nodes look smaller.
- The hierarchical layout keeps siblings in the order of your data, crosses fewer
  edges, makes room for edge labels and node names, and arranges unconnected parts in
  rows. `packComponents: false` puts them side by side as before.
- The radial layout keeps the branches of a tree together, so its edges no longer cross.
  `placement: 'even'` spreads the nodes evenly as before. Graphs with cycles do not
  change.
- Bends of routed edges are rounded. The edge style `cornerRadius: 0` keeps them sharp.
- Above 150 edges, edges without a style of their own become translucent and their
  arrows smaller. The theme option `denseEdge: false` turns that off.
- After a layout, the view frames whole nodes and their names. It stops at zoom 1.25,
  or at zoom 2 when you pass fit options. `maxZoom` sets another limit.
- The ELK adapter draws its own routes by default instead of straight edges.
- `<Graph>` in React and Vue fills a parent that has a height. Before, it was 1 px
  tall without a style or class of its own.
- Group boxes are rounded, names appear on hover only where there is room, and edge
  labels stay clear of nodes.

**Changed behavior**

- The built-in tooltip stays open while the pointer is on it, so people can read it
  with a screen magnifier or select its text. It closes 300 ms after the pointer leaves
  the item. A test that expects it to be gone at once has to wait.
- The built-in tooltip of a node appears beside the node instead of over its name.
  With `tooltip` alone, a node whose whole name is visible no longer gets one, because
  it only repeated the name. A function as `tooltip` works as before.
- With `animate: true` in `layoutOptions`, a new layout starts from the places on the
  screen. Without it, React and Vue still start from the positions in your data.
- New nodes prefer a free place whose edges cross no other node, so they can land
  elsewhere than before.
- The node of a closed group moves along when all nodes inside move by the same
  distance. Before, it stayed at its old place.
- A `direction` inside a Mermaid subgraph is read. It no longer appears in `issues`.
- A Mermaid link to a subgraph ends at its box. Before, the import added a node with
  the name of the subgraph for it.
- Setting `layout` back to `undefined` arranges the graph again if your data has no
  positions. Before, open groups could stay on top of each other.

**New**

- **React components as nodes:** `renderNode` draws nodes with your own components.
  The graph measures them, keeps them apart and lets people drag them. Buttons,
  links and fields inside keep working. It needs the default Canvas renderer, and an
  exported image leaves the components out.
- **Groups in React:** `collapseOnClick` opens and closes a group with a click on its
  box. `rearrangeOnCollapse={false}` leaves the other nodes in place.
- **Direction per group:** `groupDirections` of the hierarchical layout runs a group
  from left to right inside a picture from top to bottom, for example. `parseMermaid`
  returns the directions of subgraphs in the same form.
- **Drag a group by its box:** `dragGroups` in the option `interactive` moves a group with
  everything in it, in all four frameworks and with `attachGraphInput`. Closed groups
  move by their node. Undo takes one step.
- **Edges to groups:** an edge that names a group in the attribute `graphora:edgeGroups`
  ends at the box of the open group. The hierarchical and the ELK layout route it, and
  the Mermaid and Graphviz imports write it. The edge still connects two nodes, so
  saved graphs stay valid.
- **Go to a hidden node in React:** `centerOnNode(id, { reveal: true })` opens closed
  groups and branches first.
- **Moving between layouts:** `animate: true` in `layoutOptions` moves nodes, bent
  edges and the camera together from the current picture to the new layout, in every
  framework. A tree that changes its direction does not shrink to a line on the way,
  and new nodes grow out of their group or a neighbor. A second change continues from
  the current picture. With reduced motion, or more than 20,000 nodes and edges in
  view, the new layout appears at once.
- **Hints in the console:** one message when the graph has no height, and one when a
  node or edge has a field without effect, such as `color`.
- **Companion packages in React:** the ref has `getRenderer()` and `getElement()`, for
  example for `@graphspotlight/editing`.
- **For coding assistants:** the `GUIDE.md` in each package covers its own framework
  and is shorter. It has new recipes for React cards, an editor with undo and moving
  between layouts.
- **Nodes:** the styles `icon`, `iconColor`, `image`, `imageFit` and `badges`, and
  labels inside a node with `placement: 'inside'`. They work in Canvas, WebGL, PNG and
  SVG.
- **Nodes as large as their text:** the node style `fitLabel` measures the label and
  sizes the node for it, with padding, a largest width and several lines. Layouts,
  edges, clicks and exports use that size.
- **Edges to rows of a card:** with `GraphRow` inside `renderNode`, an edge ends at one
  row, for example a column of a table. Selecting a row highlights everything that leads
  to it and that it leads to. In React.
- **Names around a circle:** the label style `placement: 'outside'` turns the names of
  circles, rings and dendrograms away from the middle, in Canvas, WebGL, PNG, SVG and
  PDF. A layout of your own can set `outward` for each node.
- **Legend:** `GraphLegend` explains colors, sizes and lines in all four frameworks.
  A click on an entry hides its nodes. `attachGraphLegend` works without a framework.
- **PDF in the browser:** `exportGraphPdf()` from `@graphspotlight/renderer/pdf` saves the
  graph as a vector PDF with searchable text, without a server. Apps that do not import
  it do not grow. Text outside Western European alphabets needs a font file, otherwise
  it becomes a picture. HTML on top of the graph, such as `renderNode`, is left out.
- **Neighborhood of a node:** `GraphNeighborhood` shows only what is within a few
  steps of a node, in one direction or both, and hides or fades the rest. At the end,
  positions and camera are as before. In Angular it is `graphspotlight-neighborhood`,
  and `attachGraphNeighborhood` works without a framework.
- **Range of numbers or dates:** a facet of `GraphFilter` with `range: true` shows bars
  and two handles. `others: 'fade'` keeps filtered items pale, and `hideUnconnected`
  also takes nodes that lost all of their edges. Color scales in `GraphLegend` get the
  same handles.
- **Hide and keep:** `engine.hideItems`, `showOnlyItems`, `showAllItems` and `undoHide`
  hide nodes and edges by ID. `getHideMenuItems` has the entries for the context menu,
  and `GraphHiddenNote` shows how many are hidden. Saved views keep it.
- **Color by and size by:** `GraphStylePicker` lets people choose the field that colors
  and sizes show, or the number of connections, each with its legend. All three work in
  all four frameworks and without one.
- **Popover at a node:** `GraphPopover` keeps your own content at the selected node or
  edge, or at one that you choose. It follows the camera, stays inside the graph and
  takes another side when there is no room. In all four frameworks, and as
  `attachGraphPopover` without one. `engine.getItemPlace()` tells where a node and its
  name are on screen, for elements of your own.
- **Loading sign:** `GraphLoading` shows that the first layout of a large graph is
  still running.
- **Pinned nodes:** a pinned node stays in place in every layout and when data
  changes. `pinOnDrag` pins what people drag, `pinnedNodeIds` keeps the pins in your
  state, and the engine has `pinNodes` and `unpinNodes`. A small marker shows them, and
  the theme field `pin` changes it or turns it off. Saved views keep the pins.
- **Room for new nodes:** with `makeRoom`, nearby nodes move aside when a new node
  finds no place next to its neighbor without crossing others.
- **Edges after a drag:** with `rerouteOnDrag`, edges with routes lead around the nodes
  again when someone has moved one. Lines that the node now covers make way, and undo
  brings the old ones back. In all four frameworks and as `setRerouteOnDrag`.
- **Time range:** with `selectSpan`, the timeline has two handles to choose a period,
  move it and play it. `compareSelection` turns the other bars gray. In all four
  frameworks and without one.
- **Paths in time order:** `findPaths` in `@graphspotlight/analytics` lists the ways
  between two nodes, fewest steps first. `canContinue` decides which edge may follow
  another, for example only a later payment.
- **Neo4j:** the new optional package `@graphspotlight/adapter-neo4j` turns query
  results into a graph.
- **Stable hierarchies:** `keepOrder: true` in the hierarchical layout keeps the order
  that people know when data changes. The picture can have more crossings than a new one.
- **Rules for hierarchies:** `firstLayer`, `lastLayer`, `sameLayer` and `nodeOrder` say
  where nodes go. `mainPath` keeps the main way on one straight line. `maxLayersPerRow`
  folds a long chain into rows, and `maxLeavesPerLayer` turns many leaves into a block.
- **Layouts:** `edgeRouting: 'orthogonal'` for the hierarchical layout. The ELK adapter
  accepts `ports`, open groups and ELK's own options. `createObstacleRouter()` works
  directly as `layout`.
- `exportSvg` in all four frameworks, `runLayout()` without a `layout`, and CSV export
  of the fields in `data`.
- **Move nodes without dragging:** `showMove` in `GraphControls` adds a button. Press
  it, then click the new place of the selected nodes.
- **Groups for screen readers:** the item list names the group of a node. Translate it
  with `groupDescription` in `itemList`.
- **Reading order for screen readers:** `order: 'rows'` or `'columns'` in
  `itemList` reads the nodes in the order of the picture. The default stays the order of
  the data.
- **Graphs inside a long page:** with `sharedScroll`, the wheel and one finger scroll the
  page, and Ctrl or Command with the wheel or two fingers zoom the graph. A short hint
  explains it. `wheelAction: 'auto'` moves the graph for a trackpad and zooms for a mouse
  wheel. Browsers do not name the device, so this is a guess.
- **Your own layouts** can ask for node sizes, label sizes and the last picture with the
  capabilities `measuresNodes`, `labelRoom` and `previousPositions`.

**Fixed**

- Graphs with more than 2,000 nodes no longer stay empty when they have a second part
  of about 600 to 1,500 nodes.
- A badge or other drawing that reaches past its node no longer blanks the graph.
- A node or edge that the keyboard reaches no longer hides under the minimap, buttons
  or a panel. The timeline slider is higher and easier to hit.
- Labels that start with a Hebrew or Arabic letter run from right to left.
- Edges that a filter, the timeline or a closed group hid for a while get the bends
  of their layout back.
- A change of the filters no longer stops the camera on its way to a search result.
- A tap on a result of the graph search opens it in WebKit too, and the first click
  after the browser's own right-click menu is no longer lost there. Names are
  drawn again there, too, when their web font arrives late.

## 0.1.0-alpha.6

Published on December 27, 2026. All 24 packages carry an npm provenance
attestation.

**Breaking changes before the beta**

- The exports that alpha.5 marked as `@deprecated` are gone. TypeScript reports each
  of them as a missing export:

  | Removed                                                                                                                                                                                             | Use instead                                                                                         |
  | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
  | Helpers that the GraphSpotlight packages share, such as `updateGraphPresentation`                                                                                                                   | The `/internal` entry point of `engine`, `interactions` or `renderer`. It can change in any release |
  | Package metadata, such as `reactPackageName`                                                                                                                                                        | `package.json`                                                                                      |
  | `buildWebGLScene`, `createColorResolver`, `parseSerializedColor`, `NODE_INSTANCE_FLOATS`, `EDGE_VERTEX_FLOATS`, `packForceInput` and the types `WebGLSceneBuffers`, `ColorResolver` and `RgbaColor` | No replacement                                                                                      |

**Changed behavior**

- `onViewportChange` and its events in Vue, Svelte and Angular are also called when a
  layout fits the graph into the view. The source is `'layout'`. Code that takes
  every call as a move by a person now checks for `source === 'user'`. Angular
  outputs carry no source.
- `addNode`, `addEdge` and `applyBatch` refuse a label that is not a string,
  attributes that are not an object and a `directed` that is not a boolean, as
  `loadGraph` already did.
- `onError` also reports a filter that fails on new graph data. Without `onError`,
  the message goes to the console.
- A layout or simulation that you start in `onReady` replaces the first run of the
  `layout` prop. Before, the prop ended it right away.
- A fitted graph keeps its nodes out from under the minimap. New nodes stay out of
  the boxes of open groups they do not belong to.

**New**

- **Search, filter, details and menu:** `GraphSearch`, `GraphFilter`, `GraphDetails`
  and `GraphContextMenu` for React, Vue and Svelte, the same as
  `graphspotlight-…` components in Angular, and `attach…` functions without a
  framework.
- **Mermaid and Graphviz:** the new optional package
  `@graphspotlight/adapter-diagram` opens Mermaid flowcharts and Graphviz files as
  a graph.
- **Layouts:** 19 more, such as swimlanes, timeline, mind map, treemap, fishbone
  and clusters. `createRegionLayer` draws the lanes and areas behind the graph.
- **Looks:** 15 node styles and 11 edge styles, such as metric cards, pie charts,
  avatars and flowing edges, and five color themes in light and dark.
- **Labels in React:** the `labels` prop of `Graph` chooses which labels are drawn,
  for example every one with `mode: 'all'`. The Canvas renderer has `setLabels()`.
- **Next.js:** a page can render `Graph` directly from a server component. There are
  guides for Next.js, Nuxt, SvelteKit and Astro.
- **Your own layouts** can recognize closed groups with `context.closedGroups`.
- `history.begin(label, { nodeIds, edgeIds })` keeps data updates that arrive during
  a drag out of the undo step.

**Large graphs**

- Above 100,000 painted shapes, the WebGL renderer paints only the affected items
  over the last image during hover, selection and dragging. On a Mac with an M5
  chip and 100,000 nodes, hovering went from 53 to 117 and moving a node from 26 to
  118 frames per second.

**Fixed**

- Coming back to a page that Next.js kept in the background no longer fails with
  "GraphEngine has been destroyed". `0.1.0-alpha.5` and older have this problem.
- A new theme also changes nodes and edges that are already drawn. In
  `0.1.0-alpha.5` and older, it did so only when it switched between light and dark.
- A filter that fails no longer makes React remove the page or the next animation
  frame throw.
- The WebGL renderer no longer leaves old nodes or edges on screen next to a hidden
  one.
- Undo and redo restore an ID that changed between a number and the same text.
- A layout also finishes when the graph element is smaller than the padding of the
  fit. The camera follows as soon as there is room.
- Fitting whole nodes and labels no longer cuts off loops, or edges that a layout
  leads around the outer nodes.
- SVG export places plain labels at the same height as Canvas.

## 0.1.0-alpha.5

Published on December 25, 2026. All 23 packages carry an npm provenance
attestation.

**Breaking changes before the beta**

- **Errors in React and Vue:** without `onError` or an `error` listener, failures go
  to the console and the last valid graph stays. Before, React removed the whole
  page. To keep the old behavior in React, throw while rendering:

  ```tsx
  const [error, setError] = useState<unknown>()
  if (error) throw error
  return <Graph graph={graph} onError={setError} />
  ```

- **End of a drag:** `onNodeDragEnd`, `onDragEnd` and their events in Vue, Svelte
  and Angular follow every drag start once. They now also report a drag of one
  node that Escape, a second finger or a lost pointer stopped. Code that saves
  positions can stay as it is. Code that must only run after a completed drag
  checks the reason:

  ```ts
  function onNodeDragEnd({ nodeId, position, cancelReason }) {
    save(nodeId, position)
    if (cancelReason === undefined) announce('Moved')
  }
  ```

  New graph data and unmounting still end a drag without this callback.

- **Readonly data (TypeScript):** the `graph` prop and all functions that load a
  graph take `RawGraphInput`, so `as const` data fits. Only code that changes
  `GraphProps['graph']` in place needs a new type: declare that data as `RawGraph`.
- **Own Canvas renderers (TypeScript):** the types of `CanvasGraphRenderer` and
  `SlimCanvasGraphRenderer` no longer list protected members. Overriding public
  methods such as `render` still works.

**Deprecated, will be removed in a later alpha**

- Helpers that only the GraphSpotlight packages share have moved. The old imports
  still work in this release:

  ```ts
  // Before
  import { updateGraphPresentation } from '@graphspotlight/engine'
  // After
  import { updateGraphPresentation } from '@graphspotlight/engine/internal'
  ```

  `@graphspotlight/interactions` and `@graphspotlight/renderer` have the same
  subpath. These entry points can change in any release, so apps should avoid
  them.

- Exports with package metadata, such as `reactPackageName`. Read `package.json`
  instead.
- `buildWebGLScene`, `createColorResolver`, `parseSerializedColor`,
  `NODE_INSTANCE_FLOATS`, `EDGE_VERTEX_FLOATS` and `packForceInput`. They have no
  replacement.

**Changed behavior**

- Graphs with more than 2,000 nodes and no positions get a new first layout. They
  look different than before. Trees and clusters stay recognizable.
- Automatic pictures with open groups look different, because group boxes and
  cards no longer overlap.
- Long edges in the hierarchical layout bend around nodes. Pass
  `output: { edgeRoutes: 'ignore' }` to keep them straight.
- The obstacle router draws different routes, with fewer bends and without edges
  on top of each other.
- With measured nodes, the force, circular and grid layouts treat `cellWidth`,
  `radius`, `linkDistance` and similar options as minimums.
- New data no longer turns or mirrors an automatically arranged graph.
- `fitBounds` centers the content in the free area when the padding differs per
  side.
- `maxPlacementChecks` defaults to 20,000 instead of 10,000.

**New**

- **Timeline:** `GraphTimeline` in React, Vue and Svelte, `graphspotlight-timeline`
  in Angular and `attachGraphTimeline` show how a graph changed over time.
- **Groups and key nodes:** `optimizeModularity`, `estimateBetweenness` and
  `createAnalysisStyles`, which turns the results into colors and a legend.
- **Layouts:** `createCirclePackLayout`, `placement: 'subtree'` for the radial
  layout, `leafPlacement: 'stacked'` for trees, and room for open groups in
  `createHierarchicalLayout`.
- **Camera:** `followNewNodes` keeps live data in view, `nodeIds` frames chosen
  nodes, and viewport callbacks tell whether a person, the app or a layout moved
  the camera.
- **Neighbors:** `highlightNeighborsOn` keeps the neighbors of the selected nodes
  highlighted.
- **Svelte and Angular:** `centerOnNode`, `fitToView`, `exportImage` and
  `layoutOptions`. Both packages contain a `GUIDE.md` for coding assistants.

**Large graphs**

- Hover, selection, dragging and picking update only what changed.
- Above 100,000 painted shapes, the WebGL renderer moves the last complete image
  with the camera and paints the next one in parts. New areas and fine details
  follow a moment later. Dragging a node and hover are still not fully smooth with
  100,000 nodes.

**Fixed**

- Labels of edges between the same two nodes no longer cover each other, and
  label mode `placement` shows far more edge labels.
- With `graphUpdatePolicy="preserve"`, new nodes no longer cover cards and follow
  the direction of the picture.
- Fitting and exporting show group boxes and their names in full.
- A click on the middle of a small closed group selects it instead of opening it.
- In every framework, rejected data that arrives together with new filters no
  longer shows the previous graph without its filters.

**Known limitations**, fixed in `0.1.0-alpha.6`:

- A new theme changes nodes and edges that are already drawn only when it switches
  between light and dark. Until then, give `Graph` a new `key` together with the
  theme.
- In Next.js, coming back to a page that was kept in the background fails with
  "GraphEngine has been destroyed" if the graph contains `GraphControls`.

## 0.1.0-alpha.4

Published on December 24, 2026. All 23 packages carry an npm provenance
attestation.

This release prepares the beta: it brings a new default look and fixes about 80
bugs.

**Changed behavior**

- Graphs without your own styles look different: new colors for nodes, edges,
  labels, hover, focus and selection, and smaller arrows. The colors follow the
  background of the theme. Pass `theme` or `interactionStyles` to keep your own
  values.
- Canvas renderers fade between interaction states for 140 ms, except in graphs
  with more than 2,000 items and with reduced motion. Set `interactionFadeMs` to
  change it.
- A stopped layout rejects with an error named `AbortError` and a `reason`, for
  example `superseded`. `isLayoutAbortError` recognizes it. The message texts stay.
- An added bend needs a drag. A plain click on the middle of a selected edge no
  longer changes it.
- With `touchOwnership: 'page'`, a tap selects. Scrolling stays with the page.
- In Vue, Control-click on a Mac opens the context menu and no longer selects.
- GraphML, GEXF and CSV files that were rejected can now import. The import report
  lists what was skipped or generated.

**New**

- **Look:** `haloWidth` on nodes and edges, `edgeLabel` in the theme, and
  `renderColorScheme(theme)`.
- **Svelte and Angular:** `selection`, `theme`, `highlight`, `viewport`,
  `graphUpdatePolicy`, `rendererFactory`, `layout`, and events for clicks, hover,
  drags and context menus.
- **Vue:** a `context-menu` event with its target, and `groupId` when a closed
  group is clicked.
- **Files from other tools:** GraphML and GEXF import accept edges without IDs,
  IDs with spaces and foreign extensions, as NetworkX, igraph, yEd and Gephi write
  them. yEd groups and dynamic GEXF are still rejected.
- **WebGL:** `invalidateLabels()` measures the labels again after a font loads.
- **Own layouts:** results may omit `key` and `bounds`.
- **Unusable colors:** the console names a color that the browser cannot draw.
- **CommonJS:** `require()` works in Node.js versions that can load ES modules,
  except for the Angular and Svelte packages.

**Fixed**

- The three known limitations of alpha.3: a second `GraphMinimap`, a typed `view`
  for `GraphControls`, and group options in Vue.
- Graphs that start in a hidden tab, dialog or host without a height are arranged
  and brought into view once they have a size.
- Invalid data in the first `graph` can be repaired with valid data in every
  framework. In React this needs `onError`.
- The graph no longer goes blank while its container is resized.
- Clicks and drags hit the right item when the page scales the graph with CSS.
- MapLibre: the graph stays visible while tiles load, with styles that declare no
  projection and in containers with a fractional size.
- SVG and PNG export: `oklch()` and similar colors, very large screens and mixed
  writing directions.

## 0.1.0-alpha.3

Published on December 24, 2026. All 23 packages carry an npm provenance
attestation.

**Breaking and changed defaults**

- A graph without positions and without a `layout` looks different: the first
  layout has fewer folds and crossings and reserves the size of cards and other
  sized nodes. Saved positions and your own layouts do not change.
- `itemList={false}` no longer leaves an empty tab stop. If your app handles keys
  while the graph has the focus, pass `tabIndex={0}` in React or `tabindex="0"`
  in Vue. In React, a graph with `onContextMenu` stays a tab stop.
- After a move with Shift and an arrow key, the item list announces the distance
  instead of coordinates. `movedLabel` translates the text.

**New**

- **Building blocks for React, Vue, Svelte and Angular:** zoom buttons, a minimap
  and panels for your own content inside the graph. In Angular they are
  `graphspotlight-controls`, `graphspotlight-minimap` and
  `graphspotlight-panel`.
- **Groups and trees:** `groups` draws named, nested boxes that close into one
  node. `collapsible` opens and closes the branches of a tree and keeps the
  pressed node in place. Both need the Canvas renderer.
- **Node shapes:** `ellipse`, `pill`, `triangle`, `pentagon`, `hexagon` and
  `octagon` on Canvas, WebGL, in SVG exports and in the minimap.
- **Layout:** `createInitialLayout()` offers the new first layout for your own
  calls.
- **Svelte and Angular:** the components accept `fitToViewOnLayout`.

**Fixed**

- The keyboard focus stays visible on selected nodes and edges.
- The first layout of a large graph no longer blocks the page.

**Known limitations**, fixed in `0.1.0-alpha.4`:

- A second `GraphMinimap` in the same React graph removes the whole graph.
- In React, `GraphControls` rejects a typed `view` in TypeScript.
- In Vue, the options for group boxes and collapse buttons do not react to changes
  after mounting.

## 0.1.0-alpha.2

Published on December 23, 2026. All 23 packages carry an npm provenance
attestation. The `alpha` tag stays on `0.1.0-alpha.1`.

**Breaking and changed defaults**

- The React and Vue components have `role="group"` instead of `role="img"`, and
  Tab focuses the hidden item list instead of the graph itself. Pass
  `itemList={false}` to keep the previous behavior.
- A graph without positions and without a `layout` is arranged once. Pass
  `layout={null}` to keep placement with your app.
- Node labels stay visible down to a zoom of 0.35 instead of 0.65. They have a
  wider halo and sit slightly lower. `labels.minZoom`, `labels.haloWidth` and
  `labels.nodeGap` restore the earlier values.
- The components show a pointer over nodes and edges and a grabbing cursor while
  panning. `cursorFeedback: false` keeps the old cursor.
- With `graphUpdatePolicy="preserve"`, added nodes are placed 72 instead of 56
  units from their neighbor.
- `startInitialLayout` returns a handle with `finished` and `cancel()`.
  `GraphProps['layout']` includes `null`.

**New**

- **Keyboard and screen readers:** every graph component contains a hidden list
  of its nodes and edges. `GraphCompanion` shows such a list with a search field
  in React.
- **Styling and filters:** the components accept `styleRules`, `viewFilters` and
  `edgeAnchors`, and report a double click on a node. React and Vue refs gain
  `centerOnNode` and `exportImage`.
- **Hover:** `tooltip` shows details for a node or edge, and `highlightNeighbors`
  emphasizes its surroundings. Both also follow keyboard focus in the item list.
- **Mouse wheel:** with `wheelAction: 'pan'` in `interactive`, the wheel pans.
  `'page'` leaves it to the page, and `'zoom'` stays the default.
- **Edges:** the shapes `curve-horizontal` and `curve-vertical` leave and enter
  nodes at their sides.
- **Smaller download:** `SlimGraph` leaves out export, edge flow, style
  transitions and crossing jumps. Rarely used layout code loads on first use.
- **Labels in layouts:** `createForceLayout({ spacing: 'labels' })` leaves room
  for labels. `frameInitialGraph` frames nodes that your app has placed.
- **Coding assistants:** the main packages contain a `GUIDE.md` with typed
  recipes.
- **Angular:** versions 21 and 22 are accepted. The automated checks use
  version 20.
- **Camera:** `maxZoom` keeps a small graph from filling the view when fitting.

**Fixed and faster**

- An inline `layout`, `theme` or `interactionStyles` object no longer rebuilds
  the graph and resets the view in React and Vue.
- Graphs that use `@graphspotlight/renderer-webgl` respond to pointer and wheel
  input.
- Panning, zooming and the first image need less work in large graphs.
- `graphUpdatePolicy="preserve"` arranges and fits the first data, and added
  nodes no longer land on top of each other.
- A graph no longer shifts slightly after mounting in a container with a
  fractional width.
- Dragging and then clicking no longer counts as a double click.

## 0.1.0-alpha.1

Published on December 23, 2026. All 23 packages carry an npm provenance
attestation.

- **Interactions:** Changing touch ownership on a mounted DOM input now has a
  supported path. Call `syncTouchAction()` after changing a live policy and
  before the next touch gesture. Detaching restores the host's inline
  `touch-action` value and priority while the binding owns them.
- **Core and Engine:** Attached engine views stay synchronized after a store
  observer throws. The mutation remains committed and the original error still
  reaches its caller. A delayed notification for an older mutation no longer
  replaces geometry installed for a newer source version.
- **Editing:** Set `touchHitRadius` on `createEdgeEditing` and
  `createDiagramTools` to widen port, reconnect, resize and bend handles for
  touch. Mouse and pen are unaffected, and the default stays at `hitRadius`.

No migration is needed from `0.1.0-alpha.0`. Install all packages in the same
version.

**Known limitation:** Graphs that use the experimental
`@graphspotlight/renderer-webgl` do not respond to pointer or wheel input in the
framework components or with `attachGraphInput()`. The default Canvas renderer is
not affected. `0.1.0-alpha.0` has the same limitation. Fixed in
`0.1.0-alpha.2`.

## Getting started and exploring dependencies

- Build the same service graph in [Vanilla](docs/getting-started/vanilla.md) or
  [React](docs/getting-started/react.md). Follow the
  [npm alpha starter guide](docs/getting-started/isolated-consumers.md#run-the-starter-in-a-new-project).
  Select a dependency, then add Payments and see the selection persist.
- Continue with the Payments exercise in [Vanilla lesson 2](docs/getting-started/vanilla-payments.md)
  or [React lesson 2](docs/getting-started/react-payments.md) to map business
  records into a graph and handle input validation.
- In the [Dependency Explorer](docs/guides/dependency-explorer.md), trace
  Orders → Payments in the commerce sample or inspect declared dependencies in
  the GraphSpotlight workspace dataset.
- Use the [comparison guides](docs/compare/index.md) to evaluate GraphSpotlight,
  Sigma.js, Ogma, and yFiles for HTML for a dependency-view workflow.

## Current workspace

- Framework-independent source store/engine, atomic batches/collections,
  reconciliation and explicitly requested neighbor loading.
- Source-preserving filters/groups/collapse, virtual relationships and independent
  business-key edge summaries with original provenance.
- Canvas drawing/picking, shared routes/markers, measured bodies, custom visuals,
  bounded label placement, optional HTML/layers and minimap.
- Manual CPU/Worker layouts, fixed/incremental and constrained geometry workflows,
  analytics, animations and opt-in persistent force simulation.
- Shared pointer policy, group drag, bounded rectangle/polygon node/endpoint-edge
  selection, keyboard/touch helpers and hard viewport navigation constraints.
- Saved views/navigation history, accessible exploration helpers and scalar
  default-off diagnostics.
- Thin React bindings, controlled selection, source selectors and scoped extensions.
- JSON/CSV/TSV, bounded GraphML/static GEXF, explicit Graphology capture/pull and
  independently editable consumer payloads.
- Browser image/SVG export and packaged Node/Chromium PNG/SVG/single-page PDF jobs.
- SVG hosts can opt in with `includeLabelPlacementBudget: true` to report
  the time or work limit and count of labels omitted by the final placement
  pass. Default exports retain their existing result keys and SVG output. The
  obstacle routing example displays the optional report next to the download.
- Pure geographic anchor diagnostics and an optional flat MapLibre 6.19.0
  presentation/controller, with explicit projection/picking, scoped lifecycle
  and unsupported states; broader geographic workflows remain separate.
- Compiled application-owned custom-layout recipes with measured bodies/pins,
  synchronous/asynchronous examples and actual installed-consumer evidence.

Examples demonstrate supported compositions rather than a general application
SDK. The [guides](docs/examples/index.md) distinguish library contracts from
application-owned UI, data/transport and provider configuration.

## Distribution and verification

MIT applies to the library-owned implementation. Third-party notices apply to
the corresponding components. The public npm alpha was checked in fresh
Vanilla, React and Vue consumers. Private preview and source builds have their
own isolated consumer checks.

Run `pnpm release:check` for the common validation/site/archive gate.
Use `pnpm artifact:check` for installed Node/CPU/SSR/declaration evidence and
`pnpm export:check` for actual browser-backed file outputs. The standalone
verification workflow and local preview are not a public deployment.

The [SDK boundaries and compatibility notes](docs/concepts/sdk-boundaries.md)
cover app ownership, durable view and package contracts, zoom-to-fit and sizing
regressions, and the limits of optional renderers. Historical native lifecycle
verification is not a new current-main resource measurement.
Decoder-memory plateau, sustained mixed workloads, physical device/screen-reader
coverage, scenario variance and broader GPU/performance acceptance remain open.
Browser automation, a small synthetic fixture or a successful export does not
close those gates.

## Compatibility preparation (unreleased)

Before the public alpha, SDK workspace builds shared `0.0.0`. The release
gate rejects a partial family version bump or an independently pinned internal
workspace dependency.

Consumers importing nodes and edges in loops can opt into an
[atomic-batch migration](docs/migrations/atomic-batches.md): a failed endpoint no
longer leaves preceding nodes committed. Successful data remain equivalent,
while notifications change from one per operation to one per batch. Existing
individual methods remain supported. An isolated installed-tarball check runs
both patterns and verifies rollback and event/version differences.

[Version policy](docs/versioning.md) records breaking-change notices, deprecation
and saved-schema expectations. Fixed-family Changesets (prerelease tag `alpha`)
now collect user-facing changes, and `pnpm release:candidate` rehearses the
next alpha from a clean worktree with an installed-consumer check
and hashed tarballs. Source manifests stay at `0.0.0`. The rehearsal does not
publish; each npm publication is a separate, explicitly approved step.
