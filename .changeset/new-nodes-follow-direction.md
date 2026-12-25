---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

With `graphUpdatePolicy="preserve"`, new nodes follow the direction of the
picture. When most edges point from left to right, a new caller lands to the left
of its target and a new dependency to the right of its source. New nodes also
keep room for labels and for nodes that were measured in the page.

`createGraphPositionMemory` does the same. Its `capture` accepts the result of
`engine.getNodeMeasurements()` as a second argument.
