---
'@graphspotlight/editing': patch
---

A pointer connection now ends when its commit throws after `confirm`, for
example because another history step is still open. Before, the editor stayed
in the `confirming` state and ignored every press on the graph until Escape.
