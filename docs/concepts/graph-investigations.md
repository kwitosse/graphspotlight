---
title: Path, Cycle and Impact Analysis on a Graph
description: Run path, cycle, flow, ranking and what-if analyses, list the results and highlight the nodes and edges behind them.
---

# Graph investigations

`investigateGraph` runs path, cycle, flow and ranking analyses and returns results you can list and highlight on the graph. Use it when an analysis result should stay tied to the exact nodes and edges behind it.

The [dependency investigation walkthrough](dependency-flow.md) combines these result contracts with loading, incremental animation, rich nodes, semantic grouping,
minimap and view history in both Vanilla and React.

`investigateGraph` from analytics dispatches existing weighted paths, route
alternatives, maximum flow with minimum cut, dependency cycles, undirected critical connections, bounded communities and PageRank. It
retains exact algorithm IDs: a weighted path never infers additional parallel
edges from its returned node sequence.

```ts
import {
  investigateGraph,
  projectGraphInvestigation
} from '@graphspotlight/analytics'

const result = investigateGraph(engine.snapshot(), engine.viewSnapshot(), {
  kind: 'weighted-path',
  scope: 'source',
  source: 'web',
  target: 'archive',
  options: { weight: (edge) => edge.data?.cost ?? 1 }
})
const display = projectGraphInvestigation(
  result,
  engine.snapshot(),
  engine.viewSnapshot()
)
engine.setInteractionState({
  ...engine.getInteractionState(),
  highlightedNodeIds: display.highlightedNodeIds,
  highlightedEdgeIds: display.highlightedEdgeIds
})
```

Requests use `scope: 'source' | 'visible'`. Other kinds are `cycles`,
`critical-connections` (requires `projection: 'undirected'`), `communities`
(requires `options: { projection: 'undirected' }`, optional `containingNode`),
and `ranking` (existing PageRank options and positive integer `topK`, default10).
`k-shortest-paths` (`source`, `target`, options `k`, `direction`, `weight`,
`maxEdgeVisits`) returns loopless route alternatives in cost order; each row
names the routes it belongs to. `maximum-flow` (`source`, `target`, options
`capacity`, `projection`, `maxEdgeVisits`) returns edges carrying flow and the
minimum cut; each row names flow, capacity and direction. The default unit
capacity counts edge-disjoint routes. Parallel edges stay separate routes.
Equal ranking scores retain graph order. Communities/ranking invent no edge
results. Native `details` retain full algorithm diagnostics, including budget
and convergence status. Weight callback/configuration errors propagate; they
must be presented separately from successful empty results. No worker is implied.

Projection retains historical result rows, labels and unavailable explanations.
Source-scope filter changes yield `filtered` and highlight only exact visible
original IDs. Synthetic group aggregates are never substituted. Inspect aggregate
provenance separately if desired. A changed source version yields
`staleReason: 'source'`; visible-scope membership changes yield `'view'`. Stale
results clear projected highlights until recomputed. Projection never reruns an
algorithm or changes source data, selection, focus or camera. Position-only source
edits conservatively require recomputation. Supply snapshots from the same source
lineage: store versions are local, not global identifiers for unrelated graphs.

## Find mandatory nodes on directed routes

<a href="../../storybook/?path=/story/mandatory-intermediates--find-shared-transfer" target="_self">Open the mandatory intermediates story</a>
to compare the two branches of a transfer graph and add a bypass.
The thick outline and native result list identify a property of the
selected graph and endpoint pair.

```ts
import {
  analyzeMandatoryIntermediates,
  getMandatoryIntermediatesStaleness
} from '@graphspotlight/analytics'

const result = analyzeMandatoryIntermediates(engine.viewSnapshot(), 'S', 'T', {
  maxWork: 100_000
})

const highlightedNodeIds =
  result.status === 'complete' &&
  getMandatoryIntermediatesStaleness(result, engine.viewSnapshot()) ===
    'current'
    ? result.mandatoryNodeIds
    : []
```

