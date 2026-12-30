import json
from pathlib import Path

import pytest

from graphspotlight import Graph, from_dot, from_mermaid, styles
from graphspotlight._diagram import read_dot, read_mermaid

CASES = json.loads(Path(__file__).with_name("diagrams.json").read_text("utf-8"))
READERS = {"mermaid": read_mermaid, "dot": read_dot}


def summary(diagram):
    graph = diagram.graph
    return {
        "direction": diagram.direction,
        "title": diagram.title or None,
        "nodes": [
            [
                node.id,
                node.attributes["label"],
                node.attributes.get("shape"),
                [node.attributes[level] for level in diagram.levels if level in node.attributes],
            ]
            for node in graph.nodes
        ],
        "edges": [
            [
                edge.source,
                edge.target,
                graph.directed if edge.directed is None else edge.directed,
                edge.attributes.get("label", ""),
            ]
            for edge in graph.edges
        ],
    }


# tests/python-diagrams.test.ts checks the JavaScript reader against the same file.
@pytest.mark.parametrize("case", CASES, ids=lambda case: case["source"][:40])
def test_reads_what_the_javascript_reader_reads(case):
    read, expected = READERS[case["format"]], case["expected"]
    if "error" in expected:
        with pytest.raises(ValueError) as problem:
            read(case["source"])
        assert str(problem.value) == expected["error"]
    else:
        assert summary(read(case["source"])) == expected


def look(graph: Graph):
    nodes = {node["label"]: node for node in graph._graph["nodes"]}
    return graph._options, nodes, graph._graph["edges"]


def test_shows_a_flowchart_as_its_author_drew_it():
    options, nodes, edges = look(
        from_mermaid(
            """flowchart LR
            subgraph shop [Web shop]
              cart([Cart]) --> pay{Paid?}
            end
            pay -. no .-> cart
            pay == yes ==> pack
            pay --- help
            style pay fill:#f96"""
        )
    )
    assert (options["layout"], options["direction"], options["boxes"]) == (
        "layers", "LR", "always",
    )
    assert options["nodeStyle"] is None
    assert nodes["Paid?"]["shape"] == "diamond"
    assert nodes["Paid?"]["color"] == "#f96"
    assert "color" not in nodes["Cart"] or nodes["Cart"]["color"] is None
    assert [edge.get("line") for edge in edges] == [None, "dotted", "thick", None]
    assert [edge["directed"] for edge in edges] == [True, True, True, False]
    assert [edge.get("label") for edge in edges] == [None, "no", "yes", None]


def test_options_win_over_the_text():
    source = "flowchart LR\n a[One] --> b{Two}"
    options, nodes, _ = look(
        from_mermaid(source, layout="force", node_style=None, node_shape=None, title="Mine")
    )
    assert (options["layout"], options["boxes"], options["title"]) == ("force", False, "Mine")
    assert nodes["Two"].get("shape") is None


def test_shows_a_graphviz_file(tmp_path):
    path = tmp_path / "deps.dot"
    path.write_text(
        'graph { a [pos="0,0!", team=Web]; b [pos="2,1!", team=Core]; a -- b [style=dashed] }',
        encoding="utf-8",
    )
    options, nodes, edges = look(from_dot(path, node_color="team"))
    assert options["nodeColor"]["kind"] == "categories"
    assert "Web" in nodes["a"]["tooltip"]
    # Graphviz counts upwards, the screen downwards.
    assert nodes["a"]["position"][1] > nodes["b"]["position"][1]
    assert edges[0]["line"] == "dashed"


def test_an_empty_diagram_is_no_problem():
    assert look(from_mermaid("flowchart TD"))[0]["direction"] == "TB"
    assert len(look(from_dot("digraph {}"))[1]) == 0


def test_arrows_point_where_graphviz_draws_them():
    graph = read_dot(
        "digraph { a -> b [dir=back]; a -> b [arrowhead=none]; a -> b [dir=both, arrowhead=none] }"
    ).graph
    assert [(edge.source, edge.directed) for edge in graph.edges] == [
        ("b", True), ("a", False), ("a", True),
    ]


def test_a_long_text_stays_fast():
    source = "flowchart LR\n" + "a[" + "<!--" * 20_000 + "]"
    from_mermaid(source)
    with pytest.raises(ValueError, match="edges"):
        read_dot("digraph { {" + " ".join(f"a{i}" for i in range(700)) + "} -> {"
                 + " ".join(f"b{i}" for i in range(700)) + "} }")


def test_boxes_work_for_every_graph():
    graph = Graph([("a", "b")], node_style="box", edge_line="dotted")
    assert graph._options["boxes"] == "always"
    assert graph._graph["edges"][0]["line"] == "dotted"
    assert Graph([("a", "b")], node_style=styles.box())._options["boxes"] == "always"
    with pytest.raises(ValueError, match="edge_line"):
        Graph([("a", "b")], edge_line=["wavy"])
