# 0007 Scope of optional analytics extensions

> Decision record. For current behavior, check the linked guides and public API.

**Decision** — Use the existing layout, renderer and analytics paths for the
workflows below. Defer additional geometry, clustering and traversal variants
until a task has an expected result the existing paths cannot express.
[Issue #238](https://github.com/kwitosse/graphspotlight/issues/238) is an optional
decision. The review used remote `main` at
`2095964d8f3969c023334f5e888b2b194ae3ff75` and the repository's synthetic
fixtures. The examples establish behavior for their documented scopes.

In an investigation, choose the source or visible snapshot explicitly. A
filtered-away service can remove a return path, change a component or change a
ranking. Keep scope and provenance with the result and recompute after a
relevant topology, geometry or view change. The public
[investigation projection](../concepts/graph-investigations.md) distinguishes
source and visible results and checks staleness before highlighting.

## Measured overlap after layout

**Question.** Can an editor place these resized service cards without crowding
the neighboring cards? The [measured layout example](../../vanilla/layout-geometry/index.html)
lets the editor crowd and separate the same measured nodes, and the
<a href="/storybook/?path=/story/layout-guidance--compare-shape-presets" target="_self">layout guidance story</a>
compares padded overlap and drift on seeded positions.

**Semantics and budget.** `applyMeasuredNoOverlap` checks the interiors of
axis-aligned measured rectangles in world units after applying each side's
padding. Edge contact is clear. Unmeasured or zero-area obstacles act as
points without repulsion. The candidate carries layout and measurement
provenance. The operation returns placements and diagnostics for the host to
inspect before applying. It can hold fixed nodes. The legacy
`applyNoOverlap` uses minimum distance between positions. Neither measure
scores label overlap or routed edges. Set `maxIterations` and
`maxPairChecks` separately. A complete verification can report a residual
overlap count. If work runs out, the residual count is unknown. The story's
nine equal-sized bodies require at most 36 unordered pair checks for the
reported overlap count. [Measured layout guide](../guides/layouts.md#add-a-no-overlap-pass),
[layout guidance measurements](../guides/layout-guidance.md#measurements).

**Reference.** Two coincident 20 × 20 bodies with zero repair iterations and
one pair check report exactly one residual overlap. With zero pair checks,
the result is `work-limit` and `residualOverlaps: null`. The asymmetric padding
and boundary-touch cases exercise the positive-area rule. Reuse the measured
path for card placement. [Measured overlap tests](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/measured-no-overlap.test.ts).

## Visible route crossings

**Question.** Which original link owns the visible jump, and which link can a
reader pick or export at that crossing? Use the
<a href="/storybook/?path=/story/edge-presentation--crossings-and-markers" target="_self">edge presentation story</a>
and the [crossing export example](../../vanilla/image-export/index.html).

**Semantics and budget.** `resolveEdgeCrossings` and the Canvas renderer's
`getEdgeCrossings()` describe a viewport-specific presentation of built-in
edge paths. At a proper crossing, the later drawn edge owns the jump.
Junctions, collinear overlap and tangencies are excluded. Node bodies,
endpoint markers and ineligible paint can prevent an otherwise visible
crossing from getting a jump. Custom geometry stays with its visual owner.
The defaults admit 5,000 nodes and 5,000 edges, 50,000 input points, 20,000
flattened segments, 50,000 work checks and 2,000 bridges, with per-edge
limits. Curve flattening uses a 0.5 CSS-pixel tolerance. The default minimum
zoom is 0.75. Read `status` and `omissions` before interpreting bridge counts.
Even a complete report is scoped to that render configuration and its
eligible paths. Picking and PNG/SVG use the same presentation with original
edge identities. [Crossing jumps](../concepts/styling.md#crossing-jumps).

**Reference.** A horizontal segment and vertical segment crossing at
`(200, 200)` produce one bridge on the later edge. A shared endpoint,
collinear segment and tangent each produce zero. With three lines crossing
at two distinct points, capping bridges at one gives one bridge and a
`partial` report. A separate check cap also produces `partial`. Reuse this
path to interpret the display. [Crossing tests](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/edge-crossings.test.ts),
[export and picking browser test](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/e2e/edge-crossings.spec.ts).

## Connected groups and cycle membership

**Question.** Which parts of the dependency map can be laid out separately?
Which services are mutually reachable, and which services are only blocked
downstream? The [hop rings example](../guides/hop-rings.md) illustrates a
service in the root's weak component that a directed walk cannot reach.
The <a href="/storybook/?path=/story/analysis-freshness--investigate-dependencies" target="_self">dependency investigation story</a>
compares visible and full dependency scope.

**Semantics and budget.** `createWeaklyConnectedComponents` ignores direction
and includes isolated nodes. `analyzeDependencies` returns strongly connected
components under the supplied direction. An undirected link contributes
reciprocal arcs. The result distinguishes cyclic components from all blocked
nodes, including acyclic descendants. Neither operation uses link weights
to decide membership. Both walk the full supplied scope in linear time and
space, with no caller work or cancellation limit. Use a deliberate cap on
input before a synchronous host action. Component placement is a separate
step. `applyComponentPacking` translates each weak component's measured box,
preserving its internal offsets. Its pair-check limit applies to checking
fixed-box conflicts, not to building components or all elapsed work.
[Dependency diagnostics](../guides/analytics.md#weighted-routes-and-dependency-diagnostics),
[layout pipeline](../concepts/layout-pipeline.md).

**Reference.** The SDK tests separate weak islands, a directed reciprocal pair,
a loop, and an acyclic descendant of a cycle. On a 15,000-node directed chain,
the result includes all nodes in the topological order, and the separate
undirected projection has 14,999 bridges. Packing tests preserve internal
offsets and expose a fixed conflict. Reuse the two definitions instead of
adding another meaning of “component.” [Weak component fixture](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/analytics.test.ts),
[dependency analysis tests](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/dependency-analysis.test.ts),
[packing tests](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/component-packing.test.ts).

## Communities and dense cores

**Question.** Which teams remain connected through handoffs above a minimum
strength, and how does that view compare with broad communities? This is
[#183](https://github.com/kwitosse/graphspotlight/issues/183)'s
[community comparison](../guides/community-comparison.md). If the question is
instead which services remain after repeatedly peeling loosely attached
neighbors, use [#190](https://github.com/kwitosse/graphspotlight/issues/190)'s
<a href="/storybook/?path=/story/k-core--compare-layers" target="_self">k-core layer switcher</a>.

**Semantics and budget.** `detectCommunities` is seeded, weighted label
propagation on an explicit undirected projection. Equal ordered input, weights
and seed reproduce a run. Loops and zero-weight links contribute no votes.
Parallel records contribute separately. Convergence says labels stabilized.
Weak connectivity within a group and modularity quality require separate
checks. The SDK reports completed sweeps and arc work. Its defaults are 100
sweeps and 1,000,000 arc visits after indexing. The existing host recipe
preflights 256 nodes and 2,048 raw edges, uses 24 sweeps and 16,384 arc
visits, and preserves the last complete sweep with a partial status. Its
cutoff keeps positive links at or above a minimum weight and computes weak
components on those links. All partitions are scored on the same original
positive non-loop records. Cutoff and modularity resolution are separate
controls.

`analyzeKCore` projects to distinct undirected neighbors, collapses parallel
and reciprocal records, ignores loops, and returns a complete core number
per node. Input caps precede adjacency construction. The defaults are 10,000
nodes and 50,000 raw edges, with hard ceilings of 100,000 and 500,000. A limit
error supplies no partial result. [Community API guide](../guides/analytics.md#detect-communities-and-rank-important-nodes),
[k-core guide](../guides/analytics.md#find-k-cores).

**Reference.** In the dense synthetic case, both propagation runs return one
group. At cutoff 3 the host gets two connected groups and weighted modularity
falls from 0 to about −0.029. The tests also cover one-way handoff, a
converged disconnected label, zero weight, and exhaustion of the arc
budget. The k-core tests compare all simple five-node topologies with
independent repeated degree pruning and test exact admission and rejection.
Use the existing cutoff recipe for an explicit minimum tie strength and
k-core for peeling. Defer a directed objective, resolution-driven optimizer
or onion layers until a case shows which operational decision changes.
[Community tests](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/community-comparison.test.ts),
[k-core tests](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/k-core.test.ts).

## Reachability, route evidence and centrality

**Question.** During an incident, which services are reachable in two hops,
which original link first reaches each service, and which exact cycle can an
operator inspect? Use [bounded traversal](../guides/analytics.md#discover-a-neighborhood)
and [#191's cycle evidence](../concepts/graph-investigations.md#inspect-a-closed-dependency-route).
If triage calls for the broker across many shortest routes, compare
[#175's centrality measures](../guides/analytics.md#compare-shortest-path-centrality)
in the district story. If the task is to explain a connection across hidden
services, the
<a href="/storybook/?path=/story/hidden-relay-bridges--trace-original-transfers" target="_self">hidden relay story</a>
already exposes the original routes it used.

**Semantics and budget.** `traverseNeighborhood` is BFS with `out`, `in` and
`both` modes and reciprocal undirected links. It gives minimum hop depths
and one parent edge ID per reached node, using original snapshot order
for equal-depth choices. Defaults are depth 2, 1,000 nodes including the
root, and 10,000 inspected adjacency entries after linear input indexing.
Loops and revisits consume work. `truncated` and `limitReasons` distinguish
a work stop from exact completion at a limit. An omitted neighbor in a
partial result has unverified reachability. A separate `weightedShortestPath`
answers one nonnegative-cost route with exact edge IDs and uses the full
supplied scope. For several alternatives, `kShortestPaths` already offers
bounded loopless paths with a result cap and arc-visit budget.
[Bounded alternative path API](../api/reference/functions/_graphspotlight_analytics.kShortestPaths.html).

`investigateGraph` with `cycleEvidence` returns representative fully closed
edge-ID routes after component analysis. The defaults are three routes
per component and 200,000 candidate/arc visits. Per-component and global stop
flags are separate. `analyzeUnweightedCentrality` measures normalized
betweenness and harmonic reachability on a simple unweighted projection.
Parallel arcs collapse by projected endpoints, loops are ignored and
unreachable pairs contribute zero. It caps admission at 1,024 nodes and
20,000 raw edges, and defaults to 2,000,000 charged work units. Incomplete
results withhold all scores.

**Reference.** Bounded BFS keeps the first parallel edge's ID and charges
exactly seven visits under a seven-visit cap on 2,000 parallel edges.
Cycle evidence retains a closed two-edge witness with a three-visit cap
and reports partial; a directed acyclic scope needs no evidence search.
Centrality tests use path, star, bridged triangles, disconnected nodes
and a directed tied path, and compare an exact work budget with every
smaller budget. Reuse these paths for incident reachability, alternate
routes, cycle inspection and broker ranking. Defer a general public DFS
or exhaustive path enumeration until subtrees, timestamps or another
specific result have a consumer. [BFS tests](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/neighborhood-traversal.test.ts),
[cycle evidence tests](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/investigations.test.ts),
[centrality tests](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/unweighted-centrality.test.ts),
[alternate path tests](https://github.com/kwitosse/graphspotlight/blob/2095964d8f3969c023334f5e888b2b194ae3ff75/tests/paths-and-flows.test.ts).

## Smallest follow-up if an overlap task needs it

A concrete follow-up would be an editor who needs to list which original
corridor segments enter a maintenance rectangle even when both endpoint
centers lie outside. Current [region selection](../guides/interactions.md#refine-selection-with-a-bounded-region)
deliberately checks eligible centers. Measured overlap checks bodies, and
crossing jumps check eligible route pairs. Those contracts answer their
current editing tasks. The repository fixture for corridor editing and
[obstacle routing](../concepts/obstacle-routing.md) demonstrates route planning
and clearance. It supplies no acceptance case where a separate, exhaustive
list of corridor/region hits changes an editing decision.

With such a case, try one host-owned command over explicit world-space
polylines and a single axis-aligned rectangle. Admit at most 16 source
routes and 32 segments per route before scanning. The proposed result
would be the original route IDs with a positive-length span in the
rectangle's strict interior, after at most 512 segment tests. Reject
invalid input or over-budget work as a whole. Test an entering segment
with both endpoints outside, a corner touch, a coincident border, a
degenerate segment and the exact admission limit. Keep the geometry
independent of the viewport and treat curves and stroked area as separate
requirements. An existing obstacle-routing or region-selection answer
remains preferable when it already supports the user's task. **Defer.**
