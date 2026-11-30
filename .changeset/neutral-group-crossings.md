---
'@graphspotlight/engine': minor
---

Collapsed groups use neutral metadata for crossing edges that represent multiple
visible source edges. A single remaining source edge keeps its data, label and
attributes on the synthetic edge. The synthetic ID stays stable and the
original edge keys remain available in provenance.

**Breaking**

Code that read `visibleEdge.data` or source styling on a multi-edge bundle now
receives neutral metadata. Resolve the source edges through the view provenance
to inspect their values and derive any application styling or metrics.

```js
const proof = engine
  .viewSnapshot()
  .provenance.edges.find((edge) => edge.visibleKey === visibleEdge.key)
const originals = (proof?.sourceEdgeKeys ?? [])
  .map((key) => engine.store.getEdge(key))
  .filter((edge) => edge !== undefined)
```
