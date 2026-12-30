---
title: Radial, Tree and DAG Graph Layouts
description: Arrange a graph as rings, trees, packed circles or staged DAG workflows in TypeScript. Covers layer constraints and compact subtrees.
---

# Radial, forest and DAG layouts

Arrange graphs as rings, trees or staged workflows. Use these layouts when the
graph structure should determine node positions.

`createConstrainedDagLayout` places a directed acyclic workflow into exact
business stages. It uses measured row packing and performs no crossing
optimization. To put only some nodes into the first, last or same layer, with
cycles, few crossings and routed edges, use the
[rules of the hierarchical layout](../guides/layouts.md#rules-for-layers-and-order).

```ts
import { createConstrainedDagLayout } from '@graphspotlight/layouts'

const layout = createConstrainedDagLayout({
  direction: 'LR',
  constraints: {
    roots: ['ingest'],
    sinks: ['deploy'],
    layers: [
      { nodeId: 'build', layer: 2 },
      { nodeId: 'test', layer: 2 }
    ],
    order: [{ before: 'build', after: 'test' }],
    edgeSpans: [{ edgeId: 'ingest-build', minLayers: 2 }]
  }
})
```

Layers are exact nonnegative integer ranks. Unassigned nodes use the smallest
feasible rank; every edge advances at least one rank, or its specified positive
minimum span. Explicit roots must have no incoming edges and occupy rank zero.
Explicit sinks must have no outgoing edges and occupy the final global rank.
Parallel edges are supported; cycles, self-loops, impossible anchors and
contradictory assignments reject atomically. An isolated node explicitly named
both root and sink is feasible only if the final global rank is zero.

`order` requires both owners to have the **same explicit rank through `layers`
or `roots`**. Inferred equal ranks and sink constraints do not satisfy this
precondition. Other order requests raise `DagConstraintError` with
`kind: 'unsupported'`; a cycle among supported order constraints is a
`'conflict'`. Errors include original `nodeKeys`/`edgeKeys` where applicable.
`getDiagnostics()` returns frozen rank membership after success and resets to
null before each run. All ID lookups follow Core numeric/string aliases,
including `0` and the empty string, while result IDs remain canonical.

Install geometry using the normal engine geometry API shown below. Without
measurements, nodes are points and are listed in `pointNodeKeys`. Padding is
asymmetric and preserves body-center coordinate meaning. `rankSpacing` is a
positive padded-body gap per rank interval (default 80); `nodeSpacing` is a
nonnegative within-rank gap (default 50). Cross-axis precedence is top-to-bottom
for LR/RL and left-to-right for TB/BT. Each rank is independently centered and
the final padded bounds are centered on `center` (default origin).

The configuration is copied/frozen at construction. Work is capped by
`maxNodes` (default 10,000) and `maxEdges` (50,000), which you can raise,
`maxConstraints` (50,000 / 200,000), and `maxLayers` (1,024 / 10,000 available
ranks, including zero). Accumulated coordinates and padded bounds must remain
within ±1 billion. No recursion or all-pairs crossing optimization is used.

This first slice returns positions only, without routing, label placement,
ports, compound-group interiors or coordinate pins. Nonempty `fixedNodeKeys`
and `controlledNodeKeys`, unknown constraint families, undirected edges and
required route/label output requests fail explicitly. A visible synthetic group
is an ordinary layout node; hidden members are not laid out through it. A
separate obstacle-router stage can route the accepted positions through the
existing public layout pipeline. No ELK dependency or raw backend options are
introduced. The runnable example provides a staged DAG, conflict inspection,
node picking and full-graph PNG export.

`createRadialLayout` arranges BFS distance rings around `rootId`;
`createConcentricLayout` groups equal metric values. Both implement `GraphLayout`
with optional measured node geometry and positions-only output. They create no
Workers and do not implement route or label placement. Existing layouts retain
their behavior.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createRadialLayout } from '@graphspotlight/layouts'

