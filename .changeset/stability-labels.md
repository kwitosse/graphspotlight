---
'@graphspotlight/adapter-csv': patch
'@graphspotlight/adapter-gexf': patch
'@graphspotlight/adapter-graphml': patch
'@graphspotlight/adapter-graphology': patch
'@graphspotlight/adapter-maplibre': patch
'@graphspotlight/analytics': patch
'@graphspotlight/angular': patch
'@graphspotlight/core': patch
'@graphspotlight/editing': patch
'@graphspotlight/engine': patch
'@graphspotlight/export-browser': patch
'@graphspotlight/interactions': patch
'@graphspotlight/layer-density': patch
'@graphspotlight/layer-minimap': patch
'@graphspotlight/layout-elk': patch
'@graphspotlight/layout-webgl': patch
'@graphspotlight/layouts': patch
'@graphspotlight/react': patch
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
'@graphspotlight/spatial': patch
'@graphspotlight/svelte': patch
'@graphspotlight/vue': patch
---

Your editor now shows which exports are experimental and which are internal.
Everything in the Vue, Svelte, Angular, editing, spatial, WebGL and density
packages is marked `@experimental`. Helpers that only other GraphSpotlight
packages need are marked `@internal`. Nothing was removed. Each package README
names its level.
