# GraphSpotlight development changelog

This history covers GraphSpotlight and the SDK work carried forward from
Graphora. Milestone dates come from commits on `main`. The coverage table
identifies the Git snapshot used for the reconstruction.

## Unreleased

The [audited source snapshot][main] includes website and documentation
updates after the [source revision used for the first public alpha][alpha-source].
These updates include the separate [homepage and example catalog][home],
mobile gallery navigation, and expanded comparisons.

## Published releases

See the [release notes](RELEASE_NOTES.md) for published versions and
installation guidance, and the [release policy](docs/releases.md) for source
and artifact provenance. The [npm record][npm-core] documents Core's first
`0.1.0-alpha.0` publication on December 15, 2026.

`0.1.0-alpha.1` followed on December 23, 2026, with npm provenance. It adds
`syncTouchAction()` for live touch ownership in Interactions, keeps engine views
synchronized after a store observer throws in Core and Engine, and adds the
opt-in `touchHitRadius` for larger touch targets in Editing.

`0.1.0-alpha.2` was also published on December 23, 2026. Graphs without positions
arrange themselves, and the notes list changed defaults and new options.

`0.1.0-alpha.3` followed on December 24, 2026, with a clearer first layout, building
blocks for all four frameworks and six more node shapes.

`0.1.0-alpha.4` was also published on December 24, 2026. It brings a new default look
and fixes about 80 bugs.

`0.1.0-alpha.5` was published on December 25, 2026. It brings a timeline, faster large
graphs, better layouts and six breaking changes before the beta.

`0.1.0-alpha.6` was published on December 27, 2026. It brings ready-made search, filter and
menus, 19 layouts, node and edge styles, color themes and Mermaid import.

`0.1.0-alpha.7` was also published on December 27, 2026. Layouts know the size of nodes, and
it brings pinned nodes, a popover, rules for hierarchies, PDF export and Neo4j results.

`0.1.0-alpha.8` was published on December 28, 2026. Layouts cross fewer edges and stay
calmer after changes, and it brings edit commands, switchable tools and overviews of very
large graphs.

`0.1.0-alpha.9` was published on December 30, 2026. It adds ready-made controls such as a
table, notes, a path finder and an event timeline, diagrams such as org charts and Sankey,
your own components as nodes and edges in every framework, and pictures on a server.

`0.1.0-alpha.10` was published on December 30, 2026. It adds a package for pages without a
build step, a largest size for nodes, saved views, merged edges and a layout picker.

`0.1.0-alpha.11` was published on January 2, 2027. Nodes get colors by type, the graph
follows the dark mode of the page and keeps its view with new data, and taps work better on phones.

The public GitHub [Releases][releases] and [Tags][tags] listings were empty at
the history audit.

## Staging artifacts and preview builds

Before publication, candidate rehearsals tested matching versioned tarballs.
The temporary `0.0.0-stage` archives contained a manifest and a README.
The public website is a source-built preview. Its [revision receipt][site-revision]
identifies the deployed snapshot. Use a build's revision receipt to identify
its source and the recorded hashes to verify retained tarballs.

## Development milestones

### December 8–15, 2026 · Public site, SDK reliability and discovery

- Fixed pair lookups for IDs containing `->`, corrected Dagre placement for
  parallel edges and isolated nodes, and kept edits and undo from absorbing
  unrelated writes made by observers. Use explicit history `begin` and `end`
  if the app intentionally groups other writes. [Pair lookup][pairs] ·
  [Dagre][dagre] · [History][history]
- Packed consumer checks documented the experimental Svelte and Angular
  bindings. Accessible starter relationship controls and a bounded live-update
  buffer gave apps patterns for keyboard exploration and recovery.
  [Bindings][binding-check] · [Keyboard][keyboard] · [Live updates][live]
- The public homepage and searchable catalog became separate entry points.
  The site gained mobile navigation, task-based docs and a new Storybook
  workbench. Synthetic examples illustrate outage impact, parallel-link
  utilization and depot rerouting. [Homepage][home] · [Storybook][workbench] ·
  [Outage demo][outage] · [Demo walkthroughs][walkthroughs]

### December 4–6, 2026 · Diagram workflows and adapter refinements

- Collapsed group summaries added optional weights and labels while preserving
  source-edge provenance. Exhaustive `GraphViewAggregationError.field` handlers
  need a `'label'` case alongside `'key'` and `'weight'`. A failing label formatter
  rejects the candidate atomically. [Changeset][aggregate]
