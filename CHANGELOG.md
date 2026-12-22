# GraphSpotlight development changelog

This history covers GraphSpotlight and the SDK work carried forward from
Graphora. Milestone dates come from commits on `main`. The coverage table
identifies the Git snapshot used for the reconstruction.

## Unreleased

Two package fixes and one new option are planned for `0.1.0-alpha.1`:
`syncTouchAction()` for live touch ownership in Interactions, engine views that
stay synchronized after a store observer throws in Core and Engine, and the
opt-in `touchHitRadius` for larger touch targets in Editing. See the
[notes for the next alpha](RELEASE_NOTES.md).

The [audited source snapshot][main] includes website and documentation
updates after the [source revision used for the first public alpha][alpha-source].
These updates include the separate [homepage and example catalog][home],
mobile gallery navigation, and expanded comparisons.

## Published releases

See the [release notes](RELEASE_NOTES.md) for published versions and
installation guidance, and the [release policy](docs/releases.md) for source
and artifact provenance. The [npm record][npm-core] documents Core's first
`0.1.0-alpha.0` publication on December 15, 2026. The public GitHub
[Releases][releases] and [Tags][tags] listings were empty at the history audit.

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

The reconstruction follows the full ancestry of [`ddd6a9a3`][main], including
merged side branches. Dates are the first-parent committer dates on `main`. A
side-branch commit belongs to the period that first made it reachable. Each
row after the root counts `git rev-list OLD..NEW` from the previous row’s
boundary. The merge column uses the same range with `--merges`.

| Main integration period | Inclusive end             |   Commits |  Merges |
| ----------------------- | ------------------------- | --------: | ------: |
| May 7                   | [`d0bcfcd7`][root]        |         1 |       0 |
| July 5–8                | [`7b4a651e`][july-end]    |        57 |       7 |
| September 10–11         | [`2c926b30`][sep]         |        51 |       5 |
| November 17             | [`708ff15b`][nov17]       |        22 |       0 |
| November 18             | [`79f625b8`][nov18]       |       286 |      81 |
| November 19–20          | [`190d5c40`][first-graph] |       258 |     119 |
| November 23–27          | [`673e08bd`][nov27]       |       313 |     136 |
| November 29–30          | [`b11915cf`][nov30]       |       275 |     101 |
| December 1–3            | [`a5b5b573`][lazy]        |       305 |      81 |
| December 4–6            | [`0110cf9d`][dec6]        |       307 |     109 |
| December 8–15           | [`ddd6a9a3`][main]        |       104 |      32 |
| **Total**               |                           | **1,979** | **671** |

The pinned tree holds [54 changeset entries][changesets], plus fixed-family
prerelease configuration. The reconstruction also checked their history and
compared Git refs, GitHub Releases, npm metadata and the public site. The
coverage ends at the snapshot above. It describes observable product changes. Routine maintenance and intermediate fixes are covered by the commit counts.