const layout = createRadialLayout({ rootId: 'service', traversal: 'outgoing' })
const engine = createGraphEngine({ graph, renderer, layout })
engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))
await engine.runLayout({ fitToView: true })
```

Install current geometry for actual padded-body separation: absent optional
measurements are points and cannot describe a renderer's actual shapes. Geometry
must match graph/view identity. Labels do not affect spacing; producers may put
required persistent clearance in node padding. Required route/placement output
requests reject rather than implying routing/label support.

Radial traversal defaults to undirected. Outgoing/incoming respect directed
edges; undirected edges work both ways. Cycles/parallel edges are valid for BFS.
Unknown focus IDs reject. Each weak component gets its own root; the explicit
focus component is first. The others start at the node with the most neighbors, or, with a
direction, at the first node without a parent, otherwise at the first canonical key. Directed unreachable nodes occupy
an outer ring with `distance: null` and `unreachable: true`; its ring index is
not a finite graph distance. Isolates/components are packed separately.

Concentric layout defaults to the number of different weak neighbors, excluding
self-loops; parallel multiplicity does not inflate it. Optional
`metric(node, snapshot)` supplies any finite number, with exact equal values
sharing a ring. `order` is descending by default. Metric callbacks are pure,
application-owned, called once per node and not sandboxed or automatically sent
to Workers. Key ordering makes geometry stable across input permutation; output
patches retain input-node order. `startAngle` is normalized modulo a turn and
`direction` follows CircularLayout's mathematical angle convention. Change focus
by creating another layout, optionally through an application-owned wrapper.

Ring radii use conservative padded-body circumscribed circles and numeric
clearance, so that all nodes of a ring fit next to each other. The concentric
layout spreads the nodes of a ring evenly and does not avoid crossings.
`getDiagnostics()` reports centers, radii, distances/metric values, point geometry,
roots and unreachable nodes.

### One wedge for each subtree

In a tree, the radial layout keeps everything below a node together in one wedge of
the circle, so no edges cross. In any other graph, it puts the nodes of a ring
[close to the nodes they are linked with](#rings-with-few-crossings). Set
`placement: 'subtree'` to get wedges there, too, or `placement: 'even'` to spread
the nodes of a ring evenly:

```ts
import { createRadialLayout } from '@graphspotlight/layouts'

const layout = createRadialLayout({
  rootId: 'Management',
  placement: 'subtree'
})
```

A wedge is as wide as its nodes need, including their measured sizes. In a tree,
no two edges cross, and no edge runs behind a card when all cards are measured.
In a graph with cycles, the wedges follow the shortest paths from the root, and
the other edges can still cross. Unreachable nodes keep their own even ring.

The rings can get larger than with `'even'`, because a wedge also
needs room on the inner rings. The first child of the root is at `startAngle`.
Without `rootId`, a component starts at the node with the most neighbors. For a directed tree,
`traversal: 'outgoing'` starts at the node without a parent.

<a href="../../storybook/?path=/story/org-chart--arrange-a-company" target="_self">Compare both on an organization chart</a>.

### Rings with few crossings

`placement: 'links'` is the default for graphs that are not trees. Every node stays
on its ring, but it moves along the ring until linked nodes are close, few edges
cross and few edges run behind a node.

- Without `startAngle`, the picture turns so that few edges run through the names
  below the nodes. The name of the root counts most.
- After a small change, the nodes stay where they are and only new nodes look for a
  place. This works when the nodes still have their positions from the earlier
  picture with the same root. The layout starts over when a new picture would be
  much better.
- The search for a better place stops after a fixed amount of work. In graphs with
  more than about 200 edges, some edges still cross that would not have to.
- With `siblingOrder`, the rings keep your order and are spread evenly.

To draw the rings, take `center` and the radii from `getDiagnostics()`, as in the
[hop rings guide](../guides/hop-rings.md).

### Pins and limits

`fixedNodeKeys`/`controlledNodeKeys` preserve active finite positions exactly;
missing persistent keys are ignored. A pinned weak component may only translate
as a whole. Translation comparison allows a tight, scaled floating-point
tolerance (four Number.EPSILON units); accepted pin coordinates themselves stay
exactly at their original values and are omitted from patches. Genuine
incompatible multiple pins reject. Conflicting fixed components or
exhausted bounded verification reject. Without pins the first/focus component
stays at `origin`; pins take precedence. Bounds include fixed nodes. Use
incremental layout for arbitrary local movement under other constraints.

Defaults cap 10,000 nodes, 50,000 edges and 100,000 fixed-component checks. Raise
`maxNodes` and `maxEdges` for a larger graph. These layouts run in one go, so a
large graph blocks the page: 20,000 nodes take 0.3 to 3 s, 100,000 take 2 to 8 s.
Fixed-component checks go up to 1,000,000, geometry labels up to 250,000 records.
Coordinates/radii stay finite within one billion world units; overflow rejects.
Validation, adjacency/BFS and ring passes are linear apart from bounded sorting
and existing component packing. Source data is unchanged; results are frozen.

## Tree and forest layouts

`createTreeLayout` positions a tree or disconnected forest using measured
subtree intervals and rank maxima. It shares the optional geometry, exact pins,
budgets and positions-only contract above. `direction` is TB, BT, LR or RL;
`levelGap` defaults to 64. Siblings use `nodeGap`, and weak components use
`componentGap`. All traversal, width and placement passes are iterative, including
deep chains. It does not move label centers. Only [stacked leaves](#stacked-leaves)
come with edge routes.

```ts
import { createTreeLayout } from '@graphspotlight/layouts'

