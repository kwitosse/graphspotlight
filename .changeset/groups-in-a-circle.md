---
'@graphspotlight/layouts': patch
---

In the hierarchical layout, open groups that lead to each other in a circle now follow each other instead of lying side by side. Edges keep out of the other groups and cross less often. For that, up to a tenth of all edges point against the direction, also in graphs without cycles between nodes. With `keepOrder`, such pictures change much less when the data changes.
