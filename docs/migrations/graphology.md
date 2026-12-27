---
title: Render a Graphology Graph
description: Convert a Graphology graph with the adapter package, restyle it and hand it back. Lists what carries over and what your app maps itself.
---

# Move a Graphology graph into GraphSpotlight

Use this when an app already keeps its network in
[Graphology](https://graphology.github.io/), for example behind a Sigma.js view,
and you want to render, lay out or explore it with GraphSpotlight. To replace the
Sigma.js view itself, start with [Move from Sigma.js](./sigma.md). The optional
`@graphspotlight/adapter-graphology` package does the transfer. Graphology stays
your application's dependency; GraphSpotlight's core packages do not depend on it.

## Adopt, restyle and hand back

<<< ../recipes/graphology-migration.ts

`adoptGraphology` captures a detached JSON copy and builds a GraphSpotlight store.
Later edits to the Graphology graph do not reach GraphSpotlight. When the source keeps
changing, use `createGraphologyPullBridge` to adopt each new state explicitly;
see [data reconciliation](../concepts/data-reconciliation.md#explicit-graphology-adoption).

## The example graph

The recipe was checked against a representative service graph: ten services with
Sigma display keys next to domain data, two keyed calls between the same pair
of services, an undirected replication link, a retry self-loop, one service
without a position yet and graph-level metadata.

<<< ../recipes/graphology-service-graph.ts

## What carries over

| Graphology                                    | GraphSpotlight                                                        |
| --------------------------------------------- | --------------------------------------------------------------------- |
| Node key                                      | Node `id`, same string                                                |
| Edge key, source, target                      | Edge `id`, `source`, `target`, including parallel edges and loops     |
| Directed or undirected edge                   | `directed: true` or `directed: false`                                 |
| `label` attribute                             | `label` on nodes and edges                                            |
| Numeric `x` and `y`                           | Node `position`                                                       |
| Every other JSON attribute, nested values too | Node or edge `attributes`; the original object is also kept as `data` |

Handing the store back with `graphSnapshotToGraphology` and importing it into a
fresh Graphology instance returns the same node keys, edge keys, endpoints,
direction flags and attributes, in the same order.

## What your app maps itself

- **Display attributes.** GraphSpotlight does not read Sigma display keys such as
  `size`, `color` and `zIndex`, Sigma 4's `head`/`tail`, or Sigma 3's `type`,
  `hidden` and `forceLabel`. They stay available as
  attributes. Map the ones you use into style rules, as `sigmaDisplayRules`
  does for size and color, and see [styling](../guides/styling.md) for the
  available node and edge properties. Sizes are not a pixel-for-pixel match.
- **Layout.** Only current `x`/`y` values move. Settings of a Graphology layout
  such as ForceAtlas2, and any running layout supervisor, stay behind. Nodes
  without coordinates get `position: null`; choose a GraphSpotlight
  [layout](../guides/layouts.md) to place them.
- **Graph-level attributes.** GraphSpotlight snapshots have no graph-level
  attributes. `adoptGraphology` reports how many keys it excluded; keep that
  metadata in your app.
- **Graph type.** A handed-back graph is always a mixed multigraph that allows
  self-loops, whatever the source type was. Edge direction is kept per edge, so
  a `DirectedGraph` comes back with every edge still directed.
- **Non-JSON values.** Dates, class instances, functions and non-finite numbers
  are rejected during capture. Convert them to JSON first, or use the legacy
  `graphologyToRawGraph` helper with your own mapping.
- **GraphSpotlight `data` on the way back.** The export writes attributes, label and
  position, and counts records whose `data` it omitted. In this recipe `data` is
  a copy of the original attributes, so nothing is lost. If your app puts other
  values into `data`, map them back with `mapNodeAttributes` and
  `mapEdgeAttributes`.
- **Algorithms.** Graphology standard library algorithms do not run on a
  GraphSpotlight store. GraphSpotlight's own [analytics](../guides/analytics.md) cover
  traversal, paths, components, PageRank and communities.

## Checks

`tests/graphology-migration.test.ts` runs this recipe in the workspace and checks
IDs, endpoints, direction, parallel edges, the loop, domain data, the roundtrip,
the excluded graph metadata, the returned graph type, rejection of a `Date`
attribute and the style rules. `pnpm docs:consumer:check` compiles the same
recipe files against packed preview packages with Graphology 0.26.0 and runs the
roundtrip in Node.js. Rendering is checked separately; see the
[Sigma comparison](../compare/sigma.md) for a browser handoff.

Checked on November 27, 2026 with Graphology 0.26.0 and graphology-types
0.24.8.
