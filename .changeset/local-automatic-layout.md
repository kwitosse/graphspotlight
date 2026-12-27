---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
---

The automatic layout keeps the picture still when new data changes little: only nodes near a new, removed or relinked node move, and all others keep their exact place. `createInitialLayout()` does the same with `previousPositions`, and takes `changedNodeKeys` for nodes whose links or sizes changed.
