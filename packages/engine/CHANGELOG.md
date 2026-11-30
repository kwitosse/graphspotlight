# @graphspotlight/engine

## 0.1.0-alpha.0

### Minor Changes

- 28e5b45: First public preview of the GraphSpotlight package family (alpha, no API stability
  promise). All SDK packages share one version and must be installed in the
  same version. The preview contains the framework-independent graph store and
  engine, the Canvas renderer, CPU/worker layouts, pointer/keyboard/touch
  interactions, thin React bindings, analytics, JSON/CSV/GraphML/GEXF/Graphology
  adapters, optional MapLibre presentation, minimap layer and browser/Node image
  export. Optional additions include Vue bindings, port editing, spatial graphs,
  ELK layout, and WebGL renderer, layout and density support. Known limitations, environment requirements and migration recipes are
  listed in the release notes and on the project status page; breaking changes
  between alpha builds are announced in a **Breaking** section with a migration.
- 05ecc26: Collapsed groups use neutral metadata for crossing edges that represent multiple
  visible source edges. A single remaining source edge keeps its data, label and
  attributes on the synthetic edge. The synthetic ID stays stable and the
  original edge keys remain available in provenance.

  **Breaking**

  Code that read `visibleEdge.data` or source styling on a multi-edge bundle now
  receives neutral metadata. Resolve the source edges through the view provenance
  to inspect their values and derive any application styling or metrics.

  ```js
  const proof = engine
    .viewSnapshot()
    .provenance.edges.find((edge) => edge.visibleKey === visibleEdge.key)
  const originals = (proof?.sourceEdgeKeys ?? [])
    .map((key) => engine.store.getEdge(key))
    .filter((edge) => edge !== undefined)
  ```

### Patch Changes

- eb70721: Fit to view no longer leaves the view empty when the scene needs a zoom below
  `minZoom`: the fit lowers `minZoom` to the fitting zoom. Pass
  `belowMinZoom: 'clamp'` to keep the old clamping (#383).
- Updated dependencies [28e5b45]
- Updated dependencies [eb70721]
- Updated dependencies [0c11e9d]
  - @graphspotlight/core@0.1.0-alpha.0
  - @graphspotlight/renderer@0.1.0-alpha.0
  - @graphspotlight/layouts@0.1.0-alpha.0
