---
'@graphspotlight/interactions': minor
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': patch
---

Add tools that people switch between: `createGraphInputModes` with a select tool,
a hand tool and your own ones, with keys and a held space bar.

Add `selectBehind`: Alt and a click select what lies beneath the selected item.
`engine.pickAll(point)` lists every node and edge at a point, and
`expandSelection` adds the neighbors of a selection.

Fix region selection with `activation: 'background'`: a click on the background
did nothing. It now calls the click handler and clears the selection, unless the
region adds or removes.

With `dragSelectedNodes`, Shift and an arrow key now move the whole selection, as
a drag does.
