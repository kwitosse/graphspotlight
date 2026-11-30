---
'@graphspotlight/interactions': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
---

Node drag start and end callbacks now require movement beyond the drag threshold. A click or stationary press no longer emits legacy drag callbacks. Actual single-node and group drags still report one start and the corresponding end, and the React drag lifecycle retains its cancellation reasons.
