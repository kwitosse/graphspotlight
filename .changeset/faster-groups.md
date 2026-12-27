---
'@graphspotlight/analytics': patch
---

`optimizeModularity` is about 1.5 to 7 times as fast in graphs with 10,000 and
more nodes. It no longer tries more visiting orders there, because they hardly
found better groups. In large graphs, some nodes can be in another group than
before.
