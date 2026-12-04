---
'@graphspotlight/renderer': minor
'@graphspotlight/interactions': minor
---

Expose optional CSS-pixel anchors for native Canvas nodes and visible clipped edge paths in context menu and tooltip payloads.

Keep clipped edge focus anchors on the viewport boundary and omit native node
anchors when the painted body and stroke miss the viewport.

Canvas also exposes optional anchor visibility evidence. Keyboard menus skip
an item confirmed hidden and retain the logical fallback when visibility is unknown.
