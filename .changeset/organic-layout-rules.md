---
'@graphspotlight/layouts': minor
---

Add `createOrganicLayout`, a force layout that follows rules. Chosen nodes stand on
one line (`rows`, `columns`), are left of or above others (`leftToRight`,
`topToBottom`), and nodes of one type stay close together (`together`). Rules that
contradict each other throw an error that names the nodes.
