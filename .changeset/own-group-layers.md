---
'@graphspotlight/layouts': minor
---

The hierarchical layout arranges open groups with its own method instead of
Dagre. Edges cross less often and rarely pass through a group that they do not
belong to. A group now ends before anything begins that its edges lead to, so
pictures with open groups look different and get taller.
