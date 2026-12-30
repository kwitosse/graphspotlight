---
title: 'Python: Interactive Graphs in Jupyter Notebooks'
description: Draw interactive network graphs in Jupyter from NetworkX, pandas or a list of pairs. Read the selection in the next cell and share one HTML file.
---

# Graphs in Python and Jupyter

Draw a network from NetworkX, igraph, pandas or Polars in a notebook, explore it,
and use what you select in the next cell.

![A graph of the characters in Les Misérables, colored by community, with a search field and buttons above it](../assets/python-notebook.png)

## 1. Install

Python 3.10 or newer is required. The package is an alpha, so names and options can
still change.

```sh
pip install graphspotlight networkx pandas
```

It contains everything the browser needs. It works offline and sends no usage data.

## 2. Draw a graph

Run this in a notebook cell:

```python
import networkx as nx
from graphspotlight import Graph

characters = nx.les_miserables_graph()

view = Graph(
    characters,
    node_color=nx.community.louvain_communities(characters, seed=1),
    node_size=characters.degree,
    edge_width="weight",
)
view
```

Drag nodes, click to select and use the search field to find a name. Scrolling moves the
notebook. Hold <kbd>Ctrl</kbd> or <kbd>Command</kbd> while you scroll to zoom.

## 3. Use your own data

A table with one row per edge is enough. Columns called `source` and `target` are found
automatically:

```python
import pandas as pd

calls = pd.DataFrame(
    {
        "caller": ["Web shop", "Web shop", "Checkout"],
        "service": ["Checkout", "Catalog", "Payments"],
        "requests": [90, 240, 85],
    }
)
services = pd.DataFrame(
    {
        "name": ["Web shop", "Checkout", "Catalog", "Payments"],
        "team": ["Web", "Sales", "Sales", "Finance"],
    }
)

Graph(
    calls,
    services,
    source="caller",
    target="service",
    node_id="name",
    directed=True,
    layout="layers",
    node_color="team",
    edge_label="requests",
    table=True,
)
```

Colors, sizes and texts accept the name of a column, a dictionary, a list or a function.

## 4. Work with the picture

Select nodes in the graph above, then read them in the next cell. It also works the
other way round:

```python
view.selected_nodes
```

```python
view.selected_nodes = ["Valjean", "Javert"]
view.focus(view.selected_nodes)
```

`update` changes the data in place. In the default layout, known nodes stay where they
are and new ones appear next to their neighbors:

```python
grown = characters.copy()
grown.add_edge("Valjean", "New character", weight=5)
view.update(grown)
```

## 5. Share it

```python
view.to_html("characters.html")
view.save_image("characters.svg")
```

The HTML file is one page that works without Python and without a network connection. It
contains the names and tooltips, so check them before you send it. Pictures can be
`.png`, `.svg` or `.pdf`. The browser draws them, so the graph has to be visible.

## More to try

| You want to                             | Use                                                                   |
| --------------------------------------- | --------------------------------------------------------------------- |
| Show time, hierarchies or amounts       | `layout="tree"`, `layouts.timeline("start")`, `layouts.sankey("sum")` |
| Turn nodes into cards or small charts   | `node_style=styles.metric_card("visitors")`                           |
| Put nodes into boxes that open          | `group="team"`                                                        |
| Filter, or play how the graph grew      | `filters=["team"]`, `timeline="founded"`                              |
| Ask which nodes connect the others      | `analysis=True`                                                       |
| See what changed since the last version | `before=yesterday`                                                    |
| Show places on a map                    | `GraphMap(flights, airports)`                                         |
| Show heights or tiers in space          | `Graph3D(calls, layer="tier")`                                        |

`layouts`, `styles`, `GraphMap` and `Graph3D` come from `graphspotlight`, too.
`help(Graph)` explains every option.

## Good to know

- Tested with JupyterLab 4 in Chromium. VS Code, Google Colab, marimo and other
  notebooks that support anywidget should work, but are not tested with this version.
- The notebook file keeps the picture only if you turn on **Settings > Save Widget State
  Automatically** in JupyterLab. GitHub shows no interactive widgets.
- Above 250 nodes, arrowheads are left out.
- Your own React or Vue components cannot be nodes in Python. Use the cards and charts in
  `styles` instead.

To build a web app instead of a notebook, start with a
[quickstart for your framework](./index.md).