Pass the source snapshot for the full directed graph or the visible snapshot
to apply the current filters. For source-scope results, intersect the exact
returned IDs with the current visible nodes before highlighting. Existing
stored ID types and snapshot order are preserved. Start and target are never
returned. Recompute after changing the endpoints, scope or analyzed graph.
The staleness check compares the snapshot version, node and edge identities,
edge endpoints and direction. An equal version alone can miss a view change.

The analysis follows immediate dominators from the target back to the start.
Cycles, loops and parallel edges are supported. `complete` may contain an
empty list if a directed route exists and no inner node is mandatory.
`unreachable`, `same-endpoint`, `missing-endpoint`, `undirected` and
`budget-exceeded` are separate statuses with no partial list. Every edge in
the supplied snapshot must be directed. Each pass charges the work budget for
the records or steps it inspects, starting with the supplied node and edge
counts. The default is 100,000 units and does not express elapsed time.

## Inspect a closed dependency route

```ts
const cycles = investigateGraph(engine.snapshot(), engine.viewSnapshot(), {
  kind: 'cycles',
  scope: 'source',
  cycleEvidence: { maxRoutesPerComponent: 3, maxEdgeVisits: 200_000 }
})

for (const route of cycles.cycleEvidence?.routes ?? []) {
  // edgeIds[i] connects nodeIds[i] to nodeIds[i + 1].
  console.log(route.componentIndex, route.nodeIds, route.edgeIds)
}
```

An empty `cycleEvidence` options object uses the defaults above. The original
component diagnostics, flat rows and exact component edge IDs remain available.
Each route points to an index in `details.cyclicComponents` and repeats its first
node at the end. A self-loop uses one edge. Directed edges follow their stored
direction, and undirected edges can be crossed either way. A route may use two
different parallel edges. Traversing one undirected edge out and back cannot
produce a route, even though the reciprocal arcs form a dependency component.

The search takes candidate edges in snapshot order within each component and
uses the first shortest return path in that order. Each additional route
supplies at least one previously unwitnessed edge. The route starts at its
smallest normalized node key. All-undirected routes choose the orientation with
the smaller first edge key. The list is representative by design.

The budget counts each uncovered candidate entered and each return-path arc
examined after linear component analysis and adjacency setup. The route cap
skips remaining candidates in that component and continues to later components.
The global visit budget stops the whole search. `componentLimitReached` and
`workLimitReached` report those conditions, and `message` announces partial
evidence. Only fully closed routes are returned, including after a budget stop.

In the [Vanilla example](../../vanilla/investigations/index.html), run
**Dependency cycles**, then use Tab to reach a button under **Cycle routes**.
Enter or Space highlights that exact route and focuses its first edge. A route
whose source is stale or whose edges are hidden stays visible for reference and
is disabled. The example computes the routes when requested and uses the current
projection to decide whether they can be activated.

## Result lists

Visible-scope analysis can explicitly return synthetic group IDs. Their rows
carry `origin: 'visible'` and a visible-only description; projected highlights
retain those exact computed IDs. They never claim to be original source edges.

```ts
import { attachGraphResultList } from '@graphspotlight/interactions'
const list = attachGraphResultList(container, {
  onActivate(target) {
    exploration.focus(target)
    exploration.select(target)
  }
})
list.update(display)
// Before removing the UI:
list.dispose()
```

The optional presenter accepts structural state without an analytics dependency.
It uses ordered lists, literal text, native buttons and status/error announcements.
Unavailable rows keep their explanations. Keyed updates retain focus; removing or
disabling a focused row moves focus to the result group. Unrelated focus is never
captured. Dispose removes owned DOM/listeners, leaving engine/application state
alone. Applications own explicit `pending`, `error` and `idle` states.

