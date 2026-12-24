---
'@graphspotlight/adapter-graphology': patch
---

`graphologyToRawGraph` leaves out attributes that the graph store cannot
hold, such as dates, class instances and objects that refer to themselves.
Before, a `Date` made the graph fail to load and a self reference ended in a
stack overflow. The original attributes stay available in `data`. An
attribute named `__proto__` is kept as ordinary data.
