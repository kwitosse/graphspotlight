# Concepts Docs

Start here when learning how the current GraphSpotlight packages fit together.

- [Edge corridors](edge-bundling.md): bounded routing bundles, original source
  identity, focus, inspection, export and measured dense-fixture tradeoffs.
- `dependency-flow.md`: integrated public-API investigation journey in Vanilla and React, including asynchronous neighbor loading, local animation, semantic grouping and view restoration.

- `graph-investigations.md`: exact analysis results, source/visible provenance and reusable accessible result lists.
- [Measured structural layouts](structural-layouts.md): BFS/metric rings,
  strict/spanning forests, measured bodies and exact component pins.

- [Diagram layouts](diagram-layouts.md): swimlanes, timeline, mind map, treemap,
  clusters, Sankey, chord, org charts, family trees and many more well-known diagrams.

- `layout-animation.md`: layout/camera interpolation, reduced motion, picking and interruption semantics.

- `incremental-layout.md`: local refinement, hard and controlled pins, soft positional stability and group bounds.
- `minimap.md`: optional overview plugin, keyboard/pointer navigation and scoped cleanup.
- `spatial-graphs.md`: optional `@graphspotlight/spatial` package for intrinsic XYZ and named-layer 3D views.

- `graph-data.md`: raw graph shape, JSON interchange, business-record mapping,
  normalization rules, selectors, mutations, and events.
- `nested-groups.md`: nested group forests, collapse/expand, authoritative provenance and Canvas backgrounds.
- [Data reconciliation](data-reconciliation.md): atomic ID-based replacement or
  partial upsert while retaining exploration context.
- `composable-views.md`: ordered node and edge filters, source/view identity,
  provenance, failure recovery, and the current synthetic-item boundary.
- [Saved views and navigation](saved-views.md): versioned exploration snapshots,
  registered filter codecs, missing-ID reports, bounded history and bookmarks.
- [Semantic zoom](semantic-zoom.md): hysteretic overview/detail, explicit manual
  group priority and render-only projection of canonical source selection/focus.
- `engine-lifecycle.md`: engine-first runtime flow, mounting, rendering,
  resizing, layout execution, and teardown.
- `rendering-and-layouts.md`: Canvas renderer responsibilities, viewport model,
  picking, and layout contracts.
- `interactions.md`: hover, selection, drag, pan/zoom, click, lasso, and
  context-menu helper boundaries.
- `accessibility-and-input.md`: Canvas accessibility limits, app-owned
  companion UI, keyboard/focus boundaries, touch notes, and interaction quality
  bar.
- [Reusable exploration](reusable-exploration.md): source-aware search, domain
  filters, synchronized semantic node/edge lists and polite status announcements.
- `styling.md`: theme defaults, explicit item style overrides, interaction
  overlays, and current styling limits.
- [Style scales and legends](style-scales.md): numeric, logarithmic, color,
  category and radius mappings, and `GraphLegend`.
- [Ready-made styles](ready-made-styles.md): metric cards, rings, pies, portraits
  and moving, gradient or road-like edges from one function call.
- [Custom Canvas visuals](custom-canvas-visuals.md): bounded node/edge drawings,
  matching hit tests, LOD fallbacks and explicit visual-cache invalidation.
- [Managed visual assets](managed-visual-assets.md): shared image loading,
  cancellation, CORS/export readiness and reusable icons, rings, badges and meters.
- [Measured HTML nodes](measured-html-nodes.md): engine-owned rectangle bodies,
  virtualized vanilla/React cards, guarded measurements and explicit bitmap fallback.
- [Bitmap export](bitmap-export.md): bounded viewport, visible graph and selection
  images, higher resolution, layer omissions and managed resource policies.
- [Standalone SVG](svg-export.md): safe vector primitives, shared measured labels,
  explicit per-visual raster fallback, fonts and standalone document limits.
- [PDF export](pdf-export.md): vector pages made in the browser, embedded fonts
  and pictures for text that no font can write.
- [Video export](video-export.md): MP4 or WebM of a moving graph or one run of the
  timeline, recorded in the browser.
- [Pictures on a server](../guides/server-images.md): SVG and PNG in Node.js without
  a browser, from the same drawing code.
- `react.md`: React wrapper responsibilities, minimal API, ref behavior, and
  current limits.

The engine-first path is the canonical model. The React package is a thin
adapter over the same engine, renderer, layouts, and interactions described in
these docs.
