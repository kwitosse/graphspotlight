---
'@graphspotlight/editing': patch
---

Preserve the original graph replacement error from `history.apply()` when a
synchronous listener loads or clears the graph and a history subscriber also
throws during the reset notification.
