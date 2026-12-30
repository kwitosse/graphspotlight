---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Make room for cards that open. With `makeRoom`, the other nodes now also move aside when a card or a node grows, and go back when it shrinks. In layers, everything behind the card moves on together and edges keep their bends. The top edge of the card stays, so the button stays under the pointer. Without a framework, use the new engine option `makeRoom` or `engine.setMakeRoom(true)`.
