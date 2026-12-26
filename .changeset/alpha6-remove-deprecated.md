---
'@graphspotlight/core': minor
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
'@graphspotlight/layouts': minor
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/analytics': minor
'@graphspotlight/adapter-csv': minor
'@graphspotlight/adapter-gexf': minor
'@graphspotlight/adapter-graphml': minor
'@graphspotlight/adapter-graphology': minor
'@graphspotlight/adapter-maplibre': minor
'@graphspotlight/layer-density': minor
'@graphspotlight/layout-elk': minor
'@graphspotlight/layout-webgl': minor
'@graphspotlight/renderer-webgl': minor
---

**Breaking:** the exports that alpha.5 marked as `@deprecated` are gone. Exports with
package names, areas and dependencies, such as `reactPackageName`: read
`package.json` instead. Helpers that only the GraphSpotlight packages share: import
them from the `/internal` entry point of `engine`, `interactions` or `renderer`.
`buildWebGLScene`, `createColorResolver`, `parseSerializedColor`,
`NODE_INSTANCE_FLOATS`, `EDGE_VERTEX_FLOATS`, `packForceInput` and the types
`WebGLSceneBuffers`, `ColorResolver` and `RgbaColor` have no replacement.
