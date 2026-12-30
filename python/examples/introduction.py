"""Writes introduction.ipynb. Run it after changing the cells below."""

import json
from pathlib import Path

CELLS = [
    """# GraphSpotlight in a notebook

Hover over a node to see its neighbors, drag nodes, and click to select. Scrolling
moves the notebook. Hold Ctrl or Command to zoom.""",
    "import networkx as nx\nfrom graphspotlight import Graph",
    """## A NetworkX graph

Colors, sizes and widths come from attributes, dictionaries or metrics.""",
    """characters = nx.les_miserables_graph()

view = Graph(
    characters,
    node_color=nx.community.louvain_communities(characters, seed=1),
    node_size=characters.degree,
    edge_width="weight",
)
view""",
    """## Work with the selection

Select nodes above, then run the next cell. It also works the other way round.""",
    "view.selected_nodes",
    'view.selected_nodes = ["Valjean", "Javert"]\nview.focus(view.selected_nodes)',
    """## Change the data, keep the picture

`update` changes the view above. Nodes that are still there keep their place, and
new ones appear next to their neighbors.""",
    """grown = characters.copy()
grown.add_edge("Valjean", "New character", weight=5)
grown.add_edge("Javert", "New character", weight=2)

view.update(
    grown,
    node_color=nx.community.louvain_communities(grown, seed=1),
    node_size=grown.degree,
)""",
    """## A table of edges

`table=True` shows the data below the graph. Both share the selection.""",
    """import pandas as pd

calls = pd.DataFrame(
    {
        "source": ["Web shop", "Web shop", "Gateway", "Gateway", "Checkout", "Checkout", "Catalog"],
        "target": ["Gateway", "Images", "Checkout", "Catalog", "Payments", "Database", "Database"],
        "requests": [900, 640, 210, 690, 180, 200, 650],
    }
)
services = Graph(
    calls,
    directed=True,
    layout="layers",
    direction="right",
    edge_width="requests",
    edge_label="requests",
    height=360,
    table=True,
)
services""",
    """## Share it

The page works without Python and without a network connection.""",
    'view.to_html("characters.html");',
    """## More layouts and looks

A timeline with a lane for each team, and cards with numbers.""",
    """from graphspotlight import layouts, styles

tasks = pd.DataFrame(
    {
        "id": ["Research", "Sketch", "API", "Search", "Tests", "Launch"],
        "team": ["Design", "Design", "Backend", "Frontend", "Frontend", "Design"],
        "start": pd.to_datetime(
            ["2026-01-05", "2026-01-11", "2026-01-19", "2026-01-31", "2026-02-16", "2026-03-06"]
        ),
        "done": [1, 1, 0.8, 0.45, 0.1, 0],
    }
)
order = list(zip(tasks["id"], tasks["id"][1:]))

Graph(order, tasks, directed=True, node_color="team", layout=layouts.timeline("start", lane="team"))""",
    """Graph(
    order,
    tasks,
    directed=True,
    node_color="team",
    node_style=styles.progress_card("done"),
    layout="snake",
    height=320,
)""",
    """## A Mermaid flowchart, and events in time

`from_mermaid` and `from_dot` read diagrams you already have. `events` adds a row for
each node, and `patterns` finds rings, stars and other shapes.""",
    '''from graphspotlight import from_mermaid

flow = from_mermaid(
    """
    flowchart LR
      subgraph shop [Web shop]
        cart([Cart]) --> paid{Paid?}
        paid -. no .-> cart
      end
      paid -- yes --> pack[Pack the parcel] ==> ship([Ship])
    """,
    height=300,
)
flow''',
    """payments = pd.DataFrame(
    [
        ("Ada", "Bo", "2026-03-02", 120),
        ("Bo", "Cem", "2026-03-03", 118),
        ("Cem", "Ada", "2026-03-04", 115),
        ("Dana", "Bo", "2026-03-09", 40),
        ("Ada", "Dana", "2026-03-17", 60),
        ("Bo", "Cem", "2026-03-21", 75),
    ],
    columns=["source", "target", "date", "euros"],
)

money = Graph(
    payments, directed=True, edge_width="euros", events="date", patterns=True, height=360
)
money""",
    """## On a map and in space

`GraphMap` puts nodes at their latitude and longitude. The land comes with the package.
`Graph3D` is for data whose depth means something, such as the tiers of a system.""",
    """from graphspotlight import Graph3D, GraphMap

offices = pd.DataFrame(
    {
        "id": ["Hamburg", "Lisbon", "Nairobi", "New York", "Tokyo"],
        "lat": [53.55, 38.72, -1.29, 40.71, 35.69],
        "lon": [10.0, -9.14, 36.82, -74.0, 139.69],
        "staff": [320, 90, 60, 210, 140],
    }
)
flights = [("Hamburg", "Lisbon"), ("Hamburg", "Nairobi"), ("Lisbon", "New York"), ("New York", "Tokyo")]

world = GraphMap(flights, offices, node_size="staff")
world""",
    """tiers = {"Web shop": "Web", "Gateway": "Web", "Images": "Services", "Checkout": "Services"}
tiers |= {"Catalog": "Services", "Payments": "Services", "Database": "Data"}

space = Graph3D(calls, layer=tiers, layers=["Data", "Services", "Web"], node_color=tiers)
space""",
]


def cell(index: int, source: str) -> dict:
    kind = "markdown" if index in (0, 2, 4, 7, 9, 11, 13, 16, 19) else "code"
    extra = {} if kind == "markdown" else {"execution_count": None, "outputs": []}
    return {
        "cell_type": kind,
        "id": f"cell-{index}",
        "metadata": {},
        "source": source.splitlines(keepends=True),
        **extra,
    }


notebook = {
    "cells": [cell(index, source) for index, source in enumerate(CELLS)],
    "metadata": {
        "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
        "language_info": {"name": "python"},
    },
    "nbformat": 4,
    "nbformat_minor": 5,
}
Path(__file__).with_suffix(".ipynb").write_text(
    json.dumps(notebook, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
)
