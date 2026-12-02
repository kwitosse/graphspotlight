# Nested groups

Groups compose after source-only view filters. Keep the source store as the
authority and configure a group forest through `engine.setViewGroups`:

```ts
const groups = [
  { id: 'company' },
  { id: 'team', parentId: 'company' },
  { id: 'services', parentId: 'team', nodeIds: ['api', 'worker'] }
]
engine.setViewGroups({ groups, collapsedGroupIds: ['services'] })
```

The highest collapsed ancestor replaces its visible descendants. Empty groups
draw nothing. A source node may belong directly to one group only; numeric and
string aliases use the source store's canonical identity. Unknown parent groups,
cycles and duplicate memberships are errors. Missing source nodes are tolerated.
Check the returned refresh result before updating application controls.

`engine.pick` returns `provenance.kind === 'group'` or `'aggregate'` for synthetic
objects, with authoritative original node/edge keys. Metadata in user attributes
is never trusted as provenance. Original self-loops survive; edges internal to a
collapsed group are available through that group's provenance. Directed crossing
edges aggregate by ordered endpoints, undirected edges by canonical endpoints.
A crossing edge with multiple visible members has no data or label and has empty
attributes. It uses the view's normal styling. Read its sorted `sourceEdgeKeys`
to look up the original edges and compute application metrics. If only one
crossing edge is visible after filtering, its data, label and attributes carry
over to the synthetic edge. Its endpoints still refer to the visible nodes and
its ID stays the same as membership changes within that endpoint and direction
bucket. `setViewEdgeAggregation` provides explicit semantic summaries in a
separate view configuration.

Synthetic IDs are stable encoded strings. `groupViewNodeId(id)` is available for
explicit selection or inspection. A collision with any source node or edge ID,
even a filtered source item, fails refresh atomically. Resolve the collision and
refresh; never treat a stale Canvas as the current graph.

Source selections remain recoverable while hidden. Selecting a group does not
select members. Expanding a selected group retires that synthetic selection.
Layouts write visible source positions to the store and group positions to
view-owned memory. Expand/collapse preserves hidden source positions and group
positions. Group backgrounds have no independent layout constraints or dragging.

```ts
renderer.addLayer(
  createGroupBackgroundLayer({
    snapshot: () => engine.viewSnapshot()
  })
)
```

The Canvas underlay follows current rendered node bounds, filters and camera
changes and is included in bitmap export. The existing composable-filters example
demonstrates three group levels, collapse/expand, source picking and filtering.

## Inspect relationship types separately

Use a top-level source edge attribute to split crossing relationships after
filtering. The application supplies the attribute name and a string value such
as `call` or `message`. Missing and null values share an unclassified bucket.
An empty string is a distinct value. Other value types reject the refresh.

```ts
const result = engine.setViewGroups({
  groups,
  collapsedGroupIds: ['services'],
  edgeTypeAttribute: 'relationship'
})
if (!result.ok) throw result.error
for (const edge of engine.viewSnapshot().provenance.edges) {
  if (edge.kind === 'aggregate' && edge.relationship) {
    const { value, count, sourceEdgeIds } = edge.relationship
    console.log(value, count, sourceEdgeIds)
  }
}
```

The same provenance is returned by edge picking. IDs retain their source types.
A bucket's identity includes its attribute name, value, visible endpoints and
direction. Reordering or filtering members preserves that identity while at
least one member remains. Saved views record the attribute name. Omitting the
option retains the original grouping and IDs, including when loading older views.
Classification is bounded to 20,000 crossing edges, 5,000 distinct visible
relationships, 1,024 characters per name or value, 4,096 per visible endpoint key and 1 Mi characters in retained
bucket IDs. A rejected refresh publishes no partial result.
