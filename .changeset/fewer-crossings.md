---
'@graphspotlight/layouts': minor
---

`createHierarchicalLayout` crosses fewer edges, about a fifth to a third fewer
in most graphs. Long edges move as a whole when the layout looks for the best
order, and they keep their own way where a shorter line would cross others.
Graphs that cross no edges look as before.
