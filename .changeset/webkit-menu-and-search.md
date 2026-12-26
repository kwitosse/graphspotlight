---
'@graphspotlight/interactions': patch
'@graphspotlight/engine': patch
---

Fix two faults in WebKit: a tap on a result of the graph search now opens it, and the first click after the browser's own right-click menu is no longer lost when `rightButtonPan` is used with `contextMenuTiming: 'native'`.
