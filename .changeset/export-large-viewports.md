---
'@graphspotlight/renderer': patch
---

`exportImage()` without options works on 5K and ultrawide screens. Before, a graph
wider than 4096 device pixels threw an allocation error, although the call only
copies the bitmap on screen. Limits that you pass yourself still apply.
