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

Resolve every package from CommonJS and from tools that do not set the `import` condition. `require('@graphspotlight/core')` now works in Node.js 22.12 and later, which load ES modules through `require`. The Angular package no longer lists an unused `svelte` condition.
