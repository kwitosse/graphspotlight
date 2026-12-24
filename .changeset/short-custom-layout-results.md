---
'@graphspotlight/layouts': patch
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
---

A custom layout can now return only `{ positions: [{ id, position }] }`. The
engine derives each `key` from the `id` and computes the `bounds`. Annotate such a
layout with the new `CustomGraphLayout` type. `GraphLayout` and the results of the
built-in layouts keep both fields.
