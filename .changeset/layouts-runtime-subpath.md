---
'@graphspotlight/layouts': patch
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
---

Load the first layout and the artifact repair on demand with esbuild code
splitting and the Angular CLI too. The engine and the bindings now read their
startup helpers from the new `@graphspotlight/layouts/runtime` subpath.
