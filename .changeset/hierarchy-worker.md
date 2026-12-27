---
'@graphspotlight/layouts': minor
---

`createBrowserWorkerHierarchicalLayout()` runs the hierarchical layout in a bundled Worker, so a large graph no longer stops the page while it is arranged. The picture is the same as on the main thread. Custom Worker layouts can name `capabilities` such as `groups` and `edgeRoutes`, and also receive label sizes, pinned nodes and the groups at which an edge ends.
