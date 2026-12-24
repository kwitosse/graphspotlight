---
'@graphspotlight/editing': patch
---

`parseSubgraphClipboard` returns `null` for text whose nodes have no id.
Before, it accepted the text and pasting threw.
