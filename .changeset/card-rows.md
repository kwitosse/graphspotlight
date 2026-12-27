---
'@graphspotlight/react': minor
'@graphspotlight/engine': minor
---

Edges can connect to rows inside a card of `renderNode`. Wrap a row in `GraphRow` and name it in the edge attributes `sourceRow` and `targetRow`. The line follows when the card changes, and selecting a row highlights everything that leads to it and that it leads to. `selectedRow` and `onSelectedRowChange` connect it to your app. An `edgeAnchors` function now also receives the `route` of the layout.

A new `graph` with the same nodes no longer forgets the sizes of their cards, which made them overlap after the next layout.
