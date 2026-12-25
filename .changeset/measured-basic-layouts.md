---
'@graphspotlight/layouts': minor
---

The force, circular and grid layouts respect measured nodes. With `measureNodes`
or an HTML node layer, cards no longer overlap: grid columns and rows grow, the
circle gets larger, and force keeps linked cards farther apart. `cellWidth`,
`cellHeight`, `radius`, `linkDistance` and `collisionRadius` are minimums then.
The Web Worker force layout does the same. Without measured nodes, positions do
not change.
