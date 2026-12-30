# GraphSpotlight for Python

Interactive network graphs for Jupyter that stay put when your data changes.

```python
import networkx as nx
from graphspotlight import Graph

characters = nx.les_miserables_graph()

Graph(
    characters,
    node_color=nx.community.louvain_communities(characters, seed=1),
    node_size=characters.degree,
    edge_width="weight",
)
```

- **Your data as it is.** NetworkX and igraph graphs, pandas and Polars tables, or
  a list of pairs.
- **Updates without a jump.** `view.update(...)` keeps every known node, the camera
  and the selection where they are, and places new nodes next to their neighbors.
- **Works both ways.** Select nodes in the picture and read `view.selected_nodes` in
  the next cell, or set it from Python.
- **More than dots and lines.** Over 30 layouts from timelines to Sankey diagrams,
  cards and small charts as nodes, groups that open and close, and color palettes.
- **Made for exploring.** Search, filters, a table, the ways between two nodes, a time
  bar, notes, and a view of what changed since the last version.
- **Your diagrams, too.** `from_mermaid` and `from_dot` turn Mermaid flowcharts and
  Graphviz files into graphs that people can search, filter and fold.
- **Maps and three dimensions.** `GraphMap` for places, `Graph3D` for heights and tiers.
- **Offline and private.** The package contains everything the browser needs. It
  loads nothing from the network, except pictures and map tiles that you give as a web
  address, and sends no usage data.
- **Easy to share.** `view.to_html("graph.html")` writes one page that works without
  Python.

This package is an early alpha. Names and options can change.

## Install

```sh
pip install graphspotlight
```

Python 3.10 or newer is required.

### From the repository

You also need Node.js 22 and pnpm 11.

```sh
pnpm install
pnpm build
pnpm python:build
pip install ./python
```

