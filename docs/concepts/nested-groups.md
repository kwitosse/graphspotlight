---
title: Group and Collapse Nodes in a Graph
description: Group nodes, nest groups and collapse or expand them without changing the source data. Covers combined edges and packed circles.
---

# Nested groups

Group nodes, nest groups and collapse or expand them without changing source
data. A source node can belong directly to one group only.

In React, pass [`groups` to `Graph`](react.md#group-nodes).
[Vue](vue.md#zoom-buttons-minimap-groups-and-trees) and
[Svelte and Angular](svelte-angular.md#zoom-buttons-minimap-groups-and-trees)
have the same input. To let people choose the groups themselves, add a
[`GraphGroupPicker`](../guides/explore.md#group-by-data-or-by-selection). This page describes the engine underneath.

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
positions. When all nodes of a closed group move by the same distance, its own
node moves along.

```ts
import { createGroupBackgroundLayer } from '@graphspotlight/engine'

renderer.addLayer(
  createGroupBackgroundLayer({
    snapshot: () => engine.viewSnapshot()
  })
)
```

A box has rounded corners and fades together with its nodes, for example while
another part of the graph is highlighted. With `labels: true`, the group's name
stands on the top border. Give `fill` as a hex or `rgb()` color: labels inside the
box then draw their halo in the same color. With other notations they keep the
color of the background.

## Give a group its own look

`style` belongs to one group and wins over the `fill` and `stroke` of the layer:

```ts
import type { GraphViewGroup } from '@graphspotlight/engine'

const groups: GraphViewGroup[] = [
  {
    id: 'camera',
    label: 'Camera',
    nodeIds: ['camerawoman', 'drone'],
    style: {
      color: '#2855bb',
      strokeDash: [6, 4],
      label: { color: '#2855bb', fontSize: 14, fontWeight: 700 }
    },
    summary: (nodes) => `${nodes.length} people`
  }
]
```

- `color` takes a hex or `rgb()` color. The box gets a light tint of it, and the
  node of the closed group is filled with it. A style rule or the theme of your
  app does not have to know the group.
- `fill`, `stroke`, `strokeWidth` and `strokeDash` set the parts of the box one
  by one.
- `summary` returns a second line for the name of the closed group. It receives
  the visible nodes inside, also those of groups within, so you can add up their
  data.

<a href="../../storybook/?path=/story/film-crew--color-and-sum-up" target="_self">Try it with the departments of a film crew</a>.

A saved view does not contain `style` and `summary`. Restoring one keeps those
that your app set for the same group.

For a line around any set of nodes, also one that overlaps with others, use an
[outline](custom-layers.md#outline-any-set-of-nodes).

## Show how much a closed group holds

All closed groups look the same by default. With `showAmount: true`, the area of
the closed node grows with the nodes inside, and the edge to another such group
gets wider and darker with the edges in it. Layouts keep room for the larger nodes. What a
filter hides does not count.

```ts
engine.setViewGroups({
  groups: [
    { id: 'shop', nodeIds: ['api', 'cart', 'prices'], showAmount: true },
    { id: 'reports', nodeIds: ['jobs'], showAmount: true }
  ],
  collapsedGroupIds: ['shop', 'reports']
})
```

Your own look wins: a `graphora:nodeSize` or `graphora:style` in the
`attributes` of the group, and your style rules. Saved views do not store the
option. `createOverviewGroups`
[sets it for you](../guides/large-graphs.md#start-with-an-overview).

## Boxes in pictures

The Canvas underlay follows current rendered node bounds, filters and camera
changes and is included in bitmap export. `fitToView({ extent: 'rendered' })` and
the export of a whole graph make room for the boxes and their names. The existing composable-filters example
demonstrates three group levels, collapse/expand, source picking and filtering.

## Layouts and open groups

Two arrangements make room for the boxes of open groups:

- the automatic layout, which runs when you pass no layout
- `createHierarchicalLayout()`, for graphs with a reading direction

```tsx
<Graph
  graph={graph}
  groups={groups}
  layout={createHierarchicalLayout({ direction: 'LR' })}
  style={{ height: 400 }}
/>
```

A box then contains only its own nodes and the boxes of groups inside it. There
is room for the border, the name and the button. Edges still point in the reading
direction, and long edges still bend around other nodes. A group ends before
anything begins that its edges lead to, so edges rarely pass through the box of
another group. No option is needed.
<a href="../../storybook/?path=/story/react-building-blocks--layered-groups" target="_self">Try it with a process across teams</a>.

The room fits the default `padding` of 28 and `nestedPadding` of 24 of the
framework components. Boxes can touch when you raise `padding` by more than 10.
Nodes that you drag afterwards can also make boxes overlap.

### Turn a group

A group can run in another direction than the rest of the graph, like a
`direction` in a Mermaid subgraph. Name it in `groupDirections`:

```ts
import { createHierarchicalLayout } from '@graphspotlight/layouts'

const layout = createHierarchicalLayout({
  direction: 'TB',
  groupDirections: { kitchen: 'LR' }
})
```

- Groups inside follow the group around them, unless you name them as well.
- Edges from outside still end at their node. They cross the border in front of
  it, or beside it when other nodes are in the way.
- `firstLayer`, `mainPath` and the other rules apply inside a turned group on
  their own.
- An entry for a closed or unknown group has no effect.

<a href="../../storybook/?path=/story/pizza-night--turn-and-move" target="_self">Turn the kitchen of a pizza service</a>.

### Layouts that ignore groups

The tree, radial, concentric, constrained DAG, force, grid and circular layouts
ignore open groups on their own. They place every node as if there were no
groups, so boxes can overlap and contain nodes of others. Wrap them to keep each
group together:

```tsx
import {
  createCircularLayout,
  createGroupedLayout,
  createTreeLayout
} from '@graphspotlight/layouts'

const layout = createGroupedLayout({
  layout: createTreeLayout({ mode: 'spanning' }),
  // Optional: another arrangement inside the groups.
  inside: createCircularLayout({ radius: 60 })
})
```

It arranges every group on its own, from the inside out, and then places its box
like one large node. The result contains positions only: routes that the inner
layout calculates are left out. A tree needs `mode: 'spanning'`, because a group
can have several parents even when its nodes have one each.

You can also close the groups, or
[read the groups in your own layout](../guides/custom-layouts.md#make-room-for-open-groups).

A closed group is a single node for every layout. Your own layout can
[recognize these nodes](../guides/custom-layouts.md#recognize-closed-groups).
Closing a group moves nothing while others that opened with it are still open.
Without a `layout`, the automatic layout makes room for a group that opens. When all
of these groups are closed again and nobody has moved a node meanwhile, the framework
components bring the picture from before back.
In the framework components, opening a group runs the layout again when its nodes
have no place yet, or when a layout ran while the group was closed. With an
engine, or after you add groups to a graph that is already arranged, run the
layout yourself.

## Connect an edge to a group

Name the group in an attribute of the edge. While the group is open, the edge
ends at its box, and while it is closed, at its node:

```ts
import { GRAPHORA_EDGE_GROUPS_ATTRIBUTE } from '@graphspotlight/core'

const edge = {
  id: 'bus-museum',
  source: 'bus',
  // Any node in the group. It takes the edge wherever there are no groups.
  target: 'dinosaurs',
  attributes: {
    [GRAPHORA_EDGE_GROUPS_ATTRIBUTE]: { target: 'museum' }
  }
}
```

`source` works the same way, and one edge can name a group at each end. The value
of the constant is `graphora:edgeGroups`.

Groups belong to the view and not to the data, so an edge still connects two
nodes. That keeps everything else as it is:

- Graphs that you save contain the attribute, and older ones stay valid.
- Neighbors, paths and other analysis functions see the node that you chose.
- The edge ends at this node when the group does not exist, does not contain it,
  or also contains the other end.
- When a filter hides this node, the edge disappears as well.

The hierarchical and the ELK layout arrange such a group as a whole: what comes
after the group comes after all of its nodes, and the route ends at the box. With
every other layout, a straight edge ends at the box.

<a href="../../storybook/?path=/story/school-trip--connect-to-a-group" target="_self">Follow a school trip from class to museum</a>.

The framework components know the size of their boxes. If you draw the boxes with
an engine and your own paddings, call
`engine.setGroupBoxPadding({ padding, nestedPadding })` with the same values.

## Drag a group by its box

People move a node by dragging it. With `dragGroups`, they also move a group by
the background of its box or by its name, and a closed group by its node:

```tsx
<Graph
  graph={graph}
  groups={groups}
  interactive={{ dragGroups: true }}
  onNodeDragEnd={({ group }) => {
    if (group?.groupId) console.log(group.groupId, group.members)
  }}
/>
```

It is off by default, because a drag on a box then no longer moves the camera.
Beside the boxes it still does. The innermost box under the pointer moves, with
all groups inside it. A group can have up to 2,048 nodes. The other groups stay
where they are, so boxes can overlap afterwards.

The node events report the drag. `group.groupId` names the group, `group.members`
lists all of its nodes, also hidden ones, and `nodeId` is the first of them. An
[undo step](../guides/editing.md#undo-and-redo) with these members takes the whole
drag back. During a running simulation, only the visible nodes move along.

The option works in all four framework components. With `attachGraphInput`, pass
the paddings of your boxes if you changed them:
`policy: { dragGroups: { padding: 28, nestedPadding: 24 } }`.

Dragging needs a steady hand. People can also select the nodes of a group and
move them with the [button for moving](accessibility-and-input.md#move-nodes-without-dragging) and the arrow
keys.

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

## Compare inventory sizes in packed circles

The <a href="../../storybook/?path=/story/packed-groups--compare-inventory" target="_self">packed inventory story</a>
uses the same graph and group forest for the built-in grouped topology and an
optional Canvas layer. Compare item quantities in the circles, then switch to
the grouped topology to follow the original links. The story provides both
copyable recipe files.

Pass the validated forest and the source inventory you want to show to
`mountPackedGroups(host, { graph, groups, weight })`. The recipe mounts its own
Canvas and takes a snapshot of the inventory. By default, every item has equal
weight. A weight callback can assign positive finite quantities, and missing or
invalid weights use one. Item area represents its weight above a minimum
visible size. Group circles enclose their children with padding, so their area
includes space between items. A dashed group with zero items remains available
to open. Items without a group appear in the topology view.

Tab to a named button and press Enter or Space to open a group or select an
item. The same actions are available by clicking the circles directly inside
the current group. Escape returns to the parent and restores focus to the
group button. Escape at the overview takes you back to the topology. Reset
returns to the packed overview and keeps the selected source ID. The packed
view fits its own circles to the surface and preserves source positions across
view changes.

This host recipe targets small inventories. It samples a fixed set of tangent
positions around each placed sibling and checks them against the other siblings.
Layout time therefore depends on the largest sibling set. Dense or tiny circles
can omit their Canvas labels, while the current group's buttons retain names
and weights.

## Buttons that open and close

`createGroupControlLayer` adds a button to every group. Your code changes the
collapsed groups:

```ts
import {
  createGroupBackgroundLayer,
  createGroupControlLayer
} from '@graphspotlight/engine'

let collapsedGroupIds: readonly string[] = []

renderer.addLayer(
  createGroupBackgroundLayer({
    snapshot: () => engine.viewSnapshot(),
    labels: true
  })
)
renderer.addLayer(
  createGroupControlLayer({
    snapshot: () => engine.viewSnapshot(),
    onToggle(groupId) {
      collapsedGroupIds = collapsedGroupIds.includes(groupId)
        ? collapsedGroupIds.filter((id) => id !== groupId)
        : [...collapsedGroupIds, groupId]
      engine.setViewGroups({ groups, collapsedGroupIds })
    }
  })
)
```

To let the SDK keep track of closed groups and branches, use
`createGraphStructure`. It returns the filters and groups for the engine and
adds these layers itself. The Vue, Svelte and Angular components are built on it.

Pass the same `padding` and `nestedPadding` to both layers. For the branches of
a tree, use `createTreeControlLayer` together with `createTreeCollapseFilter`.
These layers need the Canvas renderer. At most 300 buttons are shown at once,
and nodes that are only a few pixels large get none.
