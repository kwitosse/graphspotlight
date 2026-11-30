# @graphspotlight/react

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

- e736071: Node drag start and end callbacks now require movement beyond the drag threshold. A click or stationary press no longer emits legacy drag callbacks. Actual single-node and group drags still report one start and the corresponding end, and the React drag lifecycle retains its cancellation reasons.
- Updated dependencies [e736071]
- Updated dependencies [28e5b45]
- Updated dependencies [eb70721]
- Updated dependencies [0c11e9d]
- Updated dependencies [05ecc26]
  - @graphspotlight/interactions@0.1.0-alpha.0
  - @graphspotlight/core@0.1.0-alpha.0
  - @graphspotlight/engine@0.1.0-alpha.0
  - @graphspotlight/renderer@0.1.0-alpha.0
  - @graphspotlight/layouts@0.1.0-alpha.0
