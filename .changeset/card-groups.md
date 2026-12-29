---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

Zoom and move many components as nodes with less work. In a graph with more than 200 cards, the browser skips cards far outside of the view while the camera rests, and they keep their state. A change in one card renders and lays out only its surroundings. Cards now sit in small groups inside the layer, so do not build on the elements around a card.
