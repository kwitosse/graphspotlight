import json

import networkx as nx
import pandas as pd
import pytest
from graphspotlight import Graph3D, GraphMap


def offices():
    return [("Hamburg", "Lisbon")], pd.DataFrame(
        {
            "id": ["Hamburg", "Lisbon"],
            "lat": [53.55, 38.72],
            "lon": [10, -9.14],
            "tier": ["Top", "Low"],
            "z": [1, 2.5],
        }
    )


def places(view):
    return {node["label"]: node.get("place") for node in view._graph["nodes"]}


def test_the_map_finds_the_places():
    view = GraphMap(*offices(), node_size="z", filters="tier")
    assert places(view) == {"Hamburg": [10.0, 53.55], "Lisbon": [-9.14, 38.72]}
    assert view._options["tiles"] is None
    assert view._options["filters"][0]["label"] == "tier"


def test_the_map_takes_other_names_routes_and_tiles():
    edges, nodes = offices()
    view = GraphMap(
        edges,
        nodes.rename(columns={"lat": "y", "lon": "x"}),
        latitude="y",
        longitude={"Hamburg": 11, "Lisbon": -9},
        route=[[(11, 53), (0, 45), (-9, 38)]],
        tiles="https://tile.example.com/{z}/{x}/{y}.png",
        attribution="Example",
    )
    assert places(view)["Hamburg"] == [11.0, 53.55]
    assert view._graph["edges"][0]["route"][1] == [0.0, 45.0]
    assert view._options["tiles"]["attribution"] == "Example"
    view.update(tiles=None)
    assert view._options["tiles"] is None


def test_the_map_says_what_is_wrong():
    edges, nodes = offices()
    with pytest.raises(ValueError, match="latitude=…"):
        GraphMap(edges, nodes.drop(columns="lat"))
    with pytest.raises(ValueError, match="'Hamburg' must be a number from -90 to 90, not 99"):
        GraphMap(edges, nodes, latitude=[99, 1])
    with pytest.raises(ValueError, match="{z}"):
        GraphMap(edges, nodes, tiles="https://tile.example.com")
    with pytest.warns(UserWarning, match="1 of 2 nodes have no place") as caught:
        view = GraphMap(edges, nodes, latitude=[None, 1])
    assert caught[0].filename == __file__
    assert places(view)["Hamburg"] is None
    with pytest.raises(NotImplementedError, match="GraphMap cannot save"):
        view.save_image("map.png")


def test_space_takes_columns_positions_and_layers():
    edges, nodes = offices()
    view = Graph3D(edges, nodes, x="lon", y="lat", z="z", unit="m")
    assert places(view)["Hamburg"] == [10.0, 53.55, 1.0]
    assert view._options["space"] == {"axes": ["lon", "lat", "z"], "unit": "m"}

    graph = nx.path_graph(4)
    view = Graph3D(graph, positions=nx.spring_layout(graph, dim=3, seed=1))
    assert all(len(place) == 3 for place in places(view).values())
    view.update(positions={0: (1, 2, 3)})
    assert places(view) == {"0": [1.0, 2.0, 3.0], "1": None, "2": None, "3": None}

    view = Graph3D(edges, nodes, layer="tier", layers=["Low", "Top"])
    assert view._options["space"] == {"layers": ["Low", "Top"]}
    assert [node["layer"] for node in view._graph["nodes"]] == ["Top", "Low"]


def test_space_says_what_is_wrong():
    edges, nodes = offices()
    with pytest.raises(TypeError, match="needs one of these"):
        Graph3D(edges, nodes)
    with pytest.raises(TypeError, match="all three"):
        Graph3D(edges, nodes, x="lon", y="lat")
    with pytest.raises(ValueError, match="'Hamburg' must be three numbers"):
        Graph3D(edges, positions={"Hamburg": (1, 2), "Lisbon": (1, 2)})
    with pytest.raises(ValueError, match="layers has no 'Low'"):
        Graph3D(edges, nodes, layer="tier", layers=["Top"])
    with pytest.raises(ValueError, match=r"must end with \.png, not"):
        Graph3D(edges, nodes, layer="tier").save_image("space.svg")


@pytest.mark.parametrize("view", [GraphMap(*offices()), Graph3D(*offices(), layer="tier")])
def test_pages_and_selections_work(view, tmp_path):
    page = view.to_html(tmp_path / "page.html")
    assert "Hamburg" in page
    view.selected_nodes = ["Lisbon"]
    assert len(view._selection["nodes"]) == 1
    json.dumps([view._graph, view._options], allow_nan=False)
