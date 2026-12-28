---
'@graphspotlight/engine': minor
'@graphspotlight/layouts': minor
---

Add `createTidyLayout` and `tidyWhenIdle`. A hierarchy with `keepOrder` collects
crossings when the data changes often. Now it can lose them in small animated
steps while nobody uses the graph. Off by default.
