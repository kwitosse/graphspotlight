"""Writes patterns.json, the answers that tests/find-pattern.test.ts expects.

Run it with `pip install networkx` and `python patterns.py`. It takes the graphs of
reference.json. The number of a node modulo 3 is its kind.
"""

import json
from pathlib import Path

import networkx as nx
from networkx.algorithms import isomorphism

folder = Path(__file__).parent


def places(matcher_type, graph, pattern, induced=False):
    """Each set of nodes once, with its nodes in order."""
    matcher = matcher_type(
        graph,
        pattern,
        node_match=lambda node, wanted: wanted.get("kind") in (None, node["kind"]),
        edge_match=lambda edge, wanted: edge["weight"] >= wanted.get("least", 0),
    )
    found = (
        matcher.subgraph_isomorphisms_iter()
        if induced
        else matcher.subgraph_monomorphisms_iter()
    )
    return sorted({tuple(sorted(mapping)) for mapping in found})


def pattern(graph_type, edges, kinds=None):
    result = graph_type()
    result.add_edges_from(edges)
    for node, kind in (kinds or {}).items():
        result.nodes[node]["kind"] = kind
    return result


answers = {}
for reference in json.loads((folder / "reference.json").read_text())["graphs"]:
    directed = nx.DiGraph()
    directed.add_nodes_from(
        (node, {"kind": node % 3}) for node in range(reference["nodes"])
    )
    directed.add_edges_from(
        (source, target, {"weight": weight})
        for source, target, weight in reference["edges"]
    )
    both = nx.Graph(directed)
    # Two opposite edges can have different weights, so weights need a direction.
    undirected = isomorphism.GraphMatcher
    one_way = isomorphism.DiGraphMatcher
    answers[reference["name"]] = {
        "triangle": places(undirected, both, nx.complete_graph(3)),
        "square": places(undirected, both, nx.cycle_graph(4), induced=True),
        "ring of five": places(undirected, both, nx.cycle_graph(5), induced=True),
        "shared by kind": places(
            undirected,
            both,
            pattern(
                nx.Graph,
                [(0, 2), (1, 2), (0, 3), (1, 3)],
                {0: 0, 1: 0, 2: 1, 3: 2},
            ),
        ),
        # The first graphs have no direction.
        "heavy chain": places(
            one_way,
            directed,
            pattern(nx.DiGraph, [(0, 1, {"least": 5}), (1, 2, {"least": 7})]),
        )
        if reference["directed"]
        else None,
        "feedback": places(
            one_way,
            directed,
            pattern(nx.DiGraph, [(0, 1), (1, 2), (2, 0)]),
        )
        if reference["directed"]
        else None,
    }

(folder / "patterns.json").write_text(json.dumps(answers, separators=(",", ":")) + "\n")
print({name: {k: v and len(v) for k, v in found.items()} for name, found in answers.items()})
