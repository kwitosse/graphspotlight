---
title: Graph Visualization Libraries Compared
description: Compare GraphSpotlight, React Flow, Cytoscape.js, Sigma.js, yFiles for HTML and Ogma by task, rendering, layouts and license.
---

# Compare graph visualization libraries

Start with one workflow and a representative dataset. Check whether a user can
find a dependency, read its direction and keep their bearings after a data update.

## At a glance

| Library                        | Made for                                | Drawing               | Layouts                        | License    |
| ------------------------------ | --------------------------------------- | --------------------- | ------------------------------ | ---------- |
| GraphSpotlight                 | Exploring graphs that come from data    | Canvas                | Included                       | MIT, alpha |
| [React Flow](./react-flow.md)  | Editing flows with React nodes          | HTML and SVG          | Through other libraries        | MIT        |
| [Cytoscape.js](./cytoscape.md) | Graph analysis with many extensions     | Canvas                | Included, more as extensions   | MIT        |
| [Sigma.js](./sigma.md)         | Drawing Graphology networks             | WebGL                 | Through Graphology or your app | MIT        |
| [yFiles for HTML](./yfiles.md) | Diagram editors with specialist layouts | SVG, Canvas and WebGL | Included                       | Commercial |
| [Ogma](./ogma.md)              | Exploration with built-in grouping      | WebGL, Canvas and SVG | Included                       | Commercial |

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
</div>

## Before you decide

GraphSpotlight’s library code is public under the MIT license. All 25 packages
are available on npm as `0.1.0-alpha.8`.
[Install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project).
Integration still requires engineering time for data access, domain rules,
accessibility, application UI and SDK upgrades.

The same service graph is available in the
[Vanilla and React starters](../getting-started/). The
[migration guides](../migrations/) show how to move an existing graph from React
Flow, Cytoscape.js, vis-network, yFiles, GoJS or Graphology. The vendor capabilities are based on public documentation.
The [benchmarks](benchmarks.md) measure open source libraries, and say where they are
faster than GraphSpotlight.
