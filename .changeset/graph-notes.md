---
'@graphspotlight/renderer': minor
'@graphspotlight/interactions': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphNotes` shows notes in the graph and lists all of them. People write notes at a node, an edge or a place, filter them by type and state, sort them, go to their place and mark them as done. A press on a note in the graph shrinks it to a badge with its number. Annotations have the new optional fields `type`, `author`, `createdAt`, `state` and `collapsed`, and stored ones keep working. Without a framework, use `attachGraphNotes`. The code loads on its own. An annotation layer has the new options `types`, `numbers` and `leaders`, and the new methods `measure`, `setFilter` and `setCurrent`.
