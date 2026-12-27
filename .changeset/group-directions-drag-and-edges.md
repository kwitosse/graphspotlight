---
'@graphspotlight/core': minor
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
'@graphspotlight/layouts': minor
'@graphspotlight/layout-elk': minor
'@graphspotlight/interactions': minor
'@graphspotlight/adapter-diagram': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Groups can have their own direction in the hierarchical layout with `groupDirections`. `dragGroups` moves an open group by its box. An edge that names a group in the attribute `graphora:edgeGroups` ends at the box of that group while it is open. The Mermaid and Graphviz imports read both. The node of a closed group now moves along when all nodes inside move by the same distance.
