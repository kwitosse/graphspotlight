---
title: Graph Visualization Libraries Compared
description: Compare GraphSpotlight with React Flow, Cytoscape.js, Sigma.js, G6, vis-network, GoJS, yFiles, Ogma and more by task, drawing, layouts and license.
---

# Compare graph visualization libraries

Start with one workflow and a representative dataset. Check whether a user can
find a dependency, read its direction and keep their bearings after a data update.

## At a glance

| Library                                     | Made for                                | Drawing                | Layouts                        | License           |
| ------------------------------------------- | --------------------------------------- | ---------------------- | ------------------------------ | ----------------- |
| GraphSpotlight                              | Exploring graphs that come from data    | Canvas, WebGL optional | Included                       | MIT, alpha        |
| [React Flow](./react-flow.md)               | Editing flows with React nodes          | HTML and SVG           | Through other libraries        | MIT               |
| [Cytoscape.js](./cytoscape.md)              | Graph analysis with many extensions     | Canvas                 | Included, more as extensions   | MIT               |
| [Sigma.js](./sigma.md)                      | Drawing Graphology networks             | WebGL                  | Through Graphology or your app | MIT               |
| [G6](./g6.md)                               | Graphs from data with many plugins      | Canvas, SVG and WebGL  | Included                       | MIT               |
| [vis-network](./vis-network.md)             | Small networks that move                | Canvas                 | Physics and hierarchical       | Apache 2.0 or MIT |
| [react-force-graph](./react-force-graph.md) | Force graphs in 2D, 3D, VR and AR       | Canvas and WebGL       | Force                          | MIT               |
| [reagraph](./react-force-graph.md)          | Networks in React, also in 3D           | WebGL                  | Included                       | Apache 2.0        |
| [cosmos.gl](./cosmos-gl.md)                 | Hundreds of thousands of points         | WebGL                  | Force on the graphics card     | MIT               |
| [yFiles for HTML](./yfiles.md)              | Diagram editors with specialist layouts | SVG, Canvas and WebGL  | Included                       | Commercial        |
| [Ogma](./ogma.md)                           | Exploration with built-in grouping      | WebGL, Canvas and SVG  | Included                       | Commercial        |
| [GoJS](./gojs.md)                           | Diagram editors                         | Canvas and SVG         | Included                       | Commercial        |
| [KeyLines and ReGraph](./keylines.md)       | Investigations                          | WebGL and Canvas       | Included                       | Commercial        |

## Open-source libraries

<div class="comparison-choices comparison-index">
<div class="comparison-choice">

### [GraphSpotlight or React Flow](./react-flow.md)

React Flow fits when users draw the graph or each node is a small React form.

</div>
<div class="comparison-choice">

### [GraphSpotlight or Cytoscape.js](./cytoscape.md)

Cytoscape.js fits when you need many graph algorithms or an existing extension.

</div>
<div class="comparison-choice">

### [GraphSpotlight or Sigma.js](./sigma.md)

Sigma.js fits when your app already uses Graphology and supplies the positions.

</div>
<div class="comparison-choice">

### [GraphSpotlight or G6](./g6.md)

G6 fits when you need one of its many plugins, SVG or 3D.

</div>
<div class="comparison-choice">

### [GraphSpotlight or vis-network](./vis-network.md)

vis-network fits when a small network should move and you want little setup.

</div>
<div class="comparison-choice">

### [GraphSpotlight, react-force-graph or reagraph](./react-force-graph.md)

They fit when motion, 3D or VR matters more than reading names.

</div>
<div class="comparison-choice">

### [GraphSpotlight or cosmos.gl](./cosmos-gl.md)

cosmos.gl fits when you show hundreds of thousands of points at once.

</div>
</div>

## Commercial SDKs

<div class="comparison-choices comparison-index">
<div class="comparison-choice">

### [GraphSpotlight vs. yFiles for HTML](./yfiles.md)

Compare dependency investigation, specialist diagram editing and deployment licensing.

</div>
<div class="comparison-choice">

### [GraphSpotlight vs. Ogma.js](./ogma.md)

Compare app-owned investigation views, WebGL exploration, grouping and distribution terms.

</div>
<div class="comparison-choice">

### [GraphSpotlight or GoJS](./gojs.md)

GoJS fits when your users draw and edit diagrams.

</div>
<div class="comparison-choice">

### [GraphSpotlight or KeyLines and ReGraph](./keylines.md)

They fit when you investigate large graphs and need a vendor behind you.

</div>
</div>

## Before you decide

GraphSpotlight’s library code is public under the MIT license. All 27 packages
are available on npm as `0.1.0-alpha.10`.
[Install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project).
Integration still requires engineering time for data access, domain rules,
accessibility, application UI and SDK upgrades.

The same service graph is available in the
[Vanilla and React starters](../getting-started/). The
[migration guides](../migrations/) show how to move an existing graph from React
Flow, Cytoscape.js, Sigma.js, vis-network, react-force-graph, yFiles, GoJS or
Graphology. The vendor capabilities are based on public documentation.
The [benchmarks](benchmarks.md) measure open source libraries, and say where they are
faster than GraphSpotlight.
