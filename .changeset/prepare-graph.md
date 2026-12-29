---
'@graphspotlight/core': minor
'@graphspotlight/engine': patch
---

`prepareGraph(graph)` checks and reads a very large graph in short steps, so that the page stays responsive. The component, engine or store that gets the same object next takes over the result. Opening a view with many closed groups also takes less time and memory.
