---
'@graphspotlight/analytics': patch
---

`maximumFlow` no longer reports zero flow when some edges have a very large
capacity, such as `Number.MAX_SAFE_INTEGER` for an unlimited connection.
Smaller capacities on the same route now limit the flow as expected.