- Pointer menus, keyboard focus and tooltips share
  rendered anchors. The Canvas renderer gained route-aware labels, world-unit
  strokes and measured replacement visuals. [Aggregation][summary] ·
  [Rendered anchors][anchors] · [Route labels][route-labels]
- App-owned editing gained atomic edge splits and proportional multi-node
  resize. Analysis added bounded centrality, mandatory directed intermediates,
  critical-path slack and undirected k-core. Force profiles accept relative
  node mass in both CPU and Worker runs. [Atomic splits][edge-split] ·
  [Critical path][critical-path] · [Force mass][mass]
- GraphML added flat group and port diagnostics. SVG export can report omitted
  labels when the placement budget is exhausted. MapLibre composite capture
  gained explicit readiness and failure handling. Installed-consumer recipes
  covered Vue, native Web Components and Solid. [SVG label budget][budget] ·
  [Map export][map-export] · [Solid consumer][solid]

### December 1–3, 2026 · SDK catalog, editing and exploration

- Executable examples arrived in [Storybook][catalog], along with a redesigned
  site entry, graph-first mobile examples and an installed Vue 2.7 guide.
  Packed first-graph checks caught framing and setup issues without relying on
  workspace aliases. [First-graph checks][packed]
- Graphs gained configurable minimap visuals, measured orthogonal ELK routes,
  app-owned rectangle resizing with undo, and atomic align/distribute. WebGL
  mounts released their owned contexts during teardown. [Selection
  arrangement][arrange]
- CSV node and edge export added reimport mappings and optional spreadsheet
  protection. Dependency exploration gained bounded cycle evidence, an
  accessible graph companion, and opt-in fuzzy label search. Examples showed
  revision playback and lazy group loading with stale response handling.
  [CSV export][csv] · [Graph companion][companion] · [Lazy groups][lazy]
- The DOM and React mounts began focusing the graph after accepted pointer
  input. Set `focusOnPointerDown: false` if the app owns focus. [Input change][focus]

### November 29–30, 2026 · Standalone SDK and app-owned editing

- The SDK moved into a standalone GraphSpotlight repository. Update
  `@graphora/*` dependencies and imports to `@graphspotlight/*` when moving
  across this source boundary. Keep existing saved-view IDs and payloads. A
  packed cross-scope check covers the saved-view v1 handoff. Browser Worker
  adapters moved to
  `@graphspotlight/layouts/browser`. CPU layout APIs and type imports remain
  at the layouts root. Experimental Svelte 5 and Angular bindings joined the
  Vanilla, React and Vue integrations. [Standalone split][split] ·
  [Worker imports][worker] · [Framework bindings][bindings]
- React added validated, app-owned edge proposals and configurable context
  actions. Keyboard connection sessions, region matching, auto-pan and
  handle-visibility options made larger editors easier to control.
  [Edge proposals][proposals]
- Drag callbacks now require movement past the threshold. Overlapping-node
  picking follows paint order. For multi-edge collapsed bundles, use the view
  or pick provenance to recover original edge metadata. Fit-to-view can lower
  the zoom floor to frame the scene. Set `belowMinZoom: 'clamp'` to retain the
  earlier behavior. [Dragging][drag] · [Collapsed edges][bundles] ·
  [Fitting][fit]
- Canvas avoided repeat work during dense navigation, reused unchanged render
  records and released encoded image buffers. SVG gained explicit world scale,
  shared embedded images and vector Waterpipe strokes. WebKit checks covered
  representative card interactions and image crop alignment.
  [Render record reuse][render-cache] · [WebKit export][webkit]

### November 23–27, 2026 · Optional renderers and workflow recipes

- The Canvas renderer added path-bound edges, Waterpipe, SVG and interactive
  HTML edge overlays, endpoint label anchors and shared label halos. Fit-to-view
  gained `{ extent: 'rendered' }` for bodies and labels. The positional extent
  remains the default. [Waterpipe][waterpipe] · [Rendered extent][extent]
- WebGL2 rendering and GPU force layout became opt-in with Canvas and CPU
  fallbacks. Experimental spatial graphs added orthographic and perspective
  3D views. Measured custom and incremental layouts gained plain Worker
  inputs, and the optional ELK adapter added Layered layout.
  [GPU paths][gpu] · [Spatial views][spatial] · [ELK][elk]
- Vue 3 gained thin Canvas bindings. Optional editing added validated
  mutations, ports, undo/redo, a subgraph clipboard, snapping, resizing,
  bends, inline labels and a palette. [Vue][vue] · [Editing][editing]
