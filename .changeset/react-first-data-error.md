---
'@graphspotlight/react': patch
---

Invalid data in the first `graph`, such as an edge to a missing node, is now
reported to `onError` like invalid data in a later `graph`. Before, it removed
the surrounding React tree. The graph appears as soon as you pass valid data.
Without `onError`, the error is still thrown.
