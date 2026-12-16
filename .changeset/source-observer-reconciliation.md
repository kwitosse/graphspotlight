---
'@graphspotlight/core': patch
'@graphspotlight/engine': patch
---

Keep attached engine views synchronized after a store observer throws. The
mutation remains committed and the original error still reaches its caller.
A delayed notification for an older mutation preserves geometry installed
for a newer, reentrant source version.
