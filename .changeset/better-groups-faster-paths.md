---
'@graphspotlight/analytics': patch
---

`optimizeModularity` takes less time than before and finds better groups in most graphs. Instead of starting over several times, it combines what separate searches agree on. `createOverviewGroups` takes about half the time in graphs with 1,000 and more nodes. `shortestPath` searches from both ends, which is many times as fast when you ask often about one graph. Some nodes can be in another group than before, and among equally short paths, another one can be returned.
