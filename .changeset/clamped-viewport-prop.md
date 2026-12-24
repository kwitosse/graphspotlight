---
'@graphspotlight/react': patch
---

A `viewport` prop with a zoom beyond the limits, such as
`viewport={{ zoom: 100 }}`, calls `onViewportChange` once with the zoom in use.
Before, storing that value in React state could start an endless render loop.
