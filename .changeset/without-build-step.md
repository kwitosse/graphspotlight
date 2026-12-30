---
'@graphspotlight/standalone': minor
'@graphspotlight/layouts': patch
---

Use GraphSpotlight without a build step. The new package `@graphspotlight/standalone` has everything for a graph in one file that a page loads from a CDN with one `import`. Layouts in a worker now also work when the library comes from another address than the page. If the worker cannot start, the error says what the page has to allow.
