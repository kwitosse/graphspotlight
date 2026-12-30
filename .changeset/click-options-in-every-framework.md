---
'@graphspotlight/engine': minor
'@graphspotlight/interactions': minor
'@graphspotlight/react': patch
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Vue, Svelte and Angular now have the options that only React had.

- `collapseOnClick` opens and closes a group or a branch with a click on its box or
  node. `rearrangeOnCollapse={false}` leaves all other nodes where they are.
- `focusOnPointerDown` sets whether a press on the graph takes the keyboard focus.
- `nodeDragLifecycle`, `panCancel` and `doubleClickZoomLifecycle` tell how a drag, a
  move of the view and a zoom after a double click ended, and why.
- `GraphResultList` shows results as a list of buttons in Svelte. In Angular it is
  `<graphspotlight-result-list>`.

**Changed:** in Vue, Svelte and Angular a press on the graph now takes the keyboard
focus, as in React. Before, a search field next to the graph kept it. Set
`focusOnPointerDown` to `false` to keep it there.

For your own binding, `createGraphStructure` has the same two options and a `click`
method, and the listeners of a graph component have `onNodeDragLifecycle`.
