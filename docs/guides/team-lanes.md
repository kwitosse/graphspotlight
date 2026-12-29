---
title: Swimlane Layout for Service Dependencies
description: Arrange services in lanes by owning team and in columns by dependency stage, to see who owns what and what it depends on.
---

# Arrange services in team lanes

Use this recipe when people ask "who owns this, and what does it depend on?"
Each **lane** is a business category such as an owning team or a network zone.
Each **column** is a dependency stage computed by `ConstrainedDagLayout`. The
two axes stay independent: the team decides the band, the dependency graph
decides the column.

The recipe is application-owned code in
`examples/shared/team-lanes.ts`,
not a GraphSpotlight package export. Copy it into your application and adapt it. It
imports only public `@graphspotlight/layouts` APIs and one renderer type, so it works
with Vanilla and with the thin React wrapper alike, without a backend store.

Try [the team lanes example](../../vanilla/team-lanes/index.html).

## Walkthrough: who do we page when a service fails?

1. Open the example. Services are grouped into Platform, Payments, Checkout,
   Data & Reporting, and a dashed **No owner** lane for a service whose team
   field is empty.
2. Click `postgres`. The impact panel lists every downstream service, grouped by
   team, and the canvas outlines them. Because lanes follow ownership, the
   affected teams are the bands that light up.
3. The lane list under the canvas explains the categories: their order,
   counts, which lane is empty and which one collects missing owners.

## Use it

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { createLaneBandLayer, createTeamLaneLayout } from './team-lanes'

const lanes = createTeamLaneLayout<Service>({
  lane: (node) => node.data?.team, // null/undefined/'' → missing lane
  laneOrder: ['platform', 'payments', 'checkout', 'data'],
  laneLabel: (id) => labels[id] ?? id,
  missingLane: { id: 'unassigned', label: 'No owner', position: 'end' },
  direction: 'LR', // or 'TB'
  rankGap: 56,
  laneGap: 12,
  headerSize: 34,
  laneInset: 14
})
const renderer = new CanvasGraphRenderer<Service>()
const engine = createGraphEngine({ renderer, layout: lanes, graph })
renderer.addLayer(createLaneBandLayer(() => lanes.getLaneGeometry()))
engine.mount(container)
engine.updateNodeMeasurements(sizes)
engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))
await engine.runLayout({ fitToView: { padding: 24 } })
```

`getLaneGeometry()` returns lane rectangles, header rectangles, stage spans,
cross-lane edge keys, undeclared and empty lanes, and missing-owner node keys.
This geometry lives next to the graph, not inside it: no lane node, attribute or
data field is written into your source model.

## What stays stable

- **Order.** Declared lanes come first in your order, then categories found only
  in the data (code-unit order, reported as `undeclaredLaneIds`), then the
  missing lane. Within a cell, the optional `nodeOrder` accessor wins, then the
  DAG's deterministic rank order.
- **Filters.** Declared lanes stay visible while empty, so hiding a team leaves
  the other lanes where they were.
- **Insertions.** With `stableInsertion` (default on), the last successful run
  becomes a `prefer` hierarchy baseline. An added service keeps earlier stages
  and sibling order. Removing or recreating nodes, or changing the visible view,
  falls back to a fresh deterministic run; call `resetBaseline()` to force one.
- **Resize.** Lanes and stage columns use measured bodies plus padding. A taller
  card grows only its own lane. Reserve label space with bottom padding so
  labels below a card do not reach the next header.

## What it rejects, with an explanation

- Incompatible dependency stages (for example an exact stage that violates an
  edge) throw `DagConstraintError` from the composed DAG layout. The engine keeps
  the previous arrangement.
- `maxLaneSize` caps a lane's cross-axis size; a lane that needs more throws
  `LaneLayoutError` with `kind: 'space'`, the lane id and its node keys.
- Coordinate pins (`fixedNodeKeys`, `controlledNodeKeys`) throw
  `kind: 'unsupported'`: positions are derived from team and stage. Fix a stage
  with `dag.constraints.layers` instead.
- Cycles and undirected edges are rejected by the DAG layout as usual.

## Limits

This is a recipe, not a swimlane editor. For lanes that people move and resize, use
[lane tables](lane-tables.md). It returns positions only (no edge
routing or label placement), does not minimize edge crossings, and does not
nest lanes. Cross-lane edges are reported so you can style or route them in a
later explicit stage.
