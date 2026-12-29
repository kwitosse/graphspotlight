---
title: GraphSpotlight vs. Cytoscape.js
description: Compare graph algorithms, extensions, styling, layouts and React integration, and see when to choose Cytoscape.js or GraphSpotlight.
---

# GraphSpotlight or Cytoscape.js

Cytoscape.js brings many graph algorithms and extensions. GraphSpotlight brings
layouts, drawing and selection for dependency views in one engine.

## What Cytoscape.js offers

Cytoscape.js fits when graph analysis and a long-lived, broad ecosystem matter as
much as the picture. It is MIT-licensed for the core and all first-party
extensions. Its model covers directed, undirected and mixed graphs,
loops, multigraphs and compound nodes. Stylesheets with selectors keep
presentation apart from data. The same API runs headlessly in Node.js, and the
collection API ships graph theory algorithms from BFS to PageRank, betweenness
centrality, Dijkstra and Kruskal.

Built-in layouts are `null`, `random`,
`preset`, `grid`, `circle`, `concentric`, `breadthfirst` and `cose`. Dagre, ELK,
Cola, fCoSE and other layouts are separate extensions, as are UI extensions such
as edge drawing and context menus. The project describes a weekly patch and
monthly feature release cadence.
[Factsheet](https://js.cytoscape.org/#introduction/factsheet) ·
[Graph model](https://js.cytoscape.org/#notation/graph-model) ·
[Headless use](https://js.cytoscape.org/#init-opts/headless) ·
[Algorithms](https://js.cytoscape.org/#collection/algorithms) ·
[Extensions](https://js.cytoscape.org/#extensions)

## What GraphSpotlight offers

GraphSpotlight fits when the product is a dependency view in a TypeScript or React
app and you want layout, rendering, picking, selection and controlled
updates coordinated by one engine. It includes [many layouts](../guides/layouts.md),
among them hierarchies, networks, org charts, swimlanes and Sankey diagrams, and
places new data without moving the rest. Search, filters, a path finder and a
details panel are [ready-made](../guides/explore.md). The
[analysis package](../guides/analytics.md) covers paths, flow, centrality,
communities, similar nodes and missing edges, and runs in Node.js, too. It has fewer
algorithms than Cytoscape.js. GraphSpotlight's
library code is MIT. The SDK is an alpha on npm, so test upgrades in your
application.

## Choose Cytoscape.js when

- Analysts need many graph algorithms, or one of its extensions for them.
- Your team relies on an existing extension, for example a specific layout or an
  edge-drawing UI, and wants a library with a long public release history.
- Styling by selector over data fits the application better than per-item
  rules.

## Choose GraphSpotlight when

- The core task is reading dependencies: find a service, follow its direction,
  inspect a link and keep orientation when new nodes arrive.
- You want built-in layouts that keep known positions stable while new data is
  inserted locally.
- You can [install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project) or build from source.

## Try the same task in both

Load ten services with directed calls. In Cytoscape.js, create a
`cytoscape({ container, elements, style, layout: { name: 'breadthfirst' } })`
instance from the elements JSON and select an edge. In GraphSpotlight, run the
[Vanilla or React starter](../getting-started/) and click **Gateway → Orders**.
Then add a node with an edge in both and check whether known nodes stay put.
Cytoscape.js elements use `data.id`, `data.source` and `data.target`, which map
onto GraphSpotlight's `id`, `source` and `target`. The
[migration guide](../migrations/cytoscape.md) has a function that converts them and
the same graph in both libraries.

## Checked versions

Checked on **November 27, 2026** against Cytoscape.js **3.35.0** (npm
`latest`, released November 10, 2026) and its documentation at
[js.cytoscape.org](https://js.cytoscape.org/). Capabilities above come from that
documentation. This page has not run Cytoscape.js and makes no performance
comparison. Measure both with your graph's shape and target devices.
