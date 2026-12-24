---
'@graphspotlight/editing': patch
---

`planPasteSubgraph` accepts a copied graph whose edges name numeric node ids
as text, as the graph itself does. Before, it threw "Clipboard edge
references a node outside it."
