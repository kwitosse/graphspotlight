---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphExpand` lets people grow a graph. A button on a node, a double click or a menu entry calls your `load` function and shows the neighbors beside their node, in parts when there are many. A second press closes them again and keeps what another opened node needs. Everything else stays in its place, `GraphHistory` goes back through it, and a failed request can be tried again. `getExpandMenuItems` returns the entries for a context menu. Without a framework, use `attachGraphExpand`. `prepare()` of `createGraphPositionMemory` takes `otherNodes` that new nodes keep clear of.
