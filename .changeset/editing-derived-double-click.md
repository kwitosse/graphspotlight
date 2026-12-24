---
'@graphspotlight/editing': patch
---

With diagram tools installed, a double click on a collapsed group or cluster
reaches `onNodeDoubleClick` again, for example to open it. Before, the label
editor swallowed the event without opening.
