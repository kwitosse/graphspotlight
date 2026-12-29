---
search: false
---

# 0007 Optional views, formats, tools and analyses

> Decision record. For current behavior, check the linked guides and public API.

**Status**: Decided on 2026-12-27, other map engines changed on 2026-12-29. The table names what exists and what is
deferred. A deferred item comes back when an app brings a real task for it.

## Alternative views

| Candidate           | Decision | Reason                                                                                                                                                                                                                                                                                            |
| ------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Treemap by value    | Built    | `createTreemapLayout` places nested rectangles as large as their values. Nodes keep their IDs, picking and export. See [diagram layouts](../concepts/diagram-layouts.md).                                                                                                                         |
| BioFabric           | Deferred | It draws nodes as lines and edges as columns. Layouts, edge routes, picking and labels all start from nodes with a position and a size, so it would be a second renderer and not a layout. An arc diagram, a hive plot or a matrix answers similar questions about dense graphs with less effort. |
| Edges between edges | Deferred | See hyperedges in [decision 0002](0002-alternative-graph-views.md).                                                                                                                                                                                                                               |

## Data formats and maps

| Candidate                           | Decision | Reason                                                                                                                                                                                                      |
| ----------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mermaid, Graphviz, Neo4j            | Built    | Each has its own optional package, next to CSV, GraphML, GEXF and Graphology.                                                                                                                               |
| Matrix Market                       | Deferred | It stores numbers without names. A few lines turn the entries into edges, and no user has asked for it.                                                                                                     |
| SPARQL and RDF                      | Deferred | The mapping from triples to nodes, labels and data differs per ontology and belongs to the app.                                                                                                             |
| Other map engines                   | Built    | Many apps already have a map and will not change it for a graph. `MapHost` is the small part the adapter needs from a map, with examples for Mapbox and deck.gl. See [other maps](../guides/other-maps.md). |
| WMS, isochrones, more vector styles | Not ours | They are sources and layers of the map. Add them to your MapLibre map, the graph is drawn above it.                                                                                                         |
| Rotating the map                    | Deferred | Labels, picking and boxes in the graph assume an upright view.                                                                                                                                              |

## Editing tools

| Candidate                        | Decision | Reason                                                                                                                                                                                                                                                                            |
| -------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge bends and label position    | Built    | `createDiagramTools` moves them in one undo step and Escape cancels. The private `examples/vanilla/orthogonal-bend` fixture shows a draft that reaches the graph only after a confirmation.                                                                                       |
| Lanes and tables                 | Built    | `attachLaneEditing` moves, resizes, renames, adds and removes the rows and columns of `createLaneTableLayout`. Built to match commercial libraries. Nested lanes and merged cells wait for an app. See [lane tables](../guides/lane-tables.md).                                   |
| Endpoints, ports and size        | Built    | `createDiagramTools`, edge editing and rectangle resize cover them.                                                                                                                                                                                                               |
| Right-angled edge editing        | Built    | `rightAngles` on the port model. Moving one part takes its neighbors along. A line that a person has changed wins over the router until the person gives it back.                                                                                                                 |
| Snapping to a circle, rotating   | Deferred | Looked at again in December 2026. A turned node needs a new outline in drawing, picking, routing, layouts and every export format, and a new rule for its text, cards and ports. No layout makes use of it. An own node drawing can already turn a symbol inside an upright node. |
| Handles that change a node shape | Deferred | Shapes are style options without free points. A slider in the app changes them today.                                                                                                                                                                                             |

All tools stay off until an app attaches them.

## Analyses

| Candidate                      | Decision | Reason                                                                                                                                         |
| ------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Clusters                       | Built    | `detectCommunities`, `optimizeModularity`, `analyzeKCore` and components, see the [analysis guide](../guides/analytics.md).                    |
| Similarity and more centrality | Built    | `findSimilarNodes`, `eigenvectorCentrality`, `analyzeClustering`, `estimateEdgeBetweenness` and `analyzeBipartite`.                            |
| k-means, hierarchical clusters | Deferred | They group by numbers in the data and not by edges. A statistics library does this, and `createAnalysisStyles` can show its result.            |
| Paths and searches             | Built    | Breadth-first, neighborhood, shortest, k shortest, weighted and paths in time order, each with limits.                                         |
| Depth-first, random walk       | Deferred | No question from users needs them. `createGraphAnalysisIndex` gives the neighbors for a loop of your own.                                      |
| Intersections of areas         | Deferred | Edge crossings and node overlaps are reported today. Cutting polygons is work for a geometry library, and no graph task has needed the result. |

New analyses need a question, a definition of the result, limits for large
graphs and a comparison with a reference implementation.