const layout = createTreeLayout({
  mode: 'strict',
  traversal: 'outgoing',
  rootIds: ['owner'],
  direction: 'LR'
})
```

Strict outgoing/incoming traversal requires directed edges. Undirected/mixed
edges reject unless `traversal: 'undirected'` explicitly ignores their direction.
Strict directed inputs reject self-loops, parallel structural edges, multiple
parents and cycles. An explicit root with an existing parent in the chosen
direction also rejects; it is never silently reinterpreted. Zero-parent roots
for remaining components are added automatically. Incoming traversal reverses
the hierarchy, not source edges or their rendered arrow direction.

Strict undirected mode requires a forest: loops, parallel edges and cycles reject.
It allows at most one explicit root per weak component and supports rerooting at
any member. Without an explicit choice, the first canonical key is the root.
Root preferences are copied; child order uses canonical node/edge keys. Geometry
and results are deterministic for the same topology, metric values and options.

`mode: 'spanning'` accepts cycles and multiple parents, with stable BFS parents.
Explicit roots seed the forest; directed zero-parent roots follow, then remaining
unvisited nodes in canonical order. Multiple explicit roots may split one weak
component into several trees. All original edges remain present.
`getDiagnostics().treeEdgeKeys` lists the chosen parent edges;
`referenceEdgeKeys` lists every exact remaining visible edge key, including
loops, parallel leftovers and back/cross links. These are reference identities,
not specially routed or hidden edges. Original aggregate provenance remains
available through the engine view API.

The example's forest buttons explicitly load an acyclic fixture; the spanning
button loads the cyclic fixture and exposes its reference edge. Changing presets
is an application data action, separate from the layouts, which never drop edges.

[Try real measured bodies, rerooting and an exact pin](../../vanilla/structural-layouts/index.html).

### Compact sibling subtrees

Set `subtreePacking: 'compact'` on a strict tree or forest. The default
`'interval'` reserves a whole cross-axis interval for each subtree.
Compact packing compares padded card extents at each shared depth, so a branch
can use space beside a wider part of another branch at a different depth.

```ts
import { createTreeLayout } from '@graphspotlight/layouts'

const layout = createTreeLayout({
  subtreePacking: 'compact',
  nodeGap: 24,
  levelGap: 54,
  componentGap: 96
})

