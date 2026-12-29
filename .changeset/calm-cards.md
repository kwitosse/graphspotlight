---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

Move and update many components as nodes with less work. In a graph with more than 200
cards, cards stay in the document after they left the view, up to 1,000 of them, and
cards around the view are added while the camera rests. If only the content of a card
changes, the canvas is not painted again.
