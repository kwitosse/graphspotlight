---
'@graphspotlight/renderer': minor
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
---

Keep the keyboard focus visible on selected nodes and edges. Focus now wins over
the selection stroke, and both widths add up.

After a move with Shift and an arrow key, the item list announces the distance,
such as "Orders moved 20 right, 10 up", instead of coordinates. Translate it with
`movedLabel`.

**Breaking:** `itemList={false}` no longer leaves an empty tab stop. If your app
handles keys while the graph has the focus, pass `tabIndex={0}` in React or
`tabindex="0"` in Vue. In React, a graph with `onContextMenu` stays a tab stop.
