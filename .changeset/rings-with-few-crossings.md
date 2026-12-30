---
'@graphspotlight/layouts': minor
---

The radial layout puts linked nodes close together on their rings, so far fewer
edges cross. This is `placement: 'links'`, the new default for graphs that are not
trees. Without `startAngle`, the picture also turns so that names stay readable.
After a small change, the nodes keep their places. Pass `placement: 'even'` for the
rings as they were before.
