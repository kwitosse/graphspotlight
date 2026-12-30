"""Reads graphs from NetworkX, igraph, data frames and plain Python."""

from __future__ import annotations

from collections.abc import Hashable, Iterable, Mapping
from dataclasses import dataclass, field, replace
from typing import Any

SOURCE_NAMES = ("source", "from", "src", "u")
TARGET_NAMES = ("target", "to", "dst", "v")


@dataclass
class Node:
    id: Hashable
    attributes: dict[str, Any] = field(default_factory=dict)


@dataclass
class Edge:
    id: Hashable
    source: Hashable
    target: Hashable
    attributes: dict[str, Any] = field(default_factory=dict)
    # Only diagrams mix lines with and without an arrow.
    directed: bool | None = None


@dataclass
class GraphInput:
    nodes: list[Node]
    edges: list[Edge]
    directed: bool


def read_graph(
    data: Any,
    nodes: Any = None,
    *,
    source: str | None = None,
    target: str | None = None,
    node_id: str | None = None,
    directed: bool | None = None,
) -> GraphInput:
    if isinstance(data, GraphInput):
        graph = GraphInput(
            [Node(row.id, dict(row.attributes)) for row in data.nodes],
            [replace(edge, directed=edge.directed if directed is None else None) for edge in data.edges],
            data.directed,
        )
    elif _is_networkx(data):
        graph = _from_networkx(data)
    elif _is_igraph(data):
        graph = _from_igraph(data)
    else:
        if isinstance(data, Mapping):
            if nodes is None:
                nodes = data.get("nodes")
            edges = data.get("edges", data.get("links"))
            if edges is None and nodes is None:
                raise TypeError(
                    'A dictionary needs "nodes" and "edges". For {node: neighbors}, '
                    "use networkx.Graph(data)."
                )
            if directed is None:
                directed = data.get("directed")
            data = edges if edges is not None else []
        elif hasattr(data, "shape") and not _is_frame(data):
            raise TypeError(
                "Matrices are not supported directly. Use networkx.from_numpy_array "
                "or networkx.from_scipy_sparse_array."
            )
        graph = GraphInput([], _read_edges(data, source, target), bool(directed))
    if directed is not None:
        graph.directed = bool(directed)
    if nodes is not None:
        _merge_nodes(graph, _read_nodes(nodes, node_id))
    _add_missing_nodes(graph)
    return graph


def _module(value: Any) -> str:
    return " ".join(kind.__module__ for kind in type(value).__mro__)


def _is_networkx(value: Any) -> bool:
    return all(hasattr(value, name) for name in ("nodes", "edges", "adj", "is_multigraph"))


def _is_igraph(value: Any) -> bool:
    return "igraph" in _module(value) and hasattr(value, "vs") and hasattr(value, "es")


def _is_frame(value: Any) -> bool:
    return hasattr(value, "columns") and (
        hasattr(value, "to_dicts") or hasattr(value, "to_dict")
    )


def _from_networkx(graph: Any) -> GraphInput:
    if graph.is_multigraph():
        rows = [
            Edge((u, v, key), u, v, _names(data))
            for u, v, key, data in graph.edges(keys=True, data=True)
        ]
    else:
        rows = [Edge((u, v), u, v, _names(data)) for u, v, data in graph.edges(data=True)]
    return GraphInput(
        [Node(node, _names(data)) for node, data in graph.nodes(data=True)],
        rows,
        graph.is_directed(),
    )


def _from_igraph(graph: Any) -> GraphInput:
    names = graph.vs["name"] if "name" in graph.vs.attributes() else None
    if names is None or len(set(names)) != len(names):
        names = list(range(graph.vcount()))
    return GraphInput(
        [Node(names[vertex.index], vertex.attributes()) for vertex in graph.vs],
        [
            Edge(edge.index, names[edge.source], names[edge.target], edge.attributes())
            for edge in graph.es
        ],
        graph.is_directed(),
    )


def _names(attributes: Mapping[Any, Any]) -> dict[str, Any]:
    return {str(name): value for name, value in attributes.items()}


def _records(frame: Any) -> list[dict[str, Any]]:
    if hasattr(frame, "to_dicts"):  # Polars
        return frame.to_dicts()
    return [_names(row) for row in frame.to_dict("records")]


