---
'@graphspotlight/interactions': patch
---

Support changing touch ownership on a mounted DOM input. Call `syncTouchAction()`
after changing a live policy and before the next touch gesture. Detaching restores
the host's inline touch-action value and priority while the binding owns them.
