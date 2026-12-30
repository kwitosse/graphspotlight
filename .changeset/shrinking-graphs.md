---
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
'@graphspotlight/engine': patch
'@graphspotlight/event-timeline': patch
---

A graph in a flexible column, such as `1fr`, gets narrower again with the window. Until
now, it could only grow. `GraphTable` and `GraphEventTimeline` no longer push the graph
next to them aside.