`GraphResultList` from React binds that same native presenter, and so do the ones
[from Vue](vue.md#result-list) and
[from Svelte and Angular](svelte-angular.md#search-filter-details-and-a-menu):

```tsx
<GraphResultList state={display} onActivate={(target) => inspect(target)} />
```

Computing a result does not select it. Activating a row is an explicit application
action. The [Vanilla example](../../vanilla/investigations/index.html) includes
unequal-cost parallel edges, a cycle, a bridge and a disconnected sandbox.
Its **Top 3 routes** uses edge costs; **Maximum flow and minimum cut** uses a
separate application-owned capacity per edge. The
[React Explorer](../../react/explorer/index.html) uses unit edge costs and preserves
its existing search/path/neighborhood controls. Physical screen-reader testing
remains separate from automated DOM and browser semantics checks.

## Couple the graph and table

Both examples include **Graph and table**. Search by ID, label or edge
endpoint. Sort by type, source ID or label and use **Previous rows** and
**Next rows** to browse 25 rows at a time. Use the **Focus** and **Select**
buttons with a pointer, Enter or Space. **Find graph focus** clears the table
search and opens the page containing the focused source item.

**Show search matches on graph** applies the current query to the graph view.
A matching edge keeps its endpoints in context if the other view filters also
allow them. The table explains which source items are hidden. After running an
investigation, **Analysis results only** also retains the exact IDs of removed
result items and explains why they are unavailable.

Vanilla attaches the table to its mounted engine. React binds the same table
after `Graph.onReady` and reads the source through `useGraphSelector`. Both
presenters reuse `createGraphExploration` for the source search and interaction
actions. The filters and table controls preserve positions and camera. An
explicit React layout switch starts a new table session when Graph replaces its
engine.

## What-if reachability

[Simulate network outages](../../vanilla/what-if/index.html) or open the
<a href="../../storybook/?path=/story/network-outage--simulate-outages" target="_self">network outage story</a>.
Disable **S → A**, then **A → T**. Both outages leave T five minutes away with
a capacity of three units per hour, but only the first outage disconnects D.
The model checks reachability, weighted shortest travel time and maximum
throughput independently for each selected destination. **Reset scenario**
restores the starting view and target T.

The <a href="../../source/apps/storybook/src/recipes/network-outage.tsx.html" target="_self">React view</a>,
<a href="../../source/apps/storybook/src/recipes/network-outage-model.ts.html" target="_self">model</a>
and <a href="../../source/apps/storybook/src/recipes/network-outage.css.html" target="_self">styles</a>
use the same code in the example and Storybook.

`analyzeWhatIf(snapshot, scenario, options)` answers a bounded question: which
nodes can the chosen roots still reach if some nodes or edges were gone? It
reads the snapshot and never writes it, so starting and discarding a scenario
leaves data, positions and selection unchanged.

```ts
import { analyzeWhatIf, getWhatIfStaleness } from '@graphspotlight/analytics'

const result = analyzeWhatIf(
  engine.snapshot(),
  { hypothesis: 'Zone A load balancer offline', removedNodeIds: ['lb-a'] },
  { roots: ['storefront'], direction: 'out', maxWork: 50_000 }
)
result.lostNodeIds // reachable before, no route left
result.reroutedNodeIds // still reachable, the baseline route crossed a removal
result.evidence // baseline and alternative paths with exact edge IDs
getWhatIfStaleness(result, engine.snapshot()) // 'current' | 'stale'
```

- `direction: 'out'` follows edges forward, `'in'` asks who can still reach the
  root, and `'both'` ignores direction. Undirected edges are always two-way.
- Parallel edges are distinct: removing one keeps the route over the other.
- Removing a node also removes its edges; they are listed as
  `detachedEdgeIds`. Unknown IDs are reported in `unknownIds`, not thrown.
- Every result repeats the hypothesis, roots, direction and `sourceVersion`.
  `getWhatIfStaleness` returns `stale` once nodes or edges are added, removed or
  rewired; moving nodes or editing data keeps it `current`.
- `maxWork` bounds the total node and arc visits. When it is exceeded the
  status is `budget-exceeded` and no partial lists are reported. `maxEvidence`
  bounds the returned paths and sets `evidenceTruncated`.

Reachability is structural. It says whether a route exists in the modelled
graph, not whether a real system fails, degrades or recovers.

The service-platform scenario below the outage simulator applies reachability
with style rules only:
removed items are dashed, lost nodes red and rerouted nodes amber, and
**Show route** highlights the path evidence. **Discard scenario** clears the
rules and restores the previous selection.
