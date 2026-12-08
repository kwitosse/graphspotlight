---
sidebar: false
title: Compare graph visualization libraries
description: Compare GraphSpotlight with commercial yFiles for HTML and Linkurious Ogma.js, plus open-source alternatives for graph editing and analysis.
---

# Compare graph visualization libraries

Choose a library around the task your users do most often. A service dependency
explorer, a workflow editor and a headless analysis pipeline put different
demands on the graph.

## Compare commercial SDKs

- [GraphSpotlight vs yFiles for HTML](./yfiles.html) compares a dependency
  investigation with a commercial SDK for diagram editing, advanced layout and
  vendor support.
- [GraphSpotlight vs Ogma.js](./ogma.html) compares service investigations with
  the commercial Linkurious SDK for grouping, transformations and graph exploration.

## Open-source comparisons

- [GraphSpotlight vs React Flow](./react-flow.html) compares inspecting
  dependencies from app data with authoring workflows through interactive React
  nodes and connection handles. The React Flow library is MIT-licensed.
- [GraphSpotlight vs Cytoscape.js](./cytoscape.html) compares a dependency
  explorer with an MIT-licensed toolkit for network visualization and headless
  graph analysis.

## Try GraphSpotlight

Open the [Dependency Explorer](../../react/explorer/index.html), find
**Orders**, and follow its directed connection to **Payments**. Then open
[What-if Reachability](../../vanilla/what-if/index.html) and remove both sample
load balancers in a scenario. The demo identifies services the Storefront can
no longer reach and lets you discard the scenario to restore the original view.

GraphSpotlight provides a TypeScript engine, Canvas rendering, layout and
selection for application-owned data. The app supplies data access, business
rules and its own UI. See [preview status](../project-status.md) for the
available packages, install path and support limits.

## How to evaluate

Use the same representative data, task and target devices for each tool. Check
whether users can read edge direction, find the right item and retain context
when data changes. For an editor, include creating and reconnecting an edge.
For analysis, include a known result and verify it independently. The GraphSpotlight project writes these comparisons using maintainers'
documentation and runnable GraphSpotlight examples.

See also [GraphSpotlight vs Sigma.js](./sigma.html).