- The investigation toolkit added scoped transitive reduction, k-shortest
  routes, max-flow/min-cut and what-if reachability. Recipes covered group
  scope, team lanes, time filters and shareable stories. The gallery gained
  filterable examples, mobile and keyboard paths, a source viewer and
  revision-matched downloads. [Route and flow analysis][flow] · [Gallery][gallery]
- Incremental store and view refreshes reduced repeat work. The benchmark
  harness recorded synthetic scenarios and configs so results can be compared
  on the same fixture. Device, GPU and sustained-load limits depend on the
  [scope of the evidence](docs/project-status.md#evidence-boundaries). [Incremental refresh][refresh] · [Benchmarks][bench]

### November 17–20, 2026 · Composable exploration and portable output

- Nested groups, source-preserving filters, virtual relationships, bundling
  and revision comparison expanded what an app can show from one source
  graph. Explicit reconciliation and neighbor loading preserved context,
  while saved views and navigation history made investigations revisitable.
  [November 17 integration][nov17]
- Canvas added custom visuals, managed assets, HTML cards, multi-label PNG/SVG
  output and layers. Pinned and incremental layouts, layout previews,
  constrained composition and local repair reduced unnecessary movement.
  [Measured local insertion][local]
- Optional exchange covered flat GraphML and static GEXF subsets, alongside
  Graphology snapshot pull. The app-owned flat MapLibre adapter added
  projected presentation and scoped input. A packaged Node/Chromium runner
  produced PNG, SVG and single-page PDF. [November 18 integration][nov18]
- Guarded rectangle and polygon selection, reachable text and keyboard paths
  helped more users inspect graphs. Reduced Worker payloads, layout
  cancellation, lifecycle cleanup and cheaper React selectors improved
  the update path. The integration inspector, installed consumer recipes and
  runnable first graphs made behavior easier to reproduce.
  [Worker layout][nov-worker] · [First graph][first-graph]

### September 10–11, 2026 · Measured diagrams and a hosted explorer

The development site added a dependency explorer with directed-path
highlighting, keyboard navigation, a stable camera and runnable first graphs.
Data work added JSON round-trips, raw-record mapping, atomic batches,
collections, view filtering and CSV/TSV import. Measured bodies and labels,
obstacle routing, fixed nodes, scoped Canvas/HTML layers and view-dependent
detail improved diagram rendering. Apps can
[adopt atomic batches](docs/migrations/atomic-batches.md) for imports that need
all-or-nothing behavior. A successful batch emits one change event and advances
the store version once. VitePress guides and Worker and dense-hub
fixtures made the changes reproducible. [Atomic batches][atomic] ·
[Developer guides][guides] · [September integration][sep]

### May–July 2026 · Repository and SDK foundations

The May 7 root established the repository. In July, the Graphora workspace
introduced normalized graph data, a source store, an engine and a Canvas
renderer. Layouts grew from circular to force, Worker and grid paths. Pointer
selection, dragging, zoom and labels grew into a React wrapper and runnable
Vanilla and React examples. Clustering, Graphology interoperability,
image export, analytics and performance smoke checks followed.
[Root][root] · [Graph model][model] · [Canvas][canvas] · [React][react] ·
[Example gallery][july]

## History coverage

The reconstruction follows the full ancestry of [`6b3433ff`][main], including
merged side branches. Dates are the first-parent committer dates on `main`. A
side-branch commit belongs to the period that first made it reachable. Each
row after the root counts `git rev-list OLD..NEW` from the previous row’s
boundary. The merge column uses the same range with `--merges`.

| Main integration period | Inclusive end             |   Commits |  Merges |
| ----------------------- | ------------------------- | --------: | ------: |
| May 7                   | [`b59da5a9`][root]        |         1 |       0 |
| July 5–8                | [`9528d0ac`][july-end]    |        57 |       7 |
| September 10–11         | [`7c1614fc`][sep]         |        51 |       5 |
| November 17             | [`3f0cadcf`][nov17]       |        22 |       0 |
| November 18             | [`4cf823e1`][nov18]       |       286 |      81 |
| November 19–20          | [`130c21f5`][first-graph] |       258 |     119 |
| November 23–27          | [`6ca1f629`][nov27]       |       313 |     136 |
| November 29–30          | [`c1b442d4`][nov30]       |       275 |     101 |
| December 1–3            | [`70779209`][lazy]        |       305 |      81 |
| December 4–6            | [`45693c6c`][dec6]        |       307 |     109 |
| December 8–15           | [`6b3433ff`][main]        |       104 |      32 |
| **Total**               |                           | **1,979** | **671** |

The pinned tree holds [54 changeset entries][changesets], plus fixed-family
prerelease configuration. The reconstruction also checked their history and
compared Git refs, GitHub Releases, npm metadata and the public site. The
coverage ends at the snapshot above. It describes observable product changes. Routine maintenance and intermediate fixes are covered by the commit counts.

[changesets]: https://github.com/kwitosse/graphspotlight/tree/6b3433ff7f952205542af65cffe5c056ca0518a7/.changeset
[aggregate]: https://github.com/kwitosse/graphspotlight/blob/6b3433ff7f952205542af65cffe5c056ca0518a7/.changeset/summarize-collapsed-group-edges.md
[npm-core]: https://registry.npmjs.org/@graphspotlight%2Fcore
[releases]: https://github.com/kwitosse/graphspotlight/releases
[tags]: https://github.com/kwitosse/graphspotlight/tags
[main]: https://github.com/kwitosse/graphspotlight/commit/6b3433ff7f952205542af65cffe5c056ca0518a7
[root]: https://github.com/kwitosse/graphspotlight/commit/b59da5a91e1e77aa1909e347f42a73b90adb500e
[model]: https://github.com/kwitosse/graphspotlight/commit/9570ca845a3ab1ed31f67d846ffd666f1d6e11d4
[canvas]: https://github.com/kwitosse/graphspotlight/commit/3eb8388c138de0666b5ab5caa85615fc43370f8b
[react]: https://github.com/kwitosse/graphspotlight/commit/8096adc2ece1f011b2cdc220286f9a66435b6cb4
[july]: https://github.com/kwitosse/graphspotlight/commit/fc8cfe31796ed38b02add9ea0493fc1e4f389ad1
[july-end]: https://github.com/kwitosse/graphspotlight/commit/9528d0ac1826b90ebcc0dae2705ce63bb26a51a2
[atomic]: https://github.com/kwitosse/graphspotlight/commit/a721d9888c830f694edd08c4591b329fb67d1e67
[guides]: https://github.com/kwitosse/graphspotlight/commit/75ba6a48a9e54bc81a3df866241090457dd776ef
[sep]: https://github.com/kwitosse/graphspotlight/commit/7c1614fc8b875d3264e8dbcf3adfdee17615b366
[nov17]: https://github.com/kwitosse/graphspotlight/commit/3f0cadcfb777774390efbf97d03f6f1cef2f27bb
[nov18]: https://github.com/kwitosse/graphspotlight/commit/4cf823e130c17616b2335a814cf08dd7e8ad7510
[local]: https://github.com/kwitosse/graphspotlight/commit/a25bd26fbf3a4661e76b2550bd75b68dddb8fc3c
[nov-worker]: https://github.com/kwitosse/graphspotlight/commit/9fd3099d69ddb9091040853ecc5fc89327510002
[first-graph]: https://github.com/kwitosse/graphspotlight/commit/130c21f56ff0caf12b9631ae68fa043391d0ea08
[nov27]: https://github.com/kwitosse/graphspotlight/commit/6ca1f629af25bbf0a550f64c1b454b0a51661ee5
[waterpipe]: https://github.com/kwitosse/graphspotlight/commit/2364f0dd26a048ff8e21fb717e5126ba77da067d
[extent]: https://github.com/kwitosse/graphspotlight/commit/150cd6e15b3756119426983cfa275a9190b32996
[gpu]: https://github.com/kwitosse/graphspotlight/commit/83f7a2c0f149bb4ae57a7644a76055b6244aae18
[spatial]: https://github.com/kwitosse/graphspotlight/commit/ef3a0bfb955acc60f67086fee1338ba37f2bdfb7
[elk]: https://github.com/kwitosse/graphspotlight/commit/1756c5b0284e0198d7ddc61cc2052f56ff23feb2
[vue]: https://github.com/kwitosse/graphspotlight/commit/ec5e45c95435641094eff7b51840ee804a863c16
[editing]: https://github.com/kwitosse/graphspotlight/commit/995cf49c3fbc81514988d9a6421870057b818bb5
[flow]: https://github.com/kwitosse/graphspotlight/commit/c48efbdd552cd75eb1efe7a246a918c425eeb2e2
[gallery]: https://github.com/kwitosse/graphspotlight/commit/a17c4268ca9c6049183b2b61d553b08fd633118b
[refresh]: https://github.com/kwitosse/graphspotlight/commit/db0bea1b907b01497360be8a265b6b091b98e866
[bench]: https://github.com/kwitosse/graphspotlight/commit/477933251ba4de3aca59298b5f7e868f246edffc
[split]: https://github.com/kwitosse/graphspotlight/commit/0d5c788af349418364c41258a7e75a3116d16bb7
[worker]: https://github.com/kwitosse/graphspotlight/commit/0fe3b794e360915692171180db8b15bf03f14d23
[bindings]: https://github.com/kwitosse/graphspotlight/commit/1939cbb0b83827ebffeb3dd51aa75e67ea598502
[proposals]: https://github.com/kwitosse/graphspotlight/commit/26126f6a6eb8f6c21ea864ddf854c020ccc8aa63
[drag]: https://github.com/kwitosse/graphspotlight/commit/20042839eb2769f0b5a6f62e8533349355e095d6
[bundles]: https://github.com/kwitosse/graphspotlight/commit/396f417418525614c6804558df9574637e8e6c93
[fit]: https://github.com/kwitosse/graphspotlight/commit/a0316e2d6393ee082221c8f26a79f41eec7dce54
[render-cache]: https://github.com/kwitosse/graphspotlight/commit/d59d49a2bd90786922bbf7cb86ff6c8b5293e52b
[webkit]: https://github.com/kwitosse/graphspotlight/commit/df238094358ca51d7feddfaddc915f05faf7b8a4
[nov30]: https://github.com/kwitosse/graphspotlight/commit/c1b442d4686faed28e82a72cc4fe210626fbc95c
[catalog]: https://github.com/kwitosse/graphspotlight/commit/2deb1b8c54b6c49610d142e002d000abd38c6cce
[packed]: https://github.com/kwitosse/graphspotlight/commit/3762a7a80e885e0e95cff61afbb6051def9674fa
[arrange]: https://github.com/kwitosse/graphspotlight/commit/7bf3195238cfdd2be28d2f7dc8a823b22a8b4171
[csv]: https://github.com/kwitosse/graphspotlight/commit/097649566567db705379b73cc55ff64b16675b03
[companion]: https://github.com/kwitosse/graphspotlight/commit/229c1bb4b3487d704a61da371a630ff64f8e65a7
[focus]: https://github.com/kwitosse/graphspotlight/commit/eed5725fd19e11c8139570577ba593e16790cf48
[lazy]: https://github.com/kwitosse/graphspotlight/commit/7077920974302b1357aedf6917d247ed4c0b5300
[dec6]: https://github.com/kwitosse/graphspotlight/commit/45693c6c36c6851eedc6c0caedf7036d8f05ef3e
[pairs]: https://github.com/kwitosse/graphspotlight/pull/306
[dagre]: https://github.com/kwitosse/graphspotlight/pull/303
[history]: https://github.com/kwitosse/graphspotlight/pull/305
[binding-check]: https://github.com/kwitosse/graphspotlight/pull/310
[keyboard]: https://github.com/kwitosse/graphspotlight/pull/311
[live]: https://github.com/kwitosse/graphspotlight/pull/309
[home]: https://github.com/kwitosse/graphspotlight/pull/325
[workbench]: https://github.com/kwitosse/graphspotlight/pull/313
[outage]: https://github.com/kwitosse/graphspotlight/commit/9a2c3e0217e791151b675dd2401f58b206b8b8a1
[walkthroughs]: https://github.com/kwitosse/graphspotlight/pull/328
[summary]: https://github.com/kwitosse/graphspotlight/commit/84500793b51e314ed4936af1b9cbde865ecd118e
[anchors]: https://github.com/kwitosse/graphspotlight/commit/9faa4669e7773630ad874c5971734b710f59519e
[route-labels]: https://github.com/kwitosse/graphspotlight/commit/b7fadbd8e9ecef0148606e0b202d19c7c9bb771f
[edge-split]: https://github.com/kwitosse/graphspotlight/commit/6b94e8c122eaa4089a87b75e35ee6e6cac46727d
[critical-path]: https://github.com/kwitosse/graphspotlight/commit/68a29db93babb02417a60b85dbbbd8db91591874
[mass]: https://github.com/kwitosse/graphspotlight/commit/8b2bdc10174d8381bdcb29fe7326c684e78c1f42
[budget]: https://github.com/kwitosse/graphspotlight/commit/e21b885099de20c4475bd4b25d3df03b46ade238
[map-export]: https://github.com/kwitosse/graphspotlight/commit/1d626450a7e7e13037505e37aec1749b7ceb0626
[solid]: https://github.com/kwitosse/graphspotlight/commit/b56d90017369fc36236a9c616b4c29ed8c975be7
[alpha-source]: https://github.com/kwitosse/graphspotlight/commit/95c32fab3281ce90590ef346844cf9895fad1bb5
[site-revision]: https://graphspotlight.dev/revision.txt
