---
'@graphspotlight/editing': patch
---

The undo recipe in the README and the editing guide now records a node drag
through `onDragLifecycle`. With the previous recipe, Escape during a drag
left the step open, which blocked undo and made the next drag throw. The
README also names the right argument of `createPortAnchorResolver`.
