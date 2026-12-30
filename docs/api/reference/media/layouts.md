---
title: 'Graph Layouts: Force, Hierarchical, Tree'
description: Choose force, hierarchical, tree, radial, circular or grid layout. Switch layouts, remove node overlaps and run a layout in a Web Worker.
---

# Choose and run a layout

A GraphSpotlight layout reads a graph snapshot and returns node positions. It does not
draw or mutate the graph itself. `GraphEngine.runLayout()` runs the layout given
at engine creation, applies the result atomically, and can fit the viewport.

[Try layout switching in the dependency explorer](../../react/explorer/index.html)
or open the focused [force layout](../../vanilla/force-layout/index.html) and
[grid layout](../../vanilla/grid-layout/index.html) examples.

To let people choose the layout while they look at the graph, put
[`GraphLayoutPicker`](./explore.md#let-people-choose-the-layout) inside `Graph`.

[Compare full and local placement in the Layout Lab](layout-lab.md).

## Compare placement on the same inputs

Open the <a href="/storybook/?path=/story/layout-workbench--compare-placement-variants" target="_self">Layout Workbench comparison matrix</a>
to compare choices on the same Gateway, Store and Audit fixture. Each row uses
its first option as the baseline. The position table shows the service type and
group alongside its rank, depth or ring and world coordinates. **Input, options
and full coordinates** exposes the source IDs, starting positions, measured
bodies and full output. Reset returns to the service-type rank comparison.

| Task                                    | Compare                                                                                                                                                                | Boundary                                                                                                                |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Put service types into business stages  | Infer the smallest feasible ranks from dependencies, or set exact ranks by type. For these runs the host treats the stored source and target as a directed dependency. | The host assigns ranks. The constrained DAG reports conflicting ranks and does not optimize crossings.                  |
| Read from a particular service          | Keep Gateway as root and rotate the tree, or start at Store with the same left-to-right orientation.                                                                   | This tree follows undirected links for exploration. The root choice does not compute a critical path.                   |
| Compare tree packing and service groups | Whole-subtree intervals and compact contours use the same root and geometry. Concentric rings instead group equal host metrics for Delivery and Oversight.             | The shallow fixture can produce the same positions for both packing modes. Rings do not lay out nested group interiors. |

These examples compare node placement on fixed input. For route handling, see
[obstacle routing](../concepts/obstacle-routing.md). For measurements across
seeded graph sizes, use the [performance workbench](https://github.com/kwitosse/graphspotlight/tree/main/examples/performance).
Run `node scripts/check-layout-workbench-matrix.mjs` from the repository root
to check the copied recipe against installed SDK archives.

## Choose a built-in layout

| Reader's task                                | Start with                                                                                                                                                                                                     | Boundary to check                                                                                            |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Trace upstream/downstream dependencies       | Hierarchical, with measured cards and a direction                                                                                                                                                              | Full placement can move earlier nodes. Long edges bend around the nodes between their ends.                  |
| Fix business stages or parentage             | Constrained DAG for explicit layers/order, Tree for strict or spanning forests                                                                                                                                 | Contradictory ranks reject. Spanning mode keeps cross-links visible.                                         |
| Explore a selected node or a score           | Radial for hop distance from a root, Concentric for equal metric values                                                                                                                                        | Radial traversal can follow incoming, outgoing or undirected links. Re-rooting can move the whole component. |
| Show nested groups and their sizes           | Circle pack for files in folders or any other parent and child data                                                                                                                                            | Parents need the computed radius in their style. Edges do not influence positions.                           |
| Draw a well-known diagram                    | Swimlanes, timeline, mind map, fishbone, treemap, clusters, Sankey, chord, arc diagram and fifteen more, see [diagram layouts](../concepts/diagram-layouts.md)                                                 | Lanes and areas do not follow a dragged node.                                                                |
| Compare a stable inventory                   | Grid for rows and columns, Circular for a ring or [one circle per part](#one-circle-per-part)                                                                                                                  | Both follow input order. Neither optimizes crossings.                                                        |
| Inspect relationship clusters                | Seeded Force or the optional Force Worker                                                                                                                                                                      | Force distances are approximate. Measure crowding separately.                                                |
| Line up some nodes of a network              | [Organic with rules](#rules-for-a-network): rows, columns, left of, above, types together                                                                                                                      | Rules can add crossings. Pinned nodes and open groups are not considered.                                    |
| Keep a reader's mental map through edits     | Hierarchical with `keepOrder` for a full new arrangement in the known order, Local insertion for new nodes, Incremental or Stable Incremental for pins and local movement, Stable Hierarchy for staged updates | Capture the baseline before the change. Inspect conflicts and movement diagnostics.                          |
| Draw a schema or a plan with right angles    | [Orthogonal](#right-angles-without-a-direction)                                                                                                                                                                | Nodes do not follow the direction of edges. Changed data can give a new picture.                             |
| Route between existing cards                 | Obstacle Router after placement                                                                                                                                                                                | Keeps node positions. Inspect routing diagnostics and fallback edges.                                        |
| Place and route flat measured cards together | Optional ELK Layered with a dedicated Worker                                                                                                                                                                   | Requires separate elkjs and Worker assets. Exact pins reject on preflight.                                   |

With open [groups](../concepts/nested-groups.md#layouts-and-open-groups), use the
hierarchical layout, the automatic one, the orthogonal one or the ELK adapter. All four keep the
group boxes apart. The other built-in layouts ignore groups. In a pipeline, a repair or packing stage
moves nodes without regard to groups. In the hierarchical layout, a group ends
before anything begins that its edges lead to, and it moves out of the way of
other edges that could only run through it. So up to about 1,000 nodes, edges stay
out of foreign groups. The picture gets
taller for that. When groups lead to each other in a circle, up to a tenth of all edges point against the
direction, so that the groups still follow each other. If that is not enough, these
groups share their layers, as do all groups next to `firstLayer`, `lastLayer`
or `sameLayer`. With several hundred nodes, this layout takes about twice as long
when groups are open.

[Compare hierarchy, radial focus and routed cards on one pipeline](../../vanilla/elk-layout/index.html).
The example starts with the built-in hierarchy and loads the ELK Worker on demand.
Its group frame follows membership through all three views. [Structural layout options](../concepts/structural-layouts.md)
cover the available directions, strict/spanning trees, metric rings and packed circles.
For measured separation or packing independent components, compose the existing
no-overlap and component-packing helpers with an explicit placement stage.

For released neighborhoods with verified hard drift/world-axis constraints, use
the opt-in [stable incremental profile](../concepts/stable-incremental-layout.md).
It preserves fixed and controlled coordinates and distinguishes per-job bounds
from deliberately retained sequence baselines.

Create a layout with explicit options, then give it to the engine:

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { createForceLayout } from '@graphspotlight/layouts'

const layout = createForceLayout({
  iterations: 160,
  linkDistance: 110,
  chargeStrength: -240,
  collisionRadius: 28,
  seed: 7
})

const engine = createGraphEngine({ graph, renderer, layout, viewport })

engine.mount(container)
await engine.runLayout({ fitToView: { padding: 56 } })
```

The default distances suit large graphs. For a small graph with labels, use
`createForceLayout({ spacing: 'labels' })` instead of tuning the numbers.

The force layout is bounded and deterministic for the same input, options, and
seed. More iterations usually cost more CPU time. Tune against your own data and
target devices.

## Move smoothly to another layout

Add `animate: true`, and nodes, edges and camera move from the current picture to the
new layout:

```ts
import { createTreeLayout } from '@graphspotlight/layouts'

engine.setLayout(createTreeLayout({ direction: 'LR' }))
await engine.runLayout({ animate: true, fitToView: { padding: 56 } })
```

In the components for React, Vue, Svelte and Angular, pass the same object as
`layoutOptions`. People who prefer reduced motion see the new layout at once.
[Layout and camera animation](../concepts/layout-animation.md) explains what happens
when something interrupts the movement.

## Arrange a part of the graph

With `nodeIds`, a layout arranges only these nodes. The others do not move:

```ts
import { createCircularLayout } from '@graphspotlight/layouts'

await engine.startLayout(createCircularLayout(), {
  nodeIds: engine.getInteractionState().selectedNodeIds,
  animate: true
}).finished
```

- The layout sees the chosen nodes and the edges between them.
- The part keeps its old center. If it would lie on other nodes there, it moves to the
  nearest free place. Without enough room nearby, it takes the place with the fewest
  overlaps.
- Pinned nodes stay in place, also when they are in the list. Unknown and hidden nodes
  are ignored.
- When the picture has routed edges, those between the part and the rest get new
  routes. Edges that the part does not touch keep theirs.
- With [edit commands](editing.md#copy-paste-delete-and-record-moves), one undo
  brings back the old places and routes.

`engine.runLayout({ nodeIds })` does the same with the layout of the engine, and
`startInitialLayout(engine, { rearrange: true, nodeIds })` with the automatic one.
The camera stays where it is unless you pass `fitToView`.
<a href="../../storybook/?path=/story/arrange-part--arrange-selected-nodes-only" target="_self">Try it with a lasso</a>.

## Make room for cards

The engine tells the built-in layouts how large the nodes are, so that circles and
cards do not overlap. For free space around each node, add a padding:

```ts
await engine.runLayout({ measureNodes: { padding: 8 } })
```

In React and Vue, pass the same object as `layoutOptions`.

- Force uses the sizes only when a node has its own size, for example a
  `graphora:nodeSize` attribute, or when you set `measureNodes`.
- Your own layouts get sizes only with `measureNodes`.
- The hierarchical and tree layouts, and Circular with `circles: 'parts'`, also leave
  room for the names under the nodes.
- If you call `layout.run()` yourself, pass the sizes as `geometry`.

The distances you set are minimums:

| Layout   | What grows                                                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Grid     | Each column is as wide as its widest node needs, each row as high as its highest. `cellWidth` and `cellHeight` stay the smallest size. |
| Circular | The circle, until no two nodes overlap. `radius` stays the smallest radius.                                                            |
| Force    | `linkDistance` and `collisionRadius` of each node that needs more. Nodes that still overlap are moved apart at the end.                |

These three layouts leave 16 units between nodes next to each other, in addition
to your padding. Where force has to move nodes apart at the end, only your
padding remains between them. In a circle, nodes kept by
`preserveExistingPositions` do not move and can overlap others.

Force takes about four times as long with measured nodes. For thousands of cards,
use the [Web Worker](#run-custom-and-incremental-layouts-in-a-worker).

For companies, use [the org chart layout](../concepts/structural-layouts.md#organization-charts),
and for families [the family tree layout](../concepts/structural-layouts.md#family-trees).
For trees on rings, [give each subtree its own wedge](../concepts/structural-layouts.md#one-wedge-for-each-subtree).

## Let the graph choose between layers and the usual picture

Data with a clear direction, such as a process or an org chart, is often easier to
read in layers. But layers get wide, and a wide picture hides names.
`createAutoLayout()` tries both and takes the layers only when they cost nothing:

```tsx
import { createAutoLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'

const layout = createAutoLayout({
  onReport: ({ arrangement, reason }) => console.log(arrangement, reason)
})

export const Steps = () => <Graph graph={graph} layout={layout} />
```

It works the same in Vue, Svelte, Angular and with `engine.runLayout()`. `layout.report`
also says what the last run chose:

| `reason`                     | Result                                                                     |
| ---------------------------- | -------------------------------------------------------------------------- |
| `direction`                  | Layers, from left to right or from top to bottom, whichever fits the view. |
| `names`, `zoom`, `crossings` | No layers. They would hide names, get too small or cross many more edges.  |
| `cycles`                     | No layers. At least half of the nodes are in cycles.                       |
| `no-direction`               | No layers. Most edges have `directed: false`.                              |
| `size`                       | No layers. The graph has more than 100 nodes, or no edges.                 |
| `pinned`                     | No layers. They could not leave pinned nodes in place.                     |
| `groups`                     | Layers, because they keep the boxes of open groups apart.                  |
| `previous`                   | The same as before the data changed.                                       |

When data changes, the arrangement stays and nodes keep close to their places. A graph
in which most nodes are new gets a new choice, as does one that grows beyond 100
nodes. `layers` takes options of the hierarchical layout, for example
`{ layers: { direction: 'TB' } }`. The layout never picks a circle, rings or a tree of its
own: in 95 real graphs, none of them was clearly better than both others.
[How we measured that](https://github.com/kwitosse/graphspotlight/blob/main/benchmarks/sota/first-picture/README.md).

Without a `layout`, graphs still get the usual picture described below.
<a href="/storybook/?path=/story/let-it-choose--layers-or-not" target="_self">Try it in Storybook</a>.

## Use the automatic first layout yourself

A graph without positions and without a layout is arranged automatically. The
same layout is available as `createInitialLayout()`, for example to arrange the
graph again after a large change:

```ts
import { createInitialLayout } from '@graphspotlight/layouts'

await engine.startLayout(createInitialLayout(), { fitToView: true }).finished
```

It first places nodes by how many links lie between them, then refines the
result with forces. This leaves fewer folds and crossings than
`createForceLayout()`, which starts from a circle. Nodes that already have
positions are its starting point. Use `createForceLayout()` to tune distances.

When new data replaces a graph that was arranged automatically, the nodes stay
close to where they were. If up to about a fifth of the nodes are new, gone
or linked differently, only nodes near a change move, and all others keep their exact place. Changes to
names or other data move nothing. To get the same with your own
`createInitialLayout()`, pass the old positions:

```ts
const previousPositions = new Map(
  oldSnapshot.nodes.flatMap(({ key, position }) =>
    position ? [[key, position]] : []
  )
)
const layout = createInitialLayout({ previousPositions })
```

The layout finds new and removed nodes by itself. If links or sizes of the other
nodes changed too, name these nodes in `changedNodeKeys`. When nothing else
changed and you leave that out, all nodes may move a little.

The graph components pass the size of their view, so the first picture fills it:
it is wide on a desktop and high on a phone, and parts without a link between
them are packed into that shape. In graphs with up to 100 nodes, nodes also move
apart until their names fit between them. If the view is too small for all names,
only the most important ones show, as in larger graphs. Later changes keep the
angle, and pinned nodes and nodes with positions are never turned. When you run
the layout yourself, pass the size as `viewSize`:

```ts
const { width, height } = engine.getViewport()
const layout = createInitialLayout({ viewSize: { width, height } })
```

### Bring nodes closer together

The automatic layout leaves a lot of room. `compactness` goes from 0 (airy, the
default) to 1 (compact). In a compact picture, nodes appear larger in the same
view and never overlap, but more lines run behind them:

```tsx
<Graph graph={graph} layoutOptions={{ compactness: 0.5 }} />
```

It works the same in Vue, Svelte and Angular. To change it later, arrange the
graph again, here with a button in React:

```tsx
import { useRef } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'

function Team() {
  const view = useRef<GraphRef>(null)
  const tighten = () =>
    view.current?.runLayout({ compactness: 1, animate: true })
  return (
    <>
      <button onClick={tighten}>Closer together</button>
      <Graph ref={view} graph={graph} />
    </>
  )
}
```

In your own code, use `createInitialLayout({ compactness: 0.5 })`. A graph with
1,000 nodes in clusters needs about a third of the area at 0.5 and a ninth at 1,
with 2 and 12 % more crossings. Other layouts ignore `compactness` and have
their own spacing options.
<a href="/storybook/?path=/story/how-compact--closer-together" target="_self">Try it in Storybook</a>.

### How it stays responsive

The work is split into short slices on the main thread, so the page keeps
responding. It needs no worker file. Above 2,000 nodes it merges neighbors into
a smaller graph, arranges that, and undoes the merges step by step. At that
size, existing positions only count when at least a tenth of the nodes have one.

## Right angles without a direction

Edges in a database schema, a class diagram or a network plan often have no main
direction. Layers then make the picture wide and its lines long.
`createOrthogonalLayout` puts linked nodes side by side instead, in any direction:

```ts
import { createOrthogonalLayout } from '@graphspotlight/layouts'

const layout = createOrthogonalLayout({ nodeGap: 40, edgeGap: 12 })
```

- All edges are horizontal and vertical. None runs through another node.
- Each edge has a line of its own. Where many edges run between two nodes, the
  space between the nodes grows.
- Seven or more leaves of one node stand in rows, and their edges share the line
  between the rows. Three or more ways between the same two nodes stand side by side.
  This needs a `nodeGap` of 8 or more.
- Cards can have any size. The engine measures them first.
- Open [groups](../concepts/nested-groups.md) keep apart, and edges go around the
  groups that they have no end in.
- The layout works in short steps, so the page keeps responding. In our measurement,
  68 nodes took about half a second and 2,000 nodes about four seconds.
- It does not read pinned nodes, edge labels or earlier positions, so changed data
  can lead to a new picture. After a drag, the edges of the moved node become
  straight lines. [Turn on `rerouteOnDrag`](../concepts/obstacle-routing.md) to keep
  their right angles.

<a href="/storybook/?path=/story/orthogonal-layout--shop-tables" target="_self">Compare it with layers in Storybook</a>.

This is the database schema of AdventureWorks, with 68 tables and 86 foreign keys:

| Way to right angles                           | Crossings | Bends per edge | Area per node |
| --------------------------------------------- | --------: | -------------: | ------------: |
| Hierarchical with `edgeRouting: 'orthogonal'` |        51 |           1.88 |          20.1 |
| Automatic layout, then the obstacle router    |        13 |           0.95 |          13.9 |
| `createOrthogonalLayout`                      |        12 |           0.59 |          14.1 |

Area is counted in node areas. In nine graphs with 60 to 120 nodes, it had about as
many crossings as the second way, but fewer bends in all of them and a
smaller picture in eight. `node benchmarks/sota/orthogonal.mjs` repeats the
measurement.

Use the hierarchical layout when the direction matters, and for flows that split
and join again. It draws those with no or few crossings: none in four of six
flows with 15 to 120 steps, and 4 and 10 in the other two.

## One circle per part

`createCircularLayout` places all nodes on one circle. Many networks consist of
several rings that hang together at single links, and one circle hides them. With
`circles: 'parts'`, each ring gets a circle of its own:

```ts
import { createCircularLayout } from '@graphspotlight/layouts'

const layout = createCircularLayout({ circles: 'parts' })
```

- A part is a set of nodes that stays connected when any one of them is removed.
  So a link between two circles, or a node on two of them, is a weak spot of the
  network.
- Branches stand on the outside of the circles.
- The circles are as small as their nodes allow, so `radius` cannot be set. Without
  a `startAngle`, the picture turns until it fits a view best.
- In a circle with many links, a line can pass behind the nodes between its two ends.

In an example with 68 nodes, three rings and five small trees, 11 pairs of lines
cross, all of them inside a ring. On one circle, it is 115.

<a href="/storybook/?path=/story/network-rings--circle-per-ring" target="_self">Try it in Storybook</a>.

## Rules for a network

`createOrganicLayout` arranges a network much like the automatic layout, and
follows rules for the nodes that you name:

```ts
import { createOrganicLayout } from '@graphspotlight/layouts'

const layout = createOrganicLayout<{ kind: string }>({
  rows: [['orders-db', 'users-db', 'archive']],
  leftToRight: [['website', 'gateway', 'orders-db']],
  together: 'kind'
})
```

| Option        | Meaning                                                         |
| ------------- | --------------------------------------------------------------- |
| `rows`        | The nodes of a list stand on one horizontal line                |
| `columns`     | The nodes of a list stand on one vertical line                  |
| `leftToRight` | Each node of a list is left of the next one, at any height      |
| `topToBottom` | Each node of a list is above the next one, anywhere to the side |
| `together`    | Nodes with the same value in this field stay close              |
| `shapes`      | Which [patterns](#stars-chains-and-rings) get a clear shape     |
| `leafOrder`   | The order of the leaves around their hub                        |

- The first four options take lists of node IDs. A row has no order of its own. To
  sort it, name the same nodes in `leftToRight`. Lists that share a node share its line.
- Rows, columns and order always hold, and nodes never overlap.
- `together` is a wish. It draws no box, the other rules win, and nodes without a
  value are free. For a circle around each group, use the
  [cluster layout](../concepts/diagram-layouts.md#groups-and-networks).
- IDs that are not in the graph have no effect. Rules that contradict each other
  throw an error when you create the layout, and the message names the nodes.
- `nodeGap` and `linkDistance` set the space between nodes and the length of an edge.
- An edge between two nodes of a row runs behind the nodes that stand between them.
- The layout does not read pinned nodes, open groups or earlier positions, so
  changed data can lead to a new picture.

<a href="/storybook/?path=/story/organic-rules--line-up-in-a-network" target="_self">Turn the rules on and off in Storybook</a>.

### Stars, chains and rings

Real networks contain hubs with many leaves, long chains and rings.
`createOrganicLayout` finds them and gives each a clear shape:

- **Stars:** four or more nodes that only link to one hub stand evenly around it,
  with room for the other links of the hub. More than 24 links take two or more circles.
- **Chains:** three or more nodes in a row follow an even curve or a straight line.
  If something is in the way, the chain keeps its course and only loses its kinks.
- **Rings:** four or more nodes in a circle stand on one, and everything that hangs on
  them stays outside.

This is on by default and changes nothing in a graph without such patterns. Sort the
leaves of each hub by type or by a number with `leafOrder`:

```ts
import { createOrganicLayout } from '@graphspotlight/layouts'

const layout = createOrganicLayout<{ kind: string }>({
  shapes: ['stars', 'rings'], // Leave out to get chains, too. false turns all off.
  leafOrder: 'kind'
})
```

- Leaves go around their hub clockwise. Without `leafOrder`, `together` sorts them.
- Nodes that `rows`, `columns`, `leftToRight` or `topToBottom` name are never part of a shape.
- A hub that has more links into the network than leaves is no star, and a ring needs
  room outside for what hangs on it. Such parts look as they did without shapes.
- Up to 1,000 edges, the layout tries up to four pictures and keeps the one with the fewest
  crossings. Large stars need more space than a dense heap of leaves.

<a href="/storybook/?path=/story/organic-shapes--office-network" target="_self">Turn the shapes on and off in Storybook</a>.

In nine graphs with 64 to 157 nodes, shapes added no crossings, and in one they took one
away. In a mix of 53 graphs they took 40 to 50 % more time. `node benchmarks/sota/organic-rules.mjs` repeats
the count.

### What rules cost

Rules can add crossings. We measured nine graphs with 64 to 157 nodes and gave the
rules to their busiest nodes, which are the hardest to move:

| Rules                                             | Typical change of crossings |
| ------------------------------------------------- | --------------------------: |
| Five nodes on one line                            |                       +25 % |
| A row of four and a column of four                |                       +29 % |
| Four from left to right, three from top to bottom |                        +7 % |

`together` depends on your data. If most edges stay within a type, it adds almost no
crossings. If most lead from one type to another, it can add several times as many:
in a grid without any crossing, there were 216. `node benchmarks/sota/organic-rules.mjs`
repeats the measurement.

## Frame what is drawn, not only node centers

`fitToView: true` frames whole nodes and their labels after a layout, and so does
`engine.fitToView()` without options. Fit options
frame node positions by default. Positions are node centers, so edge nodes and
the labels under them can end up partly outside a small canvas whatever padding
you pick. Ask for the rendered extent, too:

```ts
await engine.runLayout({ fitToView: { padding: 24, extent: 'rendered' } })
engine.fitToView({ padding: 24, extent: 'rendered' }) // reframe later
```

`extent: 'rendered'` includes each visible node at its resolved size (styles,
themes and measured HTML nodes) plus its label below it. Labels keep their
screen size while bodies scale with zoom, so the Engine searches the largest
zoom that keeps both inside the padded viewport. Label width is estimated, not
measured, so keep some padding. After a layout, the fit stops at zoom 1.25, or at
zoom 2 with options of your own. `maxZoom` sets another limit. Options without `extent`
use `extent: 'positions'`, and React accepts the same options in `fitToViewOnLayout`
and `fitToView()`. Add `nodeIds` to show only some nodes, up to zoom 1.25.

## Switch layouts in an existing vanilla view

An engine's configured layout does not have a setter. Run another layout against
the current snapshot and apply its result:

```ts
import { createHierarchicalLayout } from '@graphspotlight/layouts'

const layout = createHierarchicalLayout({
  direction: 'LR',
  rankSpacing: 120,
  nodeSpacing: 72
})
const result = await layout.run(engine.snapshot())

engine.applyLayoutResult(result, {
  fitToView: { padding: 56 }
})
```

Hierarchical directions are `TB`, `BT`, `LR`, and `RL`. Cycles are accepted, but
their edges cannot all follow the requested rank direction.

Nodes with the same parent stand in the order of your data, from left to right or
from top to bottom, unless another order has fewer crossings. This does not apply
to a graph with open groups.

Parts of the graph that no edge connects are arranged in rows. Set
`packComponents: false` to place all of them side by side.

### Keep the order when data changes

By default, the same graph always gets the same picture, and a changed graph can
get a very different one. Use `keepOrder` when people watch the data change:

```ts
const layout = createHierarchicalLayout({ direction: 'LR', keepOrder: true })
```

Each new run in an engine, and so in every framework component, then follows the
picture before. Nodes that stay in the same layer keep their order, cycles keep
their direction, and separate parts keep their place. A new node goes next to
its neighbors. Nodes that people have dragged count with their new place. This
also works with open groups and right-angled edges.

Nodes can still move to make room, and a node changes its layer when a new edge
asks for it. The picture can have more crossings than a new one. In very rare
cases two nodes swap, when parts of the graph need room.
<a href="/storybook/?path=/story/keep-order--stable-hierarchy" target="_self">Compare both in Storybook</a>.

To start anew, run a layout without the option or another layout. If you call
`run()` yourself, pass the positions of the last result:

```ts
const next = layout.run(engine.snapshot(), {
  previousPositions: result.positions
})
```

After many changes, a picture that keeps its order can have several times the
crossings of a new one. `tidyWhenIdle` removes them step by step while nobody
uses the graph. It is off until you call it:

```ts
import { tidyWhenIdle } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createTidyLayout
} from '@graphspotlight/layouts'

const layout = createHierarchicalLayout({ keepOrder: true })
const stop = tidyWhenIdle(engine, {
  // The same layout that the graph uses.
  layout: createTidyLayout(layout),
  idleMs: 3000
})
```

Each step finds a new place for up to 24 nodes with many crossings. All others
keep their order and only move to make room, by at most 0.3 edge lengths on
average. `maxMove` changes that. Using the graph starts the waiting time again.
Without `tidyWhenIdle`, run `engine.startLayout(createTidyLayout(layout), { animate: true })`
for a single step, for example from a button. Pinned nodes keep their place.
<a href="/storybook/?path=/story/tidy-up--quiet-moments" target="_self">Try it in Storybook</a>.

The automatic layout has another problem after many changes: nodes that belong
together can be far apart. `createTidyPartsLayout` solves it:

```ts
import { tidyWhenIdle } from '@graphspotlight/engine'
import { createTidyPartsLayout } from '@graphspotlight/layouts'

const stop = tidyWhenIdle(engine, { layout: createTidyPartsLayout() })
```

Each step takes a part of the graph that no edge connects to the rest, arranges
it anew and puts it back in its place, turned the way it was. Small parts share a
step. Smaller parts in the way move aside, and everything else stays. A part only
changes when its distances or its crossings get better, and neither gets much
worse.

After 100 changes to 5,000 nodes in clusters, distances fitted the graph 2.8
times worse than in a new picture. Tidying brought that to 1.5 times, with a
third fewer crossings than in a new picture, in 9 to 12 steps. At 1,000 nodes it
went from 1.5 times to the level of a new picture. These are averages of six
series.

A large part moves as a whole, by a few edge lengths. If that is too much, set
`maxMove`, for example to 0.3: parts that would move all nodes by more than 0.3
edge lengths on average then stay as they are. Parts with a pinned node and
graphs with open groups stay as they are as well. When the graph uses another
layout, pass that as the first argument.
<a href="/storybook/?path=/story/tidy-parts--after-many-changes" target="_self">Try it in Storybook</a>.

To leave all known nodes exactly where they are, use
[`graphUpdatePolicy="preserve"`](common-tasks.md#load-more-data-without-moving-the-graph)
instead.

### Rules for layers and order

Name the nodes that matter, and the layout arranges the rest around them:

```ts
const layout = createHierarchicalLayout({
  firstLayer: ['web', 'app'],
  lastLayer: ['database', 'archive'],
  sameLayer: [['primary', 'replica']],
  nodeOrder: [['database', 'archive']],
  mainPath: ['web', 'api', 'orders', 'database']
})
```

- `firstLayer` and `lastLayer` put nodes at the start or the end. Other nodes can
  be there as well.
- `sameLayer` takes lists of nodes that stand side by side. An edge between them
  runs inside the layer.
- `nodeOrder` takes lists of nodes that keep this order wherever they share a
  layer, from left to right or from top to bottom.
- `mainPath` puts nodes on one straight line, such as the usual way through a
  process.

A rule wins over the direction of an edge, so an edge into the first layer runs
backward. Cycles, bent edges and right angles work as before. Nodes that a rule
names end up in one picture, even when no edge connects them. Ids that are not in
the graph have no effect. Rules that contradict each other throw an error when
you create the layout.

Two rules can also fail because of the data: a main path cannot be straight when
two of its nodes share a layer, and an open group stays in one piece even when
the main path or the order would tear it apart. Ask for such conflicts after a
run:

```ts
import { findLayoutRuleConflicts } from '@graphspotlight/layouts'

const { positions } = layout.run(engine.snapshot())
for (const { rule, nodeIds, message } of findLayoutRuleConflicts(
  layout.options,
  positions
))
  console.warn(rule, nodeIds, message)
```

With `maxLayersPerRow` or `groupDirections`, only the main path is checked.

The picture can have more crossings than one without rules. An edge label inside a layer gets no extra room.
<a href="/storybook/?path=/story/layer-rules--set-rules" target="_self">Try the rules in Storybook</a>.

### Pinned nodes in the hierarchical layout

The layout arranges the other nodes around [pinned ones](./common-tasks.md#pin-nodes-so-that-they-stay-in-place).
A pinned node takes its layer along, its neighbors move with it, and nothing covers
it. When the pins still fit the usual picture, the picture looks the same as without them.

Pins win over everything else. When a node is pinned above one that leads to it, the
edge runs backward. Ask for such contradictions after a run:

```ts
import { findLayoutRuleConflicts } from '@graphspotlight/layouts'

const { nodes, edges } = engine.snapshot()
const positions = nodes.flatMap(({ id, key, position }) =>
  position ? [{ id, key, position }] : []
)
const pins = { pinnedNodeIds: engine.getPinnedNodeIds(), edges }
for (const { nodeIds, message } of findLayoutRuleConflicts(
  layout.options,
  positions,
  pins
))
  console.warn(nodeIds, message)
```

It names two pinned nodes that are in the wrong order, that leave no room for the
nodes between them, or that contradict `sameLayer`, `firstLayer` or `lastLayer`.
Edges of a cycle do not count.

- Two pinned nodes can cover each other. The layout never moves them.
- With open groups, the layout runs as usual. The picture is then moved to the
  pins, and nodes that would be covered move aside.
- `maxLayersPerRow` has no effect when the pins do not fit the usual picture.
  With it or `groupDirections`, contradictions of pins are not reported.
- A main path stays straight only as far as the pins allow.
- A run takes about twice as long when the pins do not fit the usual picture.

<a href="/storybook/?path=/story/react-building-blocks--pins" target="_self">Drag and pin nodes in Storybook</a>.

### Long chains and many leaves

```ts
const layout = createHierarchicalLayout({
  direction: 'LR',
  maxLayersPerRow: 8,
  maxLeavesPerLayer: 6
})
```

With `maxLayersPerRow`, a graph with more layers continues in the next row, like a
text. With `TB` and `BT`, it continues in the next column. The layout cuts where
the fewest edges pass, and those edges run around the end of the row. This suits
long chains. In a dense graph, many edges have to go around. The option has no
effect in a graph with open groups.

With `maxLeavesPerLayer`, a node with more leaves than this gets them as a block
of several rows instead of one long layer. A leaf is a node with a single edge.
Leaves with an edge label and leaves that a rule names stay outside the block.
<a href="/storybook/?path=/story/fold-layers--fit-long-shapes" target="_self">Compare both in Storybook</a>.

Together with `keepOrder`, nodes keep their order in their layer. With
`maxLayersPerRow`, a cycle can change its direction when data changes, and a new
node can move the cut between two rows.

### Right-angled edges

```ts
const layout = createHierarchicalLayout({ edgeRouting: 'orthogonal' })
```

All edges then run with right angles, and edges from or to the same node share a
line until they branch off. Edges without a direction and edges in a cycle work
too. The default `'direct'` draws a straight line where no node is in the way.
`'octilinear'` does the same as `'orthogonal'`, with lines at 45 degrees instead of
corners.

If your graph has no main direction, see
[right angles without a direction](#right-angles-without-a-direction).

### One line for several edges

Right-angled edges to the same node already share the last stretch. With
`sharedLines`, they join earlier and run along one line through several layers:

```ts
const layout = createHierarchicalLayout({ sharedLines: 'target' })
```

`'target'` joins edges that end at the same node, `'source'` keeps edges together
that start at the same node, and `'both'` does both. A list gives a node several
lines, each with its own place at the node:

```ts
const layout = createHierarchicalLayout({
  sharedLines: [
    { end: 'target', edges: ['read-1', 'read-2'] },
    { end: 'target', edges: ['write-1', 'write-2'] }
  ]
})
```

The option turns on right angles. Every edge keeps a part of its own, where hover
and click find it. Of parallel edges between the same two nodes, only the first one
joins. An edge does not make a long detour for a shared line. For nodes that you
place yourself, [the router has the same option](../concepts/obstacle-routing.md#one-line-for-several-edges).

### Edge labels

Labeled edges get enough room between the levels, so that a label does not lie on
a card. The room is estimated from the text. Very long labels can still overlap.

### Long edges

When the engine runs the hierarchical layout, an edge that would pass behind
another node gets bend points and goes through the gaps between the nodes. It
takes a short way with few bends, stays beside other edges and does not add
crossings for a shorter way.
Edges with a clear straight line stay straight. With `TB` and `BT`,
self-loops go beside their node, because edges arrive at the top.
Bent edges are drawn with straight segments and rounded bends, also when the edge style asks for a
curve.

If a node moves later, for example in a drag, only its own edges become straight
again. The other bent edges keep their shape. They do not react to a node that
is dropped on top of them. Run the layout again to refresh all edges.

To draw every edge straight, turn the bend points off for a run:

```ts
await engine.runLayout({ output: { edgeRoutes: 'ignore' } })
```

In React and Vue, pass the same object as `layoutOptions`. When you call
`layout.run()` yourself, as in the example above, ask for the bend points with
`layout.run(snapshot, { output: { edgeRoutes: 'if-supported' } })`.

## Add a no-overlap pass

`applyNoOverlap()` separates point positions by a global minimum distance. It
does not account for variable node shapes, labels, component packing, or edge
crossings.

```ts
import { applyNoOverlap, createGridLayout } from '@graphspotlight/layouts'

const grid = createGridLayout({
  columns: 4,
  cellWidth: 70,
  cellHeight: 58
}).run(engine.snapshot())

const separated = applyNoOverlap(grid, {
  minimumDistance: 72,
  iterations: 10
})

engine.applyLayoutResult(separated, {
  fitToView: { padding: 56 }
})
```

For variable node sizes, `applyMeasuredNoOverlap(snapshot, candidate, geometry)`
uses measured padded rectangles instead. It returns a `result` for
`engine.applyLayoutResult()` and `diagnostics` that distinguish separation,
remaining overlap and a work limit. It does not place labels or update routes.
[Try crowding and separating measured nodes](../../vanilla/layout-geometry/index.html)
and inspect the [measured no-overlap API](../api/reference/functions/_graphspotlight_layouts.applyMeasuredNoOverlap.html).

## Keep React layout identity stable

A built-in layout runs again only when its options change, so you can create it
inline. Memoize layouts that take callbacks and your own layouts, because a new
object runs them again.

```tsx
import { Graph } from '@graphspotlight/react'

const layout = useMemo(
  () =>
    mode === 'hierarchical'
      ? createHierarchicalLayout({ direction: 'LR' })
      : createForceLayout({ iterations: 160, seed: 7 }),
  [mode]
)

return (
  <Graph
    graph={graph}
    layout={layout}
    fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
    style={{ height: 400 }}
  />
)
```

For CPU-heavy browser force runs, `createBrowserWorkerForceLayout()` uses the
bundled module Worker. All Worker adapters come from the
`@graphspotlight/layouts/browser` subpath, so apps that only use CPU layouts ship no
Worker files. The application owns that layout and must call its
`dispose()` method when finished; destroying an engine does not dispose a layout
that may be shared.

## Run the hierarchical layout in a Worker

When the engine or a component runs it, the hierarchical layout works in short
slices. The page can react and draw in between, also with thousands of nodes, and
needs no Worker. `layout.run()` computes everything at once. If you call the
layout yourself, use `await layout.runInSlices()` for the same picture in slices.
Only an arrangement with open groups still runs in one go.

To keep the work off the main thread, `createBrowserWorkerHierarchicalLayout()`
takes the same options and gives the same picture, but computes it in a bundled
module Worker:

```ts
import { createBrowserWorkerHierarchicalLayout } from '@graphspotlight/layouts/browser'

const layout = createBrowserWorkerHierarchicalLayout({ direction: 'LR' })
// Later, when no graph uses the layout any more:
layout.dispose()
```

A new Worker starts for every run. With
`ownership: 'shared'`, one Worker stays ready until `dispose()`.

## Run custom and incremental layouts in a Worker

`createBrowserWorkerIncrementalLayout()` runs the same solver as
`createIncrementalLayout()` in a bundled module Worker. Fixed and controlled
keys are protected: a reply that moves them is rejected.

Your own layout runs off the main thread through `createBrowserWorkerLayout()`
plus `serveLayoutWorker()` inside your Worker module. Keep the `new Worker(...)`
call in application source so your bundler emits the Worker chunk:

```ts
// main.ts
import { createBrowserWorkerLayout } from '@graphspotlight/layouts/browser'

const layout = createBrowserWorkerLayout<Service>({
  name: 'lanes',
  // Runs on the main thread. Only these scalars cross the boundary.
  nodeFields: (node) => ({ column: node.data!.teamIndex }),
  options: { gap: 60 },
  timeoutMs: 10_000,
  createWorker: () =>
    new Worker(new URL('./lane-worker.ts', import.meta.url), { type: 'module' })
})

// lane-worker.ts
import { serveLayoutWorker } from '@graphspotlight/layouts'

serveLayoutWorker(self, (input) => ({
  positions: input.snapshot.nodes.map((node, row) => ({
    id: node.id,
    key: node.key,
    position: { x: Number(node.fields?.column) * 60, y: row * 60 }
  })),
  bounds: null
}))
```

Without `capabilities`, the engine gives your layout neither groups nor label
sizes nor the last picture. Name what it reads, such as
`capabilities: { groups: true, edgeRoutes: true }`, and pass the fields on.

The Worker receives a plain DTO: source ids and keys, finite positions,
`needsLayout`, edge endpoints, measured geometry when the layout declares it,
the output request and your plain `options`. Application `data`, attributes,
accessor functions and the AbortSignal are never structured-cloned, so business
objects holding functions do not cause a `DataCloneError`. Inside the Worker,
`createLayoutInputFromWorkerDto()` rebuilds a `LayoutInput` (compiled `fields`
become `attributes`) for running an existing `GraphLayout` unchanged.

Ownership decides what cancellation means:

| `ownership`         | Worker lifetime                     | Cancel, timeout, supersession, engine abort                                                                                         |
| ------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `per-run` (default) | One Worker per run                  | The Worker is terminated, so CPU work stops                                                                                         |
| `shared`            | One reused Worker until `dispose()` | A `cancel` message aborts the Worker-local signal. Work stops only when your handler yields and checks it; late replies are ignored |

An ignored reply is not stopped CPU work. Synchronous Worker code runs to
completion unless the Worker is terminated, and accessors such as `nodeFields`
run on the calling thread, where no AbortSignal can interrupt them. The
main-thread `IncrementalLayout` yields in chunks but still computes on the main
thread; only the Worker variants are off-main-thread. Progress is not reported
through this promise contract; use the continuous simulation API for progress.

Source, view and newer-run guards in the engine still decide whether a result
is applied. The application owns every Worker layout and must call `dispose()`.

See the [layouts API](../api/reference/modules/_graphspotlight_layouts.html),
especially `GraphLayout`, the built-in option types, and `applyNoOverlap`.

## Route around measured obstacles

After placing nodes, use [obstacle-aware routing](../concepts/obstacle-routing.md)
to produce orthogonal connections without moving the graph. The
[routing example](../../vanilla/obstacle-routing/index.html) demonstrates detours,
parallel lanes, loops and reuse of valid paths after dragging. Inspect per-edge
diagnostics: impossible or budget-limited routes retain the renderer fallback.

The hierarchical layout already leads long edges past other nodes, and draws
[right angles](#right-angled-edges) with `edgeRouting: 'orthogonal'`. For lanes
for parallel edges and a report for each edge, combine its positions with a
routing stage. Let Canvas place labels against the routes and measured node bodies.

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createHierarchicalLayout,
  createLayoutPipeline,
  createObstacleRouter
} from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const router = createObstacleRouter()
const layout = createLayoutPipeline({
  positions: { layout: createHierarchicalLayout({ direction: 'LR' }) },
  routing: router
})
const renderer = new CanvasGraphRenderer({ labels: { mode: 'placement' } })
const engine = createGraphEngine({ graph, renderer })

await engine.startLayout(layout, {
  measureNodes: { padding: 8 }
}).finished
```

At teardown, dispose the router and engine. When a supplied label center is
blocked at the current zoom, Canvas tries the label owner's candidates.
Inspect `renderer.getLabelPlacements()` for `fallback: 'owner'` when one fits,
or a conflict when none does. [Automatic label placement](../concepts/automatic-label-placement.md)
describes the collision checks.

For explicit local route and label repair after an edit, see
[`engine.createLocalArtifactRepair()`](../local-artifact-repair.md).

## Use the optional ELK Layered adapter

`@graphspotlight/layout-elk` maps measured GraphSpotlight boxes to
[ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html)
and returns positions plus center-anchored orthogonal or polyline edge routes.
The SDK adapter takes elkjs as an optional peer. The Vanilla ELK
example and Storybook arrangement recipe bundle it in their browser workers
and link to the source and notices. Install `elkjs` yourself (EPL-2.0 or
GPL-3.0-or-later) and pass an instance, ideally running in a Worker.

```ts
import {
  createElkLayout,
  createElkWorkerEngine
} from '@graphspotlight/layout-elk'

// elk.worker.ts:
//   import ELK from 'elkjs/lib/elk.bundled.js'
//   import { serveElkLayoutRequests } from '@graphspotlight/layout-elk'
//   serveElkLayoutRequests(self, new ELK())
const worker = new Worker(new URL('./elk.worker.ts', import.meta.url), {
  type: 'module'
})
const elk = createElkWorkerEngine(worker)
const layout = createElkLayout({
  elk,
  direction: 'LR',
  edgeRouting: 'orthogonal'
})
await engine.startLayout(layout, {
  measureNodes: { padding: 10 },
  fitToView: true
}).finished

// When the application closes this view:
elk.dispose()
worker.terminate()
```

The edges follow the ELK routes without further options. For straight lines, run
it with `output: { edgeRoutes: 'ignore' }`.

Open groups get their own box, also inside each other. `ports` fixes the ends of
edges to a side of their node, and `layoutOptions` passes other options to ELK:

```ts
const layout = createElkLayout({
  elk,
  direction: 'LR',
  ports: (edgeId) =>
    edgeId === 'errors' ? { source: 'bottom', target: 'top' } : undefined,
  // Breaks a long chain into rows.
  layoutOptions: {
    'elk.layered.wrapping.strategy': 'MULTI_EDGE',
    'elk.aspectRatio': 1.6
  }
})
```

The [ELK adapter API](../api/reference/modules/_graphspotlight_layout-elk.html)
describes all of them.
Exact pins are reported by `preflightElkLayout()` as unsupported before ELK runs. The built-in hierarchical layout also draws [right-angled edges](#right-angled-edges)
and ships without the roughly 1.5 MB ELK Worker. Compare both in
the [ELK Layered example](../../vanilla/elk-layout/index.html).

## Preview before applying

Use `engine.startLayoutPreview(layout)` to inspect a candidate without changing
committed positions. Await `ready`, then offer Apply or Discard. The Engine keeps
the camera and source data intact, and picking/rendered exports use the shown
candidate. A guarded, one-shot Restore returns to prior positions only while the
source/view/geometry basis still matches.

[Read the preview workflow and limits](../layout-preview.md), including
camera-only animation, drag/pin supersession, source versus rendered exports and
fallback routes/labels. The same Engine workflow powers both the
[Vanilla](../../vanilla/layout-updates/index.html) and
[thin React](../../react/layout-updates/index.html) examples.
