---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
---

Your own layouts can recognize closed groups. `context.closedGroups` lists each one
with its name, the key of its node and the keys of its members. Pipelines and
`createLayoutWorkerInput` pass the list on.
