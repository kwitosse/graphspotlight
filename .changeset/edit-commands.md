---
'@graphspotlight/editing': minor
'@graphspotlight/core': minor
'@graphspotlight/engine': minor
'@graphspotlight/interactions': minor
---

Add `createEditCommands`: copy, cut, paste, duplicate, delete, select all, undo
and redo with replaceable keys. It records every node that people move, also after
an interrupted drag. The engine reports such moves as `nodes:moved`, and
`history.recordMove` turns them into a step.

Fix undo after a layout. A layout that moved a node made earlier steps with it a
conflict, so for example a new node could no longer be undone.
