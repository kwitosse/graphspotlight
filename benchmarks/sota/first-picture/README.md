# Which first picture is easier to read?

`createAutoLayout()` chooses between the usual organic picture and layers. This
measures whether it chooses well, on 95 real graphs with 8 to 325 nodes:

```bash
pnpm build
node benchmarks/sota/first-picture.mjs
```

It takes about half a minute. The script draws each graph as SVG with every layout, in
views of 1200 × 700, 800 × 600 and 390 × 700 pixels, and counts what is really in the
picture: names, the size of the nodes, and crossings.

## What counts as better

Layers suit a graph when they cost nothing: they show at least as many names, nodes
almost as large (or zoom 0.75), and at most a few more crossings. Then their advantage
is free: all arrows point the same way. A graph with half of its nodes in cycles
never counts, because its picture should show the cycle. These limits are our own
judgment. We looked at the pictures, but asked no users.

## Result, 2026-12-29, in the desktop view

Layers suit 35 of the 95 graphs. "Wrong" are graphs that a rule puts into layers
although that hides names or costs something else.

| Rule                                                     | Layers | Wrong | Missed |
| -------------------------------------------------------- | -----: | ----: | -----: |
| No cycles                                                |     73 |    43 |      5 |
| At most 25 nodes                                         |     47 |    13 |      1 |
| No cycles, at most 25 nodes                              |     37 |     8 |      6 |
| Widest layer has at most 8 nodes                         |     35 |     7 |      7 |
| Widest layer at most 8, less than half in cycles         |     30 |     2 |      7 |
| `createAutoLayout()`: arrange both, compare, then choose |     34 |     0 |      1 |

- No value of the data alone is reliable, because the length of the names and the
  shape of the view decide as much. So the layout tries both.
- In the smaller views, `createAutoLayout()` is wrong for 0 (800 × 600) and 1 (phone)
  of the graphs and misses 4 and 1. In no view does it hide a name that the organic
  picture shows.
- The limits were set with 64 graphs (`"set": "first"`). The other 31 (`"set": "check"`)
  were collected afterwards. Among them, 18 got layers in the desktop view, none wrongly.
- Rings and circles never won clearly: they cross far more edges. Trees get the same
  picture from the hierarchical layout. So the layout does not offer them.
- Above 100 nodes, the organic picture showed more names in every graph.

## Where the graphs come from

`graphs.json` holds only names and links.

- Packages: dependencies from the npm registry, PyPI and Debian, read on 2026-12-29.
- Code: imports inside packages of the Python standard library, Hono and this repository.
- Classes: the DOM types of TypeScript, and classes of the Python standard library.
- Schemas: AdventureWorks, Chinook, Northwind, Pagila and Sakila. Only table names and
  foreign keys.
- Folders of this repository, and the sample data of its examples (invented).
- Zachary's karate club, the states of TCP (RFC 9293) and of Linux processes, two
  cycles from biology, and the Circle line in London.
