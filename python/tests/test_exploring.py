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


def test_timeline_reads_moments_and_spans_of_nodes_or_edges():
    calls, services = tables()
    view = Graph(calls, services, timeline="day")
    assert view._options["timeline"] == {"edges": [0]}
    services["start"], services["end"] = [2019, 2020, 2021], [2022, None, 2023]
    view.update(calls, services, timeline=("start", "end"))
    assert view._options["timeline"] == {"nodes": [0, 1]}
    assert view._graph["nodes"][1]["values"] == [2020, None]
    with pytest.raises(ValueError, match="'team' must have dates or numbers"):
        view.update(timeline="team")
    with pytest.raises(ValueError, match="same items"):
        view.update(timeline=("start", "day"))


def test_comparison_matches_edges_by_their_nodes():
    before = pd.DataFrame({"source": ["a", "b", "b"], "target": ["b", "c", "d"], "cost": [1, 2, 3]})
    # The rows have other numbers now, and the first edge is written the other way round.
    after = pd.DataFrame({"source": ["x", "b", "b"], "target": ["b", "c", "a"], "cost": [9, 5, 1]})
    view = Graph(after, before=before)
    now = {edge["id"]: edge for edge in view._graph["edges"]}
    then = view._options["before"]["edges"]
    assert [edge["id"] in now for edge in then] == [True, True, False]
    assert [now[edge["id"]]["fields"]["cost"] for edge in then[:2]] == [1, 5]
    assert [edge["fields"]["cost"] for edge in then] == [1, 2, 3]
    assert (then[0]["source"], then[0]["target"]) == (
        now[then[0]["id"]]["source"],
        now[then[0]["id"]]["target"],
    )
    json.dumps(view._options, allow_nan=False)
    # Another view brings its own names of columns.
    renamed = before.rename(columns={"source": "from_", "target": "to"})
    other = Graph(after, before=Graph(renamed, source="from_", target="to"))
    assert len(other._options["before"]["nodes"]) == 4
    view.update(before=None)
    assert view._options["before"] is None
    assert "fields" not in view._graph["nodes"][0]


def test_notes_travel_in_both_directions():
    view = Graph(
        [("a", "b")],
        notes=[{"text": "One", "node": "a"}, {"text": "Two", "at": (3, 4), "done": True}],
    )
    first, second = view._notes
    assert first["anchor"] == {"type": "node", "id": "n0"}
    assert second["anchor"]["position"] == {"x": 3, "y": -4}
    assert second["state"] == "done"
    # The view answers with one more note.
    view._notes = [*view._notes, {"id": "x", "text": "Three", "anchor": {"type": "edge", "id": "e0"}}]
    assert [note["text"] for note in view.notes] == ["One", "Two", "Three"]
    assert view.notes[2]["edge"] == 0
    saved = json.loads(json.dumps(view.notes))
    other = Graph([("a", "b")], notes=saved)
    assert other._notes == view._notes
    view.notes = []
    assert view._notes == []
    with pytest.raises(ValueError, match="no node 'z'"):
        view.notes = [{"text": "?", "node": "z"}]
    with pytest.raises(ValueError, match="no field 'txt'"):
        view.notes = [{"txt": "?", "node": "a"}]


def test_pictures_only_go_where_python_said(tmp_path):
    view = Graph([("a", "b")])
    with pytest.raises(ValueError, match="must end with"):
        view.save_image(tmp_path / "graph.gif")
    with pytest.raises(FileNotFoundError):
        view.save_image(tmp_path / "missing" / "graph.svg")
    view.save_image(tmp_path / "graph.svg")
    view._on_message(view, {"type": "saved", "id": 7, "data": "data:,PHN2Zz4="}, [])
    assert not list(tmp_path.iterdir())
    view._on_message(view, {"type": "saved", "id": 0, "data": "data:;base64,PHN2Zz4="}, [])
    assert (tmp_path / "graph.svg").read_text() == "<svg>"


def test_the_table_keeps_the_label_of_edges_as_a_column():
    view = Graph([{"source": "a", "target": "b", "cost": 3}], edge_label="cost", table=True)
    assert view._options["columns"]["edges"] == [{"label": "cost", "kind": "number"}]


def test_events_and_patterns_choose_their_columns():
    edges = [
        {"source": "a", "target": "b", "date": "2026-03-01", "kind": "card"},
        {"source": "b", "target": "c", "date": "2026-03-04", "kind": "cash"},
    ]
    nodes = [{"id": "a", "type": "shop"}, {"id": "b", "type": "bank"}, {"id": "c", "type": "bank"}]
    view = Graph(edges, nodes, events="date", patterns=["type"])
    columns = view._options["columns"]
    (date,), patterns = view._options["events"], view._options["patterns"]
    assert columns["edges"][date] == {"label": "date", "kind": "text"}
    assert [columns["nodes"][index]["label"] for index in patterns["nodes"]] == ["type"]
    assert patterns["chosen"] and patterns["edges"] == []
    offered = Graph(edges, nodes, patterns=True)._options["patterns"]
    assert not offered["chosen"] and offered["nodes"] and offered["edges"]
    plain = Graph(edges, nodes)._options
    assert plain["events"] is None and plain["patterns"] is None
    with pytest.raises(ValueError, match="attribute of the edges"):
        Graph(edges, [{"id": "a", "since": 2020}], events="since")
    # A view that is still empty waits for its data.
    assert Graph([], events="date")._options["events"] is None
