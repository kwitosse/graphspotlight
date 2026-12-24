---
title: Interactive Dependency Graph in React
description: 'Build a dependency explorer in React: search services, trace a path, filter without losing context and inspect a connection.'
---

# Explore a dependency graph

The dependency explorer is GraphSpotlight's most complete product example. It uses a
fictional commerce system to show how graph navigation and ordinary DOM controls
work together.

[Open the hosted dependency explorer](../../react/explorer/index.html) or
[view its deployed source](../../source/examples/react/explorer/src/main.tsx.html).

## Trace Orders → Payments

1. Search for `Orders` and select it from the component list.
2. Choose **Trace Orders → Payments** in the inspector. The arrow follows the
   sample graph's HTTP dependency from Orders to Payments. Both endpoints are
   named below the canvas.
3. Choose **Inspect connection to Payments** to read the protocol and purpose.
4. With Orders selected, clear the search and tab through the component list.
   The focused component gets a dashed ring. The selected component keeps
   its category fill, solid contour, and inspector details.

Use **Trace a path** to follow longer routes, such as Storefront to PostgreSQL.
Use **Hierarchical** and **Fit graph** to read left-to-right dependencies.

[Build a dependency view with your data](../getting-started/).

## Filter without losing context

The type checkboxes apply a view filter to the same source graph. Hiding and
showing items preserves source positions and the viewport. **Reset view**
clears the filters and runs the default layout again.

The inspector shows a visible selected item. An item hidden by a filter stays
selected in the engine and can reappear in the inspector when shown again.
Selection and logical focus are independent from analysis highlights.

Use **Graph and table** to search, sort, select or focus source items by ID.
The table can also show the exact items from an analysis. See
[Couple the graph and table](../concepts/graph-investigations.html#couple-the-graph-and-table).

## Reuse the pattern

For an application-owned explorer:

1. Keep the complete source graph in application state.
2. Apply business filters with `setViewFilters`. Read source snapshots with
   `useGraphSelector` and use the engine view for visible membership.
3. Memoize a layout that takes callbacks so ordinary UI renders do not run it
   again.
4. Use the engine interaction state for selection and logical focus. Apply
   analysis highlights independently.
5. Use `GraphRef` for fit, viewport controls, explicit layout runs, and reset.
6. Put search results, connection lists, statuses, and commands in semantic DOM
   alongside the Canvas.

The explorer uses `@graphspotlight/analytics` to compute a directed unweighted path
and `@graphspotlight/core` snapshots for neighbor queries. These helpers operate on
in-memory snapshots. GraphSpotlight does not query a graph database, fetch remote
data, or persist explorer state.

The checked-in source can be run from an authorized checkout:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm exec vite examples/react/explorer \
  --config examples/react/vite.config.ts
```

Relevant references are `GraphProps` and `GraphRef` in the
[React API](../api/reference/modules/_graphspotlight_react.html), `shortestPath` in the
[analytics API](../api/reference/functions/_graphspotlight_analytics.shortestPath.html),
and the [layouts API](../api/reference/modules/_graphspotlight_layouts.html).

## Real workspace showcase

[Open the real workspace dataset](../../react/explorer/index.html?dataset=workspace).
The header also links both datasets. The original commerce fixture remains
explicitly fictional and available at its existing entry.

1. Search for `@graphspotlight/react` and select the package.
2. Select **Inspect connection to @graphspotlight/engine**. The details identify
   `dependencies`, the exact declared range `workspace:*`, and its source manifest.
3. Select **Inspect @graphspotlight/engine**. Inspect version `0.0.0`, license MIT and
   the source manifest link.
4. Open **Trace a path** and **Show directed path**. React declares core directly;
   the result is `@graphspotlight/react → @graphspotlight/core`. Reverse direction has no path.
5. Choose **Hierarchical**, **Fit graph**, then **Reset view**. Search, analysis,
   selection, filters, camera and layout reset within the real workspace dataset.

### Real workspace provenance

The checked-in dataset projects GraphSpotlight's own workspace manifests.
The current snapshot contains 23 packages and 59 directed internal dependencies.
The dataset identifies its inputs by content hash; links point to the current
manifest in the repository.

The graph contains package names, declared versions, descriptions and licenses.
Edges point **declaring package → dependency** and preserve manifest section and
range. Only internal `dependencies`, `peerDependencies` and
`optionalDependencies` are included. External packages, development dependencies,
lockfile resolutions and inferred transitive edges are excluded. Graph positions
and colors are application presentation; there are no health, traffic, usage or
causality measurements.

The project’s own manifests and library code are MIT licensed. The JSON retains the full MIT notice, license hash and each source manifest
SHA-256. Regenerate and check against the local files without fetching historical commits:

```bash
node scripts/workspace-dependency-dataset.mjs
node scripts/workspace-dependency-dataset.mjs --check
```

The mapping is application-owned domain glue. It uses the existing explorer,
[React public API](../api/reference/modules/_graphspotlight_react.html),
[public analysis API](../api/reference/functions/_graphspotlight_analytics.investigateGraph.html),
[layout API](../api/reference/functions/_graphspotlight_layouts.createHierarchicalLayout.html),
and public engine selection/filter/view lifecycle. It adds no engine API or
second runtime. See the [app-owned mapping](../../source/examples/react/explorer/src/workspace-data.ts.html),
[original manifest facts and MIT notice](../../source/examples/react/explorer/src/workspace-dependencies.json.html)
and [deterministic generator](../../source/scripts/workspace-dependency-dataset.mjs.html)
for the exact transformation. These sources ship beside the explorer entry.
