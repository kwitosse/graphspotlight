---
'@graphspotlight/adapter-graphml': minor
---

Import GraphML files as NetworkX, igraph and yEd write them. Edges without an ID, or with a repeated one, get a stable generated ID, IDs may contain spaces, and yEd labels, geometry, colors and basic shapes arrive in the graph. Everything that is skipped or changed is listed in `issues` with severity `info`. Files that imported before give the same document. `maxAttributes` now defaults to 32, because yEd labels need more than 16.
