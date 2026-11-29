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
3. Memoize the selected layout so ordinary UI renders do not rebuild the graph
   runtime.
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
cd graph-library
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
   the immutable source manifest link.
4. Open **Trace a path** and **Show directed path**. React declares core directly;
   the result is `@graphspotlight/react → @graphspotlight/core`. Reverse direction has no path.
5. Choose **Hierarchical**, **Fit graph**, then **Reset view**. Search, analysis,
   selection, filters, camera and layout reset within the real 14-package dataset.

### Real workspace provenance

The checked-in dataset projects all 14 GraphSpotlight package manifests at
`6ffcd3bc64a404146ceac11e3bd5813ac03b89c6` in
`kwitosse/graph-tool-research`, producing 28 directed internal dependencies.
The source repository is private and the SDK is an unpublished preview. Source
links require authorized repository access; this example does not establish
production usage, public npm availability or a customer case study.

The graph contains package names, declared versions, descriptions and licenses.
Edges point **declaring package → dependency** and preserve manifest section and
range. Only internal `dependencies`, `peerDependencies` and
`optionalDependencies` are included. External packages, development dependencies,
lockfile resolutions and inferred transitive edges are excluded. Graph positions
and colors are application presentation; there are no health, traffic, usage or
causality measurements.

GraphSpotlight contributors own this project; its manifests and library license are
MIT. The JSON retains the full MIT notice, license hash and each source manifest
SHA-256. Regenerate and check against immutable Git objects from an authorized
checkout:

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

### Version-matched review recording

The [accepted internal review archive](https://github.com/kwitosse/graph-tool-research/tree/5b897907/graph-library/review-artifacts/workspace-showcase-2026-11-18) contains a real 33.12-second VP8 recording at 1440 × 1000, its original sidecar,
readable detail frame and exact source/build hashes. Capture revision `1d3ebaac`
changes only capture framing from the eight-case browser-accepted revision
`3954be79`; application and SDK source and built explorer assets are identical.
The archive retains rejected attempts separately and requires repository access.
It is an internal demonstration, with no participant or production-use claim.

A capture is evidence only after it has actually run. The review recording must
use the same code revision as browser acceptance and the dataset revision above.
No user study or external publication is implied. Record a 30–60 second WebM of
the five steps above, allowing time to read dependency details. Before recording,
run the real-workspace browser case in `tests/e2e/explorer.spec.ts` against that
revision's built site. Use Chromium, a 1440 × 1000 viewport and a clean context.

After a clean source commit and an accepted complete site build, serve that site
locally and run the bounded capture:

```bash
node scripts/capture-workspace-showcase.mjs http://127.0.0.1:4173
```

The script checks `/revision.txt` against Git HEAD, records the real journey,
checks its assertions, and writes the WebM plus sidecar under the ignored
`dist/review/workspace-showcase/<code-revision>/` directory. It requires the
installed Playwright Chromium and `ffprobe`; it performs no install, publication
or outreach. Intentional reading pauses produce a 30–60 second review artifact.
Copy the recording and sidecar into an evidence archive only after full playback
and browser acceptance at the same source revision.

Keep a sidecar JSON containing code revision, dataset revision, capture timestamp,
Chromium version, viewport, duration in seconds, file SHA-256, the browser case
result and relative artifact path. Verify the duration using `ffprobe`, and view
the entire result before treating it as accepted. Capture is an internal review
artifact; publication/contact is a separate action. Until that evidence is
attached and verified, the media acceptance criterion remains pending. The archive
linked above provides that evidence for its stated revision; it does not certify
future builds.
