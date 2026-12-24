---
'@graphspotlight/adapter-gexf': patch
'@graphspotlight/adapter-graphml': patch
---

GEXF issues name the node or edge and the attribute that caused them, in
`itemId` and `keyId`. GraphML export issues do the same. Before, a wrong
value in a large file was reported without its location.
