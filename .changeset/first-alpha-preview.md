---
'@graphora/core': minor
'@graphora/engine': minor
'@graphora/renderer': minor
'@graphora/layouts': minor
'@graphora/interactions': minor
'@graphora/react': minor
'@graphora/analytics': minor
'@graphora/adapter-csv': minor
'@graphora/adapter-gexf': minor
'@graphora/adapter-graphml': minor
'@graphora/adapter-graphology': minor
'@graphora/adapter-maplibre': minor
'@graphora/export-browser': minor
'@graphora/layer-minimap': minor
'@graphora/editing': minor
'@graphora/layer-density': minor
'@graphora/layout-elk': minor
'@graphora/layout-webgl': minor
'@graphora/renderer-webgl': minor
'@graphora/spatial': minor
'@graphora/vue': minor
---

First public preview of the Graphora package family (alpha, no API stability
promise). All SDK packages share one version and must be installed in the
same version. The preview contains the framework-independent graph store and
engine, the Canvas renderer, CPU/worker layouts, pointer/keyboard/touch
interactions, thin React bindings, analytics, JSON/CSV/GraphML/GEXF/Graphology
adapters, optional MapLibre presentation, minimap layer and browser/Node image
export. Optional additions include Vue bindings, port editing, spatial graphs,
ELK layout, and WebGL renderer, layout and density support. Known limitations, environment requirements and migration recipes are
listed in the release notes and on the project status page; breaking changes
between alpha builds are announced in a **Breaking** section with a migration.