// Run after the HTML card layer has reported its measurements to the engine.
await engine.startLayout(layout, {
  measureNodes: { padding: 4 },
  fitToView: { padding: 22 }
}).finished
```

On each rank, subtrees follow Tree's canonical sibling key order, left to right
in TB and BT and top to bottom in LR and RL. To express a domain order, provide
stable node IDs whose canonical keys sort in that order. `nodeGap` separates padded bodies on
the same rank, `levelGap` separates adjacent occupied ranks within a tree, and
`componentGap` separates the bounding boxes of the trees in a forest. Compact
packing reserves at least one world unit for each padded body width. The bounds
of a nonempty compact result are at least one world unit wide.

The same topology and measurements produce the same positions even if the
input arrays are reordered. Adding a sibling can shift existing branches while
preserving their relative order. The option uses the strict topology validator
for all traversal modes and rejects `mode: 'spanning'`. Tree returns positions
and bounds for the renderer to draw.

The <a href="../../storybook/?path=/story/visuals-demos--vanilla-subtree-packing" target="_self">comparison story</a>
uses 11 HTML cards with measured widths of 88–179 and heights of 40–64 world
units. The table compares padded node bounds with top-to-bottom direction,
24 units for node spacing, 54 for rank spacing and 4 for card padding. The first
three rows were measured before compact packing was added.

| Layout                   | Width × height |    Area | Canonical sibling order   | Overlapping card pairs |
| ------------------------ | -------------: | ------: | ------------------------- | ---------------------: |
| Tree, default intervals  |    1,141 × 410 | 467,810 | Preserved                 |                      0 |
| Hierarchical             |    918.5 × 410 | 376,585 | Reordered                 |                      0 |
| ELK, model order enabled |    907.5 × 410 | 372,075 | Preserved on this fixture |                      0 |
| Tree, compact            |      916 × 410 | 375,560 | Preserved                 |                      0 |

On this fixture, compact Tree reduces the bounding area by 19.7%. The tree
regression also checks that the straight edges clear every unrelated padded card
in both Tree modes. Reversing the input arrays in ELK changes sibling order on
this fixture. Compact Tree keeps the canonical order under that permutation.

### The order of siblings

Nodes with the same parent are sorted by ID. Numbers count by their value, so
`p6` stands before `p10`. The picture then stays the same when the data arrives
in another order. When your data already has the right order, use it:

```ts
import { createTreeLayout } from '@graphspotlight/layouts'

const layout = createTreeLayout({ siblingOrder: 'data' })
```

This takes the order of `nodes`, not of `edges`. `createRadialLayout` has the
same option. The dendrogram always follows the data.

### Stacked leaves

A tree with many people per team becomes a long strip, because all siblings
stand in one row. So in a tree that would be more than ten times as wide as high,
the childless nodes of a parent stand below each other. After small changes the
tree keeps the look it has: it goes back to rows only when a row would be less
than five times as wide as high.

`leafPlacement: 'stacked'` always places them below each other, and `'row'` never
does. For a real organization chart with assistants, use
[the layout made for it](#organization-charts).

```ts
import { createTreeLayout } from '@graphspotlight/layouts'

const layout = createTreeLayout({ leafPlacement: 'stacked' })

await engine.startLayout(layout, {
  measureNodes: { padding: 8 },
  fitToView: { padding: 22 }
}).finished
```

A chart with 63 cards of 150 × 56 units shrinks from 8,508 × 462 to 2,770 ×
1,230 units.

- A stack longer than `maxLeavesPerColumn` (default 10) continues in the next
  column. All columns of a stack have about the same length.
- A single childless node stays in the row below its parent.
- The stack takes the place of its first node among the siblings.
- With direction LR or RL, a stack runs from left to right or right to left.
- The option works in strict and spanning trees, but not together with
  `subtreePacking: 'compact'`.
- Without the option, leaves stay in rows with direction LR or RL, with
  `subtreePacking: 'compact'` and without edge routes.
- Names below stacked nodes have room of their own.

The engine passes the size of each card to the layout. When you call `layout.run()`
yourself without `geometry`, nodes count as points.

The engine draws the edges of the tree with right angles. They run along the side
of a stack, so no edge passes behind a card. An edge that already is a straight
line along the tree gets no route. Reference edges of a spanning tree stay
straight and can cross cards. After you move a node, its own edges become
straight until the layout runs again. Set `output: { edgeRoutes: 'ignore' }` to
draw all edges straight. When you call `layout.run()` yourself, ask for the
routes with `output: { edgeRoutes: 'if-supported' }`.

<a href="../../storybook/?path=/story/org-chart--arrange-a-company" target="_self">Try it with an organization chart</a>.

## Organization charts

`createOrgChartLayout` draws a company: assistants beside the line, managers side
by side and compact teams. Each branch can stand in its own way.

```ts
import {
  createOrgChartLayout,
  type TeamPlacement
} from '@graphspotlight/layouts'

