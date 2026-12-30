---
'@graphspotlight/core': minor
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/adapter-gexf': patch
'@graphspotlight/adapter-graphml': patch
'@graphspotlight/adapter-neo4j': patch
'@graphspotlight/export-browser': patch
---

Accept `null` and numbers as labels, as databases and JSON services return them. One
missing name used to keep the whole graph from loading. `null` means no label, and a
number is shown as text. The new type `GraphLabel` describes what is allowed. Code that reads
`label` from a `RawNode` or `RawEdge` as text now needs `String(...)`; the nodes and edges
of a snapshot keep their type.
