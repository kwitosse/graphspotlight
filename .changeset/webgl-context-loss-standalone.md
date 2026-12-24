---
'@graphspotlight/renderer-webgl': patch
---

A WebGL renderer without an engine switches to Canvas when the browser takes its
context away, and back to WebGL afterwards. Before, the graph stayed blank until
the next `render()` call. Graphs with an engine were not affected.
