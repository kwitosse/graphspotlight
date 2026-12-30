---
'@graphspotlight/layouts': patch
---

`createTidyLayout` only reports fewer crossings when they stay gone in the next step. Repeating it until nothing improves could go on forever before.
