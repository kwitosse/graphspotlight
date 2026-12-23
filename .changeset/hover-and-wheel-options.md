---
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Show a tooltip with `tooltip` and highlight connected nodes on hover with
`highlightNeighbors`. Both work in React, Vue, Svelte, Angular and
`attachGraphInput`. With a keyboard, the item focused in the item list gets the
same feedback.

Choose what the mouse wheel does with `wheelAction`: `'zoom'` (default), `'pan'`
to move the graph with a trackpad, or `'page'` to let the page scroll. Pinching
and Ctrl or Command with the wheel always zoom.

The components now show a pointer over nodes and edges and a grabbing cursor
while panning. Set `cursorFeedback` to `false` to keep the old cursor.
