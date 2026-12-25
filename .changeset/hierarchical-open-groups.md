---
'@graphspotlight/layouts': patch
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

`createHierarchicalLayout()` now makes room for open groups. Their boxes no
longer overlap and contain only their own nodes, also when groups are nested.
Pictures without open groups do not change. Custom layouts can read the open
groups in `context.groups`. A layout with `capabilities.groups` also gets measured
nodes. Opening a group runs the layout of the framework components again when a
layout ran while the group was closed.
