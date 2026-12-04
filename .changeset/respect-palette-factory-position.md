---
'@graphspotlight/editing': patch
---

Use an explicit node position returned by the palette factory. Factories that
omit a position still use the drop point or the keyboard viewport center.
