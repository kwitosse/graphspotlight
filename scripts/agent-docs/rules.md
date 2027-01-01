## Before you write code

- The React component is `Graph` from `@graphspotlight/react`. There is no
  `GraphSpotlight`, `GraphCanvas` or `ReactGraph` component.
- Data is `{ nodes, edges }`. A node has `id`, `label` and your record in
  `data`. A fixed place is `position: { x, y }`, not `x` and `y` on the node.
  An edge has `id`, `source` and `target`. It is drawn as an arrow, unless you set
  `directed: false`.
- A `type` on a node gives all nodes of that type one color. `color` and `size`
  on a node and `color` on an edge set the look of that item. There is no `width`,
  `fill` or `shape` field. Use `styleRules`, or the style attribute shown under
  "Draw nodes as cards". The console names such a field once.
- Every node ID is unique, and every `source` and `target` names an existing
  node. Otherwise the graph is rejected with an error that names the edge.
- The graph fills its parent. Give the parent or the graph a height, or it stays
  blank.
- Create `graph`, `styleRules`, `viewFilters` and `visuals`
  outside the component or with `useMemo`. An object literal in JSX is new on
  every render and costs time.
- Set `graphUpdatePolicy="preserve"` when data is added later and known
  nodes must not move. Without it, the layout runs again when nodes or edges
  change, and the camera keeps what a person zoomed to.
  Add `makeRoom` to let nearby nodes move aside for new ones, and for cards
  that open. Do not run the layout again for an open card.

<!-- The skill holds the rules up to here. -->

- To keep nodes in place through new layouts and data, use `pinOnDrag` or
  `pinnedNodeIds` with `onPinnedNodesChange`. Do not store and set positions
  yourself. Vue has `v-model:pinned-node-ids`, Angular `[(pinnedNodeIds)]`.
- With a hierarchical layout or `createObstacleRouter()`, set `rerouteOnDrag` so that
  edges lead around nodes again after a drag. Do not run the layout again for that.
- To hide nodes, use `viewFilters` instead of a smaller `graph`. Hidden nodes
  come back in the same place. In Vue, Svelte and Angular, read the changing
  value before you build the predicate, as shown in the starter. The predicate
  runs later, so a value that is only read inside it does not count as used.
- For cards made of your own components, use `renderNode` in React, the `node` slot in
  Vue, the `node` snippet in Svelte and
  `<ng-template graphspotlightNode let-node>` in Angular. Do not build
  layers or renderers for them. To connect edges to rows of a card, such as
  table columns, wrap each row in `GraphRow id="…"` (Angular:
  `[graphspotlightRow]`) and set `sourceRow` and
  `targetRow` in the `attributes` of the edge. Do not compute points yourself.
- In React, `GraphControls`, `GraphMinimap` and `GraphPanel` go inside `Graph`.
  Groups are the `groups` prop, and `collapsible` opens and closes a tree. Vue
  and Svelte have the same names. Angular has `graphspotlight-controls`,
  `graphspotlight-minimap` and `graphspotlight-panel`.
- For a search field, a filter, a details panel or a right-click menu, put
  `GraphSearch`, `GraphFilter facets={[{ label: 'Team', nodeValue: (node) => node.data?.team }]}`,
  `GraphDetails` or `GraphContextMenu items={(target) => [{ label, onSelect }]}`
  inside `Graph`. Do not build them yourself. Angular has
  `graphspotlight-search`, `-filter`, `-details` and `-context-menu`. An entry of the
  menu can also have `icon`, `shortcut`, `checked`, `danger`, and `items` for a
  submenu.
- For a number or a date, set `range: true` on the facet of `GraphFilter`. It shows
  bars and two handles. Do not build a slider.
- To let people hide nodes or keep only some, use
  `GraphContextMenu items={(target, engine) => getHideMenuItems(engine, target)}` and
  `GraphHiddenNote`. In code, call `engine.hideItems({ nodeIds })`, `showOnlyItems`,
  `showAllItems` or `undoHide`. Angular has `graphspotlight-hidden-note`.