[changesets]: https://github.com/kwitosse/graphspotlight/tree/ddd6a9a3101093ea4426e09d392e145f0e78314b/.changeset
[aggregate]: https://github.com/kwitosse/graphspotlight/blob/ddd6a9a3101093ea4426e09d392e145f0e78314b/.changeset/summarize-collapsed-group-edges.md
[npm-core]: https://registry.npmjs.org/@graphspotlight%2Fcore
[releases]: https://github.com/kwitosse/graphspotlight/releases
[tags]: https://github.com/kwitosse/graphspotlight/tags
[main]: https://github.com/kwitosse/graphspotlight/commit/ddd6a9a3101093ea4426e09d392e145f0e78314b
[root]: https://github.com/kwitosse/graphspotlight/commit/d0bcfcd7671396551cbdeae834b91704b9bc0220
[model]: https://github.com/kwitosse/graphspotlight/commit/777858044ffc0a988ac09dad04c0341fcdab8f2d
[canvas]: https://github.com/kwitosse/graphspotlight/commit/4e97db4690636d9598e45a453c4f21a8e332e007
[react]: https://github.com/kwitosse/graphspotlight/commit/a50b1678e9b05a9a7cc71f675d17b012a3480622
[july]: https://github.com/kwitosse/graphspotlight/commit/8cd937e9d5d7c1454ac812b6837570c4847394e8
[july-end]: https://github.com/kwitosse/graphspotlight/commit/7b4a651e73ddd93dc6f1a13c268396be92bce186
[atomic]: https://github.com/kwitosse/graphspotlight/commit/4696fa07a3c9be1c40df5e5882d8bf724992cfb0
[guides]: https://github.com/kwitosse/graphspotlight/commit/9a1feedb82779ce892cc17fb3011c8ca6f5c664a
[sep]: https://github.com/kwitosse/graphspotlight/commit/2c926b305ed55819a98f103f8e9365e1a3d4b039
[nov17]: https://github.com/kwitosse/graphspotlight/commit/708ff15bed036830d4434197f634db6ff3cc5a1d
[nov18]: https://github.com/kwitosse/graphspotlight/commit/79f625b834ba936e183866c2c2c7c53a12cce6b7
[local]: https://github.com/kwitosse/graphspotlight/commit/493edbd23d7a60856201fa06971c8032174c9f12
[nov-worker]: https://github.com/kwitosse/graphspotlight/commit/b4d139189e0e457bb9704888728173a33b426134
[first-graph]: https://github.com/kwitosse/graphspotlight/commit/190d5c40342a68ad475453e9e2321ec186fa4860
[nov27]: https://github.com/kwitosse/graphspotlight/commit/673e08bd72a1a5cbfb25bc64aaeb46d6020afddc
[waterpipe]: https://github.com/kwitosse/graphspotlight/commit/7fcd7c1dfebeff2205929257300c9a774fd097b8
[extent]: https://github.com/kwitosse/graphspotlight/commit/b712de480e37f065a2fc6af7229029eb7e4b8bcb
[gpu]: https://github.com/kwitosse/graphspotlight/commit/8da4dd272dab969a13e9ba391ffb1dc415b7f890
[spatial]: https://github.com/kwitosse/graphspotlight/commit/171207872f330724ee205b86d64f357a64a08c6b
[elk]: https://github.com/kwitosse/graphspotlight/commit/924e22d57122067ab2818be6f603db6f65555f00
[vue]: https://github.com/kwitosse/graphspotlight/commit/c4ea78e39557f032031074d649a9ca2ce12caba8
[editing]: https://github.com/kwitosse/graphspotlight/commit/39f4eeaf4e7a526d2390cf0aaa203ed916484f64
[flow]: https://github.com/kwitosse/graphspotlight/commit/3df830da727b52c858e3b2b3bd724cccfde22bee
[gallery]: https://github.com/kwitosse/graphspotlight/commit/c58c8b769cb7254da21b51334cf59e46d1aa1c8f
[refresh]: https://github.com/kwitosse/graphspotlight/commit/75feef498efd97cbececd173639fcf3e37eb5769
[bench]: https://github.com/kwitosse/graphspotlight/commit/584c708b51722d541a4f02a9f11f71a397b2ca37
[split]: https://github.com/kwitosse/graphspotlight/commit/e2a71ddbe4c1fcd13dd04607f9fd3b6f3df6a96a
[worker]: https://github.com/kwitosse/graphspotlight/commit/0c11e9d61418218f7460a3577b2b008418ca6346
[bindings]: https://github.com/kwitosse/graphspotlight/commit/c82acb84262ab3ec23a61da6b0f4efe933abedf0
[proposals]: https://github.com/kwitosse/graphspotlight/commit/88a5d7e8c3f99d01d45f027d698a771dfa7574b4
[drag]: https://github.com/kwitosse/graphspotlight/commit/bc78cf81af6304bb2518529a08bf1d2830ffc78a
[bundles]: https://github.com/kwitosse/graphspotlight/commit/6c257335e84ec8772e50b0be3502ca98ca389afc
[fit]: https://github.com/kwitosse/graphspotlight/commit/eb707211fb65a5a32ebddad2d2be26c4a1419d84
[render-cache]: https://github.com/kwitosse/graphspotlight/commit/2b8af25e42c07b49c12e4fbb13a47761f1c57fb5
[webkit]: https://github.com/kwitosse/graphspotlight/commit/b2dd0d9fb6fc37aad18e15f21d502f7c2622ffc5
[nov30]: https://github.com/kwitosse/graphspotlight/commit/b11915cf5f747a28fd5ba89aace6d36f06faade2
[catalog]: https://github.com/kwitosse/graphspotlight/commit/12f0fb63a371bebab69dfd1140877dbfe2ad510d
[packed]: https://github.com/kwitosse/graphspotlight/commit/c9f4ca7eb7bc11cb6dd82ec92071d6321a065a34
[arrange]: https://github.com/kwitosse/graphspotlight/commit/19bddcb896124e99482354aa8966c6cc3d9d3e84
[csv]: https://github.com/kwitosse/graphspotlight/commit/6027dd3603c5a96b0b0a4975ac065cd8d79ab996
[companion]: https://github.com/kwitosse/graphspotlight/commit/0e7a054df444d59a5dfff3470c54c51bf0d8ded6
[focus]: https://github.com/kwitosse/graphspotlight/commit/27312d52f2aee2e05f8eee4acbd8131d8d031c10
[lazy]: https://github.com/kwitosse/graphspotlight/commit/a5b5b57363c2e0a72f4001f325aff68ad04a8f6e
[dec6]: https://github.com/kwitosse/graphspotlight/commit/0110cf9d4c67a5328d545d791efaaf0ce3ef20bc
[pairs]: https://github.com/kwitosse/graphspotlight/pull/306
[dagre]: https://github.com/kwitosse/graphspotlight/pull/303
[history]: https://github.com/kwitosse/graphspotlight/pull/305
[binding-check]: https://github.com/kwitosse/graphspotlight/pull/310
[keyboard]: https://github.com/kwitosse/graphspotlight/pull/311
[live]: https://github.com/kwitosse/graphspotlight/pull/309
[home]: https://github.com/kwitosse/graphspotlight/pull/325
[workbench]: https://github.com/kwitosse/graphspotlight/pull/313
[outage]: https://github.com/kwitosse/graphspotlight/commit/b4bcd83b1d5774d45d4e0bff029a2e64cb4af6e3
[walkthroughs]: https://github.com/kwitosse/graphspotlight/pull/328
[summary]: https://github.com/kwitosse/graphspotlight/commit/42fb910064484d10b547ef6dc3c8296309a94e61
[anchors]: https://github.com/kwitosse/graphspotlight/commit/be9cc62d59b23017f2788bbb62ed4e85f503b996
[route-labels]: https://github.com/kwitosse/graphspotlight/commit/f59edc7a2965c00d147c208e28fbe782efb7f99a
[edge-split]: https://github.com/kwitosse/graphspotlight/commit/a5341688fcc32a33cab70f62cc883ea08c40c9a4
[critical-path]: https://github.com/kwitosse/graphspotlight/commit/4ccdc678a454416bd80bae79beeb6ee070d0fa56
[mass]: https://github.com/kwitosse/graphspotlight/commit/782a668a5d5f5e2085f6c11dbb5f1d2a7ab9d242
[budget]: https://github.com/kwitosse/graphspotlight/commit/43d0c3abfced09029fc4c4bd56a5956fb8a2d3a2
[map-export]: https://github.com/kwitosse/graphspotlight/commit/6cd18d5605b067c4e22cc00474e0a85b45719e84
[solid]: https://github.com/kwitosse/graphspotlight/commit/0fe15deead2dd92672078ab606c78c3625916142
[alpha-source]: https://github.com/kwitosse/graphspotlight/commit/c487fc33a8cf013a7fe720a97cf75f0428ebf53c
[site-revision]: https://graphspotlight.dev/revision.txt
