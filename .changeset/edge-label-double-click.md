---
'@graphspotlight/editing': patch
---

A double click on the middle of an edge, where its label sits, now opens the
label editor. A new bend starts only after the pointer moves. Before, the
first press added an invisible bend and the double click removed it, which
left two undo steps and no editor.
