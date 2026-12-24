---
title: How a Graph Engine, Renderer and Layout Work Together
description: Follow data from your records to a graph on screen and see what the engine, the Canvas renderer, layouts and your app each do.
aside: false
---

# How it works

A checkout fails. Which service should you inspect first?
[Open the dependency explorer](../../react/explorer/index.html), select **Orders** and choose **Trace Orders → Payments**. Here’s how the app turns those records into a map you can investigate.

<ol class="graph-flow" aria-label="From application data to a selection in the app">
  <li><strong>Your app supplies the records</strong><span>Your app decides which records to share. Stable IDs connect Orders to Payments with a directed edge.</span></li>
  <li><strong>The store holds the source graph</strong><span>The engine uses a new or existing store. Filters and groups change the view while the source records stay available.</span></li>
  <li><strong>A layout places the services</strong><span>Supply positions or run a layout. A left-to-right hierarchy shows which service calls the next one.</span></li>
  <li><strong>Canvas draws the view</strong><span>The renderer draws the visible network. Users can select a service on the map or use the explorer’s keyboard-accessible list.</span></li>
  <li><strong>Your app responds</strong><span>Use the selection to look up a record. The explorer shows the protocol and purpose of the call to Payments.</span></li>
</ol>

## What you can change independently

- **The interface.** Use the [engine directly](./engine-lifecycle.md) or connect it through [React](./react.md) or [Vue](./vue.md). Your app owns the inspector, access rules and persistence. The engine can also run without a renderer.
- **The layout.** Choose a [layout](../guides/layouts.md) or provide your own. GraphSpotlight includes its own layouts and integrations with Dagre and D3 Force. The [map example](../guides/geographic-infrastructure.md) uses a separate MapLibre map owned by the app.
- **The update policy.** [Reconcile by ID](./data-reconciliation.md) when a fresh result arrives. Decide [which nodes may move](./layout-updates.md) so a change to one service need not rearrange the entire view.

## What changes when a link closes?

[Open the depot example](../../vanilla/what-if/index.html) and choose **Disable S → A**. The highlighted route to T switches from **S → A → T** (2 minutes) to **S → B → T** (5 minutes). Select **Reset scenario** to restore the original route.

The example defines the six links, travel times and capacities. GraphSpotlight’s [analysis functions](./graph-investigations.md#what-if-reachability) check reachability (`analyzeWhatIf`), find the fastest route (`weightedShortestPath`) and compute capacity for one destination (`maximumFlow`). These results describe the sample network only.

## Keep the view readable

Give keyboard focus a distinct outline so users can move it without losing their selection. Label edges with direction and units. Keep important details beside the graph so touch and keyboard users can read them without a tooltip. If a route disappears, name the unreachable destination and offer a reset.

## Try another question

[Who needs to respond to an outage?](../../vanilla/team-lanes/index.html) Follow dependencies across teams.
[Where does a cycle start?](../../vanilla/dependency-flow/index.html) Trace it and save the view.
For the full integration contract, see [SDK boundaries](./sdk-boundaries.md).