- To let people choose what colors and sizes show, put
  `GraphStylePicker fields={[{ label: 'Team', nodeValue: (node) => node.data?.team }]}`
  inside `Graph`, with `fields` outside the component. It brings its legend. Angular has
  `graphspotlight-style-picker`.
- To let people group nodes by a field, put
  `GraphGroupPicker fields={[{ label: 'Team', nodeValue: (node) => node.data?.team }]}`
  inside `Graph`. For groups from a selection, add `getGroupMenuItems(engine, target)` to
  the `items` of `GraphContextMenu`. Do not compute `groups` for this yourself. Angular
  has `graphspotlight-group-picker`.
- When the same two nodes have many edges, such as payments or calls, put
  `GraphMergedEdges` inside `Graph`. It draws one line with the number, and a double click
  shows each edge. For a sum, pass `amount={(edge) => edge.data?.amount}`. Do not merge the
  edges in your data. Angular has `graphspotlight-merged-edges`.
- To let people select everything with the same value, add
  `getSelectMenuItems(engine, target)` to the `items` of `GraphContextMenu`. To let them
  save a picture as PNG, SVG or PDF, add `getDownloadMenuItems(engine, target)`.
- To let people find how two nodes are connected, put `GraphPathFinder` inside `Graph`.
  Do not write your own path search. For back and forward through opened groups, filters
  and moves of the view, put `GraphHistory` inside. Angular has
  `graphspotlight-path-finder` and `graphspotlight-history`.
- To let people choose the layout, put `GraphLayoutPicker` inside `Graph`. It brings its
  layouts, moves the nodes and goes back to the original. Do not write a select with
  `runLayout` for this. `layouts` changes the list. Angular has
  `graphspotlight-layout-picker`.
- To let people save how the graph looks under a name and open it again, put
  `GraphSavedViews defaultViews={stored} onViewsChange={store}` inside `Graph`. The views
  are plain JSON. `defaultViewId` opens one from a link. Do not store the camera or the
  filter yourself. Angular has `graphspotlight-saved-views`.
- To load the neighbors of a node when someone opens it, put
  `GraphExpand load={async ({ node, signal }) => ({ nodes, edges })}` inside `Graph`. It
  has the buttons, the double click, paging with `next`, closing and errors. Do not merge
  the answers into `graph` yourself. Angular has `graphspotlight-expand`.
- To show the data as a table, put `GraphTable view={view}` next to `Graph`, with `view`
  from `onReady`, in a parent with a height. It sorts, shares the selection and saves
  CSV. Do not connect a grid library yourself. Angular has `graphspotlight-table`.
- To show what changed between two versions of a graph, put `GraphChanges before={earlier}`
  inside `Graph`, with `earlier` as the old data or an `engine.snapshot()`, defined outside
  the component. Do not merge both versions or color the differences yourself. Angular has
  `graphspotlight-changes`.
- To let people analyze the graph, put
  `GraphAnalysis questions={[createConnectorsQuestion(), createGroupsQuestion()]}` inside
  `Graph`, with the list outside the component and the questions from
  `@graphspotlight/analytics`. It brings the legend, the first ten and a way to stop. Do not
  build a menu of metrics. Angular has `graphspotlight-analysis`.
- To let people find more places like some nodes, put
  `GraphPatternFinder find={findPatternInSlices} shapes={[createTriangleSearch()]}` inside
  `Graph`, with the list outside the component and the functions from
  `@graphspotlight/analytics`. For the result alone, use `findPattern(graph, pattern)`. Do
  not write your own search for subgraphs. Angular has `graphspotlight-pattern-finder`.
- To let people write notes on the graph, put
  `GraphNotes notes={notes} types={types} author={name}` inside `Graph`, with `notes` from
  `createGraphAnnotations()`, created once. Store `notes.capture()` in `notes.subscribe`. Do
  not make nodes for notes or build a list yourself. Angular has `graphspotlight-notes`.
- To show when events such as payments, calls or logins happened, put
  `GraphEventTimeline view={view}` next to `Graph` in the same way. One edge is one
  event, with its date in `data` or from `edgeTime`. Do not build your own chart.
  Angular has `graphspotlight-event-timeline`.