interface Person {
  assistant?: boolean
  team?: TeamPlacement
}

const layout = createOrgChartLayout<Person>({
  assistant: 'assistant',
  placementOf: 'team'
})
```

`assistant` names the field that is `true` for an assistant. Assistants stand in
pairs between their manager and the team, the first one on the left. They can have
a team of their own.

A team stands in one of these ways:

| Placement   | The people of the team                                             |
| ----------- | ------------------------------------------------------------------ |
| `'row'`     | Side by side, each with their own team below                       |
| `'stacked'` | Below each other, moved to the right of a line                     |
| `'columns'` | In two columns with the line between them, read from left to right |

Without a choice, managers stand side by side. A team in which nobody leads others
is stacked, and from six people on it gets two columns. `placement` sets one way
for the whole chart. `placementOf` is read from the manager and applies to that
team only, not to the teams further down. Both options take the name of a field or
a function, see [point to your data](diagram-layouts.md#point-to-your-data).

| Option      | Default | Meaning                                                        |
| ----------- | ------- | -------------------------------------------------------------- |
| `levelGap`  | 48      | Space between a manager and a row of people                    |
| `nodeGap`   | 16      | Space between neighbors                                        |
| `indent`    | 32      | How far a stack moves to the side, and the gap between columns |
| `direction` | `'TB'`  | Where teams are, seen from the manager                         |
| `parentId`  |         | The field with the ID of the manager, instead of the edges     |

People stand in the order of `nodes`. No edge runs behind another card, as long as
the layout knows the size of each card. Edges that are not between a person and
their manager, such as a second manager, are straight and can cross cards. As with
stacked leaves, the edges of a node become straight when someone drags it.

On a phone, a chart in which everybody is stacked fits best:
`createOrgChartLayout({ placement: 'stacked' })`.

<a href="../../storybook/?path=/story/org-chart-layout--teams-and-assistants" target="_self">Change the shape of a team</a>,
or [copy a finished org chart](../guides/templates.md) with photos, a search field
and teams that open and close.

## Family trees

`createFamilyTreeLayout` puts partners side by side and their children below the line
between them. Siblings stand in order of birth.

```ts
import { createFamilyTreeLayout } from '@graphspotlight/layouts'

interface Person {
  born?: number
}

const graph = {
  nodes: [
    { id: 'ada', data: { born: 1960 } },
    { id: 'ben', data: { born: 1958 } },
    { id: 'cleo', data: { born: 1988 } }
  ],
  edges: [
    { id: 'ada-ben', source: 'ada', target: 'ben', directed: false },
    { id: 'ada-cleo', source: 'ada', target: 'cleo' },
    { id: 'ben-cleo', source: 'ben', target: 'cleo' }
  ]
}

const layout = createFamilyTreeLayout<Person>({ born: 'born' })
```

An edge with `directed: false` connects partners. All other edges lead from a parent
to a child, one from each parent. They share the line down to the child. Two
parents stand together, also when no edge connects them.

| Option       | Default | Meaning                                                     |
| ------------ | ------- | ----------------------------------------------------------- |
| `born`       |         | The field with the date or year of birth                    |
| `partner`    |         | The field of an edge that is `true` between partners        |
| `parentIds`  |         | The field with the IDs of the parents, instead of the edges |
| `direction`  | `'TB'`  | Where children are, seen from their parents                 |
| `levelGap`   | 64      | Space between two generations                               |
| `nodeGap`    | 24      | Space between neighbors                                     |
| `partnerGap` | 24      | Space between partners                                      |

A date is a `Date`, a number or a text such as `'1988-04-30'`. People without one come
last. Without `born`, siblings keep the order of `nodes`. The fields can also be
functions, see [point to your data](diagram-layouts.md#point-to-your-data).

- **Several partners:** The first one stands on the left and the others on the right,
  in the order of their edges. The children of each couple have their own line.
- **Families of both partners:** The couple stands between them. For that, a person can
  leave the order of birth and move to the end of the siblings.
- **Partners who are related:** They stand side by side as well. A line passes a
  generation when an uncle marries a niece. Lines cross only when the layout finds no
  way around it.
- **More than two parents:** A child can have two pairs, for example after an adoption.
  Each pair has its own line.
- **Records that cannot be true:** An edge that makes somebody their own ancestor does
  not count. It stays visible as a straight edge and can run behind others.

No line runs behind another person, as long as the layout knows the size of each
card, see [make room for cards](../guides/layouts.md#make-room-for-cards). The edges of
a person become straight when someone drags the card.

The layout runs in one go. About 2,000 people took half a second on our test machine.

<a href="../../storybook/?path=/story/family-tree-layout--two-marriages" target="_self">Try a family with two marriages</a>,
or [copy a finished family tree](../guides/templates.md) with cards that shows
ancestors and descendants.

## Open groups

The layouts on this page do not read [open groups](nested-groups.md). They place
every node as if there were no groups, so the boxes of open groups can overlap.
Use `createHierarchicalLayout`, which
[makes room for the boxes](nested-groups.md#layouts-and-open-groups).

## Circles inside circles

`createCirclePackLayout` places each node inside the circle of its parent, such
as files inside folders. Siblings do not overlap, and every parent is just large
enough for its children.

A layout can move nodes but not resize them. The parents get their radius from
`getDiagnostics().circles`, which you put into a style rule:

```ts
import { createCirclePackLayout } from '@graphspotlight/layouts'

