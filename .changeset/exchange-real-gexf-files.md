---
'@graphspotlight/adapter-gexf': minor
---

Import GEXF 1.1 to 1.3 files as Gephi and NetworkX write them. Positions, colors, sizes, thickness and basic shapes of the viz module arrive in the graph and are written back on export. Parallel edges without a kind, list types and foreign extensions import too, and `issues` names each kind of skipped or changed content with severity `info`. Files that imported before give the same result.
