"""A graph on a map."""

from __future__ import annotations

import warnings
from collections.abc import Iterable, Mapping
from typing import Any

from . import _style
from ._convert import GraphInput
from ._widget import STATIC, Graph

_LATITUDES = ("latitude", "lat")
_LONGITUDES = ("longitude", "lon", "lng", "long")


class GraphMap(Graph):
    """A graph whose nodes are places on a map.

    It takes the same data as ``Graph``. The map draws the land of the world by itself
    and needs no network. For streets and towns, pass the address of a tile service.

    Parameters
    ----------
    latitude, longitude:
        Degrees, as for ``node_size``. Attributes called ``latitude`` or ``lat``, and
        ``longitude``, ``lon`` or ``lng``, are found automatically.
    route:
        The way of an edge as a list of ``(longitude, latitude)``, like the coordinates
        of a GeoJSON line. Edges without one are straight.
    tiles:
        Web address of map pictures, such as
        ``"https://tile.example.com/{z}/{x}/{y}.png"``. The browser of everyone who opens
        the view then loads pictures from there.
    attribution:
        Who made the tiles. Most services ask for it.
    """

    _kind = "map"
    _esm = STATIC / "map" / "view.js"
    _css = STATIC / "map" / "view.css"
    _formats = ("png",)

    def __init__(
        self,
        data: Any,
        nodes: Any = None,
        *,
        latitude: Any = None,
        longitude: Any = None,
        route: Any = None,
        tiles: str | None = None,
        attribution: str = "",
        source: str | None = None,
        target: str | None = None,
        node_id: str | None = None,
        directed: bool | None = None,
        node_label: Any = None,
        node_color: Any = None,
        node_size: Any = None,
        node_tooltip: Any = None,
        node_shape: Any = None,
        edge_line: Any = None,
        edge_label: Any = None,
        edge_color: Any = None,
        edge_width: Any = None,
        edge_tooltip: Any = None,
        filters: str | Iterable[str] | None = None,
        table: bool | Iterable[str] = False,
        timeline: str | Iterable[str] | None = None,
        events: str | Iterable[str] | None = None,
        analysis: bool = False,
        patterns: bool | str | Iterable[str] = False,
        height: int = 480,
        theme: str = "auto",
        palette: str = "default",
        title: str = "",
        scroll_zoom: bool = False,
        toolbar: bool = True,
    ) -> None:
        self._own = {
            "latitude": latitude,
            "longitude": longitude,
            "route": route,
            "tiles": tiles,
            "attribution": attribution,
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
            node_size=node_size,
            node_tooltip=node_tooltip,
            node_shape=node_shape,
            edge_line=edge_line,
            edge_label=edge_label,
            edge_color=edge_color,
            edge_width=edge_width,
            edge_tooltip=edge_tooltip,
            filters=filters,
            table=table,
            timeline=timeline,
            events=events,
            analysis=analysis,
            patterns=patterns,
            height=height,
            theme=theme,
            palette=palette,
            title=title,
            scroll_zoom=scroll_zoom,
            toolbar=toolbar,
        )

    def _extend(
        self, graph: GraphInput, settings: Mapping[str, Any], rows: dict[str, Any]
    ) -> dict[str, Any]:
        nodes = _style.Resolver(
            "node", [node.id for node in graph.nodes], [node.attributes for node in graph.nodes]
        )
        latitudes = _degrees(nodes, "latitude", settings["latitude"], _LATITUDES, 90)
        longitudes = _degrees(nodes, "longitude", settings["longitude"], _LONGITUDES, 180)
        missing = 0
        for row, latitude, longitude in zip(rows["nodes"], latitudes, longitudes):
            if latitude is None or longitude is None:
                missing += 1
            else:
                row["place"] = [longitude, latitude]
        if missing:
            warnings.warn(
                f"{missing} of {len(graph.nodes)} nodes have no place and are not on the map.",
                stacklevel=5,
            )
        if settings["route"] is not None:
            edges = _style.Resolver(
                "edge", [edge.id for edge in graph.edges], [edge.attributes for edge in graph.edges]
            )
            for row, way in zip(rows["edges"], edges.values("route", settings["route"])):
                if not _style.is_missing(way):
                    row["route"] = [[float(x), float(y)] for x, y in way]
        tiles = settings["tiles"]
        if tiles is not None and not all(part in tiles for part in ("{z}", "{x}", "{y}")):
            raise ValueError("tiles must be a web address with {z}, {x} and {y}.")
        return {
            "explore": False,
            "tiles": tiles and {"url": tiles, "attribution": str(settings["attribution"])},
        }


def _degrees(
    nodes: _style.Resolver, option: str, spec: Any, names: tuple[str, ...], limit: int
) -> list[float | None]:
    if not nodes.ids:
        return []
    if spec is None:
        spec = next((name for name in names if name in nodes.names), None)
        if spec is None:
            raise ValueError(
                f"No node has an attribute called {' or '.join(names)}. "
                f"Say where it is with {option}=…"
            )
    values = []
    for key, value in zip(nodes.ids, nodes.values(option, spec)):
        if _style.is_missing(value):
            values.append(None)
        elif not _style.is_number(value) or abs(value) > limit:
            raise ValueError(
                f"{option} of {key!r} must be a number from -{limit} to {limit}, not {value!r}."
            )
        else:
            values.append(float(value))
    return values
