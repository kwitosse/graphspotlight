---
'@graphspotlight/editing': patch
'@graphspotlight/engine': patch
'@graphspotlight/layouts': patch
---

Fix faults that random use of the new controls has found. A React app no longer
fails when it removes a graph that shows a path, and disabled items, the history
and the description can be removed after their graph. The history keeps what
people do beside the graph right after going back, and a selection whose path
they closed at once. A hierarchical layout around pinned nodes no longer stops
with "Layout result bounds are inconsistent".

Lane editing: people can take back the title of a lane that had a size but no title,
and the editing ends together with its graph. A table can be scrolled after its graph
is gone. A graph can also go away while it is recorded as a video.
