---
'@graphspotlight/vue': patch
---

A Worker layout kept in a Vue `ref` or `data()` now runs. Before, it failed
with "Force accessor request was superseded or cancelled" and the nodes stayed
on one spot.
