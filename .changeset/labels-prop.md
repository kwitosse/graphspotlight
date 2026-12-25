---
'@graphspotlight/react': minor
'@graphspotlight/renderer': minor
---

Add a `labels` prop to `Graph` in React, for example
`<Graph labels={{ mode: 'all' }} />` to draw every label. The Canvas renderer has a
new method `setLabels()` that changes these options after it was created.
