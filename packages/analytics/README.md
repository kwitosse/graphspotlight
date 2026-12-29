# @graphspotlight/analytics

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

Purpose:

- optional graph analysis helpers for visual exploration workflows

Depends on:

- `@graphspotlight/core`

Public entrypoint:

- `@graphspotlight/analytics`

Included helpers:

- `investigateGraph` and `projectGraphInvestigation`: exact algorithm IDs,
  source/visible scope, stale and filtered explanations

- deterministic degree metrics
- weakly connected components
- breadth-first traversal
- unweighted shortest path
- bounded neighborhood traversal with hop distances and exact parent-edge paths
- weighted shortest paths with exact edge IDs
- loopless k-shortest route alternatives (Yen) with a work budget
- `connectNodes`: the smallest set of edges that connects several chosen nodes
- `findBackbone`: the edges that show the structure of a dense graph
- `findPaths`: paths whose consecutive edges fit together, for example payments in
  time order, with edge IDs and limits for steps, results and work
- maximum flow (Edmonds–Karp) with per-edge flow, route decomposition and the
  minimum cut; unit capacity counts edge-disjoint routes
- strongly connected components, cycle diagnostics and topological ordering
- mandatory inner nodes between directed endpoints with a work limit
- bridges and articulation points in an explicit undirected projection
- seeded weighted label-propagation communities with explicit work limits
- `optimizeModularity`: connected, seeded modularity communities (Louvain) with
  a resolution option and a score for how clear the groups are
- `createOverviewGroups`: nested, closed groups that make a very large graph
  readable when it opens. `createOverviewGroupsInSlices` does the same without
  stopping the page
- `estimateBetweenness`: seeded, sampled node betweenness for large graphs
- `suggestEdges`: pairs of nodes that probably lack an edge, with the shared
  neighbors as the reason
- `createAnalysisStyles`: style rules and a legend from groups and node values
- weighted PageRank with convergence diagnostics and dangling-node handling
- bounded, normalized unweighted node betweenness and harmonic reachability
- critical paths, earliest and latest activity times, and total slack in DAGs
- bounded k-core decomposition on a simple undirected projection
- `analyzeWhatIf` and `getWhatIfStaleness`: hypothetical node/edge removal
  compared with the baseline (lost and rerouted nodes, baseline and
  alternative paths, work budget, topology-based stale check) without
  touching the source graph

Use these helpers with public `GraphSnapshot` values from `@graphspotlight/core`.
Results are plain node IDs or metrics that applications can feed into styling,
sizing, highlighting, path tracing, labels, or examples.

Examples:

- Exact dependency investigations (`examples/vanilla/investigations/`)
  and React Explorer (`examples/react/explorer/`)
  share public analysis/result contracts; see [the guide](../../docs/concepts/graph-investigations.md).

- `examples/vanilla/what-if/`: reversible what-if view over a fictional service
  platform; discard restores data, positions and selection

- `examples/vanilla/bounded-traversal/`: direction, hop/result limits, path table
  and Canvas highlights with explicit partial-result explanations

## Questions for people

```ts
import {
  createConnectorsQuestion,
  createGroupsQuestion
} from '@graphspotlight/analytics'

const questions = [createConnectorsQuestion(), createGroupsQuestion()]
// <GraphAnalysis questions={questions} /> inside <Graph />, or in code:
const answer = await questions[0]!.run(snapshot, { signal })
```

