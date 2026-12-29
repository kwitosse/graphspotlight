import datetime
import inspect
import json

import networkx as nx
import pandas as pd
import pytest
from graphspotlight import Graph, layouts, styles


def team_graph() -> nx.DiGraph:
    graph = nx.DiGraph()
    for index, (name, team) in enumerate([("a", "Web"), ("b", "Web"), ("c", "Ops")]):
        graph.add_node(name, team=team, day=datetime.date(2026, 1, index + 1), cost=index + 0.5)
    graph.add_edge("a", "b", amount=3)
    graph.add_edge("b", "c", amount=5)
    return graph


def test_every_layout_and_style_works_by_name_or_says_what_it_needs():
    for module, names, option in (
        (layouts, layouts.NAMES, "layout"),
        (styles, styles.NODE_NAMES, "node_style"),
        (styles, styles.EDGE_NAMES, "edge_style"),
    ):
        for name in names:
            create = getattr(module, name)
            assert create.__doc__, name
            needed = [
                parameter.name
                for parameter in inspect.signature(create).parameters.values()
                if parameter.default is parameter.empty
            ]
            if needed or name == "table":
                with pytest.raises(TypeError, match=needed[0] if needed else "row"):
                    Graph(team_graph(), **{option: name})
            else:
                json.dumps(Graph(team_graph(), **{option: name})._options)


def test_layout_values_reach_the_items():
    view = Graph(team_graph(), layout=layouts.timeline("day", lane="team", lane_order=["Ops"]))
    assert view._options["layout"] == "timeline"
    assert view._options["layoutOptions"] == {"laneOrder": ["Ops"]}
    assert view._options["layoutFields"] == [["time", "lane"], []]
    assert view._graph["nodes"][0]["layout"] == {"time": "2026-01-01", "lane": "Web"}

    view.update(layout=layouts.sankey("amount"))
    assert [edge["layout"]["value"] for edge in view._graph["edges"]] == [3, 5]


def test_layouts_name_nodes_by_their_own_ids():
    graph = nx.DiGraph([((1, 2), "x"), ("x", 7)])
    view = Graph(graph, layout=layouts.layers(first_layer=[7], same_layer=[["x", (1, 2)]]))
    ids = {node["label"]: node["id"] for node in view._graph["nodes"]}
    options = view._options["layoutOptions"]
    assert options["firstLayer"] == [ids["7"]]
    assert options["sameLayer"] == [[ids["x"], ids["(1, 2)"]]]
    with pytest.raises(ValueError, match="no node 'y'"):
        view.update(layout=layouts.lineage("y"))


def test_parents_come_from_a_column():
    people = pd.DataFrame({"id": ["Ada", "Bo", "Cy"], "boss": [None, "Ada", "Gone"]})
    view = Graph([], people, layout=layouts.org_chart(parent="boss"))
    ids = {node["label"]: node["id"] for node in view._graph["nodes"]}
    assert [node.get("layout") for node in view._graph["nodes"]] == [
        None,
        {"parentId": ids["Ada"]},
        None,
    ]


def test_missing_and_wrong_values_are_named():
    graph = team_graph()
    graph.add_node("d")
    with pytest.raises(ValueError, match="time is missing for node 'd'"):
        Graph(graph, layout=layouts.timeline("day"))
    with pytest.raises(ValueError, match="must be a number, not 'Web'"):
        Graph(team_graph(), layout=layouts.scatter("team", "cost"))
    with pytest.raises(ValueError, match="no node has an attribute 'price'"):
        Graph(team_graph(), layout=layouts.scatter("price", "cost"))


def test_direction_applies_where_there_is_one():
    assert Graph(team_graph(), layout="tree", direction="up")._options["direction"] == "BT"
    own = layouts.tree(direction="right")
    assert Graph(team_graph(), layout=own, direction="up")._options["direction"] == "LR"
    assert Graph(team_graph(), layout="circle", direction="up")._options["layoutOptions"] == {}
    with pytest.raises(ValueError, match="direction"):
        Graph(team_graph(), layout="arc", direction="up")


def test_styles_read_values_and_share_a_scale():
    graph = nx.Graph()
    graph.add_node("a", x=1, y=4, share=0.2)
    graph.add_node("b", x=9, y=float("nan"), share=None)
    view = Graph(graph, node_style=styles.bars(["x", "y"]))
    assert view._options["nodeStyle"] == {
        "name": "bars",
        "options": {"max": 9},
        "fields": ["values"],
    }
    assert [node["style"]["values"] for node in view._graph["nodes"]] == [[1, 4], [9, None]]

    view.update(node_style=styles.progress_ring("share"))
    assert "style" not in view._graph["nodes"][1]
    with pytest.raises(ValueError, match="Set max=9"):
        view.update(node_style=styles.gauge("x"))
    with pytest.raises(TypeError, match="node_style"):
        view.update(node_style=styles.flow())


def test_pictures_become_part_of_the_page(tmp_path):
    file = tmp_path / "face.png"
    file.write_bytes(b"\x89PNG\r\n")
    graph = nx.Graph()
    graph.add_node("a", face=str(file))
    graph.add_node("b", face="https://example.com/b.png")
    view = Graph(graph, node_style=styles.avatar(image="face"))
    pictures = [node["style"]["image"] for node in view._graph["nodes"]]
    assert pictures == ["data:image/png;base64,iVBORw0K", "https://example.com/b.png"]
    with pytest.raises(ValueError, match="address of a picture"):
        view.update(node_style=styles.avatar(image=lambda node, _: "nowhere.png"))


def test_groups_nest_and_start_closed():
    graph = team_graph()
    graph.nodes["a"]["floor"] = graph.nodes["b"]["floor"] = 1
    view = Graph(graph, group=["floor", "team"], collapsed=["Web"])
    groups = {group["label"]: group for group in view._options["groups"]}
    assert set(groups) == {"1", "Web", "Ops"}
    assert groups["Web"]["parentId"] == groups["1"]["id"]
    # Without a floor, the team is an outer group.
    assert "parentId" not in groups["Ops"]
    assert view._options["collapsedGroups"] == [groups["Web"]["id"]]
    with pytest.raises(ValueError, match="no group Sales"):
        view.update(collapsed=["Sales"])


def test_groups_from_communities():
    graph = nx.barbell_graph(4, 0)
    view = Graph(graph, group=nx.community.louvain_communities(graph, seed=1))
    assert sorted(len(group["nodeIds"]) for group in view._options["groups"]) == [4, 4]


def test_palettes_have_six_colors():
    graph = nx.empty_graph(8)
    view = Graph(graph, node_color=[f"g{node}" for node in graph], palette="fjord")
    assert len(view._options["nodeColor"]["labels"]) == 6
    assert view._options["nodeColor"]["other"] == "2 more"


def test_shapes():
    view = Graph(team_graph(), node_shape={"a": "diamond"})
    assert [node.get("shape") for node in view._graph["nodes"]] == ["diamond", None, None]
    with pytest.raises(ValueError, match="node_shape must be one of"):
        view.update(node_shape="team")
