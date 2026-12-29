"""A graph in three dimensions."""

from __future__ import annotations

from collections.abc import Hashable, Mapping, Sequence
from typing import Any

from . import _style
from ._convert import GraphInput
from ._widget import STATIC, Graph


class Graph3D(Graph):
    """A graph in space, for data whose depth means something.

    It takes the same data as ``Graph`` and one of these:

    - ``x``, ``y`` and ``z``, such as the places of sensors in a building
    - ``positions`` with three numbers for each node, for example from
      ``networkx.spring_layout(graph, dim=3)``
    - ``layer``, which puts the nodes with the same value on one plane

    Parameters
    ----------
    x, y, z:
        Numbers, as for ``node_size``.
    unit:
        What the numbers count, such as ``"m"``.
    layer:
        The plane of each node, such as ``"tier"``. ``layers`` gives the order from
        bottom to top.
    """

    _kind = "space"
    _esm = STATIC / "space" / "view.js"
    _css = STATIC / "space" / "view.css"
    _formats = ("png",)

    def __init__(
        self,
        data: Any,
        nodes: Any = None,
        *,
        x: Any = None,
        y: Any = None,
        z: Any = None,
        unit: str = "units",
        layer: Any = None,
        layers: Sequence[Any] | None = None,
        positions: Mapping[Hashable, Any] | None = None,
        source: str | None = None,
        target: str | None = None,
        node_id: str | None = None,
        directed: bool | None = None,
        node_label: Any = None,
        node_color: Any = None,
        height: int = 480,
        theme: str = "auto",
        palette: str = "default",
        title: str = "",
        scroll_zoom: bool = False,
        toolbar: bool = True,
    ) -> None:
        self._own = {
            "x": x,
            "y": y,
            "z": z,
            "unit": unit,
            "layer": layer,
            "layers": layers,
            "places": positions,
        }
        super().__init__(
            data,
            nodes,
            source=source,
            target=target,
            node_id=node_id,
            directed=directed,
            node_label=node_label,
            node_color=node_color,
            node_tooltip=False,
            edge_tooltip=False,
            height=height,
            theme=theme,
            palette=palette,
            title=title,
            scroll_zoom=scroll_zoom,
            toolbar=toolbar,
        )

    def update(self, data: Any = None, nodes: Any = None, **changes: Any) -> None:
        """Show new data or change options. The camera stays where it is."""
        if "positions" in changes:
            changes["places"] = changes.pop("positions")
        super().update(data, nodes, **changes)

    def _extend(
        self, graph: GraphInput, settings: Mapping[str, Any], rows: dict[str, Any]
    ) -> dict[str, Any]:
        nodes = _style.Resolver(
            "node", [node.id for node in graph.nodes], [node.attributes for node in graph.nodes]
        )
        places, layer = settings["places"], settings["layer"]
        axes = [settings[name] for name in "xyz"]
        given = [places is not None, layer is not None, any(axis is not None for axis in axes)]
        if sum(given) != 1:
            raise TypeError("Graph3D needs one of these: x, y and z, or positions, or layer.")
        if layer is not None:
            return self._layers(nodes, settings, rows)
        if places is not None:
            points = [places.get(node.id) for node in graph.nodes]
            titles = ["x", "y", "z"]
        else:
            if any(axis is None for axis in axes):
                raise TypeError("Graph3D needs all three of x, y and z.")
            points = list(zip(*(nodes.values(name, axis) for name, axis in zip("xyz", axes))))
            titles = [
                axis if isinstance(axis, str) else name for name, axis in zip("xyz", axes)
            ]
        for row, node, point in zip(rows["nodes"], graph.nodes, points):
            if point is None or any(_style.is_missing(value) for value in point):
                continue
            if len(point) != 3 or not all(_style.is_number(value) for value in point):
                raise ValueError(f"The place of {node.id!r} must be three numbers, not {point!r}.")
            row["place"] = [float(value) for value in point]
        return {"space": {"axes": titles, "unit": str(settings["unit"])}}

    def _layers(
        self, nodes: _style.Resolver, settings: Mapping[str, Any], rows: dict[str, Any]
    ) -> dict[str, Any]:
        values = [
            None if _style.is_missing(value) else _style.text(value)
            for value in nodes.values("layer", settings["layer"])
        ]
        found = list(dict.fromkeys(value for value in values if value is not None))
        order = settings["layers"]
        names = found if order is None else [_style.text(value) for value in order]
        unknown = [name for name in found if name not in names]
        if unknown:
            raise ValueError(f"layers has no {unknown[0]!r}. It must name every layer.")
        for row, value in zip(rows["nodes"], values):
            if value is not None:
                row["layer"] = value
        return {"space": {"layers": names}}
