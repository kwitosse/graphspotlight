---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
'@graphspotlight/renderer': patch
---

Show amounts between nodes: `createSankeyLayout` puts nodes into columns, with bands as
thick as the amounts, few crossings and cycles that run back below the picture.
`createChordLayout` puts a few nodes on a ring, with ribbons for both directions.
`createFlowVisuals` draws the bands of both, on screen and in PNG, SVG and PDF. A layout
can now set the drawn size of a node with `nodeSize` in its positions.
