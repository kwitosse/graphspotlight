---
'@graphspotlight/renderer': minor
---

Canvas graphs from 10,000 nodes and edges on start to pan and zoom without a jerk. While the camera rests, Canvas prepares the picture of the next move in short steps. After a quick zoom gesture, it goes back to moving a picture sooner. The prepared picture takes memory, so it is dropped after a minute without a move.
