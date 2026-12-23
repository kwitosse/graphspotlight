---
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
---

`GraphCompanion` now has one control per item: Enter or Space on a name selects
it, and `selectionMode="single"` shows radio buttons. Edges without a label are
named by their nodes, `edges={false}` lists only nodes, and search covers the
values in `data` or the text from `searchText`. The focus ring disappears when
people leave the list. Without React, use the new `compact` option of
`attachGraphCompanion` and `singleSelection` of `createGraphExploration`. Their
defaults have not changed.
