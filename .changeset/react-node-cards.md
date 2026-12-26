---
'@graphspotlight/react': minor
'@graphspotlight/engine': minor
'@graphspotlight/interactions': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
'@graphspotlight/editing': patch
---

React: `renderNode` draws nodes as your own React components. The graph measures
them, keeps them apart and lets people drag them, while buttons and links inside
keep working. `collapseOnClick` opens and closes a group with a click on its box,
and `rearrangeOnCollapse={false}` leaves the other nodes in place.
`centerOnNode(id, { reveal: true })` opens closed groups and branches first. The
ref also has `getRenderer()` and `getElement()` for companion packages.

All frameworks: `layoutOptions={{ animate: true }}` lets nodes glide to the places
of a new layout. The console says once when the graph has no height, or when a node
or edge has a field such as `color` that has no effect.

`GUIDE.md` in each package now covers its own framework and is shorter. It has new
recipes for React cards, an editor with undo, and moving between layouts.
