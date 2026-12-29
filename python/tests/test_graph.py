import json
import math

import igraph
import networkx as nx
import pandas as pd
import pytest
import traitlets

from graphspotlight import Graph, Positions


def labels(view):
    return [node["label"] for node in view._graph["nodes"]]


def pairs(view):
    names = {node["id"]: node["label"] for node in view._graph["nodes"]}
    return [(names[edge["source"]], names[edge["target"]]) for edge in view._graph["edges"]]


def test_reads_every_kind_of_input_the_same_way():
    expected = [("a", "b"), ("b", "c")]
    directed = nx.DiGraph(expected)
    inputs = [
        Graph(directed),
        Graph(igraph.Graph.TupleList(expected, directed=True)),
        Graph(expected, directed=True),
        Graph([{"source": "a", "target": "b"}, {"source": "b", "target": "c"}], directed=True),
        Graph(pd.DataFrame(expected, columns=["from", "to"]), directed=True),
        Graph(pd.DataFrame(expected, columns=["x", "y"]), directed=True),
        Graph({"directed": True, "nodes": [{"id": "a"}, "b", "c"], "edges": expected}),
        Graph(nx.node_link_data(directed, edges="links")),
    ]
    for view in inputs:
        assert labels(view) == ["a", "b", "c"]
        assert pairs(view) == expected
        assert all(edge["directed"] for edge in view._graph["edges"])


def test_keeps_parallel_edges_and_their_keys():
    view = Graph(nx.MultiGraph([(1, 2), (1, 2), (2, 2)]))
    view.selected_edges = [(2, 1, 1)]
    assert len(view._graph["edges"]) == 3
    assert view._selection["edges"] == [view._graph["edges"][1]["id"]]


def test_joins_a_table_of_nodes():
    nodes = pd.DataFrame({"id": [1, 2, 3], "team": ["red", "blue", "red"]})
    view = Graph([(1, 2)], nodes, node_label="team")
    assert labels(view) == ["red", "blue", "red"]
    by_index = nodes.set_index("id")
    assert labels(Graph([(1, 2)], by_index, node_label="team")) == ["red", "blue", "red"]


@pytest.mark.parametrize(
    ("data", "message"),
    [
        ("text", "Cannot read a graph from str"),
        (pd.DataFrame({"a": [1], "b": [2], "c": [3]}), "Name the column"),
        (pd.DataFrame({"source": ["a", None], "target": ["b", "c"]}), "missing node"),
        ([(1, float("nan"))], "missing node"),
        ([(1, 2, 3, 4)], "Edge 0 must be"),
        (nx.to_numpy_array(nx.path_graph(3)), "from_numpy_array"),
    ],
)
def test_explains_wrong_input(data, message):
    with pytest.raises((TypeError, ValueError), match=message):
        Graph(data)


def colors(view):
    return [node.get("color") for node in view._graph["nodes"]]


def test_colors_categories_ranges_and_own_colors():
    graph = nx.path_graph(4)
    nx.set_node_attributes(graph, {0: "x", 1: "y", 2: "x"}, "kind")
    view = Graph(graph, node_color="kind")
    assert colors(view) == [0, 1, 0, None]
    assert view._options["nodeColor"] == {
        "kind": "categories",
        "title": "kind",
        "labels": ["x", "y"],
        "other": "No value",
    }
    view = Graph(graph, node_color={0: 0.5, 1: 1.5, 2: 1.0, 3: 0.5})
    assert colors(view) == [0, 1, 0.5, 0]
    assert view._options["nodeColor"]["kind"] == "range"
    assert colors(Graph(graph, node_color=["red", "#fff", "red", "red"]))[1] == "#fff"
    assert colors(Graph(graph, node_color="teal")) == ["teal"] * 4
    assert colors(Graph(graph, node_color=[{0, 1}, {2, 3}])) == [0, 0, 1, 1]
    # Group numbers are categories, a computed degree is a quantity.
    assert Graph(graph, node_color=[1, 1, 2, 2])._options["nodeColor"]["kind"] == "categories"
    assert Graph(graph, node_color=[1, 5, 5, 9])._options["nodeColor"]["kind"] == "range"
    assert Graph(graph, node_color="degree")._options["nodeColor"]["kind"] == "range"


def test_combines_rare_categories():
    view = Graph(nx.empty_graph(12), node_color=[f"group {index}" for index in range(12)])
    assert len(view._options["nodeColor"]["labels"]) == 8
    assert view._options["nodeColor"]["other"] == "4 more"
    assert colors(view).count(None) == 4


def test_sizes_accept_networkx_metrics():
    graph = nx.star_graph(4)
    for spec in (graph.degree, dict(graph.degree), "degree", lambda node, _: graph.degree[node]):
        sizes = [node["size"] for node in Graph(graph, node_size=spec)._graph["nodes"]]
        assert sizes == [1, 0.25, 0.25, 0.25, 0.25]
    with pytest.raises(ValueError, match="needs numbers"):
        Graph(graph, node_size=["a"] * 5)
    with pytest.raises(ValueError, match="There are: degree"):
        Graph(graph, node_size="weight")
    with pytest.raises(ValueError, match="2 values for 5 nodes"):
        Graph(graph, node_size=[1, 2])


