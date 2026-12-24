---
'@graphspotlight/engine': minor
'@graphspotlight/interactions': minor
---

Framework bindings can share more code. The engine adds `finishLayout`,
`awaitsFirstLayout` and `updateGraphViewport`. The interactions package adds
`createGraphInputEvents`, which turns pointer input into click, hover and drag
events with your data, and `resolveGraphInputPolicy`. `attachGraphInput` accepts
`preparePreservedGraph` to place new nodes before preserved data is shown.
