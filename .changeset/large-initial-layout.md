---
'@graphspotlight/layouts': minor
---

Graphs with more than 2,000 nodes and no positions get their first layout much
faster, and it no longer blocks the page for a second at a time. Trees and
clusters stay recognizable at 100,000 nodes, where they used to collapse into
one dense shape. Automatically arranged graphs of this size look different than
before. Smaller graphs, saved positions and explicit layouts do not change.
