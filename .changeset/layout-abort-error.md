---
'@graphspotlight/engine': patch
'@graphspotlight/layouts': patch
'@graphspotlight/layout-elk': patch
'@graphspotlight/layout-webgl': patch
---

A cancelled or replaced layout run now always rejects with the same error, named
`AbortError`, with a `reason` such as `cancelled`, `superseded` or
`graph-changed`. Check it with the new `isLayoutAbortError()` instead of
comparing messages. The message texts are unchanged.