const layout = createCirclePackLayout<Entry>({
  parentId: ({ data }) => data!.folder,
  radius: ({ data }) => Math.sqrt(data!.lines) * 2
})
const result = layout.run(engine.snapshot())
const radius = new Map(
  layout.getDiagnostics()!.circles.map((circle) => [circle.id, circle.radius])
)
engine.setStyleRules({
  nodes: [
    {
      id: 'circle',
      appearance: ({ id }) => ({ node: { radius: radius.get(id)! } })
    }
  ]
})
engine.applyLayoutResult(result)
```

<a href="../../storybook/?path=/story/circle-pack--arrange-by-folder" target="_self">Try it with files and folders</a>.

Nodes are painted in the order of your graph. List parents before their children,
or they cover them. Edges run below all nodes, so give parents a translucent fill
if edges should shine through.

### Without an engine

`packCircles` does the same for plain data. It returns `id`, `x`, `y`, `radius`
and `depth`, outer circles first. This suits React, where you pass the positions
with the graph:

```tsx
import { packCircles } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'

const circles = packCircles([
  { id: 'src' },
  { id: 'main.ts', parentId: 'src', radius: 20 },
  { id: 'app.ts', parentId: 'src', radius: 32 }
])
const graph = {
  nodes: circles.map(({ id, x, y, radius }) => ({
    id,
    position: { x, y },
    attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { radius } }
  })),
  edges: []
}

return <Graph graph={graph} layout={null} style={{ height: 400 }} />
```

The [repository map](../guides/repo-map.md) uses it to draw folders in a layer
behind the graph.

### Parents

With `parentId`, return the parent's ID, or null for an outermost circle. A
missing parent or a cycle is an error. Edges keep their own meaning.

Without `parentId`, edges go from parent to child. `mode`, `traversal` and
`rootIds` then work as in the [tree layout](#tree-and-forest-layouts).
`getDiagnostics().referenceEdgeKeys` lists the edges that did not decide a parent.

Several outermost circles are packed next to each other, like siblings.

### Sizes

Only nodes without children need a size. It comes from the first of these:

1. `radius`, a number or a function. Return the square root of a value so that
   areas show it.
2. The measured size, for example from `measureNodes` in the layout options. A
   body as wide as high counts as a circle. Any other body gets the circle around
   its corners.
3. Nothing. The node counts as a point and is listed in `pointNodeKeys`.

| Option     | Default | Meaning                                       |
| ---------- | ------- | --------------------------------------------- |
| `nodeGap`  | 4       | Space between circles next to each other      |
| `padding`  | 8       | Space between a circle and the circles inside |
| `origin`   | 0, 0    | Center of the whole packing                   |
| `maxNodes` | 10,000  | Largest graph the layout accepts              |

The result depends only on IDs, parents, sizes and options, not on the order of
the input. The layout has no pins: a new size can move every circle.
