---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
'@graphspotlight/editing': minor
---

Tables of lanes that people can change. `createLaneTableLayout()` places nodes in rows,
columns or both, `createLaneTableLayer()` draws them with their titles, and
`attachLaneEditing()` lets people move, resize, rename, add and remove lanes with a
pointer or the keyboard. A node that is dropped in another lane gets its new lane in
its data. Every change is one undo step.
