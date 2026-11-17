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
An aggregate retains the first represented source edge's data, label and style
attributes in source traversal order; it does not calculate a metric sum or
semantic reducer. Use its authoritative `sourceEdgeKeys` to calculate application
metrics explicitly. Reordering source edges can therefore change appearance
without changing the aggregate identity.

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
