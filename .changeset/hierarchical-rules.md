---
'@graphspotlight/layouts': minor
---

`createHierarchicalLayout` follows rules. `firstLayer`, `lastLayer` and
`sameLayer` say in which layer nodes go, `nodeOrder` in which order they stand
there, and `mainPath` puts nodes on one straight line. `maxLeavesPerLayer`
arranges many leaves of one node as a block, and `maxLayersPerRow` continues a
long chain in the next row. All work with cycles and right-angled edges. Without
these options, pictures stay as they are.
