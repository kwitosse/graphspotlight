"""The notebook widget."""

from __future__ import annotations

import base64
import json
import warnings
from collections import Counter
from collections.abc import Hashable, Iterable, Mapping
from pathlib import Path
from typing import Any

import anywidget
import traitlets

from . import _columns, _notes, _style, _values, layouts, styles
from ._columns import Columns
from ._convert import GraphInput, read_graph
from ._html import page
from ._positions import Positions, to_canvas

STATIC = Path(__file__).parent / "static"
_THEMES = ("auto", "light", "dark")
_PALETTES = ("default", "ember", "fjord", "graphite", "meadow", "orchid")
_NODE_SHAPES = (
    "circle square diamond rounded-rect ellipse pill triangle pentagon hexagon octagon"
).split()
_EDGE_SHAPES = ("line", "curve")
_EDGE_LINES = ("solid", "dashed", "dotted", "thick")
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
    node_style, edge_style:
        A ready-made look from ``graphspotlight.styles``, such as a card or a pie.
    node_shape:
        One shape such as ``"diamond"`` for all nodes, or values by node.
    edge_line:
        ``"dashed"``, ``"dotted"``, ``"thick"`` or ``"solid"``, or values by edge.
    group:
        Boxes that open and close, by the value of an attribute. A list of attributes
        puts groups inside groups.
    collapsed:
        ``True`` starts with all groups closed, a list with these groups.
    layout:
        A name such as ``"force"``, ``"layers"`` or ``"tree"``, or a layout with options
        from ``graphspotlight.layouts``.
    direction:
        Where layers and trees go: ``"down"``, ``"right"``, ``"up"`` or ``"left"``.
    palette:
        Colors: ``"default"``, ``"ember"``, ``"fjord"``, ``"graphite"``, ``"meadow"`` or
        ``"orchid"``.
    filters:
        Attributes that people can filter by, such as ``["team", "year"]``. Texts get a
        list, amounts and dates a range.
    table:
        ``True`` adds a table of the nodes and edges below the graph. A list of names
        chooses the columns. Its values become part of the view and of ``to_html``.
    minimap:
        A small overview in the corner that shows and moves the visible part.
    timeline:
        The attribute that says when a node or edge begins, or two for its start and end.
        Adds a time bar that plays how the graph grew.
    events:
        The attribute that says when an edge happens, or two for its start and end. Adds
        a row for each node with its events in time, such as payments or calls.
    analysis:
        A menu of questions, such as which nodes connect the others. The answer colors
        the graph.
    patterns:
        Finds all places with the same structure, such as rings, stars or a part that
        people select. ``True`` lets them choose what must be equal, a list such as
        ``["type"]`` starts with that.
    before:
        An earlier version, as data or as another ``Graph``. Shows what is new, removed
        and changed.
    notes:
        ``True`` lets people write notes on the graph, a list also shows yours, such as
        ``[{"text": "Check this", "node": "a"}]``. Read them from ``view.notes``.
    history:
        Buttons that go back and forward through what people did in the view.
    positions:
        ``{node: (x, y)}``, for example from ``networkx.spring_layout``.
    scroll_zoom:
        Zoom with the plain mouse wheel. Off by default, so that the notebook keeps
        scrolling. Ctrl or Command with the wheel always zooms.
    """

    _kind = "widget"
    _esm = STATIC / "widget" / "view.js"
    _css = STATIC / "widget" / "view.css"

    _graph = traitlets.Dict().tag(sync=True)
    _options = traitlets.Dict().tag(sync=True)
    _positions = traitlets.Dict().tag(sync=True)
    _selection = traitlets.Dict({"nodes": [], "edges": []}).tag(sync=True)

    _notes = traitlets.List().tag(sync=True)

    notes = traitlets.List(help="The notes on the graph, in both directions.")
    # The files that ``save_image`` can write.
    _formats: tuple[str, ...] = ("png", "svg", "pdf")

    # Options that only another kind of view has.
    _own: Mapping[str, Any] = {}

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
        node_style: str | styles.Style | None = None,
        node_shape: Any = None,
        edge_style: str | styles.Style | None = None,
        edge_shape: str | None = None,
        edge_line: Any = None,
        group: Any = None,
        collapsed: bool | Iterable[Any] = False,
        layout: str | layouts.Layout = "force",
        direction: str | None = None,
        filters: str | Iterable[str] | None = None,
        table: bool | Iterable[str] = False,
        minimap: bool = False,
        timeline: str | Iterable[str] | None = None,
        events: str | Iterable[str] | None = None,
        analysis: bool = False,
        patterns: bool | str | Iterable[str] = False,
        before: Any = None,
        notes: bool | Iterable[Mapping[str, Any]] = False,
        history: bool = False,
        positions: Mapping[Hashable, Any] | None = None,
        height: int = 480,
        theme: str = "auto",
        palette: str = "default",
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
            "node_style": node_style,
            "node_shape": node_shape,
            "edge_style": edge_style,
            "edge_shape": edge_shape,
            "edge_line": edge_line,
            "group": group,
            "collapsed": collapsed,
            "layout": layout,
            "direction": direction,
            "filters": filters,
            "table": table,
            "minimap": minimap,
            "timeline": timeline,
            "events": events,
            "analysis": analysis,
            "patterns": patterns,
            "before": before,
            "notes": notes is not False,
            "history": history,
            "height": height,
            "theme": theme,
            "palette": palette,
            "title": title,
            "highlight_neighbors": highlight_neighbors,
            "scroll_zoom": scroll_zoom,
            "toolbar": toolbar,
            **self._own,
        }
        self._node_keys = _Keys("n")
        self._edge_keys = _Keys("e")
        self._data = (data, nodes)
        graph, options = self._build(self._data, self._settings, positions)
        self._pictures: dict[int, Path] = {}
        super().__init__(_graph=graph, _options=options)
        self.on_msg(self._on_message)
        if not isinstance(notes, bool):
            self.notes = list(notes)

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
        notes = changes.pop("notes", None)
        settings = {**self._settings, **changes}
        if notes is not None:
            settings["notes"] = notes is not False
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
        if notes is not None and not isinstance(notes, bool):
            self.notes = list(notes)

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
        tooltips of the graph, and what the filters and the table show. Selections there do not reach Python.
        """
        script, style = self._files()
        content = page(
            title=self._options["title"] or "Graph",
            script=script,
            style=style,
            state={
                "_graph": self._graph,
                "_options": self._options,
                "_positions": self._positions,
                "_selection": self._selection,
                "_notes": self._notes,
            },
        )
        if path is not None:
            Path(path).write_text(content, encoding="utf-8")
        return content

    def save_image(self, path: str | Path) -> None:
        """Save the whole graph as ``.png``, ``.svg`` or ``.pdf``.

        ``GraphMap`` saves the part of the map on screen, and like ``Graph3D`` only as
        ``.png``. Services for map tiles have to allow it with a CORS header.

        The browser draws the picture, so show the view first. The file appears a
        moment later, once the cell has finished.
        """
        target = Path(path)
        kind = target.suffix.lower().lstrip(".")
        if kind not in self._formats:
            endings = " or ".join(f".{name}" for name in self._formats)
            raise ValueError(f"The name must end with {endings}, not {target.name!r}.")
        if not target.parent.is_dir():
            raise FileNotFoundError(f"There is no folder {str(target.parent)!r}.")
        number = len(self._pictures)
        self._pictures[number] = target.absolute()
        self.send({"type": "save", "format": kind, "id": number})

    def _on_message(self, _widget: Any, content: Any, _buffers: Any) -> None:
        if not isinstance(content, dict) or content.get("type") != "saved":
            return
        # Only names that save_image has been given.
        path = self._pictures.get(content.get("id"))  # type: ignore[arg-type]
        if path is None:
            return
        if "error" in content:
            raise RuntimeError(f"{path.name} could not be saved: {content['error']}")
        path.write_bytes(base64.b64decode(content["data"].partition(",")[2]))

    def _files(self) -> tuple[str, str]:
        folder = STATIC / self._kind
        return tuple(  # type: ignore[return-value]
            (folder / name).read_text(encoding="utf-8") for name in ("view.js", "view.css")
        )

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

    @traitlets.observe("_notes")
    def _on_notes(self, change: Any) -> None:
        self.notes = _notes.from_wire(change["new"], self._node_keys.value, self._edge_keys.value)

    @traitlets.validate("notes")
    def _check_notes(self, proposal: Any) -> Any:
        # With IDs, a later change is the same note.
        return _notes.from_wire(
            self._to_wire(proposal["value"]), self._node_keys.value, self._edge_keys.value
        )

    @traitlets.observe("notes")
    def _on_own_notes(self, change: Any) -> None:
        wire = self._to_wire(change["new"])
        if wire != self._notes:
            self._notes = wire

    def _to_wire(self, notes: Any) -> list[dict[str, Any]]:
        return _notes.to_wire(notes, self._node_keys.known, self._edge_keys.known)

    def _build(
        self,
        source: tuple[Any, Any],
        settings: Mapping[str, Any],
        positions: Mapping[Hashable, Any] | None,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        layout = layouts.read(settings["layout"], settings["direction"])
        looks = {
            kind: styles.read(f"{kind}_style", kind, settings[f"{kind}_style"])
            for kind in ("node", "edge")
        }
        layouts.one_of("theme", settings["theme"], _THEMES)
        layouts.one_of("palette", settings["palette"], _PALETTES)
        if settings["edge_shape"] is not None:
            layouts.one_of("edge_shape", settings["edge_shape"], _EDGE_SHAPES)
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
        before = settings["before"]
        earlier = None
        if before is not None:
            data, nodes = before._data if isinstance(before, Graph) else (before, None)
            names = before._settings if isinstance(before, Graph) else settings
            earlier = read_graph(
                data,
                nodes,
                source=names["source"],
                target=names["target"],
                node_id=names["node_id"],
                directed=names["directed"],
            )
        rows, scales = self._rows(graph, settings, to_canvas(positions or {}), layout, looks)
        extra = self._extend(graph, settings, rows)
        return rows, {
            "layout": layout.name,
            "direction": layout.options.get("direction", "TB"),
            "layoutFields": [list(layout.node_fields), list(layout.edge_fields)],
            "axisTitles": [
                spec if isinstance(spec, str) else getattr(spec, "name", None) or name
                for name, (_, spec) in list(layout.node_fields.items())[:2]
            ],
            "palette": settings["palette"],
            "edgeShape": settings["edge_shape"],
            "height": int(settings["height"]),
            "theme": settings["theme"],
            "title": str(settings["title"]),
            "highlightNeighbors": bool(settings["highlight_neighbors"]),
            "wheelZoom": bool(settings["scroll_zoom"]),
            "toolbar": bool(settings["toolbar"]),
            "minimap": bool(settings["minimap"]),
            "explore": True,
            "analysis": bool(settings["analysis"]),
            "notes": bool(settings["notes"]),
            "history": bool(settings["history"]),
            "before": earlier and self._compare(graph, earlier, rows, settings["node_label"]),
            "hasSizes": settings["node_size"] is not None,
            **scales,
            **extra,
        }

    def _extend(
        self, graph: GraphInput, settings: Mapping[str, Any], rows: dict[str, Any]
    ) -> dict[str, Any]:
        """Another kind of view adds to ``rows`` here and returns more options."""
        return {}

    def _rows(
        self,
        graph: GraphInput,
        settings: Mapping[str, Any],
        places: Mapping[Hashable, tuple[float, float]],
        layout: layouts.Layout,
        looks: Mapping[str, styles.Style | None],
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

        limit = 6 if settings["palette"] != "default" else _style.MAX_CATEGORIES
        shown = {node.id for node in graph.nodes}

        def key(node: Any) -> str | None:
            return self._node_keys.add(node) if node in shown else None

        names = _style.labels(node_values, "node_label", settings["node_label"], _style.text)
        # Without visible labels, the node itself still has a name.
        headings = [
            name or _style.text(node.id) for name, node in zip(names, graph.nodes)
        ]
        edge_names = (
            [""] * len(graph.edges)
            if settings["edge_label"] is None
            else _style.labels(
                edge_values, "edge_label", settings["edge_label"], lambda _key: ""
            )
        )
        columns = Columns(node_values, edge_values)
        filters = columns.filters(settings["filters"])
        timeline = columns.timeline(settings["timeline"])
        events = columns.events(settings["events"])
        patterns = columns.patterns(settings["patterns"], headings)
        table = columns.table(settings["table"], headings)
        node_colors, node_scale = _style.colors(
            node_values, "node_color", settings["node_color"], limit
        )
        node_sizes = _optional(_style.sizes, node_values, "node_size", settings["node_size"])
        node_tips = _style.tooltips(
            node_values, "node_tooltip", settings["node_tooltip"], headings
        )
        owner = f"layouts.{layout.name}"
        node_layout = _values.read_fields(owner, node_values, layout.node_fields, key)
        edge_layout = _values.read_fields(owner, edge_values, layout.edge_fields, key)
        is_box = looks["node"] is not None and looks["node"].name == "box"
        node_look, node_style = _look(None if is_box else looks["node"], node_values, key)
        edge_look, edge_style = _look(looks["edge"], edge_values, key)
        shapes = _named(node_values, "node_shape", settings["node_shape"], _NODE_SHAPES)
        lines = _named(edge_values, "edge_line", settings["edge_line"], _EDGE_LINES)
        nodes = [
            _filled(
                id=self._node_keys.add(node.id),
                label=names[index],
                position=places.get(node.id),
                color=node_colors[index],
                size=node_sizes[index],
                tooltip=node_tips[index],
                shape=shapes[index],
                layout=node_layout[index] or None,
                style=node_look[index] or None,
                values=columns.of("nodes", index),
            )
            for index, node in enumerate(graph.nodes)
        ]

        heading = dict(zip((node.id for node in graph.nodes), headings))

        def is_directed(edge: Any) -> bool:
            return graph.directed if edge.directed is None else edge.directed

        edge_colors, edge_scale = _style.colors(
            edge_values, "edge_color", settings["edge_color"], limit
        )
        edge_sizes = _optional(
            _style.sizes, edge_values, "edge_width", settings["edge_width"]
        )
        edge_tips = _style.tooltips(
            edge_values,
            "edge_tooltip",
            settings["edge_tooltip"],
            [
                f"{heading[edge.source]} {'→' if is_directed(edge) else '–'} {heading[edge.target]}"
                for edge in graph.edges
            ],
        )
        edges = [
            _filled(
                id=self._edge_keys.add(edge.id),
                source=self._node_keys.add(edge.source),
                target=self._node_keys.add(edge.target),
                directed=is_directed(edge),
                label=edge_names[index] or None,
                color=edge_colors[index],
                size=edge_sizes[index],
                line=lines[index],
                tooltip=edge_tips[index],
                layout=edge_layout[index] or None,
                style=edge_look[index] or None,
                values=columns.of("edges", index),
            )
            for index, edge in enumerate(graph.edges)
        ]
        return {"nodes": nodes, "edges": edges}, {
            "nodeColor": node_scale,
            "edgeColor": edge_scale,
            "nodeStyle": node_style,
            "boxes": "always" if is_box else False,
            "edgeStyle": edge_style,
            "columns": columns.columns,
            "filters": filters,
            "table": table,
            "timeline": timeline,
            "events": events,
            "patterns": patterns,
            "layoutOptions": {
                **layout.options,
                **{
                    name: _node_option(f"{owner}: {name}", depth, value, key)
                    for name, (depth, value) in layout.nodes.items()
                },
            },
            **self._groups(settings, node_values),
        }

    def _compare(
        self,
        graph: GraphInput,
        earlier: GraphInput,
        rows: dict[str, Any],
        node_label: Any,
    ) -> dict[str, Any]:
        """Adds the attributes to compare to ``rows`` and returns the earlier version."""

        def resolver(kind: str, items: Any) -> _style.Resolver:
            return _style.Resolver(
                kind, [item.id for item in items], [item.attributes for item in items]
            )

        for part, items in (("nodes", graph.nodes), ("edges", graph.edges)):
            kind = part[:-1]
            for row, fields in zip(rows[part], _columns.fields(resolver(kind, items))):
                row["fields"] = fields

        # Tables number their edges by row, so only the ends say which edge it is.
        def ends(edge: Any, seen: Counter[Any]) -> tuple[Any, int]:
            pair = (edge.source, edge.target)
            name = pair if graph.directed else frozenset(pair)
            seen[name] += 1
            return name, seen[name]

        now: Counter[Any] = Counter()
        keys = {
            ends(edge, now): row for edge, row in zip(graph.edges, rows["edges"])
        }
        then: Counter[Any] = Counter()
        nodes = resolver("node", earlier.nodes)
        # The option can name an attribute that only the later version has.
        known = not isinstance(node_label, str) or node_label in nodes.names
        by_name = isinstance(node_label, str) or node_label is None
        labels = _style.labels(
            nodes, "node_label", node_label if known and by_name else None, _style.text
        )
        edges = []
        for index, (edge, fields) in enumerate(
            zip(earlier.edges, _columns.fields(resolver("edge", earlier.edges)))
        ):
            same = keys.get(ends(edge, then))
            edges.append(
                {
                    "id": same["id"] if same else f"before-{index}",
                    # An undirected edge can be written from either end.
                    "source": same["source"] if same else self._node_keys.add(edge.source),
                    "target": same["target"] if same else self._node_keys.add(edge.target),
                    "directed": graph.directed,
                    # The text of an edge is one of its attributes.
                    **({"label": same["label"]} if same and "label" in same else {}),
                    "fields": fields,
                }
            )
        return {
            "nodes": [
                {"id": self._node_keys.add(node.id), "label": label, "fields": fields}
                for node, label, fields in zip(earlier.nodes, labels, _columns.fields(nodes))
            ],
            "edges": edges,
        }

    def _groups(self, settings: Mapping[str, Any], resolver: _style.Resolver) -> dict[str, Any]:
        """The boxes around nodes. Attributes in a list make groups inside groups."""
        spec = settings["group"]
        if spec is None:
            return {}
        nested = (
            isinstance(spec, (list, tuple))
            and bool(spec)
            and all(isinstance(name, str) and name in resolver.names for name in spec)
        )
        paths: list[tuple[str, ...]] = [()] * len(resolver.ids)
        for level in spec if nested else [spec]:
            values = resolver.values("group", level)
            paths = [
                # A node without a value stays in the group around it.
                path if _style.is_missing(value) else (*path, _style.text(value))
                for path, value in zip(paths, values)
            ]
        groups: dict[tuple[str, ...], dict[str, Any]] = {}
        for node, path in zip(resolver.ids, paths):
            for depth in range(1, len(path) + 1):
                groups.setdefault(
                    path[:depth],
                    _filled(
                        id=json.dumps(path[:depth], ensure_ascii=False),
                        parentId=json.dumps(path[: depth - 1], ensure_ascii=False)
                        if depth > 1
                        else None,
                        label=path[depth - 1],
                        nodeIds=[],
                    ),
                )
            if path:
                groups[path]["nodeIds"].append(self._node_keys.add(node))
        collapsed = settings["collapsed"]
        if isinstance(collapsed, bool):
            closed = [group["id"] for group in groups.values()] if collapsed else []
        else:
            wanted = {
                _style.text(name) for name in ([collapsed] if isinstance(collapsed, str) else collapsed)
            }
            labels = {path[-1] for path in groups}
            if wanted - labels:
                raise ValueError(
                    f"collapsed: there is no group {', '.join(sorted(wanted - labels))}. "
                    f"There are: {', '.join(sorted(labels))}."
                )
            closed = [group["id"] for path, group in groups.items() if path[-1] in wanted]
        return {"groups": list(groups.values()), "collapsedGroups": closed}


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


def _look(
    style: styles.Style | None, resolver: _style.Resolver, key: _values.Key
) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """The values of a ready-made look and its options with shared scales."""
    if style is None:
        return [{}] * len(resolver.ids), None
    owner = f"styles.{style.name}"
    rows = _values.read_fields(owner, resolver, style.fields, key)
    options = dict(style.options)
    if style.name in ("bars", "radar", "heat_tiles"):
        # One scale for all nodes makes them comparable.
        options.setdefault("max", _values.largest(rows, "values"))
    limit = options.get("max", 1)
    if "value" in style.fields and style.name != "metric_card":
        most = max((row["value"] for row in rows if "value" in row), default=0)
        if most > limit:
            hint = "Use shares from 0 to 1." if style.kind == "edge" else f"Set max={most}."
            raise ValueError(f"{owner}: the value {most} is above {limit}. {hint}")
    return rows, {"name": style.name, "options": options, "fields": list(style.fields)}


def _named(
    resolver: _style.Resolver, option: str, spec: Any, known: tuple[str, ...]
) -> list[str | None]:
    """One of the ``known`` names for all items, or a name for each."""
    if spec is None:
        return [None] * len(resolver.ids)
    if isinstance(spec, str) and spec in known and spec not in resolver.names:
        return [spec] * len(resolver.ids)
    values = [
        None if _style.is_missing(value) else value
        for value in resolver.values(option, spec)
    ]
    for value in values:
        if value is not None:
            layouts.one_of(option, value, known)
    return values


def _node_option(option: str, depth: int, value: Any, key: _values.Key) -> Any:
    if depth > 0:
        return [_node_option(option, depth - 1, entry, key) for entry in value]
    found = key(value)
    if found is None:
        raise ValueError(f"{option}: the graph has no node {value!r}.")
    return found
