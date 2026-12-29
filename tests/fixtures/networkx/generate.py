"""Writes reference.json, the answers that tests/networkx-reference.test.ts expects.

Run it with `pip install networkx scipy` and `python generate.py`. The graphs are
seeded, so only another version of NetworkX can change the file.
"""

import itertools
import json
import random
from pathlib import Path

import networkx as nx


def graphs():
    yield "karate club", nx.karate_club_graph()
    random_graph = nx.gnm_random_graph(120, 420, seed=3, directed=True)
    yield "random directed", random_graph
    # Several components, dangling nodes and isolated nodes.
    yield "sparse directed", nx.gnm_random_graph(150, 130, seed=5, directed=True)
    yield "grid", nx.convert_node_labels_to_integers(nx.grid_2d_graph(8, 9))
    scale_free = nx.DiGraph(nx.scale_free_graph(200, seed=11))
    scale_free.remove_edges_from(list(nx.selfloop_edges(scale_free)))
    yield "scale-free directed", scale_free


def rounded(values):
    return [round(values[node], 12) for node in sorted(values)]


def centrality(graph):
    """Power iteration, or nothing where it does not settle."""
    try:
        return rounded(
            nx.eigenvector_centrality(graph, max_iter=20_000, tol=1e-15, weight="count")
        )
    except nx.PowerIterationFailedConvergence:
        return None


def similar_pairs(graph):
    """Jaccard similarity of the first nodes and all they share a neighbor with."""
    candidates = [
        pair for pair in itertools.combinations(sorted(graph), 2) if pair[0] < 10
    ]
    pairs = nx.jaccard_coefficient(graph, candidates)
    return [[a, b, round(value, 12)] for a, b, value in pairs if value > 0]


def missing_edges(graph):
    """Adamic-Adar index of pairs with at least two and more shared neighbors than by chance."""
    found = []
    for a, b, value in nx.adamic_adar_index(graph):
        shared = len(list(nx.common_neighbors(graph, a, b)))
        if shared > max(1, graph.degree(a) * graph.degree(b) / (len(graph) - 2)):
            found.append([min(a, b), max(a, b), round(value, 10)])
    return sorted(found)


def edge_shares(graph, edges):
    values = nx.edge_betweenness_centrality(graph)
    return [round(values.get((a, b), values.get((b, a))), 12) for a, b in edges]


def describe(name, graph, seed):
    numbers = random.Random(seed)
    for _, _, data in graph.edges(data=True):
        data.clear()
        data["weight"] = numbers.randint(1, 9)
    undirected = nx.Graph()
    undirected.add_nodes_from(graph)
    undirected.add_edges_from(graph.edges(data=True))
    # Opposite arcs count twice where every edge counts.
    counted = undirected.copy()
    for a, b in graph.edges:
        counted[a][b]["count"] = counted[a][b].get("count", 0) + 1
        graph[a][b]["count"] = 1
    target = max(graph)
    # Two opposite arcs would become parallel edges in a graph without direction.
    simple = undirected.number_of_edges() == graph.number_of_edges()
    lengths = nx.single_source_shortest_path_length(graph, 0)
    costs = nx.single_source_dijkstra_path_length(graph, 0)
    harmonic = nx.harmonic_centrality(graph.reverse() if graph.is_directed() else graph)
    others = len(graph) - 1
    return {
        "name": name,
        "directed": graph.is_directed(),
        "nodes": len(graph),
        "edges": [[a, b, d["weight"]] for a, b, d in graph.edges(data=True)],
        "components": sorted(
            sorted(component) for component in nx.connected_components(undirected)
        ),
        "stepsFromZero": [lengths.get(node) for node in range(len(graph))],
        "costFromZero": [costs.get(node) for node in range(len(graph))],
        "maximumFlow": nx.maximum_flow_value(graph, 0, target, capacity="weight"),
        "pageRank": rounded(nx.pagerank(graph, weight=None, tol=1e-14, max_iter=1000)),
        "weightedPageRank": rounded(nx.pagerank(graph, tol=1e-14, max_iter=1000)),
        "betweenness": rounded(nx.betweenness_centrality(graph)),
        "harmonicReachability": rounded(
            {node: value / others for node, value in harmonic.items()}
        ),
        "edgeBetweenness": edge_shares(graph, graph.edges),
        "edgeBetweennessBothWays": edge_shares(undirected, graph.edges),
        "eigenvector": centrality(graph),
        "eigenvectorBothWays": centrality(counted),
        "similarPairs": similar_pairs(undirected),
        "missingEdges": missing_edges(undirected),
        "clustering": rounded(nx.clustering(undirected)),
        "triangles": rounded(nx.triangles(undirected)),
        "averageClustering": nx.average_clustering(undirected),
        "transitivity": nx.transitivity(undirected),
        "bipartite": nx.is_bipartite(undirected),
        "coreNumber": rounded(nx.core_number(undirected)),
        "articulationNodes": sorted(nx.articulation_points(undirected))
        if simple
        else None,
        "bridges": len(list(nx.bridges(undirected))) if simple else None,
        "spanningForestWeight": nx.minimum_spanning_tree(undirected).size("weight")
        if simple
        else None,
        "modularity": max(
            nx.community.modularity(
                undirected,
                nx.community.louvain_communities(undirected, weight=None, seed=start),
                weight=None,
            )
            for start in range(20)
        )
        if simple
        else None,
    }


Path(__file__).with_name("reference.json").write_text(
    json.dumps(
        {
            "networkx": nx.__version__,
            "graphs": [
                describe(name, graph, seed)
                for seed, (name, graph) in enumerate(graphs())
            ],
        }
    )
)
