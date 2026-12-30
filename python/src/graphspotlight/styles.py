"""Ready-made looks for nodes and edges, for ``node_style`` and ``edge_style``.

    Graph(pages, node_style=styles.metric_card(value="visitors", change="change"),
          edge_style="flow")

Values come from the name of an attribute, a dictionary, a list or a function, like
``node_color``, which also colors these looks. A style that needs no options goes by
its name.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any, Literal


@dataclass(frozen=True)
class Style:
    """A look with its options. The functions of this module create it."""

    name: str
    kind: str
    options: Mapping[str, Any] = field(default_factory=dict)
    fields: Mapping[str, tuple[str, Any]] = field(default_factory=dict)


def _node(name: str, fields: Mapping[str, tuple[str, Any]] | None = None, **options: Any) -> Style:
    return _style("node", name, fields or {}, options)


def _edge(name: str, fields: Mapping[str, tuple[str, Any]] | None = None, **options: Any) -> Style:
    return _style("edge", name, fields or {}, options)


def _style(
    kind: str, name: str, fields: Mapping[str, tuple[str, Any]], options: Mapping[str, Any]
) -> Style:
    return Style(
        name,
        kind,
        {key: value for key, value in options.items() if value is not None},
        {key: pair for key, pair in fields.items() if pair[1] is not None},
    )


# Nodes as cards


def box() -> Style:
    """The name inside the node, as in a flowchart. Follows ``node_shape``."""
    return _node("box")


def card(*, subtitle: Any = None, symbol: Any = None, status: Any = None) -> Style:
    """Name, second line, a colored tile and a status.

    ``status`` is ``"good"``, ``"warning"`` or ``"critical"``.
    """
    return _node(
        "card",
        {"subtitle": ("text", subtitle), "symbol": ("text", symbol), "status": ("status", status)},
    )


def metric_card(
    value: Any, *, change: Any = None, better: Literal["up", "down"] = "up", history: Any = None
) -> Style:
    """A number, its change (0.12 for 12 % more) and a line of earlier values.

    ``history`` is a list per node, or a list of attribute names.
    """
    if better not in ("up", "down"):
        raise ValueError(f"better must be 'up' or 'down', not {better!r}.")
    return _node(
        "metric_card",
        {"value": ("text", value), "change": ("amount", change), "history": ("numbers", history)},
        better=better,
    )


def field_card(fields: Any) -> Style:
    """Rows of names and values, for example the columns of a table.

    ``fields`` is a dictionary per node, or a list of attribute names.
    """
    return _node("field_card", {"fields": ("rows", fields)})


def progress_card(value: Any, *, min: float = 0, max: float = 1) -> Style:
    """Name, percentage and a bar."""
    return _node("progress_card", {"value": ("amount", value)}, min=min, max=max)


# Nodes as small charts


def progress_ring(value: Any, *, min: float = 0, max: float = 1) -> Style:
    """One share as a ring."""
    return _node("progress_ring", {"value": ("amount", value)}, min=min, max=max)


def activity_rings(values: Any) -> Style:
    """Up to four shares from 0 to 1 as rings in each other."""
    return _node("activity_rings", {"values": ("numbers", values)})


def pie(values: Any, *, hole: float | None = None) -> Style:
    """Parts of a whole as a ring, or with ``hole=0`` as a full pie.

    ``values`` is a list per node, or a list of attribute names. So are the values of
    the other charts.
    """
    return _node("pie", {"values": ("numbers", values)}, hole=hole)


def gauge(value: Any, *, min: float = 0, max: float = 1) -> Style:
    """A value on a dial."""
    return _node("gauge", {"value": ("amount", value)}, min=min, max=max)


def bars(values: Any, *, max: float | None = None) -> Style:
    """A few values as bars, on the same scale for all nodes."""
    return _node("bars", {"values": ("numbers", values)}, max=max)


def sparkline(values: Any) -> Style:
    """A course over time as a line."""
    return _node("sparkline", {"values": ("numbers", values)})


def radar(values: Any, *, max: float | None = None) -> Style:
    """Three or more ratings as a web, on the same scale for all nodes."""
    return _node("radar", {"values": ("numbers", values)}, max=max)


def fill_level(value: Any, *, min: float = 0, max: float = 1, animated: bool = False) -> Style:
    """How full something is, as liquid."""
    return _node("fill_level", {"value": ("amount", value)}, min=min, max=max, animated=animated)


def heat_tiles(values: Any, *, columns: int | None = None, max: float | None = None) -> Style:
    """Many values as tiles of different strength."""
    return _node("heat_tiles", {"values": ("numbers", values)}, columns=columns, max=max)


def avatar(*, image: Any = None, status: Any = None) -> Style:
    """A person as a round picture or initials, with a status.

    ``image`` is a file, the bytes of a picture or a web address. The browser loads
    an address each time, and only from sites that allow it.
    """
    return _node("avatar", {"image": ("image", image), "status": ("status", status)})


def pulse() -> Style:
    """Rings that spread out, for something that happens now."""
    return _node("pulse")


# Edges


def gradient() -> Style:
    """From the color of one node to the color of the other."""
    return _edge("gradient")


def flow(*, speed: float | None = None) -> Style:
    """Dashes that move toward the target. ``speed`` is in pixels per second."""
    return _edge("flow", speed=speed)


def comet(*, speed: float | None = None) -> Style:
    """Bright dots with a tail that travel along the line."""
    return _edge("comet", speed=speed)


def tapered() -> Style:
    """Wide at the source and thin at the target."""
    return _edge("tapered")


def double() -> Style:
    """Two parallel lines."""
    return _edge("double")


def road() -> Style:
    """A road with a center line."""
    return _edge("road")


def rail() -> Style:
    """A railway line."""
    return _edge("rail")


def chevron(*, speed: float | None = None) -> Style:
    """Small arrows along the line, which move with a ``speed``."""
    return _edge("chevron", speed=speed)


def wave(*, shape: Literal["sine", "zigzag"] = "sine") -> Style:
    """A wave or a zigzag, for uncertain relations."""
    if shape not in ("sine", "zigzag"):
        raise ValueError(f"shape must be 'sine' or 'zigzag', not {shape!r}.")
    return _edge("wave", shape=shape)


def progress(value: Any) -> Style:
    """A line that is filled up to a share from 0 to 1."""
    return _edge("progress", {"value": ("amount", value)})


def neon() -> Style:
    """A bright line with a glow, best in the dark theme."""
    return _edge("neon")


NODE_NAMES = (
    "box card metric_card field_card progress_card progress_ring activity_rings pie gauge bars "
    "sparkline radar fill_level heat_tiles avatar pulse"
).split()
EDGE_NAMES = "gradient flow comet tapered double road rail chevron wave progress neon".split()
__all__ = ["Style", *NODE_NAMES, *EDGE_NAMES]


def read(option: str, kind: str, style: Any) -> Style | None:
    if style is None:
        return None
    names = NODE_NAMES if kind == "node" else EDGE_NAMES
    if isinstance(style, str):
        if style not in names:
            raise ValueError(f"{option} must be one of {', '.join(names)}, not {style!r}.")
        style = by_name("styles", globals()[style])
    if not isinstance(style, Style) or style.kind != kind:
        raise TypeError(
            f"{option} must be a name or a style for {kind}s from graphspotlight.styles, "
            f"not {style!r}."
        )
    return style


def by_name(module: str, create: Any) -> Any:
    """Calls the function without options, or says which ones it needs."""
    import inspect

    needed = [
        parameter.name
        for parameter in inspect.signature(create).parameters.values()
        if parameter.default is parameter.empty
    ]
    if needed:
        name = create.__name__
        options = ", ".join(f"{option}=…" for option in needed)
        raise TypeError(f'"{name}" needs more than its name: {module}.{name}({options}).')
    return create()
