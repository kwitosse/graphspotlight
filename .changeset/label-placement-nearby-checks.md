---
'@graphspotlight/renderer': minor
---

Label mode `placement` shows far more edge labels with the default limits. It
now compares a label only with nodes, edges and labels near it, so a map with 20
nodes and 30 edges no longer runs out of checks and hides most of its edge
labels. The default for `maxPlacementChecks` is 20,000 instead of 10,000. The
time limit of 12 milliseconds stays the same.
