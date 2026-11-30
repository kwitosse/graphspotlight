# @graphspotlight/renderer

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

### Patch Changes

- eb70721: Fit to view no longer leaves the view empty when the scene needs a zoom below
  `minZoom`: the fit lowers `minZoom` to the fitting zoom. Pass
  `belowMinZoom: 'clamp'` to keep the old clamping (#383).
- Updated dependencies [28e5b45]
  - @graphspotlight/core@0.1.0-alpha.0
