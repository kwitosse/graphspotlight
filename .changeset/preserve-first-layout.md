---
'@graphspotlight/engine': patch
'@graphspotlight/interactions': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
---

`graphUpdatePolicy="preserve"` now arranges and fits the first data. Nodes that
are added later no longer land on top of each other. The graph companion shows
the actual selection when the application rejects a change.
