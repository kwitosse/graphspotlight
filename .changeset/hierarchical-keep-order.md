---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
---

`createHierarchicalLayout({ keepOrder: true })` arranges changed data in the
order of the picture before. Nodes in the same layer keep their order, cycles
their direction and separate parts their place, also with open groups and
right-angled edges. The engine and all framework components pass on the last
picture. Without the option nothing changes. Custom layouts can read the last
picture in `context.previousPositions` with the new capability
`previousPositions`.
