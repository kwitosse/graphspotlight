---
'@graphspotlight/layouts': patch
---

The hierarchical layout now arranges graphs whose node or edge IDs are names
such as `constructor`, `toString` or `__proto__`. Before, the run failed and
could damage built-in objects for the rest of the page.