def test_edge_values_by_either_end():
    graph = nx.Graph([("a", "b")])
    view = Graph(graph, edge_label={("b", "a"): "both"}, edge_width=[3])
    assert view._graph["edges"][0]["label"] == "both"
    assert view._graph["edges"][0]["size"] == 1


def test_tooltips_send_only_what_they_show():
    graph = nx.Graph()
    graph.add_node("a", salary=1234.5, team="red", empty=None)
    graph.add_edge("a", "b", weight=2)
    view = Graph(graph)
    assert view._graph["nodes"][0]["tooltip"] == "a\nsalary: 1234\nteam: red"
    assert view._graph["edges"][0]["tooltip"] == "a – b\nweight: 2"
    view = Graph(graph, node_tooltip=["team"])
    assert view._graph["nodes"][0]["tooltip"] == "a\nteam: red"
    assert "salary" not in view.to_html()
    assert "tooltip" not in Graph(graph, node_tooltip=False)._graph["nodes"][0]


def test_everything_sent_is_plain_json():
    frame = pd.DataFrame(
        {"source": [1, 2], "target": [2, 3], "score": [0.5, math.nan], "day": pd.to_datetime(["2026-01-01", None])}
    )
    view = Graph(frame, edge_width="score", edge_color="score", node_size="degree")
    json.dumps([view._graph, view._options], allow_nan=False)


def test_update_keeps_keys_and_the_selection():
    graph = nx.path_graph(["a", "b", "c"])
    view = Graph(graph)
    keys = {node["label"]: node["id"] for node in view._graph["nodes"]}
    view.selected_nodes = ["a", "c"]
    view.selected_edges = [("b", "a")]

    graph.remove_node("a")
    graph.add_edge("b", "new")
    view.update(graph, node_color="degree")
    after = {node["label"]: node["id"] for node in view._graph["nodes"]}
    assert after["b"] == keys["b"] and after["c"] == keys["c"]
    assert after["new"] not in keys.values()
    assert view.selected_nodes == ["c"]
    assert view.selected_edges == []
    assert view._options["nodeColor"]["title"] == "degree"

    # A wrong option leaves the view as it was.
    with pytest.raises(ValueError):
        view.update(layout="unknown")
    with pytest.raises(TypeError, match="Unknown option: colour"):
        view.update(colour="red")
    view.update(height=300)
    assert view._options["height"] == 300
    assert view._options["layout"] == "force"


def test_selection_goes_both_ways():
    view = Graph([(1, 2), (2, 3)])
    seen = []
    view.observe(lambda change: seen.append(change["new"]), "selected_nodes")
    view._selection = {"nodes": ["n1"], "edges": ["e0"]}  # What the browser sends.
    assert view.selected_nodes == [2]
    assert view.selected_edges == [0]
    view.selected_nodes = [1, 3]
    assert view._selection == {"nodes": ["n0", "n2"], "edges": ["e0"]}
    assert seen == [[2], [1, 3]]
    with pytest.raises(traitlets.TraitError, match="no node 9"):
        view.selected_nodes = [9]
    assert view.selected_nodes == [1, 3]


def test_positions_scale_once_and_come_back_unchanged():
    graph = nx.cycle_graph(4)
    view = Graph(graph, positions=nx.circular_layout(graph))
    places = [node["position"] for node in view._graph["nodes"]]
    assert max(x for x, _ in places) - min(x for x, _ in places) == pytest.approx(180)
    # The highest node in Python is the highest on the canvas, where y points down.
    assert places[1][1] < places[3][1]

    view._positions = {"n0": [10, -20], "n1": [30, 40]}
    assert view.positions == {0: (10, 20), 1: (30, -40)}
    assert isinstance(view.positions, Positions)
    again = Graph(graph, positions=view.positions)
    assert again._graph["nodes"][0]["position"] == (10, -20)
    with pytest.raises(ValueError, match="two numbers"):
        Graph(graph, positions={0: 1})


def test_focus_names_unknown_nodes(monkeypatch):
    view = Graph([("a", "b")])
    sent = []
    monkeypatch.setattr(view, "send", sent.append)
    view.focus("a")
    view.focus(["a", "b"])
    view.focus()
    assert sent == [
        {"type": "focus", "ids": ["n0"]},
        {"type": "focus", "ids": ["n0", "n1"]},
        {"type": "fit"},
    ]
    for wrong in ("c", ["a", "c"]):
        with pytest.raises(KeyError, match="no node 'c'"):
            view.focus(wrong)


def test_html_cannot_be_broken_by_data(tmp_path):
    view = Graph([("</script><script>alert(1)</script>", "b")], title="<b>")
    page = view.to_html(tmp_path / "graph.html")
    assert (tmp_path / "graph.html").read_text(encoding="utf-8") == page
    assert "alert(1)</script>" not in page
    assert "<title>&lt;b&gt;</title>" in page


def test_empty_graph():
    view = Graph([])
    assert view._graph == {"nodes": [], "edges": []}
    view.update([("a", "b")], node_color="degree")
    assert len(view._graph["nodes"]) == 2
