---
'@graphspotlight/core': minor
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
'@graphspotlight/layouts': minor
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/analytics': minor
'@graphspotlight/adapter-csv': minor
'@graphspotlight/adapter-gexf': minor
'@graphspotlight/adapter-graphml': minor
'@graphspotlight/adapter-graphology': minor
'@graphspotlight/adapter-maplibre': minor
'@graphspotlight/export-browser': minor
'@graphspotlight/layer-minimap': minor
'@graphspotlight/editing': minor
'@graphspotlight/layer-density': minor
'@graphspotlight/layout-elk': minor
'@graphspotlight/layout-webgl': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/spatial': minor
'@graphspotlight/vue': minor
---

First public preview of the GraphSpotlight package family (alpha, no API stability
promise). All SDK packages share one version and must be installed in the
same version. The preview contains the framework-independent graph store and
engine, the Canvas renderer, CPU/worker layouts, pointer/keyboard/touch
interactions, thin React bindings, analytics, JSON/CSV/GraphML/GEXF/Graphology
adapters, optional MapLibre presentation, minimap layer and browser/Node image
export. Optional additions include Vue bindings, port editing, spatial graphs,
ELK layout, and WebGL renderer, layout and density support. Known limitations, environment requirements and migration recipes are
listed in the release notes and on the project status page; breaking changes
between alpha builds are announced in a **Breaking** section with a migration.
