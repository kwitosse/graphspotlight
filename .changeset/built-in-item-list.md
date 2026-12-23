---
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Graphs are usable with the keyboard and expose their nodes and edges to screen
readers by default. The React, Vue, Svelte and Angular components contain a
visually hidden list: arrow keys move the focus on the Canvas, Space and Enter
select, and Shift with an arrow key moves a node. Translate its texts with
`itemList`. Plain TypeScript apps call the new `attachGraphItemList`.

**Breaking:** the React and Vue components now have `role="group"` instead of
`role="img"`, and Tab focuses the list inside the graph instead of the graph
itself. If your app binds its own keys to the graph or looks it up as an image,
pass `itemList={false}` to keep the previous behavior.