Then open [the example notebook](https://github.com/kwitosse/graphspotlight/blob/main/python/examples/introduction.ipynb).

## Load data

```python
Graph(networkx_graph)
Graph(igraph_graph)
Graph([("a", "b"), ("b", "c")], directed=True)

# One row per edge. Columns called source and target are found automatically.
Graph(calls, source="caller", target="service", directed=True)

# A second table describes the nodes.
Graph(calls, services, node_id="name", node_color="team")

# Plain dictionaries, for example from a JSON file.
Graph({"nodes": [{"id": 1, "label": "One"}, {"id": 2}], "edges": [(1, 2)]})
```

Mermaid flowcharts and Graphviz files have functions of their own:

```python
from pathlib import Path
from graphspotlight import from_dot, from_mermaid

from_mermaid("""
flowchart LR
  cart([Cart]) --> paid{Paid?}
  paid -- yes --> pack[Pack the parcel]
  paid -. no .-> cart
""")
from_dot(Path("dependencies.dot"), node_color="team")
```

Shapes, colors, line styles, labels and subgraphs come from the text. All options of
`Graph` work and win over it. Mistakes are reported with their line and column. Other
kinds of Mermaid diagrams, icons and pictures are not supported.

Edges of NetworkX graphs are identified by `(source, target)`, or by
`(source, target, key)` in a multigraph. In all other cases, an edge is identified by
its row number, starting at 0.

## Colors, sizes and texts

| Option                         | What it does                                                       |
| ------------------------------ | ------------------------------------------------------------------ |
| `node_color`, `edge_color`     | A color, or values that become categories or a color range         |
| `node_size`, `edge_width`      | Numbers. The largest value gets the largest size                   |
| `node_label`, `edge_label`     | Texts. Nodes show `label` or their ID by default, `False` hides it |
| `node_tooltip`, `edge_tooltip` | A list of attributes, your own texts, or `False`                   |

Each option accepts:

- the name of an attribute or column, such as `"team"`. For nodes, `"degree"` always works
- a dictionary by node or edge, such as `nx.pagerank(graph)`
- a list in the order of the nodes or edges
- a function that receives the node or edge and its attributes
- for `node_color`, a list of sets, such as the communities NetworkX returns

A legend explains the colors. With more than eight categories, the eight most
frequent ones get a color. Numbers that count groups without a gap, such as 0, 1, 2, are categories. All other
numbers become a color range.

## Looks for nodes and edges

`styles` turns nodes into cards or small charts and edges into moving or marked lines:

```python
from graphspotlight import Graph, styles

Graph(
    pages,
    node_style=styles.metric_card("visitors", change="change", history="last_weeks"),
    node_color="team",
    edge_style="flow",
)
```

| For nodes | Styles                                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| Cards     | `card`, `metric_card`, `field_card`, `progress_card`                                                        |
| Charts    | `progress_ring`, `activity_rings`, `pie`, `gauge`, `bars`, `sparkline`, `radar`, `fill_level`, `heat_tiles` |
| Others    | `box` with the name inside, `avatar` with a picture or initials, `pulse`                                    |

Edges can be `gradient`, `flow`, `comet`, `tapered`, `double`, `road`, `rail`,
`chevron`, `wave`, `progress` or `neon`. Styles that need no values go by their name.
Values for charts are a list per node or a list of columns, such as
`styles.pie(["north", "south"])`. Bars, radars and tiles use one scale for all nodes.
Diagrams that draw their own nodes, such as Sankey, ignore `node_style`.

`node_shape` is a shape such as `"diamond"`, or values by node. `edge_line` is
`"dashed"`, `"dotted"` or `"thick"`, or values by edge. `edge_shape="curve"` bends the
edges. `palette` changes all colors: `"ember"`, `"fjord"`, `"graphite"`,
`"meadow"` or `"orchid"`, each for light and dark notebooks.

## Groups

`group="team"` draws a box around the nodes of each team. People open and close the
boxes. `group=["region", "team"]` puts boxes inside boxes, and `collapsed=True` or a
list such as `collapsed=["Sales"]` starts with closed ones. Groups fit best with the
layouts `force` and `layers`.

## Filter, table and overview

```python
Graph(calls, services, node_color="team", filters=["team", "cost", "since"], table=True, minimap=True)
```

- `filters` adds a button with a list of values for texts and two handles for amounts and
  dates. It works with attributes of nodes and edges.
- `table` adds the nodes and edges as a table below the graph. Rows and graph share the
  selection, filters apply to both, and people can save the rows as CSV. `True` takes all
  columns, a list such as `["team", "cost"]` chooses them. The table comes on top of
  `height`.
- `minimap` adds a small overview when the view has room for it.

These work without an option:

- **Legend:** click an entry to hide its nodes or edges, or drag the ends of a color range.
- **Find path:** choose two nodes to see the ways between them.
- **Right click:** hide nodes and edges, or show only the selected ones.

## Patterns and events

```python
Graph(payments, patterns=True)                    # where are there rings or stars?
Graph(payments, accounts, patterns=["type"], node_color="type")
Graph(payments, events="date")                    # what happened when?
```

- `patterns` adds a button that finds all triangles, stars, rings and chains, or every
  place that looks like the nodes people selected. A list such as `["type"]` also asks
  for equal values.
- `events` adds a row for each node below the graph with its edges as marks in time. Use
  `("start", "end")` for events that last. Selecting a mark selects the edge. The rows
  come on top of `height`.

## Questions, changes, time and notes

```python
Graph(graph, analysis=True)                       # which nodes connect the others?
Graph(today, before=yesterday)                    # what is new, removed or changed?
Graph(graph, timeline="founded")                  # play how the graph grew
Graph(graph, timeline=("start", "end"))
Graph(graph, notes=[{"text": "Still used?", "node": "Audit"}])
```

- `analysis` adds a menu with eight questions, for example about influence, groups and
  weak points. The answer colors the graph and lists the first ten.
- `before` takes the same kinds of data as the graph, or another `Graph`. Edges count as
  the same when they connect the same nodes. The comparison covers all attributes, so
  they become part of the view.
- `timeline` takes dates or numbers of nodes, edges or both.
- `notes=True` lets people write notes on nodes, on edges and in free places.
  `view.notes` returns them as a list of dictionaries, and `view.notes = saved` puts them
  back.
- `history=True` adds buttons to go back and forward through selections, filters and moves.

`view.save_image("graph.svg")` saves the whole graph as `.png`, `.svg` or `.pdf`. The view
has to be visible, because the browser draws the file. It appears shortly after the cell
has finished. `Graph3D` and `GraphMap` save `.png` only, and a map saves the part on screen.

## Maps

```python
from graphspotlight import GraphMap

GraphMap(flights, airports, node_size="passengers", edge_width="flights")
```

Nodes need a latitude and a longitude. Columns called `latitude` or `lat`, and
`longitude`, `lon` or `lng`, are found automatically. Colors, sizes, texts, `filters`,
`table`, `timeline`, `events`, `patterns` and `analysis` work as above.

- The map shows the land of the world and works offline. It has no streets or towns.
- `tiles="https://…/{z}/{x}/{y}.png"` adds map pictures from a service of your choice.
  Everyone who opens the view then loads them from there. Name the service with
  `attribution`, and check that its terms allow your use. `save_image` needs a service
  that sends a CORS header, which most do.
- `route` takes the way of an edge as a list of `(longitude, latitude)`.

## Three dimensions

```python
from graphspotlight import Graph3D

Graph3D(network, sensors, x="x", y="y", z="floor_height", unit="m")
Graph3D(calls, services, layer="tier", layers=["Data", "Services", "Web"])
Graph3D(graph, positions=nx.spring_layout(graph, dim=3))
```

Use it when depth means something, such as a height or a tier. Otherwise a flat graph is
easier to read. Drag to turn the view, or choose a side in the toolbar. It has fewer
options than `Graph`: labels, colors, search and selection.

## Layouts

`layout` is a name, or a layout with options:

```python
from graphspotlight import Graph, layouts

Graph(graph, layout="tree", direction="right")
Graph(tasks, layout=layouts.timeline("start", lane="team"))
Graph(money, layout=layouts.sankey("euros"))
```

| For                     | Layouts                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| Networks                | `force` (default), `auto`, `organic`, `force_atlas`, `stress`, `orthogonal`, `clusters`         |
| Processes, dependencies | `layers`, `lineage`, `swimlanes`, `table`, `columns`                                            |
| Trees                   | `tree`, `mind_map`, `balloon`, `indented`, `dendrogram`, `fishbone`, `org_chart`, `family_tree` |
| Parts of a whole        | `treemap`, `circle_pack`                                                                        |
| Time and numbers        | `timeline`, `scatter`                                                                           |
| Amounts                 | `sankey`, `chord`                                                                               |
| Circles and lines       | `circle`, `rings`, `concentric`, `grid`, `arc`, `spiral`, `honeycomb`, `snake`, `hive`          |

`help(layouts.timeline)` explains the options. Options that take a value by node or
edge accept the same things as `node_color`. Where a place has a meaning, such as on a
timeline, nodes cannot be dragged.

Use your own positions with `positions=nx.spring_layout(graph)`. `view.positions`
returns the current ones, also after dragging. Pass them to another `Graph` to show it
in the same arrangement:

```python
Graph(next_week, positions=view.positions)
```

## Update a view

```python
view = Graph(graph)
view            # shows the graph

view.update(new_graph)
view.update(node_color="team")
view.focus("Valjean")
```

With `"force"`, nodes that are still there do not move, unless you use groups or cards.
The other layouts arrange the graph again when nodes are added or removed.

React to a selection with `view.observe(handler, "selected_nodes")`, for example to
update a table next to the graph.

## Use the view

Drag nodes and the background, and click to select. The wheel scrolls the notebook.
Ctrl or Command with the wheel zooms, and `scroll_zoom=True` zooms without a key. Press
Tab to reach the graph and the arrow keys to move between nodes and edges.

## Good to know

- The notebook file does not store the picture unless you save the widget state.
  JupyterLab has **Settings > Save Widget State Automatically** for that. GitHub does
  not show interactive widgets.
- An exported page contains all labels and tooltips, and the values of `filters`,
  `table`, `timeline`, `events`, `patterns` and `before`. Limit them with `node_tooltip`, `edge_tooltip` and a list of columns before you
  share it.
- Above 250 nodes, the view leaves out arrowheads. In our cloud test, 3,000 nodes with
  6,000 edges appeared after 2 seconds and 10,000 nodes with 10,000 edges after 3
  seconds.
- Tested with JupyterLab 4 and marimo in Chromium. VS Code, Google Colab and other
  notebooks that support [anywidget](https://anywidget.dev) should work, but are not
  tested yet.

## Work on this package

The browser part is in `js/`. After a change, run `pnpm python:build`, then:

```sh
pip install -e "./python[test]" jupyterlab
pytest python/tests
pnpm python:check python3
```

The last command opens the example notebook in a real JupyterLab.

MIT licensed. The licenses of the included JavaScript libraries are in
`THIRD_PARTY_NOTICES.txt` in each folder of `graphspotlight/static`.
