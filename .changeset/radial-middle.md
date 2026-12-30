---
'@graphspotlight/layouts': minor
---

Without `rootId`, the radial layout puts the node with the most neighbors in the middle. Before, it took the first ID in the alphabet, which often gave many rings on one side. With `traversal: 'outgoing'` or `'incoming'`, nothing changes. To keep the old picture, pass `rootId`.