def _read_edges(data: Any, source: str | None, target: str | None) -> list[Edge]:
    if _is_frame(data):
        columns = [str(column) for column in data.columns]
        rows: Iterable[Any] = _records(data)
    elif isinstance(data, (str, bytes)) or not isinstance(data, Iterable):
        raise TypeError(
            f"Cannot read a graph from {type(data).__name__}. Pass a NetworkX or igraph "
            "graph, a data frame of edges, or a list of (source, target) pairs."
        )
    else:
        rows = list(data)
        columns = list(rows[0]) if rows and isinstance(rows[0], Mapping) else []
    if columns:
        source = _column(source, columns, SOURCE_NAMES, 0, "source")
        target = _column(target, columns, TARGET_NAMES, 1, "target")

    edges = []
    for index, row in enumerate(rows):
        if isinstance(row, Mapping):
            if source not in row or target not in row:
                raise ValueError(f"Edge {index} has no {source!r} or no {target!r}.")
            ends = (row[source], row[target])
            attributes = {
                name: value
                for name, value in _names(row).items()
                if name not in (source, target)
            }
        else:
            row = tuple(row) if not isinstance(row, (str, bytes)) else ()
            if len(row) not in (2, 3):
                raise ValueError(
                    f"Edge {index} must be (source, target) or (source, target, data)."
                )
            ends = (row[0], row[1])
            attributes = {}
            if len(row) == 3:
                attributes = (
                    _names(row[2]) if isinstance(row[2], Mapping) else {"weight": row[2]}
                )
        for end in ends:
            _check_id(end, f"Edge {index}")
        edges.append(Edge(index, *ends, attributes))
    return edges


def _column(
    name: str | None,
    columns: list[str],
    usual: tuple[str, ...],
    position: int,
    argument: str,
) -> str:
    if name is not None:
        if name not in columns:
            raise ValueError(
                f"There is no column {name!r}. The columns are: {', '.join(columns)}."
            )
        return name
    lowered = {column.lower(): column for column in reversed(columns)}
    for candidate in usual:
        if candidate in lowered:
            return lowered[candidate]
    if len(columns) == 2:
        return columns[position]
    raise ValueError(
        f"Name the column with the {argument} of each edge, for example "
        f"{argument}={columns[min(position, len(columns) - 1)]!r}. "
        f"The columns are: {', '.join(columns)}."
    )


def _read_nodes(data: Any, node_id: str | None) -> list[Node]:
    if _is_frame(data):
        rows = _records(data)
        columns = [str(column) for column in data.columns]
        if node_id is None and "id" not in columns:
            index = getattr(data, "index", None)
            # Pandas numbers the rows itself when the table has no index.
            if index is not None and (
                index.name is not None or type(index).__name__ != "RangeIndex"
            ):
                return [
                    Node(_check_id(key, "The node table"), row)
                    for key, row in zip(index, rows)
                ]
            node_id = columns[0] if columns else None
    elif isinstance(data, Mapping):
        return [
            Node(
                _check_id(key, "The node table"),
                _names(value) if isinstance(value, Mapping) else {"label": value},
            )
            for key, value in data.items()
        ]
    else:
        rows = list(data)
    name = node_id or "id"
    nodes = []
    for index, row in enumerate(rows):
        if isinstance(row, Mapping):
            if name not in row:
                raise ValueError(
                    f"Node {index} has no {name!r}. Name the column with node_id=..."
                )
            attributes = {key: value for key, value in _names(row).items() if key != name}
            nodes.append(Node(_check_id(row[name], f"Node {index}"), attributes))
        else:
            nodes.append(Node(_check_id(row, f"Node {index}")))
    return nodes


def _check_id(value: Any, place: str) -> Any:
    # NaN is the only common value that differs from itself.
    if value is None or type(value).__name__ in ("NaTType", "NAType") or value != value:
        raise ValueError(f"{place} has a missing node. Drop such rows first.")
    try:
        hash(value)
    except TypeError:
        raise TypeError(f"{place}: {value!r} cannot identify a node.") from None
    return value


def _merge_nodes(graph: GraphInput, extra: list[Node]) -> None:
    known = {node.id: node for node in graph.nodes}
    seen = set()
    for node in extra:
        if node.id in seen:
            raise ValueError(f"The node {node.id!r} occurs more than once.")
        seen.add(node.id)
        if node.id in known:
            known[node.id].attributes.update(node.attributes)
        else:
            graph.nodes.append(node)


def _add_missing_nodes(graph: GraphInput) -> None:
    known = {node.id for node in graph.nodes}
    for edge in graph.edges:
        for end in (edge.source, edge.target):
            if end not in known:
                known.add(end)
                graph.nodes.append(Node(end))
