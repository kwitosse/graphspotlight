---
'@graphspotlight/layouts': minor
---

Arrange very large graphs in seconds. A hierarchy of 20,000 nodes takes about 8
instead of 80 seconds, and `createForceLayout` and `createForceAtlasLayout` take
4 to 6 seconds for 100,000 nodes instead of 17 to 70. Above 5,000 nodes both
force layouts start from an arrangement of merged neighbors, so their pictures
change, with neighbors closer together. Smaller graphs keep their pictures.
