---
'@graphspotlight/engine': minor
'@graphspotlight/layouts': minor
---

Add `createTidyPartsLayout`. After many small updates, the automatic layout keeps
nodes where people know them, but long distances build up. Now each connected
part of the graph can get a new arrangement at its place, one after the other,
while nobody uses the graph. Pass it to `tidyWhenIdle`. Off by default.
