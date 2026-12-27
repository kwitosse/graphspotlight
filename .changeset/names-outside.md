---
'@graphspotlight/layouts': minor
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/engine': minor
---

Labels have the placement `'outside'`: in circular, radial, concentric and dendrogram
layouts, names follow the direction away from the middle and never stand upside down.
The view leaves room for them. Layouts report that direction as `outward`. The radial
layout now keeps the branches of a tree together by itself, which changes the default
picture of trees. `placement: 'even'` brings the old one back.
