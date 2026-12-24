---
'@graphspotlight/react': patch
---

The tooltip and the highlighted neighbors of a hovered node disappear when new
data or a filter removes the node, and when you turn off `tooltip`,
`highlightNeighbors` or `interactive`. Before, they stayed until the pointer
moved to another item.
