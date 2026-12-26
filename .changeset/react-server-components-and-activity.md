---
'@graphspotlight/react': patch
---

A Next.js page can render `Graph` directly from a server component, without a
file of its own that starts with `'use client'`. Before, the build failed with
"createContext is not a function".

Coming back to a page that React kept in a hidden `Activity` no longer fails with
"GraphEngine has been destroyed". New Next.js projects keep pages that way, and
`GraphControls`, `useGraphSelector` and `useGraphExtension` were affected.
