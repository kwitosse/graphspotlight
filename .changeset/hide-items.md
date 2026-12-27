---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`engine.hideItems`, `showOnlyItems` and `showAllItems` hide nodes and edges by ID, and `undoHide` undoes each step. Positions and camera stay. Saved views keep what is hidden. `getHideMenuItems` returns the entries for `GraphContextMenu`, whose `items` now also receives the engine, and `GraphHiddenNote` tells people how much is hidden.
