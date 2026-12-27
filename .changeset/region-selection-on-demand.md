---
'@graphspotlight/interactions': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
---

Make the first download about 4 KB smaller: the code for `regionSelection` loads
when an app turns it on. A drag before it is there selects nothing and reports a
rejected region with the reason `loading`.
