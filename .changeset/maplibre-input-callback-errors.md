---
'@graphspotlight/adapter-maplibre': patch
---

When an `attachInput` callback throws, `onError` now receives the original
error as `cause`. Without an `onError` callback the error is reported as an
uncaught error. Before, map input switched itself off without any message.
