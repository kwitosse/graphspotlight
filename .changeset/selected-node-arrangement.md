---
'@graphspotlight/core': minor
'@graphspotlight/editing': minor
---

Add opt-in commands to align selected node centers or edges and distribute
measured rectangles with equal spacing. Commit the world-space positions as
one undoable edit or an atomic store batch.

Expose the graph replacement revision so history can invalidate pending edits
after a load or clear, including when an event listener throws.
