---
title: 'Graph Analysis in TypeScript: Paths and Cycles'
description: Find paths, cycles, communities, similar nodes, centrality and clustering in a graph, and connect the result to the view.
---

# Analyze dependencies

`@graphspotlight/analytics` finds neighbors, paths, cycles, components,
communities and important nodes in a core graph snapshot. It does not change
selection, styles, graph data or the camera; you decide how to show results.

[Open the bounded traversal example](../../vanilla/bounded-traversal/index.html)
to compare dependencies, dependents and partial results on a cyclic service graph.

For typed AND/OR conditions, bounded paths and validated query/view JSON recipes,
see [saved graph queries](../concepts/saved-graph-queries.md) and its shared
Vanilla/React builder.

## Choose an analysis

- **Let people ask themselves.** [GraphAnalysis](./explore.md#ask-questions-about-the-graph)
  is a ready-made menu of questions in plain words, with a legend and a list of the first ten.
- **Find a structure again.** [findPattern](#find-a-pattern) finds each place that looks
  like a small graph, for example two customers with the same address and account.
- **Check the drawing.** Use <a href="./layouts.html#add-a-no-overlap-pass" target="_self">measured overlap</a>
  for padded node bodies. A `work-limit` result leaves the remaining overlap count unknown.
  Use the <a href="../../storybook/?path=/story/edge-presentation--crossings-and-markers" target="_self">crossing story</a>
  for jumps on eligible rendered edges. Its partial report lists omissions in that view.
- **Trace an impact or explain a cycle.** Use [bounded traversal](#discover-a-neighborhood)
  for minimum-hop reachability and one original parent edge per reached node.
  Check [truncation reasons](#explain-partial-results) before treating an unseen node as unreachable.
  Use [paths in time order](#find-paths-in-time-order) when each step must fit the one before it,
  [weighted routes](#weighted-routes-and-dependency-diagnostics) for a cheapest route, or
  <a href="../concepts/graph-investigations.html#inspect-a-closed-dependency-route" target="_self">cycle evidence</a>
  for representative closed routes with original edge IDs. Visit and per-component limits can leave route evidence partial.
- **See what connects several nodes.** [connectNodes](#find-what-connects-several-nodes)
  finds the smallest set of edges between more than two nodes.
- **Find islands or mutual dependencies.** Use [weak components](#count-degrees-and-find-components)
  for connected islands regardless of direction, or [dependency diagnostics](#weighted-routes-and-dependency-diagnostics)
  for mutual reachability. Both scan the supplied snapshot, so bound its size before running them synchronously.
- **Open a very large graph.** [createOverviewGroups](./large-graphs.md#start-with-an-overview)
  makes nested groups that start closed.
- **Show groups and key nodes.** Start with [optimizeModularity and estimateBetweenness](#show-groups-and-key-nodes).
  They need no tuning for most graphs, and `createAnalysisStyles` turns the result into colors, sizes and a legend.
- **Find similar nodes.** [findSimilarNodes](#find-nodes-with-similar-neighbors)
  compares neighbors, for example products with the same buyers.
- **Find gaps in the data.** [suggestEdges](#suggest-missing-edges) names pairs that
  probably lack an edge, and a layer shows them as dashed lines.
- **See who is well connected.** [eigenvectorCentrality and analyzeClustering](#find-nodes-with-important-neighbors)
  tell whose neighbors are important, and whose neighbors know each other.
- **Find what holds groups together.** [estimateEdgeBetweenness](#find-the-edges-that-link-groups)
  ranks the edges between groups.
- **Read a graph with too many edges.** [findBackbone](#thin-out-a-dense-graph) picks the
  edges that show its structure.
- **Check for two sides.** [analyzeBipartite](#check-whether-a-graph-has-two-sides) separates
  customers from products, or shows why that is not possible.
- **Compare communities or find dense cores.** Use the <a href="./community-comparison.html" target="_self">community comparison</a>
  for broad weighted groups or weak components formed by links at or above a weight cutoff.
  When propagation reaches a limit, use the last completed partition or the initial partition if no sweep fit.
  Use [k-core](#find-k-cores) to peel nodes with too few remaining neighbors.
  It rejects excess input before computing core numbers.
- **Rank brokers or nearby services.** Use [shortest-path centrality](#compare-shortest-path-centrality)
  for betweenness or harmonic reachability. A run that exceeds its work budget returns an incomplete status with no scores.

For topology analysis, [choose the source or visible scope](#direction-and-graph-scope)
before computing results. Recompute when that topology changes.

## Show groups and key nodes

<a href="../../storybook/?path=/story/key-people--find-key-people" target="_self">Open the karate club example</a>,
or paste your own data into the <a href="../../playground/index.html" target="_self">playground</a> and choose
**Groups found in the graph** and **Shortest routes through it** under **Look**.

```tsx
import {
  createAnalysisStyles,
  estimateBetweenness,
  optimizeModularity
} from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'

const snapshot = createGraphStore(graph).snapshot()
const { communities } = optimizeModularity(snapshot, {
  projection: 'undirected'
})
const { scores } = estimateBetweenness(snapshot, { direction: 'both' })
const { styleRules, legend } = createAnalysisStyles({
  groups: communities,
  sizes: scores.map(({ nodeId, betweenness }) => [nodeId, betweenness])
})

export const App = () => (
  <Graph graph={graph} styleRules={styleRules} style={{ height: 480 }} />
)
```

Run the analysis outside the component or in `useMemo`. The same `styleRules`
work in Vue, Svelte, Angular and `engine.setStyleRules`.

**Groups.** `optimizeModularity` looks for groups with many edges inside and few
between them (Louvain method). It searches more than once and combines what the
searches agree on. Every group is connected, and the largest comes first. `modularity` tells how clear the grouping is: near 0 means no better than
chance, and values above about 0.3 usually mean visible groups. Raise
`resolution` above 1 for more, smaller groups. Pass `weight` when some edges
count more. Direction is ignored.

Prefer it to `detectCommunities` when groups are linked by more than a few edges.
Label propagation then tends to merge everything into one group. On the karate
club network, `optimizeModularity` reaches the best known score of 0.4198 with
four groups for each of the 40 seeds tried. Label propagation found one to four
groups, depending on the seed. The method is still a heuristic. Other groupings
can score equally well, and in large graphs it can merge very small groups.

**Key nodes.** `estimateBetweenness` finds nodes that many shortest routes pass
through. It searches from 256 random nodes instead of all, so it also works above
the 1,024 nodes that `analyzeUnweightedCentrality` accepts. With `samples` at or
above the number of nodes, the result is exact and `exact` is true. Use the
estimate for the top of the list only. In an evenly meshed graph without clear
hubs, even the top needs more samples.

**Styles.** `createAnalysisStyles` gives the eight largest groups a color. Single
nodes and all other groups are gray. The area of a node grows with its value.
`edgeWidths` does the same for the width of edges. Pass `colorScheme: 'dark'` for a dark background, or your own `colors`. `legend`
lists each color with its nodes, for example for
[`GraphLegend`](../concepts/style-scales.md#show-a-legend). For paths and cycles, pass the IDs to
`highlight` instead:

```tsx
import { analyzeDependencies } from '@graphspotlight/analytics'

const { cyclicComponents, cyclicEdgeIds } = analyzeDependencies(snapshot)
const highlight = {
  highlightedNodeIds: cyclicComponents.flat(),
  highlightedEdgeIds: cyclicEdgeIds
}
```

Both analyses run synchronously and return the same result for the same `seed`
and node order. `maxEdgeVisits` limits the work, and `status` is `edges` when that
limit ended the run. Recompute after nodes or edges change.

## Find nodes with similar neighbors

<a href="../../storybook/?path=/story/similar-products--find-similar-products" target="_self">Pick a product and see which ones have the same buyers</a>.

```ts
import { findSimilarNodes } from '@graphspotlight/analytics'

const { pairs } = findSimilarNodes(snapshot, { nodeId: 'tent' })
for (const { nodeIds, similarity, shared } of pairs)
  console.log(nodeIds[1], similarity, shared)
```

The similarity of two nodes is the number of neighbors they share, divided by the
number of all neighbors of both (Jaccard index). It is 1 when all neighbors are
the same. Pairs without a shared neighbor are left out, and the most similar pair
comes first. Without `nodeId`, all pairs of the graph compete.

- `direction` picks the neighbors: `out` compares targets, `in` compares sources,
  and the default `both` compares all.
- An edge between the two nodes lowers their similarity, because each is a neighbor
  that the other does not share.
- `maxPairs` is 100 by default. `minSimilarity` leaves out weak pairs.
- A node with a few shared neighbors can reach 1 by chance. Check `shared` before
  you recommend something.

The work grows with the square of the number of neighbors, so comparing all pairs
in a graph with very large hubs takes long. When `status` is `edges`, the budget
ended the search and better pairs may be missing. With `nodeId`, it stays fast.

## Find a pattern

`findPattern` finds every place in a graph that looks like a small one. This one is two
customers who share an address and a bank account:

```ts
import { findPattern, type GraphPattern } from '@graphspotlight/analytics'

interface Party {
  type: 'customer' | 'address' | 'account'
}
const is = (type: Party['type']) => (node: { data?: Party }) =>
  node.data?.type === type
const customer = is('customer')

const sharedDetails: GraphPattern<Party> = {
  nodes: [
    { id: 'first', where: customer },
    { id: 'second', where: customer },
    { id: 'address', where: is('address') },
    { id: 'account', where: is('account') }
  ],
  edges: [
    { source: 'first', target: 'address' },
    { source: 'second', target: 'address' },
    { source: 'first', target: 'account' },
    { source: 'second', target: 'account' }
  ]
}

const { matches, status } = findPattern(snapshot, sharedDetails)
for (const { nodeIds } of matches) console.log(nodeIds.join(', '))
```

`nodeIds` has the nodes in the order of the pattern, and `edgeIds` the edges.

- An edge counts only in its direction. `directed: false` takes both.
- `where` on an edge looks at the edge, for example at its amount.
- `absent: true` means that there must be no such edge, for example a customer without a
  contract. All other nodes of the pattern still need a connection.
- A place can have more edges than the pattern asks for. The same nodes count once.
- A pattern can have up to 16 nodes. Use the same function for equal conditions, as with
  `customer` above, because the search is then much faster.

`status` says whether these are all places. `complete` means yes. `matches` means that
there are more than `maxMatches`, which defaults to 1,000. `steps` means that the search
gave up after `maxSteps`, so there can be more. In a page, use `findPatternInSlices`: it gives
the same answer in short slices, and takes a `signal` to stop it.

`createTriangleSearch`, `createStarSearch`, `createRingSearch` and `createChainSearch` know
common shapes, and `createPatternSearch` gives a name to your own. To let people search
themselves, see [Find more places like this](./explore.md#find-more-places-like-this).

## Suggest missing edges

<a href="../../storybook/?path=/story/missing-borders--find-missing-edges" target="_self">Find the borders that are missing on a map</a>.

```ts
import { suggestEdges } from '@graphspotlight/analytics'
import { createSuggestedEdgeLayer } from '@graphspotlight/engine'

const { suggestions } = suggestEdges(snapshot)
for (const { nodeIds, sharedNodeIds } of suggestions)
  console.log(nodeIds.join(' and '), 'share', sharedNodeIds.join(', '))

renderer.addLayer(createSuggestedEdgeLayer({ suggestions }))
```

`suggestEdges` returns pairs of nodes that have no edge but share more neighbors
than nodes with as many neighbors would share by chance. The best comes first, and
`sharedNodeIds` is the reason you can show to people. A shared neighbor with few
neighbors of its own counts more than a hub that everybody knows (Adamic-Adar
index). The score only orders the suggestions of one result. It is not a
probability.

- `nodeId` asks for the gaps of one node.
- `canConnect` says which pairs make sense, for example only two people. Use it
  also to leave out pairs that someone has rejected.
- `minShared` is 2 and `maxSuggestions` is 20 by default.
- Direction and repeated edges are ignored, so a suggestion has no direction.

**A suggestion is a guess.** We removed a tenth of the friendships in the karate
club network at random, 200 times, and asked for as many suggestions. 17 of 100
removed friendships came back. Random pairs would have found fewer than 2. The method
works where neighbors tend to know each other. In a graph with
[two sides](#check-whether-a-graph-has-two-sides), such as customers and products,
two nodes that share a neighbor are always on the same side. It can then point out
two accounts with the same phone and address, but not a missing purchase.

**The dashed lines are not data.** `createSuggestedEdgeLayer` draws them as arcs with
a question mark. They are not in the graph, so layouts, clicks, filters, saved views
and data exports do not know them. Pictures of the graph show them. Pass a function
as `suggestions` when they change, and add a real edge to the graph once someone has
confirmed it. The layer is not read by screen readers, so list the suggestions as
text too. In React, add the layer in
[`rendererFactory`](../concepts/custom-layers.md).

The work grows as for [similar nodes](#find-nodes-with-similar-neighbors). When
`status` is `edges`, the budget ended the search.

## Find nodes with important neighbors

<a href="../../storybook/?path=/story/well-connected--find-well-connected" target="_self">Compare both answers in one network</a>.

```ts
import {
  analyzeClustering,
  eigenvectorCentrality
} from '@graphspotlight/analytics'

const { scores } = eigenvectorCentrality(snapshot)
const { nodes, average } = analyzeClustering(snapshot, {
  projection: 'undirected'
})
```

**Important neighbors.** The score of a node in `eigenvectorCentrality` is
proportional to the sum of the scores of its neighbors. A person with three
influential friends can come before one with ten others. Only the order and the
ratio of the scores have a meaning.

- Direction is ignored by default. With `direction: 'out'`, importance flows from
  source to target. A graph without cycles then has only zeros, so use
  [`pageRank`](#detect-communities-and-rank-important-nodes) there.
- In a graph with several parts, only the best connected part has scores above 0.
  Analyze each part on its own when you need all of them.
- `weight` lets some edges count more. Repeated edges count each.
- Long chains and even grids need many steps. When `status` is `iterations`,
  raise `maxIterations` above 1,000 or use the scores as a rough order.

**Neighbors that know each other.** `coefficient` in `analyzeClustering` is the
share of all pairs of neighbors that are connected (local clustering coefficient).
1 means a closed circle. A node near 0 with many neighbors links people who do not
know each other. A node with fewer than two neighbors has 0, so check `neighbors`
too. `average` is the mean of all nodes, and `transitivity` is the share for the
whole graph. The result is exact, and direction and repeated edges are ignored.

Color the nodes with a [color scale](../concepts/style-scales.md), or pass the
values as `sizes` to `createAnalysisStyles`.

## Find the edges that link groups

<a href="../../storybook/?path=/story/team-links--find-team-links" target="_self">Cut the strongest links until the groups fall apart</a>.

```ts
import {
  createAnalysisStyles,
  estimateEdgeBetweenness
} from '@graphspotlight/analytics'

const { scores } = estimateEdgeBetweenness(snapshot, { direction: 'both' })
const { styleRules } = createAnalysisStyles({
  edgeWidths: scores.map(({ edgeId, betweenness }) => [edgeId, betweenness])
})
```

`betweenness` is the share of all pairs of nodes whose shortest route uses the edge.
Edges between groups carry the routes of whole groups, so they come first. Edges
with the same ends share their value. Unlike
[bridges](#weighted-routes-and-dependency-diagnostics), such an edge need not be
the only connection.

It works like `estimateBetweenness`: it searches from 256 random nodes by default,
and the result is exact when `samples` reaches the number of nodes. Use the estimate
for the top of the list only.

## Thin out a dense graph

<a href="../../storybook/?path=/story/thin-out--show-backbone" target="_self">Try it with 900 lines in Storybook</a>.

With many edges per node, a graph becomes a ball of lines. `findBackbone` picks the edges
that show its structure, and a [view filter](../concepts/composable-views.md) hides the
others. The data does not change:

```tsx
import { useMemo } from 'react'
import { findBackbone } from '@graphspotlight/analytics'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'

export function Backbone({ graph }: { graph: RawGraph }) {
  const { viewFilters, hidden } = useMemo(() => {
    const result = findBackbone(createGraphStore(graph).snapshot())
    const kept = new Set(result.keptEdgeIds)
    return {
      hidden: result.hiddenEdgeIds.length,
      viewFilters: [
        {
          id: 'backbone',
          kind: 'edge-filter' as const,
          predicate: ({ id }: { id: string | number }) => kept.has(id)
        }
      ]
    }
  }, [graph])
  return (
    <>
      <Graph graph={graph} viewFilters={viewFilters} style={{ height: 400 }} />
      <p>{hidden} less important edges are hidden.</p>
    </>
  )
}
```

| Option     |      Default | What it does                                                                                          |
| ---------- | -----------: | ----------------------------------------------------------------------------------------------------- |
| `maxEdges` | two per node | Most edges to keep. More stay when they are needed to hold parts together.                            |
| `weight`   |            – | How much an edge matters, a number from 0. Without it, edges between nodes with common neighbors win. |

- Every node keeps its most important edges first. Quiet parts of the graph stay
  visible next to busy ones, and whatever is connected stays connected.
- Edges between the same two nodes stay or go together. Loops always stay.
- Always say in the picture that edges are hidden. Somebody could read a missing line as
  "not connected".
- A graph with 10,000 nodes and 50,000 edges takes about 0.1 seconds in our cloud
  computer.

## Check whether a graph has two sides

```ts
import { analyzeBipartite } from '@graphspotlight/analytics'

const result = analyzeBipartite(snapshot, { projection: 'undirected' })
if (result.bipartite) {
  const [customers, products] = result.sides
  console.log(customers, products)
} else {
  console.log('Not two sides:', result.oddCycle.edgeIds)
}
```

A graph is bipartite when its nodes fall into two sides and every edge runs between
them. In every connected part, the side where more directed edges start comes first.
Without direction, it is the side of the earliest node, so the sides of separate
parts can be swapped. Nodes without edges are on the first side.

Otherwise `oddCycle` holds a round trip with an odd number of edges. It proves that
two sides cannot work, and often points to a wrong edge. Pass its `nodeIds` and
`edgeIds` to `highlight` to show it. It is not always the shortest one. The check
takes time in proportion to the size of the graph and has no limit.

## Discover a neighborhood

```ts
import {
  traverseNeighborhood,
  getTraversalPath
} from '@graphspotlight/analytics'

const result = traverseNeighborhood(engine.store.snapshot(), 'api', {
  direction: 'out',
  maxDepth: 2,
  maxNodes: 100,
  maxEdgeVisits: 10000
})

for (const visit of result.visits) {
  console.log(visit.nodeId, visit.depth, getTraversalPath(result, visit.nodeId))
}
```

The root has depth zero. Each later visit has its minimum hop distance and one
`parentNodeId` / `parentEdgeId`. Parallel edges are distinguished by their IDs;
the first qualifying edge in snapshot order determines the parent. Cycles and
self-loops never rediscover nodes. `getTraversalPath` reconstructs a frozen
`{ nodeIds, edgeIds }` route through these parents, or returns `null` for a node
outside the result. It describes one unweighted traversal route.

Input IDs use core normalization, so numeric `1` and string `"1"` find the same
node. Output preserves stored ID representations. A missing root produces an
empty result with `rootId: null`.

## Find k-cores

<a href="../../storybook/?path=/story/k-core--compare-layers" target="_self">Open the k-core layer switcher</a>

A k-core is what remains after repeatedly removing vertices with fewer than k
remaining neighbors. The core number of a node is the largest k for which it
survives. Every star node belongs to the 1-core, even when its hub has high
degree. A cycle survives at k = 2. In a triangle with a chain attached, only
the triangle survives at k = 2. Isolated nodes have core number zero.

```ts
import { analyzeKCore } from '@graphspotlight/analytics'

const result = analyzeKCore(snapshot, { projection: 'undirected' })
const twoCore = result.nodes.filter(({ core }) => core >= 2)
```

All source directions are ignored. Self-loops contribute no neighbors.
Parallel and reciprocal edges between two distinct nodes count once, regardless
of edge data or weights. Components are analyzed independently through the same
peeling pass. The immutable result preserves snapshot order and stored IDs.
`maxCore` is zero for an empty snapshot. Filter with `core === k` for an exact
shell or `core >= k` for the nested core. An onion decomposition subdivides a
shell by peeling rounds and is outside this recipe.

The defaults accept 10,000 nodes and 50,000 input edges, with hard ceilings of
100,000 and 500,000. `maxNodes` and `maxEdges` take nonnegative safe integers,
including zero. The limits count original edges, including ignored loops and
duplicate connections. An exceeded limit throws `GraphError` before adjacency
construction. Every successful result is complete. Expected work and memory
are linear in the supplied topology. Recompute after a source or view topology
change. `sourceVersion` identifies the supplied snapshot version.

## Direction and graph scope

- `out` follows directed edges from source to target and is the default.
- `in` follows directed edges from target to source.
- `both` follows either orientation.

Undirected edges can be crossed both ways in every mode, matching the existing
analytics helpers. Core adjacency selectors and runtime collections instead
use stored source/target orientation even for undirected edges.

The supplied snapshot defines the complete analysis scope. Pass source topology
to include all supplied source nodes, or a visible subset to restrict exploration.
A missing node cannot become a bridge through the subset. Recompute when the
chosen topology changes. `graphVersion` is diagnostic information, not an engine
view-provenance token; changes to view filters may require new results without a
source version change.

## Explain partial results

Defaults are `maxDepth: 2`, `maxNodes: 1000` and `maxEdgeVisits: 10000`.
`maxNodes` includes the starting node. Depth/work limits accept nonnegative safe
integers; the node limit must be positive. Invalid options throw `GraphError`
with `INVALID_GRAPH` and the option's field name in its issues.

`truncated` and `limitReasons` explain encountered limits:

| Reason  | Meaning                                                            |
| ------- | ------------------------------------------------------------------ |
| `depth` | At least one undiscovered neighbor was beyond the hop boundary.    |
| `nodes` | Another discovered candidate would exceed the service/node budget. |
| `edges` | Adjacency work was stopped; further reachability was not verified. |

Reaching a numeric limit exactly does not necessarily mean incomplete results.
For example, a root with no outgoing edges is complete even at depth zero.
Work-limited output may already contain all reachable nodes; it is not certified
as a completed traversal. Do not label partial output as an exhaustive dependency
list. Show its limits and let users increase them or narrow the graph scope.

Each inspected adjacency entry consumes work, including loops and already-visited
parallel destinations. A self-loop has one entry at its node. Index construction
still visits the supplied nodes and edges in O(V + E) time and space before the
bounded walk, so the work budget is not a hard elapsed-time bound or a substitute
for background execution. Parent records avoid storing every full path eagerly.

## Connect results to a view

The example keeps gray context nodes, colors the root blue and reached nodes
amber, and highlights only the parent edges recorded in the result. Its table
shows distances and exact route edges. It builds one core batch of style-attribute
updates through the public engine store. Applications may instead feed IDs into
their existing selection/highlight state.

Use `breadthFirstTraversal` when you only need node IDs and `shortestPath` for
one unweighted node route. When you need its edges too, call
[`findPaths`](#find-paths-in-time-order) with `maxPaths: 1`.

## Count degrees and find components

This example uses the repository fixture
`tests/fixtures/starter-tasks/degree-components.json`. To run it from a checkout,
build the workspace with `pnpm build`, save the snippet as
`packages/analytics/degree-components-example.ts`, and run
`node packages/analytics/degree-components-example.ts` from the repository root.
Both helpers read the same snapshot and leave the graph unchanged.

```ts
import { readFileSync } from 'node:fs'
import {
  createDegreeMetrics,
  createWeaklyConnectedComponents
} from '@graphspotlight/analytics'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'

const graph = JSON.parse(
  readFileSync('tests/fixtures/starter-tasks/degree-components.json', 'utf8')
) as RawGraph
const snapshot = createGraphStore(graph).snapshot()

console.table(createDegreeMetrics(snapshot))
console.log(createWeaklyConnectedComponents(snapshot))
// [['gateway', 'api', 'worker', 'cache'], ['billing', 'ledger'], ['archive']]
```

Each directed edge adds one outgoing degree to its source and one incoming
degree to its target. An undirected edge also counts in the reverse direction.
The `api-cache` edge contributes two to `api`'s total degree of four. The directed
`worker-retry` loop adds one incoming and one outgoing degree at `worker`,
accounting for two of its three. An undirected loop adds two of each.

| Node      | `inDegree` | `outDegree` | `degree` |
| --------- | ---------- | ----------- | -------- |
| `gateway` | 0          | 1           | 1        |
| `api`     | 2          | 2           | 4        |
| `worker`  | 2          | 1           | 3        |
| `cache`   | 1          | 1           | 2        |
| `billing` | 0          | 1           | 1        |
| `ledger`  | 1          | 0           | 1        |
| `archive` | 0          | 0           | 0        |

Total degree is `inDegree + outDegree`. Weak connectivity ignores direction,
so `ledger` joins `billing` even though the only edge points toward `ledger`.
Components start at the first unvisited node in snapshot order. Members appear
in breadth-first visit order. An isolated node such as `archive` forms its own
component.

## Weighted routes and dependency diagnostics

The same example now includes cheapest-route, cycle and bridge controls. These
operate on the complete supplied snapshot independently of neighborhood limits.

```ts
import {
  weightedShortestPath,
  analyzeDependencies,
  analyzeUndirectedConnectivity
} from '@graphspotlight/analytics'

const route = weightedShortestPath(snapshot, 'api', 'archive', {
  weight: (edge) => edge.attributes.cost as number
})
// route is null if unreachable; otherwise frozen nodeIds, edgeIds, totalWeight.
const dependencies = analyzeDependencies(snapshot)
const critical = analyzeUndirectedConnectivity(snapshot, {
  projection: 'undirected'
})
```

Weights default to one. Every supplied edge weight must be finite and nonnegative,
including edges outside the reachable region; zero is valid. Overflowing candidate
routes are skipped when a representable route exists. If the target can only be
reached at an overflowing cost, `GraphError` distinguishes this from disconnection.
`out`, `in` and `both`
retain neighborhood direction semantics. Equal costs retain the first discovered
route in snapshot/queue order, not necessarily the fewest hops. Exact edge IDs
distinguish parallel links; numeric/string lookup aliases preserve stored IDs.

Dependency analysis returns strongly connected `components`, `cyclicComponents`,
their internal `cyclicEdgeIds`, and `topologicalOrder`. `blockedNodeIds` includes
cycle members **and acyclic descendants blocked by cycles**. When `acyclic` is
false, the topological order is only the removable prefix, not a valid ordering
of the whole graph. Undirected links project to reciprocal arcs, making their
endpoints strongly connected. This reports components, not every simple cycle.

Connectivity requires explicit undirected projection: direction is deliberately
ignored. `bridgeEdgeIds` identifies links whose removal disconnects that
projection; `articulationNodeIds` identifies critical nodes. Parallel links prevent
either from being a bridge, and self-loops never bridge. Outputs are recursively
frozen arrays/records and can feed existing highlight/style APIs without mutation.

Diagnostics use iterative O(V + E) walks, including a 15,000-node chain regression.
Weighted paths use a binary heap with lazy obsolete-entry removal, costing
O((V + E) log(V + E)) time and O(V + E) memory in the multigraph worst case. These
are synchronous snapshot helpers. To keep the page responsive, [run them in a
worker](#run-a-long-analysis-in-a-worker). Callback
weights must be pure; arbitrary application callback exceptions propagate.

## Speed and accuracy

The first question about a snapshot reads its whole topology. Later questions
about the same snapshot reuse it. In a graph with 100,000 nodes and 200,000
edges, the first path search takes about 60 ms and the next ones less than 1 ms
when the nodes are close. Keep one snapshot for several questions, and take a
new one after a change.

Paths, components, flows, cores, bridges, similarity, clustering and the check for two
sides are exact. PageRank stops when the
scores change by less than `tolerance` in total; with the default they differ by
less than 0.0000001 from the exact values in our tests. Eigenvector centrality stops
in the same way. These functions do not
promise the best answer, and their results say so:

| Function                  | What is approximate                                                     |
| ------------------------- | ----------------------------------------------------------------------- |
| `estimateBetweenness`     | Scores, unless `exact` is true. It is with `samples` at the node count. |
| `estimateEdgeBetweenness` | Scores, in the same way.                                                |
| `optimizeModularity`      | The grouping. `modularity` tells how clear it is.                       |
| `createOverviewGroups`    | The grouping, unless `groupBy` names all groups.                        |
| `detectCommunities`       | The grouping. Another `seed` can give another one.                      |

The tests compare paths, PageRank, betweenness, harmonic reachability, flow,
cores, bridges, spanning forests, similarity, clustering, eigenvector centrality,
edge betweenness, two sides and grouping with NetworkX 3.7 on five graphs.

### Run a long analysis in a worker

All functions block the page while they run, except
[createOverviewGroupsInSlices](./large-graphs.md#start-with-an-overview). A snapshot can be sent to a worker
when the `data` of its nodes and edges can be copied, so without functions or
DOM elements. Ending the worker cancels the analysis.

```ts
// analysis.worker.ts
import { optimizeModularity } from '@graphspotlight/analytics'
import type { GraphSnapshot } from '@graphspotlight/core'

self.onmessage = ({ data }: MessageEvent<GraphSnapshot>) => {
  self.postMessage(optimizeModularity(data, { projection: 'undirected' }))
}
```

```ts
import type { ModularityResult } from '@graphspotlight/analytics'
import type { GraphSnapshot } from '@graphspotlight/core'

function findGroups(
  snapshot: GraphSnapshot,
  signal: AbortSignal
): Promise<ModularityResult> {
  const url = new URL('./analysis.worker.ts', import.meta.url)
  const worker = new Worker(url, { type: 'module' })
  return new Promise<ModularityResult>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason))
    worker.onmessage = ({ data }) => resolve(data)
    worker.onerror = reject
    worker.postMessage(snapshot)
  }).finally(() => worker.terminate())
}
```

Compare `result.graphVersion` with `store.getVersion()` before you use the
result, because the graph may have changed in the meantime.

On a graph with 100,000 nodes and 200,000 random edges, clustering takes about
40 ms, similarity of all pairs 0.1 s and eigenvector centrality 0.8 s (Node 22, one
run on a cloud machine). Edge betweenness reaches
its default budget after 170 of 256 samples and 4.5 seconds. Run it in a worker.

## Find paths in time order

<a href="../../storybook/?path=/story/payment-trail--follow-payments" target="_self">Try it with payments in Storybook</a>.

`findPaths` finds paths where each edge fits the one before it. Here every payment
happens after the previous one, and passes on at least 90 % of the money:

```ts
import { findPaths } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'

const snapshot = createGraphStore<unknown, { time: number; amount: number }>({
  nodes: [{ id: 'card' }, { id: 'kim' }, { id: 'shop' }],
  edges: [
    { source: 'card', target: 'kim', data: { time: 1, amount: 900 } },
    { source: 'kim', target: 'shop', data: { time: 0, amount: 50 } },
    { source: 'kim', target: 'shop', data: { time: 2, amount: 880 } }
  ]
}).snapshot()

const result = findPaths(snapshot, 'card', 'shop', {
  canContinue: (previous, next) =>
    next.data!.time >= previous.data!.time &&
    next.data!.amount <= previous.data!.amount &&
    next.data!.amount >= previous.data!.amount * 0.9
})
const highlight = {
  highlightedNodeIds: result?.paths.flatMap(({ nodeIds }) => nodeIds),
  highlightedEdgeIds: result?.paths.flatMap(({ edgeIds }) => edgeIds)
}
```

Paths contain the IDs of their edges, so one of several parallel edges can be
highlighted. Paths with fewer steps come first. No path visits a node twice.

| Option          |   Default | What it does                                                        |
| --------------- | --------: | ------------------------------------------------------------------- |
| `canContinue`   |         – | Whether a path may go on from one edge to the next.                 |
| `edgeFilter`    |         – | Leaves out edges, for example payments before a certain day.        |
| `direction`     |     `out` | `out`, `in` or `both`, see [direction](#direction-and-graph-scope). |
| `maxSteps`      |         6 | Most edges in one path.                                             |
| `maxPaths`      |        10 | Most paths in the result, up to 1,000.                              |
| `maxEdgeVisits` | 1,000,000 | Most pairs of edges to look at.                                     |

- With the same node as start and end, it finds round trips, such as money that
  comes back.
- `status` is `exhausted` when these are all paths within `maxSteps`, `complete`
  when `maxPaths` was reached, and `edges` when `maxEdgeVisits` ended the search.
  The returned paths are valid in every case.
- The condition sees two edges, not the whole path. Over several steps, small
  losses can add up to more than 10 %. Check the first and the last edge of each
  path when that matters.
- With `direction: 'in'`, the path runs against the edges, so the time has to go
  down.
- It returns `null` when a node is missing.

## Find what connects several nodes

<a href="../../storybook/?path=/story/connect-villages--connect-all-villages" target="_self">Try it with villages in Storybook</a>.

`findPaths` answers how two nodes are connected. `connectNodes` does it for any number,
for example for five people in an investigation. It returns the smallest set of edges
that connects all of them:

```ts
import { connectNodes } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'

const snapshot = createGraphStore({
  nodes: [{ id: 'emma' }, { id: 'noah' }, { id: 'mia' }, { id: 'phone' }],
  edges: [
    { source: 'emma', target: 'phone' },
    { source: 'noah', target: 'phone' },
    { source: 'mia', target: 'phone' },
    { source: 'emma', target: 'noah' }
  ]
}).snapshot()

const result = connectNodes(snapshot, ['emma', 'noah', 'mia'])
const highlight = {
  highlightedNodeIds: result?.nodeIds,
  highlightedEdgeIds: result?.edgeIds
}
```

| Option       |     Default | What it does                                                                                    |
| ------------ | ----------: | ----------------------------------------------------------------------------------------------- |
| `weight`     |           1 | What an edge costs, a number from 0. The answer then has the least sum.                         |
| `direction`  |      `both` | `out` leads from the first node to all others, `in` from all others to it. `both` ignores this. |
| `edgeFilter` |           – | Leaves out edges, for example those before a certain day.                                       |
| `maxSteps`   | 100,000,000 | Work to spend on the best answer, about a second.                                               |

- `parts` lists the chosen nodes that are connected with each other. More than one part
  means that nothing connects them all.
- `isBest` is true when no smaller answer exists. With the default `maxSteps` this is so
  for up to 7 nodes in a graph with 10,000 nodes and 50,000 edges. With more nodes, the
  function takes a quick way. Without a direction, its answer is less than twice as large
  as the best one, and mostly only a little larger.
- Several answers can be equally good. The function returns one of them.
- It returns `null` when a chosen node is not in the graph.

## Find critical paths and activity slack

<a href="../../storybook/?path=/story/critical-path--reschedule-activities" target="_self">Open the critical path story</a>
to shorten one activity and compare the two critical routes.

```ts
import { analyzeCriticalPath } from '@graphspotlight/analytics'

const result = analyzeCriticalPath(snapshot, {
  duration: (node) => node.attributes.hours as number
})
if (result.status === 'complete') {
  console.log(result.totalDuration, result.criticalEdgeIds)
  console.table(result.timings)
}
```

Put durations on nodes and finish-to-start dependencies on directed edges.
All components share time zero and the project finish. Each row
contains earliest and latest start and finish times, plus total slack. To
identify critical paths, start at activities whose earliest finish equals the
project finish and follow the dependencies that set each successor's earliest
start. The result includes all forward-pass ties through its node and edge IDs,
including parallel dependencies. Rows and ID lists follow snapshot order.

In the story, two hours of intake precede four hours of implementation and
six hours of security review. One hour of publishing follows both. The
project takes nine hours. Implementation has two hours of slack and the
independent two-hour archive activity has seven. Shortening the review to
four hours makes both paths critical and brings the finish to hour seven.

An empty snapshot returns a zero-duration schedule with empty lists. A cycle
returns `status: 'cyclic'` and the IDs of activities blocked by cycles.
Invalid durations, undirected or dangling links, and overflowing time sums
throw `GraphError`. Durations can be zero and must be finite and nonnegative.

Finish times are computed as start plus duration. Each latest finish is at
most the latest start of every successor, and slack is the reported latest
start minus the earliest start. A tight finish has zero slack. A late start
can move down one representable number when rounding would exceed a
successor's start or the project finish.

With safe integer durations and path sums, the times, slack and ties are
exact. Fractions and very different magnitudes are subject to JavaScript's
binary64 rounding. A shorter path can report zero slack when its earliest and
latest starts round to the same value. Critical IDs still come from exact
comparisons of the forward-pass times. Use integer units such as minutes
within the safe integer range when decimal ties must be exact.

<a href="../../storybook/?path=/story/contract-critical-path--analyzecriticalpath-keeps-decimal-predecessors-within-the-published-latest-start-of-their-successor" target="_self">Run the decimal dependency fixture</a>
to check the reported times against a shared successor's latest start.

## Detect communities and rank important nodes

```ts
import { detectCommunities, pageRank } from '@graphspotlight/analytics'

const groups = detectCommunities(snapshot, {
  projection: 'undirected',
  seed: 42,
  maxIterations: 100
})
const ranking = pageRank(snapshot, {
  damping: 0.85,
  tolerance: 1e-8,
  maxIterations: 200
})
```

The example colors detected communities and sizes nodes by PageRank. Both are
optional snapshot analyses; they do not alter source data themselves. Groups can
feed application grouping, colors or annotations; rank scores can feed node
radius or a sorted list. Do not infer community membership from node size.

Community detection uses weighted asynchronous label propagation over an explicit
undirected projection. Direction is ignored. Loops and zero-weight edges cast no
votes; parallel links contribute separately. Every node begins with its own label,
and nodes update in seeded shuffled order. Ties retain a current winning label,
otherwise the earliest initial label wins. Isolates remain singletons. Returned
groups/members follow snapshot order; each group ID is its first stored member ID.
These IDs are not persistent across topology changes. The default seed is 0;
repeatability requires identical snapshot ordering and seed, not merely equivalent
topology. This heuristic does not guarantee modularity quality or a unique optimum.

PageRank follows directed outgoing links by default, with `in`/`both` orientations
and reciprocal undirected links. Positive weights govern transition mass; loops
are one transition and parallel links add mass. Teleportation and dangling-node
mass distribute uniformly. Scores sum to one (no scores for an empty graph).
Default damping is 0.85; it must be finite in [0,1). The default tolerance 1e-8
is an absolute L1 difference between complete successive vectors, not scaled by
node count. The default 100 iterations may be insufficient for convergence; inspect
the result and increase the limit or relax tolerance rather than claiming success.

Both results report `converged`, `status`, `iterations` and `edgeVisits`; PageRank
also reports `residual` (null before a sweep). Status is `converged`, `iterations`
or `edges`. Defaults are 100 sweeps and 1,000,000 inspected adjacency entries.
Sweeps are atomic: if the entire next sweep exceeds the remaining work budget,
return the previous complete state. Limits do not bound initial O(V + E) validation
and indexing or wall time; each sweep is O(V + E), memory is O(V + E). Zero
iterations/work are valid and can return unfinished initial output. Empty or
all-dangling inputs are exactly uniform without iteration.

All edge weights must be finite and nonnegative, even when loops are ignored;
callbacks must be pure. Per-node rescaling avoids sum overflow for very large
finite weights, although extreme ratios can underflow to zero at machine
precision. Records and arrays are frozen. Results do not subscribe to engine
updates; recompute after relevant topology or weight changes.

## Compare shortest-path centrality

[Open the centrality comparison](../../vanilla/centrality-comparison/index.html)
or [copy its analytics recipe](../../source/examples/vanilla/centrality-comparison/src/recipe.ts.html).
Degree counts local edge incidences. PageRank estimates where repeated link
following concentrates. Betweenness measures how often a node mediates shortest
routes between other nodes. Harmonic reachability measures how near the targets
reachable from a node are.

```ts
import { analyzeUnweightedCentrality } from '@graphspotlight/analytics'

const result = analyzeUnweightedCentrality(snapshot, {
  direction: 'out',
  maxNodes: 500,
  maxEdges: 5000,
  maxWork: 500000
})

if (result.status === 'complete') {
  console.table(result.scores)
} else {
  console.log('Centrality incomplete', result.reason, result.work)
}
```

The projection follows `out` by default, reverses directed edges for `in`, and
treats every edge as undirected for `both`. Undirected edges work both ways in all
modes. Every arc costs one hop. Self-loops are discarded and parallel edges
collapse to one arc per ordered endpoint pair after projection. Thus an extra
parallel link can affect degree and PageRank while the two shortest-path measures
give it the same influence as a single connection.

For a snapshot with `n` nodes, `betweenness` sums each ordered pair's fraction of
shortest paths through the node, excluding pairs with the node as an endpoint.
The divisor is `(n - 1) × (n - 2)`, also for bidirectional projections since
both orientations of each pair are counted. For `n < 3` the value is zero.
`harmonicReachability` sums `1 / distance` from the node to each other reachable
node in the chosen direction, divided by `n - 1`. For `n < 2` the value is zero.
Unreachable pairs add zero to both measures. The divisors include disconnected
nodes and isolates, so scores refer to the full supplied scope. The result
preserves snapshot order and canonical IDs, using floating-point arithmetic.

| Option     |   Default | Hard ceiling |
| ---------- | --------: | -----------: |
| `maxNodes` |     1,024 |        1,024 |
| `maxEdges` |    20,000 |       20,000 |
| `maxWork`  | 2,000,000 |   10,000,000 |

The input caps apply before indexing and count raw edges, including loops and
duplicates. Work is charged for each input node and edge indexed, each search
started, each reached node and projected arc inspected during the forward and
reverse passes, and each output row. The reverse pass excludes the source.
Each charge precedes the corresponding work. A run can complete exactly at its
limit. Invalid direction or budgets throw `GraphError` with `INVALID_GRAPH`.

The function uses O(V + E) additional storage bounded by the input caps, and
worst-case O(V × (V + E)) work subject to the work cap. Work units describe
graph operations. Elapsed time can vary. An incomplete result reports the
first exhausted budget in `reason` and exposes no scores. Run after an explicit
analysis action or when the analyzed topology changes. Reuse the result for
sorting, styling and drawing.

## Hide redundant dependency edges

`reduceTransitiveEdges` computes the transitive reduction of one explicitly
scoped directed acyclic relationship class. A direct edge `a -> c` is redundant
when `c` remains reachable through another kept path, for example
`a -> b -> c`. Every ordered pair that is reachable in the scope stays reachable
through the kept edges.

```ts
import { reduceTransitiveEdges } from '@graphspotlight/analytics'

const reduction = reduceTransitiveEdges(engine.snapshot(), {
  edgeFilter: (edge) => edge.data?.kind === 'depends-on',
  protectEdge: (edge) => edge.data?.contract === true,
  maxNodes: 5000,
  maxWork: 20_000_000
})

if (reduction.complete) {
  const hidden = new Set(reduction.removedEdgeIds.map(String))
  engine.setViewFilters([
    ...otherFilters,
    {
      id: 'transitive-reduction',
      kind: 'edge-filter',
      predicate: (edge) => !hidden.has(String(edge.id))
    }
  ])
} else {
  showFullView(reduction.explanation, reduction.blockingEdgeIds)
}

// Full view stays one toggle away:
engine.setViewFilterEnabled('transitive-reduction', false)
```

Scope is explicit. `nodeFilter` restricts the node subset; an edge belongs to the
scope only when both endpoints are in it and `edgeFilter` accepts it. Edges
outside the scope are never removed and never serve as evidence. Protected edges
always remain and may be part of evidence paths. Parallel edges are distinguished
by ID: if no longer alternative exists, the first edge in snapshot order, or every
protected one, is kept and the others are reported with reason `parallel`.

Each entry in `evidence` names the hidden edge's original ID, its endpoints and a
shortest path of kept edges (`pathNodeIds`, `pathEdgeIds`). Use it to explain a
hidden edge in a result list, including a selected edge that the filter hides.
Results are frozen and deterministic for identical snapshot order and options.

When the scope is not a DAG, `complete` is `false`, nothing is removed and
`status` explains why: `cyclic`, `self-loop`, `undirected` (mixed direction),
`nodes` (more scoped nodes than `maxNodes`, default 5,000) or `work` (the
reachability and evidence work exceeded `maxWork`, default 20,000,000).
`blockingEdgeIds` names the self-loops, undirected edges or edges inside cycles.
`explanation` is a short English message for diagnostics.

Reachability uses bitsets in reverse topological order: O(V · (V + E) / 32) time
and O(V² / 32) memory, plus one breadth-first search over kept edges per source
node with removed edges. This is a synchronous snapshot helper. `graphVersion`
records the source version; recompute when it changes. The view filter only hides
edges, so source data, IDs, positions, camera and selection stay unchanged. The
separate virtual relationship projection, which adds edges through hidden
intermediate nodes, is a different contract and is not affected.
