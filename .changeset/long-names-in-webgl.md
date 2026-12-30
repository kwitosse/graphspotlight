---
'@graphspotlight/renderer-webgl': patch
---

Keep the fast way to draw many names when a few of them are very long. One long name
turned it off for all. On a canvas with more pixels than the browser gives WebGL, names
no longer move away from their nodes.
