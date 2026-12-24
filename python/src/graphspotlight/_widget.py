"""The notebook widget."""

from __future__ import annotations

import warnings
from collections.abc import Hashable, Iterable, Mapping
from pathlib import Path
from typing import Any

import anywidget
import traitlets

from . import _style
from ._convert import GraphInput, read_graph
from ._html import page
from ._positions import Positions, to_canvas

_STATIC = Path(__file__).parent / "static"
_LAYOUTS = ("force", "layers", "circle", "rings", "grid")
_DIRECTIONS = {"down": "TB", "up": "BT", "right": "LR", "left": "RL"}
_THEMES = ("auto", "light", "dark")
# The renderer is tuned for graphs up to this size.
_COMFORTABLE_NODES = 10_000


class Graph(anywidget.AnyWidget):
    """An interactive node-link graph.

    ``data`` is a NetworkX or igraph graph, a pandas or Polars data frame with one
    edge per row, a list of ``(source, target)`` pairs, or a dictionary with
    ``nodes`` and ``edges``.

    Options for color, size, label and tooltip accept the name of an attribute, a
    dictionary by node, a list in the order of the nodes, or a function that gets
    the node and its attributes. ``"degree"`` is always available for nodes.

    Parameters
    ----------
    nodes:
        More information about the nodes: a data frame, a list of dictionaries, or
        ``{node: {attribute: value}}``.
    source, target, node_id:
        Names of the columns, when they are not called source, target and id.
    directed:
        Draw arrows. Taken from the graph when it knows.
    layout:
        ``"force"``, ``"layers"``, ``"circle"``, ``"rings"`` or ``"grid"``.
    direction:
        Where the layers go: ``"down"``, ``"right"``, ``"up"`` or ``"left"``.
    positions:
        ``{node: (x, y)}``, for example from ``networkx.spring_layout``.
    scroll_zoom:
        Zoom with the plain mouse wheel. Off by default, so that the notebook keeps
        scrolling. Ctrl or Command with the wheel always zooms.
    """

    _esm = _STATIC / "widget.js"
    _css = _STATIC / "style.css"

    _graph = traitlets.Dict().tag(sync=True)
    _options = traitlets.Dict().tag(sync=True)
    _positions = traitlets.Dict().tag(sync=True)
    _selection = traitlets.Dict({"nodes": [], "edges": []}).tag(sync=True)

    selected_nodes = traitlets.List(help="The selected nodes, in both directions.")
    selected_edges = traitlets.List(help="The selected edges, in both directions.")

    def __init__(
        self,
        data: Any,
        nodes: Any = None,
        *,
        source: str | None = None,
        target: str | None = None,
        node_id: str | None = None,
        directed: bool | None = None,
        node_label: Any = None,
        node_color: Any = None,
        node_size: Any = None,
        node_tooltip: Any = None,
        edge_label: Any = None,
        edge_color: Any = None,
        edge_width: Any = None,
        edge_tooltip: Any = None,
        layout: str = "force",
        direction: str = "down",
        positions: Mapping[Hashable, Any] | None = None,
        height: int = 480,
        theme: str = "auto",
        title: str = "",
        highlight_neighbors: bool = True,
        scroll_zoom: bool = False,
        toolbar: bool = True,
    ) -> None:
        self._settings: dict[str, Any] = {
            "source": source,
            "target": target,
            "node_id": node_id,
            "directed": directed,
            "node_label": node_label,
            "node_color": node_color,
            "node_size": node_size,
            "node_tooltip": node_tooltip,
            "edge_label": edge_label,
            "edge_color": edge_color,
            "edge_width": edge_width,
            "edge_tooltip": edge_tooltip,
            "layout": layout,
            "direction": direction,
            "height": height,
            "theme": theme,
            "title": title,
            "highlight_neighbors": highlight_neighbors,
            "scroll_zoom": scroll_zoom,
            "toolbar": toolbar,
        }
        self._node_keys = _Keys("n")
        self._edge_keys = _Keys("e")
        self._data = (data, nodes)
        graph, options = self._build(self._data, self._settings, positions)
        super().__init__(_graph=graph, _options=options)

    def update(self, data: Any = None, nodes: Any = None, **changes: Any) -> None:
        """Show new data or change options in the same view.

        Nodes that are still there keep their place, and the camera and the
        selection stay. New nodes appear next to their neighbors.
        """
        positions = changes.pop("positions", None)
        unknown = [name for name in changes if name not in self._settings]
        if unknown:
            raise TypeError(f"Unknown option: {', '.join(unknown)}.")
        if data is None and nodes is not None:
            data = self._data[0]
        source = self._data if data is None else (data, nodes)
        settings = {**self._settings, **changes}
        graph, options = self._build(source, settings, positions)
        self._data, self._settings = source, settings
        kept_nodes = {node["id"] for node in graph["nodes"]}
        kept_edges = {edge["id"] for edge in graph["edges"]}
        selection = {
            "nodes": [key for key in self._selection["nodes"] if key in kept_nodes],
            "edges": [key for key in self._selection["edges"] if key in kept_edges],
        }
        # The view reads the options when the data arrives, so both travel together.
        with self.hold_sync():
            self._options = options
            self._graph = graph
            self._selection = selection

    @property
    def positions(self) -> Positions:
        """Where the nodes are now. Empty until the view has arranged them."""
        shown = {node["id"] for node in self._graph["nodes"]}
        return Positions(
            {
                self._node_keys.value(key): (x, -y)
                for key, (x, y) in self._positions.items()
                if key in shown
            }
        )

    def focus(self, nodes: Any = None) -> None:
        """Bring one node or a list of nodes into view, or the whole graph."""
        if nodes is None:
            self.send({"type": "fit"})
            return
        self.send({"type": "focus", "ids": self._find(nodes)})

    def to_html(self, path: str | Path | None = None) -> str:
        """Return the view as one HTML page that works offline.

        With ``path``, also write it to that file. The page contains the labels and
        tooltips of the graph. Selections there do not reach Python.
        """
        content = page(
            title=self._options["title"] or "Graph",
            script=self._esm_text(),
            style=(_STATIC / "style.css").read_text(encoding="utf-8"),
            state={
                "_graph": self._graph,
                "_options": self._options,
                "_positions": self._positions,
                "_selection": self._selection,
            },
        )
        if path is not None:
            Path(path).write_text(content, encoding="utf-8")
        return content

    @staticmethod
    def _esm_text() -> str:
        return (_STATIC / "widget.js").read_text(encoding="utf-8")

    def _find(self, nodes: Any) -> list[str]:
        shown = {node["id"] for node in self._graph["nodes"]}
        try:
            single = self._node_keys.known(nodes)
        except TypeError:  # Lists cannot be nodes.
            single = None
        if single in shown:
            return [single]
        if isinstance(nodes, (str, bytes)) or not isinstance(nodes, Iterable):
            raise KeyError(f"The graph has no node {nodes!r}.")
        keys = []
        for node in nodes:
            key = self._node_keys.known(node)
            if key not in shown:
                raise KeyError(f"The graph has no node {node!r}.")
            keys.append(key)
        return keys

    @traitlets.observe("_selection")
    def _on_selection(self, change: Any) -> None:
        self.selected_nodes = [self._node_keys.value(key) for key in change["new"]["nodes"]]
        self.selected_edges = [self._edge_keys.value(key) for key in change["new"]["edges"]]

    @traitlets.validate("selected_nodes")
    def _check_nodes(self, proposal: Any) -> Any:
        self._check(proposal["value"], self._node_keys, "nodes", "node")
        return proposal["value"]

    @traitlets.validate("selected_edges")
    def _check_edges(self, proposal: Any) -> Any:
        self._check(proposal["value"], self._edge_keys, "edges", "edge")
        return proposal["value"]

    def _check(self, values: list[Any], keys: _Keys, part: str, kind: str) -> None:
        shown = {item["id"] for item in self._graph[part]}
        for value in values:
            if keys.known(value) not in shown:
                raise traitlets.TraitError(f"The graph has no {kind} {value!r}.")

    @traitlets.observe("selected_nodes", "selected_edges")
    def _on_selected(self, change: Any) -> None:
        part, keys = (
            ("nodes", self._node_keys)
            if change["name"] == "selected_nodes"
            else ("edges", self._edge_keys)
        )
        wanted = [keys.known(value) for value in change["new"]]
        if wanted != self._selection[part]:
            self._selection = {**self._selection, part: wanted}

    def _build(
        self,
        source: tuple[Any, Any],
        settings: Mapping[str, Any],
        positions: Mapping[Hashable, Any] | None,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        _choice("layout", settings["layout"], _LAYOUTS)
        _choice("direction", settings["direction"], _DIRECTIONS)
        _choice("theme", settings["theme"], _THEMES)
        graph = read_graph(
            source[0],
            source[1],
            source=settings["source"],
            target=settings["target"],
            node_id=settings["node_id"],
            directed=settings["directed"],
        )
        if len(graph.nodes) > _COMFORTABLE_NODES:
            warnings.warn(
                f"This graph has {len(graph.nodes):,} nodes. Above {_COMFORTABLE_NODES:,}, "
                "the view can be slow. Consider showing a part of it.",
                stacklevel=3,
            )
        rows, scales = self._rows(graph, settings, to_canvas(positions or {}))
        return rows, {
            "layout": settings["layout"],
            "direction": _DIRECTIONS[settings["direction"]],
            "height": int(settings["height"]),
            "theme": settings["theme"],
            "title": str(settings["title"]),
            "highlightNeighbors": bool(settings["highlight_neighbors"]),
            "wheelZoom": bool(settings["scroll_zoom"]),
            "toolbar": bool(settings["toolbar"]),
            "hasSizes": settings["node_size"] is not None,
            **scales,
        }

    def _rows(
        self,
        graph: GraphInput,
        settings: Mapping[str, Any],
        places: Mapping[Hashable, tuple[float, float]],
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        def degree() -> list[int]:
            counts = dict.fromkeys((node.id for node in graph.nodes), 0)
            for edge in graph.edges:
                counts[edge.source] += 1
                counts[edge.target] += 1
            return [counts[node.id] for node in graph.nodes]

        node_values = _style.Resolver(
            "node",
            [node.id for node in graph.nodes],
            [node.attributes for node in graph.nodes],
            {"degree": degree},
        )
        edge_values = _style.Resolver(
            "edge",
            [edge.id for edge in graph.edges],
            [edge.attributes for edge in graph.edges],
            lookup=None if graph.directed else _either_way,
        )

        names = _style.labels(node_values, "node_label", settings["node_label"], _style.text)
        # Without visible labels, the node itself still has a name.
        headings = [
            name or _style.text(node.id) for name, node in zip(names, graph.nodes)
        ]
        node_colors, node_scale = _style.colors(
            node_values, "node_color", settings["node_color"]
        )
        node_sizes = _optional(_style.sizes, node_values, "node_size", settings["node_size"])
        node_tips = _style.tooltips(
            node_values, "node_tooltip", settings["node_tooltip"], headings
        )
        nodes = [
            _filled(
                id=self._node_keys.add(node.id),
                label=names[index],
                position=places.get(node.id),
                color=node_colors[index],
                size=node_sizes[index],
                tooltip=node_tips[index],
            )
            for index, node in enumerate(graph.nodes)
        ]

        heading = dict(zip((node.id for node in graph.nodes), headings))
        arrow = "→" if graph.directed else "–"
        edge_names = (
            [""] * len(graph.edges)
            if settings["edge_label"] is None
            else _style.labels(
                edge_values, "edge_label", settings["edge_label"], lambda _key: ""
            )
        )
        edge_colors, edge_scale = _style.colors(
            edge_values, "edge_color", settings["edge_color"]
        )
        edge_sizes = _optional(
            _style.sizes, edge_values, "edge_width", settings["edge_width"]
        )
        edge_tips = _style.tooltips(
            edge_values,
            "edge_tooltip",
            settings["edge_tooltip"],
            [f"{heading[edge.source]} {arrow} {heading[edge.target]}" for edge in graph.edges],
        )
        edges = [
            _filled(
                id=self._edge_keys.add(edge.id),
                source=self._node_keys.add(edge.source),
                target=self._node_keys.add(edge.target),
                directed=graph.directed,
                label=edge_names[index] or None,
                color=edge_colors[index],
                size=edge_sizes[index],
                tooltip=edge_tips[index],
            )
            for index, edge in enumerate(graph.edges)
        ]
        return {"nodes": nodes, "edges": edges}, {
            "nodeColor": node_scale,
            "edgeColor": edge_scale,
        }


class _Keys:
    """Gives every node a short text key that stays the same across updates."""

    def __init__(self, prefix: str) -> None:
        self._prefix = prefix
        self._keys: dict[Hashable, str] = {}
        self._values: list[Hashable] = []

    def add(self, value: Hashable) -> str:
        key = self._keys.get(value)
        if key is None:
            key = self._keys[value] = f"{self._prefix}{len(self._values)}"
            self._values.append(value)
        return key

    def known(self, value: Hashable) -> str | None:
        key = self._keys.get(value)
        if key is None and self._prefix == "e" and isinstance(value, tuple):
            # An undirected edge has the same name from both ends.
            key = self._keys.get((value[1], value[0], *value[2:])) if len(value) > 1 else None
        return key

    def value(self, key: str) -> Hashable:
        return self._values[int(key[1:])]


def _either_way(values: Mapping[Any, Any], key: Any) -> Any:
    if key in values or not isinstance(key, tuple):
        return values.get(key)
    return values.get((key[1], key[0], *key[2:]))


def _optional(function: Any, resolver: _style.Resolver, option: str, spec: Any) -> list[Any]:
    return [None] * len(resolver.ids) if spec is None else function(resolver, option, spec)


def _filled(**values: Any) -> dict[str, Any]:
    return {name: value for name, value in values.items() if value is not None}


def _choice(option: str, value: Any, allowed: Iterable[str]) -> None:
    if value not in allowed:
        raise ValueError(f"{option} must be one of {', '.join(allowed)}, not {value!r}.")
