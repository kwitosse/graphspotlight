---
'@graphspotlight/editing': patch
---

Replacing the graph during a radius resize or a bend drag now cancels the
gesture and calls `onCancel`. Before, the rest of the drag changed the new
graph without an undo step and without `onEdit`.
