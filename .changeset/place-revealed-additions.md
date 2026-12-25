---
'@graphspotlight/engine': patch
---

`createLayoutUpdateController` with an automatic mode places a new node that a
filter or closed group hid as soon as it is shown. It used to stay at the origin.
