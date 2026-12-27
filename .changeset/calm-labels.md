---
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
---

Names no longer appear and vanish while the camera moves. In the default and
automatic label mode, a name below its node that shows once stays while you zoom
in, and which names show no longer depends on where the camera is. Important
names still go first. Where nodes are crowded, about 10 to 20 % fewer names show
than before. This holds for graphs with up to 10,000 labels.

A label of an edge that had to leave the middle stays at its new place while it
can, instead of jumping back and forth with every zoom.
