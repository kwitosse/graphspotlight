---
'@graphspotlight/editing': minor
---

`history.begin(label, { nodeIds, edgeIds })` records and takes back only changes to
these items. Before, a data update that arrived during a drag became part of the
undo step. The resize and bend tools now do this on their own.
