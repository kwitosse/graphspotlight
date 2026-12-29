import datetime
import json

import networkx as nx
import pandas as pd
import pytest
from graphspotlight import Graph


def tables():
    calls = pd.DataFrame(
        {
            "source": ["a", "b", "c"],
            "target": ["b", "c", "a"],
            "cost": [1, 2.5, None],
            "day": pd.to_datetime(["2026-01-01 00:00", "2026-02-01 08:30", None]),
        }
    )
    services = pd.DataFrame(
        {
            "id": ["a", "b", "c"],
            "label": ["A", "B", "C"],
            "team": ["Web", None, "Ops"],
            "tags": [["x"], ["x", "y"], []],
        }
    )
    return calls, services


def test_nothing_is_sent_unless_people_can_see_it():
    view = Graph(*tables(), node_tooltip=False, edge_tooltip=False)
    assert "Web" not in json.dumps([view._graph, view._options])
    assert view._options["table"] is None
    assert view._options["filters"] == []


def test_filters_know_texts_dates_and_attributes_of_edges():
    view = Graph(*tables(), filters=["team", "tags", "day", "degree"])
    assert view._options["filters"] == [
        {"label": "team", "range": False, "nodes": 0},
        {"label": "tags", "range": False, "nodes": 1},
        {"label": "day", "range": True, "edges": 0},
        {"label": "degree", "range": False, "nodes": 2},
    ]
    assert [node["values"] for node in view._graph["nodes"]] == [
        ["Web", ["x"], 2],
        [None, ["x", "y"], 2],
        ["Ops", [], 2],
    ]
    assert [edge["values"] for edge in view._graph["edges"]] == [
        ["2026-01-01T00:00:00.000"],
        ["2026-02-01T08:30:00.000"],
        [None],
    ]
    json.dumps(view._graph, allow_nan=False)


def test_many_different_numbers_become_a_range():
    graph = nx.path_graph(20)
    nx.set_node_attributes(graph, {node: node * 1.5 for node in graph}, "size")
    nx.set_node_attributes(graph, {node: node % 3 for node in graph}, "level")
    nx.set_edge_attributes(graph, 7, "size")
    size, level = Graph(graph, filters=["size", "level"])._options["filters"]
    assert size == {"label": "size", "range": True, "nodes": 0, "edges": 0}
    assert level["range"] is False


def test_table_takes_what_fits_or_the_columns_you_name():
    view = Graph(*tables(), table=True)
    columns, table = view._options["columns"], view._options["table"]
    # The names are there anyway, and a cell cannot show lists.
    assert [columns["nodes"][index]["label"] for index in table["nodes"]] == ["team"]
    assert [columns["edges"][index]["kind"] for index in table["edges"]] == ["number", "time"]
    view.update(table="tags", filters="team")
    assert view._options["table"] == {"nodes": [1], "edges": []}
    assert Graph(nx.path_graph(2), table=True)._options["table"] == {"nodes": [], "edges": []}


def test_columns_accept_names_that_are_not_texts_and_plain_dates():
    graph = nx.Graph()
    graph.add_node("a", **{"day": datetime.date(2026, 5, 1)})
    graph.nodes["a"][2026] = True
    view = Graph(graph, table=True)
    assert view._graph["nodes"][0]["values"] == ["2026-05-01T00:00", "True"]


def test_unknown_columns_say_what_there_is():
    with pytest.raises(ValueError, match="'teem'. There are: label, team, tags, degree"):
        Graph(*tables(), filters="teem")
    with pytest.raises(TypeError, match="table must be"):
        Graph(*tables(), table={"team": True})
    Graph([], filters="team", table=["team"])