Each question has an ID, a text in plain words and a `run` that keeps the page responsive.
There are eight, from the most connections to nodes that must not fail. See
[the guide](../../docs/guides/explore.md#ask-questions-about-the-graph).

## Patterns

```ts
import { findPattern } from '@graphspotlight/analytics'

const { matches, status } = findPattern(snapshot, {
  nodes: [{ id: 'first' }, { id: 'second' }, { id: 'address' }],
  edges: [
    { source: 'first', target: 'address' },
    { source: 'second', target: 'address' }
  ]
})
```

It finds every place in the graph that looks like the small one. Nodes and edges can have
conditions. See [the guide](../../docs/guides/analytics.md#find-a-pattern).

## Groups and key nodes in color

```ts
import {
  createAnalysisStyles,
  estimateBetweenness,
  optimizeModularity
} from '@graphspotlight/analytics'

const { communities } = optimizeModularity(snapshot, {
  projection: 'undirected'
})
const { scores } = estimateBetweenness(snapshot, { direction: 'both' })
const { styleRules, legend } = createAnalysisStyles({
  groups: communities,
  sizes: scores.map(({ nodeId, betweenness }) => [nodeId, betweenness])
})
// <Graph graph={graph} styleRules={styleRules} /> or engine.setStyleRules(styleRules)
```

See [the guide](../../docs/guides/analytics.md#show-groups-and-key-nodes).

## Similar, central and tightly linked nodes

```ts
import {
  analyzeBipartite,
  analyzeClustering,
  eigenvectorCentrality,
  estimateEdgeBetweenness,
  findSimilarNodes
} from '@graphspotlight/analytics'

findSimilarNodes(snapshot, { nodeId: 'tent' }).pairs // same neighbors
eigenvectorCentrality(snapshot).scores // important neighbors
analyzeClustering(snapshot, { projection: 'undirected' }).nodes // closed circles
estimateEdgeBetweenness(snapshot).scores // edges between groups
analyzeBipartite(snapshot, { projection: 'undirected' }).bipartite // two sides
```

See [the guide](../../docs/guides/analytics.md#find-nodes-with-similar-neighbors)
for definitions and limits.

## Missing edges

```ts
import { suggestEdges } from '@graphspotlight/analytics'

const { suggestions } = suggestEdges(snapshot, { maxSuggestions: 5 })
suggestions[0]?.nodeIds // two nodes without an edge
suggestions[0]?.sharedNodeIds // the reason
```

`createSuggestedEdgeLayer` of `@graphspotlight/engine` draws them as dashed lines
that are not part of the data. See
[the guide](../../docs/guides/analytics.md#suggest-missing-edges).

## Route alternatives and bottlenecks

```ts
import { kShortestPaths, maximumFlow } from '@graphspotlight/analytics'

const alternatives = kShortestPaths(snapshot, 'web', 'archive', {
  k: 3,
  weight: (edge) => edge.data?.cost ?? 1
})
const throughput = maximumFlow(snapshot, 'web', 'archive', {
  capacity: (edge) => edge.data?.capacity ?? 0
})
throughput?.minimumCut?.edgeIds // exact bottleneck edges
```

Both return `null` for missing endpoints, validate every weight/capacity and
stop at `maxEdgeVisits`. A budget stop keeps only proven routes
(`status: 'edges'`) or a valid partial flow without a minimum cut. See the
specification.

## Paths in time order

```ts
import { findPaths } from '@graphspotlight/analytics'

const result = findPaths(snapshot, 'card', 'shop', {
  canContinue: (previous, next) => next.data!.time >= previous.data!.time,
  maxSteps: 6
})
result?.paths[0]?.edgeIds // the exact edges, also between parallel ones
```

See [the guide](../../docs/guides/analytics.md#find-paths-in-time-order).

## Shortest-path centrality

`analyzeUnweightedCentrality(snapshot, options)` computes normalized unweighted
node betweenness and harmonic reachability with explicit node, edge and work
limits. Check for `status === 'complete'` before reading `scores`. See the
[centrality comparison and budget contract](../../docs/guides/analytics.md#compare-shortest-path-centrality).

## K-cores

`analyzeKCore(snapshot, { projection: 'undirected' })` returns one core number
per node. A k-core contains all nodes with a core number of at least k. Direction
and loops are ignored, and parallel and reciprocal edges collapse to a single
neighbor relation. Input limits count all original nodes and edges. Exceeding a
limit throws before peeling and returns no partial layer data. See the
[k-core guide and example](../../docs/guides/analytics.md#find-k-cores).

## Minimum-cost connection backbone

```ts
import { minimumSpanningForest } from '@graphspotlight/analytics'

const backbone = minimumSpanningForest(snapshot, {
  projection: 'undirected',
  weight: (edge) => edge.data?.cost ?? 1
})
```

The result retains exact original edge IDs, canonical node IDs, source version,
total cost and every connected component, including isolated nodes. Direction
is explicitly ignored for this analysis; source edges retain their direction.
This is a connectivity backbone, not directed reachability or a redundancy
guarantee. Parallel edges compete independently; loops are never selected.

Pure weight callbacks run once per edge, including loops, and must return a
finite number; negative weights are allowed. Ties resolve by normalized edge
key, independently of insertion order. Results and component arrays are frozen.
Nonfinite accumulated costs fail explicitly. Defaults are 10000 nodes and
50000 edges, with hard ceilings of 100000 and 500000; lower caller budgets
reject before weight callbacks. Complexity is O(V log V + E log E).

The dependency example (`examples/vanilla/bounded-traversal/`)
shows the backbone as highlights and lists the exact source edges.

Non-goals:

- renderer, engine, interaction, React, or Graphology dependencies
- weighted shortest-path centrality or a guaranteed optimum for communities
- a general-purpose algorithm catalog beyond the bounded analyses documented here
- starting workers; the analytics guide shows how to run a function in one

## Bounded Neighborhoods

```ts
import {
  traverseNeighborhood,
  getTraversalPath
} from '@graphspotlight/analytics'

const result = traverseNeighborhood(snapshot, 'api', {
  direction: 'out',
  maxDepth: 2,
  maxNodes: 100,
  maxEdgeVisits: 10000
})
const route = getTraversalPath(result, 'database')
```

`visits` are immutable BFS records containing `nodeId`, `depth`, `parentNodeId`
and `parentEdgeId`. Root parent fields are `null`. Results preserve stored IDs,
while root/target lookup normalizes numeric/string aliases. Missing roots yield
an empty result; absent path targets return `null`. Parent-edge selection follows
snapshot edge order, including parallel edges.

Defaults are outgoing traversal, two hops, 1000 nodes including the root, and
10000 inspected adjacency entries. `in` finds predecessors; `both` combines
orientations. Undirected edges are bidirectional in every mode, as in existing
analytics, unlike core's endpoint-oriented collection selectors. Self-loops count
as one work entry and never rediscover nodes. Invalid limits/direction throw
`GraphError` with `INVALID_GRAPH`.

Always inspect `truncated` / `limitReasons` (`depth`, `nodes`, `edges`). Exact-fit
complete results are distinguished from actual depth/node omissions and work
exhaustion. Work-limited output is not certified as a complete traversal even if
it already contains every reachable node. The helper is iterative and stores a
parent forest; paths are reconstructed on demand, not eagerly for every visit.
Building adjacency still requires O(V + E) time and space over the entire supplied
snapshot. Limits apply to result size and the subsequent walk, not elapsed time.

The caller chooses source or visible topology and recomputes when that snapshot
changes. `graphVersion` is diagnostic, not an engine view freshness token.
No source mutations or automatic subscriptions occur. Read the
[analytics guide](../../docs/guides/analytics.md) for limits and integration details.
