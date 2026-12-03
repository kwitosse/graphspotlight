# Graph investigations

The [integrated dependency journey](dependency-flow.md) combines these result
contracts with loading, incremental animation, rich nodes, semantic grouping,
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
  options: { weight: (edge) => edge.data.cost }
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

## Native and React result lists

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

`GraphResultList` from React binds that same native presenter:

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

Try the <a href="../../storybook/?path=/story/waterpipe-capacity--move-the-bottleneck" target="_self">live Waterpipe capacity story</a>
to change a link's capacity and see the maximum flow and minimum cut update
in place. The story includes a copyable React example.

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

The **What-if Reachability** example applies the result with style rules only:
removed items are dashed, lost nodes red and rerouted nodes amber, and
**Show route** highlights the path evidence. **Discard scenario** clears the
rules and restores the previous selection.
