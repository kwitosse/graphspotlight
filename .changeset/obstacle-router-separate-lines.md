---
'@graphspotlight/layouts': minor
---

The obstacle router draws clearer routes and routes far more edges. Edges
without a common node no longer lie on the same line: the router moves such
lines `laneSpacing` apart. Routes have fewer bends, and parallel edges and
self-loops stay near their nodes instead of running around the whole diagram.
The router now finds the boxes near a line quickly, so graphs that used to reach
the work limit are routed completely in less time. Options and defaults stay the
same, but routes look different than before.
