---
'@graphspotlight/core': patch
---

Keep edge lookups scoped to the requested endpoints when node IDs contain
arrow separators. For example, querying `getEdgesBetween('a', 'b->c')` now
returns only edges for that pair, even when an edge also connects `'a->b'` to
`'c'`. The same correction applies to lookups with `{ directed: false }`.