- `Graph` already describes itself to screen readers in English. To translate that text,
  pass `description={{ text: (summary) => string }}`. `GraphDescription` shows it.
- To show only what is within some steps of a node, upstream or downstream, put
  `GraphNeighborhood nodeId={nodeId} steps={2} direction="out"` inside `Graph`.
  `nodeId={null}` ends it. Do not collect the nodes for `viewFilters` yourself.
  Angular has `graphspotlight-neighborhood`.
- For a grid of dots or lines behind the graph, put `GraphGrid` inside `Graph`, with the
  same `size` as `snapDrag: { grid }`. Do not draw it with CSS: it would not follow the
  camera. Angular has `graphspotlight-grid`.
- To show your own content at a node or edge, put `GraphPopover` inside `Graph`,
  with a function `(item) => …` as child. It opens for the selected item, or for
  `nodeId` or `edgeId`. Do not position an element yourself. For a sign while a large graph
  gets its first layout, add `GraphLoading`. Angular has `graphspotlight-popover`
  and `-loading`.
- For buttons at the selected nodes or edges, put
  `GraphToolbar items={(items) => [{ label, icon, onSelect }]}` inside `Graph`. It takes
  the same entries as `GraphContextMenu`. Do not position buttons yourself. Angular has
  `graphspotlight-toolbar`.
- For a button, badge or field on the lines, put `GraphEdgeContent` inside `Graph`,
  with a function `(edge) => …` as child. `when={(edge) => edge.hovered || edge.selected}`
  shows it only on the line that people look at. Do not place elements over the graph
  yourself. Angular has `graphspotlight-edge-content` with
  `<ng-template graphspotlightEdge let-edge>`.
- To draw edges with your own component, put `GraphEdgeLine` inside `Graph`, with a
  function `(edge) => <path d={edge.path} fill="none" stroke="teal" />` as child.
  `when` limits it to some edges. HTML goes into `GraphEdgeContent` next to it. Angular
  has `graphspotlight-edge-line` with `<ng-template graphspotlightEdgeLine let-edge>`
  and `<svg:path [attr.d]="edge.path" />`.
- To show a graph over time, put `GraphTimeline` inside `Graph` with
  `nodeTime={(node) => node.data?.year}` or `edgeTime`. It returns a number, a
  `Date` or a span `{ from, to }`. Angular has `graphspotlight-timeline`. Do not
  filter `graph` by time yourself.
- Node shapes are `circle`, `ellipse`, `square`, `rounded-rect`, `pill`,
  `diamond`, `triangle`, `pentagon`, `hexagon` and `octagon`.
- To keep the boxes of `groups` apart, leave out `layout` or pass
  `createHierarchicalLayout`. Other layouts ignore groups.
- Layouts are functions from `@graphspotlight/layouts`:
  `createForceLayout()`, `createHierarchicalLayout({ direction: 'LR' })`
  (`'TB'`, `'BT'`, `'LR'` or `'RL'`), `createTreeLayout()`,
  `createRadialLayout()`, `createCircularLayout()` and `createGridLayout()`.
  Without a layout, React arranges the nodes with a force layout.
- On a circle, rings or a dendrogram, set `theme={{ label: { placement: 'outside' } }}`
  so that names stand around it. Do not place or rotate labels yourself.
- `<Graph>` has `tooltip` and `highlightNeighbors` for hovered items. `tooltip`
  alone shows nothing for a node whose name is visible. Pass a function for more. Add
  `highlightNeighborsOn="selection"` to keep it after a click. For a
  graph inside a scrolling page, set `interactive={{ wheelAction: 'page' }}`.
- Without React, `createGraphEngine` holds the graph, `CanvasGraphRenderer`
  draws it, and `attachGraphInput` adds pan, zoom, drag and selection.
  `engine.setInteractionState` replaces the whole state, so spread
  `engine.getInteractionState()` into it.
- Names that start with `GRAPHORA_` are current constants, not leftovers.
- Import only from the package name, never from `/dist/` or `/src/`.
