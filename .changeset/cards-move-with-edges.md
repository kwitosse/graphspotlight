---
'@graphspotlight/renderer': patch
'@graphspotlight/react': patch
---

Move the camera over React components from `renderNode` with about half the main-thread work. The edges move with them as one picture and are drawn exactly again when the camera rests. In a large graph, new components appear a few at a time, nearest to the middle first.
