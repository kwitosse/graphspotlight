"""Ways to arrange a graph, for the ``layout`` option of a ``Graph``.

    Graph(tasks, layout=layouts.timeline(time="start", lane="team"))

Options that take a value for each node or edge accept the name of an attribute, a
dictionary, a list or a function, like ``node_color``. A layout that needs no
options also goes by its name: ``layout="tree"``.
"""

from __future__ import annotations

from collections.abc import Hashable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal

from .styles import by_name

DIRECTIONS = {"down": "TB", "up": "BT", "right": "LR", "left": "RL"}
Direction = Literal["down", "up", "right", "left"]


@dataclass(frozen=True)
class Layout:
    """A layout with its options. The functions of this module create it."""

    name: str
    options: Mapping[str, Any] = field(default_factory=dict)
    # Values by node or edge as (kind, option), by the name in the browser part.
    node_fields: Mapping[str, tuple[str, Any]] = field(default_factory=dict)
    edge_fields: Mapping[str, tuple[str, Any]] = field(default_factory=dict)
    # Options that name nodes: one node (0), a list (1) or a list of lists (2).
    nodes: Mapping[str, tuple[int, Any]] = field(default_factory=dict)


def _make(
    name: str,
    *,
    direction: str | None = None,
    allowed: Iterable[str] = DIRECTIONS,
    node: Mapping[str, tuple[str, Any]] | None = None,
    edge: Mapping[str, tuple[str, Any]] | None = None,
    nodes: Mapping[str, tuple[int, Any]] | None = None,
    **options: Any,
) -> Layout:
    if direction is not None:
        options["direction"] = DIRECTIONS[one_of("direction", direction, allowed)]

    def given(values: Mapping[str, tuple[Any, Any]] | None) -> dict[str, tuple[Any, Any]]:
        return {key: pair for key, pair in (values or {}).items() if pair[1] is not None}

    return Layout(
        name,
        {key: value for key, value in options.items() if value is not None},
        given(node),
        given(edge),
        given(nodes),
    )


def one_of(option: str, value: Any, allowed: Iterable[Any]) -> Any:
    if value not in allowed:
        raise ValueError(
            f"{option} must be one of {', '.join(map(str, allowed))}, not {value!r}."
        )
    return value


def _order(values: Iterable[Any] | None) -> list[Any] | None:
    return None if values is None else list(values)


# Networks


def force(*, compactness: float | None = None) -> Layout:
    """Linked nodes stand close together. This is the default.

    ``compactness`` goes from 0, with room for names, to 1.
    """
    return _make("force", compactness=compactness)


def auto() -> Layout:
    """Layers when the edges have a clear direction, otherwise ``force``."""
    return _make("auto")


def organic(
    *,
    together: Any = None,
    rows: Iterable[Iterable[Hashable]] | None = None,
    columns: Iterable[Iterable[Hashable]] | None = None,
    left_to_right: Iterable[Iterable[Hashable]] | None = None,
    top_to_bottom: Iterable[Iterable[Hashable]] | None = None,
    link_distance: float | None = None,
) -> Layout:
    """Like ``force``, with rules.

    Nodes with the same value of ``together`` stay close. The other rules are lists of
    nodes: each list of ``rows`` or ``columns`` stands on one line, and each list of
    ``left_to_right`` or ``top_to_bottom`` keeps its order.
    """
    return _make(
        "organic",
        node={"together": ("group", together)},
        nodes={
            "rows": (2, rows),
            "columns": (2, columns),
            "leftToRight": (2, left_to_right),
            "topToBottom": (2, top_to_bottom),
        },
        linkDistance=link_distance,
    )


def force_atlas(
    *, weight: Any = None, gravity: float | None = None, lin_log: bool = False
) -> Layout:
    """ForceAtlas2, known from Gephi. Groups stand out in social networks."""
    return _make(
        "force_atlas", edge={"weight": ("number", weight)}, gravity=gravity, linLog=lin_log
    )


def stress(*, distance: Any = None, link_distance: float | None = None) -> Layout:
    """Distances in the picture are like the ones in the graph.

    ``distance`` gives edges a length, such as a travel time.
    """
    return _make("stress", edge={"distance": ("number", distance)}, linkDistance=link_distance)


def orthogonal(*, node_gap: float | None = None) -> Layout:
    """Right angles only, for database schemas, class diagrams and network plans."""
    return _make("orthogonal", nodeGap=node_gap)


def clusters(group: Any, *, group_gap: float | None = None) -> Layout:
    """A circle for each value of ``group``. Related groups are close to each other."""
    return _make("clusters", node={"group": ("group", group)}, groupGap=group_gap)


# Hierarchies and processes


def layers(
    *,
    direction: Direction | None = None,
    rank_spacing: float | None = None,
    node_spacing: float | None = None,
    edge_routing: Literal["direct", "orthogonal", "octilinear"] | None = None,
    shared_lines: Literal["source", "target"] | None = None,
    first_layer: Iterable[Hashable] | None = None,
    last_layer: Iterable[Hashable] | None = None,
    same_layer: Iterable[Iterable[Hashable]] | None = None,
    node_order: Iterable[Iterable[Hashable]] | None = None,
    main_path: Iterable[Hashable] | None = None,
    max_layers_per_row: int | None = None,
) -> Layout:
    """Layers that follow the edges, for processes and dependencies.

    ``first_layer``, ``last_layer`` and ``main_path`` are lists of nodes.
    ``same_layer`` and ``node_order`` are lists of such lists.
    """
    if edge_routing is not None:
        one_of("edge_routing", edge_routing, ("direct", "orthogonal", "octilinear"))
    if shared_lines is not None:
        one_of("shared_lines", shared_lines, ("source", "target"))
    return _make(
        "layers",
        direction=direction,
        nodes={
            "firstLayer": (1, first_layer),
            "lastLayer": (1, last_layer),
            "sameLayer": (2, same_layer),
            "nodeOrder": (2, node_order),
            "mainPath": (1, main_path),
        },
        rankSpacing=rank_spacing,
        nodeSpacing=node_spacing,
        edgeRouting=edge_routing,
        sharedLines=shared_lines,
        maxLayersPerRow=max_layers_per_row,
    )


def lineage(focus: Hashable, *, direction: Direction | None = None) -> Layout:
    """One node in the middle, what leads to it on one side, what follows on the other."""
    return _make("lineage", direction=direction, nodes={"focusId": (0, focus)})


def swimlanes(
    lane: Any,
    *,
    step: Any = None,
    lane_order: Sequence[Any] | None = None,
    direction: Direction | None = None,
) -> Layout:
    """A process with a lane for each team or system. ``step`` is a number per node."""
    return _make(
        "swimlanes",
        direction=direction,
        node={"lane": ("group", lane), "step": ("number", step)},
        laneOrder=_order(lane_order),
    )


def table(
    *, row: Any = None, column: Any = None, step: Any = None
) -> Layout:
    """The cells of a table with titles: lanes as rows, phases as columns."""
    if row is None and column is None:
        raise TypeError("layouts.table needs row, column or both.")
    return _make(
        "table",
        node={"row": ("group", row), "column": ("group", column), "step": ("number", step)},
    )


def columns(
    column: Any,
    *,
    column_order: Sequence[Any] | None = None,
    direction: Direction | None = None,
) -> Layout:
    """A column for each kind of node, such as users, roles and permissions."""
    return _make(
        "columns",
        direction=direction,
        node={"column": ("group", column)},
        columnOrder=_order(column_order),
    )


# Trees. ``parent`` is the parent of each node, when the edges do not say it.


def tree(
    *,
    direction: Direction | None = None,
    leaf_placement: Literal["auto", "row", "stacked"] | None = None,
) -> Layout:
    """Parents above their children. A node with several parents stands below one."""
    if leaf_placement is not None:
        one_of("leaf_placement", leaf_placement, ("auto", "row", "stacked"))
    return _make("tree", direction=direction, leafPlacement=leaf_placement)


def mind_map(
    *,
    root: Hashable | None = None,
    parent: Any = None,
    direction: Literal["right", "down"] | None = None,
) -> Layout:
    """The root in the middle and its branches on both sides."""
    return _make(
        "mind_map", direction=direction, allowed=("right", "down"), **_from(root, parent)
    )


def balloon(*, root: Hashable | None = None, parent: Any = None) -> Layout:
    """Every node has its children in a circle around it."""
    return _make("balloon", **_from(root, parent))


def indented(*, root: Hashable | None = None, parent: Any = None) -> Layout:
    """One node per row, like the folders in a file manager."""
    return _make("indented", **_from(root, parent))


def dendrogram(
    *,
    shape: Literal["linear", "radial"] | None = None,
    root: Hashable | None = None,
    parent: Any = None,
    direction: Direction | None = None,
) -> Layout:
    """All ends on one line or circle, for clusterings and species."""
    if shape is not None:
        one_of("shape", shape, ("linear", "radial"))
    return _make("dendrogram", direction=direction, shape=shape, **_from(root, parent))


def fishbone(*, root: Hashable | None = None, parent: Any = None) -> Layout:
    """Causes along the bones, the problem at the head. The root is the problem."""
    return _make("fishbone", **_from(root, parent))


def org_chart(
    *,
    assistant: Any = None,
    placement: Literal["auto", "row", "stacked", "columns"] | None = None,
    root: Hashable | None = None,
    parent: Any = None,
    direction: Direction | None = None,
) -> Layout:
    """Managers side by side with compact teams. ``assistant`` is true for assistants."""
    if placement is not None:
        one_of("placement", placement, ("auto", "row", "stacked", "columns"))
    shared = _from(root, parent)
    shared["node"]["assistant"] = ("flag", assistant)
    return _make("org_chart", direction=direction, placement=placement, **shared)


def family_tree(
    *,
    partner: Any = None,
    parents: Any = None,
    born: Any = None,
    direction: Direction | None = None,
) -> Layout:
    """Partners side by side with their children below, the oldest first.

    ``partner`` is true for edges between partners. The other edges go from parent to
    child, unless ``parents`` gives the parents of each person.
    """
    return _make(
        "family_tree",
        direction=direction,
        node={"parentIds": ("nodes", parents), "born": ("time", born)},
        edge={"partner": ("flag", partner)},
    )


def treemap(
    *, value: Any = None, root: Hashable | None = None, parent: Any = None
) -> Layout:
    """Rectangles inside rectangles, as large as ``value``."""
    shared = _from(root, parent)
    shared["node"]["value"] = ("number", value)
    return _make("treemap", **shared)


def circle_pack(*, value: Any = None, parent: Any = None) -> Layout:
    """Circles inside circles, such as files in folders, as large as ``value``."""
    return _make(
        "circle_pack", node={"parentId": ("node", parent), "radius": ("number", value)}
    )


def _from(root: Hashable | None, parent: Any) -> dict[str, dict[str, tuple[Any, Any]]]:
    return {"nodes": {"rootId": (0, root)}, "node": {"parentId": ("node", parent)}}


# Circles and lines


def circle() -> Layout:
    """All nodes on one circle."""
    return _make("circle")


def rings(*, root: Hashable | None = None) -> Layout:
    """Rings around a node, by the distance from it."""
    return _make("rings", nodes={"rootId": (0, root)})


def concentric(
    metric: Any = "degree", *, order: Literal["descending", "ascending"] | None = None
) -> Layout:
    """Rings by a number, the largest in the middle."""
    if order is not None:
        one_of("order", order, ("descending", "ascending"))
    return _make("concentric", node={"metric": ("number", metric)}, order=order)


def grid(*, columns: int | None = None) -> Layout:
    """Rows and columns in the order of the nodes."""
    return _make("grid", columns=columns)


def arc(*, order: Any = None, direction: Literal["right", "down"] | None = None) -> Layout:
    """All nodes in one line, connected by half circles."""
    return _make(
        "arc", direction=direction, allowed=("right", "down"), node={"order": ("order", order)}
    )


def spiral(*, order: Any = None) -> Layout:
    """A long sequence in little space, from the middle outwards."""
    return _make("spiral", node={"order": ("order", order)})


def honeycomb(*, order: Any = None) -> Layout:
    """Hexagonal cells around the node with the most edges."""
    return _make("honeycomb", node={"order": ("order", order)})


def snake(*, order: Any = None, columns: int | None = None) -> Layout:
    """A long chain in rows that run to the right and back in turns."""
    return _make("snake", node={"order": ("order", order)}, columns=columns)


def hive(axis: Any, *, order: Any = None, axis_order: Sequence[Any] | None = None) -> Layout:
    """An axis for each kind of node, like the spokes of a wheel."""
    return _make(
        "hive",
        node={"axis": ("group", axis), "order": ("order", order)},
        axisOrder=_order(axis_order),
    )


# Time, numbers and amounts


def timeline(
    time: Any, *, lane: Any = None, lane_order: Sequence[Any] | None = None
) -> Layout:
    """Time from left to right. ``time`` takes dates, date texts and numbers."""
    return _make(
        "timeline",
        node={"time": ("moment", time), "lane": ("group", lane)},
        laneOrder=_order(lane_order),
    )


def scatter(
    x: Any,
    y: Any,
    *,
    x_scale: Literal["linear", "log"] | None = None,
    y_scale: Literal["linear", "log"] | None = None,
) -> Layout:
    """Nodes at two of their numbers, like a scatter plot with edges."""
    for name, scale in (("x_scale", x_scale), ("y_scale", y_scale)):
        if scale is not None:
            one_of(name, scale, ("linear", "log"))
    return _make(
        "scatter",
        node={"x": ("number", x), "y": ("number", y)},
        xScale=x_scale,
        yScale=y_scale,
    )


def sankey(
    value: Any,
    *,
    column: Any = None,
    column_order: Sequence[Any] | None = None,
    align: Literal["justify", "start", "end"] | None = None,
    direction: Direction | None = None,
) -> Layout:
    """Where money, energy or people go. ``value`` is the amount of each edge."""
    if align is not None:
        one_of("align", align, ("justify", "start", "end"))
    return _make(
        "sankey",
        direction=direction,
        node={"column": ("group", column)},
        edge={"value": ("number", value)},
        columnOrder=_order(column_order),
        align=align,
    )


def chord(value: Any, *, order: Any = None) -> Layout:
    """Amounts that go back and forth between a few nodes on a ring."""
    return _make(
        "chord", node={"order": ("order", order)}, edge={"value": ("number", value)}
    )


NAMES = (
    "force auto organic force_atlas stress orthogonal clusters layers lineage swimlanes "
    "table columns tree mind_map balloon indented dendrogram fishbone org_chart "
    "family_tree treemap circle_pack circle rings concentric grid arc spiral honeycomb "
    "snake hive timeline scatter sankey chord"
).split()
_DIRECTED = frozenset(
    "layers lineage swimlanes columns tree mind_map dendrogram org_chart family_tree arc "
    "sankey".split()
)
__all__ = ["Layout", *NAMES]


def read(layout: Any, direction: str | None) -> Layout:
    """The ``layout`` and ``direction`` options as one ``Layout``."""
    if isinstance(layout, str):
        one_of("layout", layout, NAMES)
        layout = by_name("layouts", globals()[layout])
    elif not isinstance(layout, Layout):
        raise TypeError(
            f"layout must be a name or a layout from graphspotlight.layouts, not {layout!r}."
        )
    if direction is None:
        return layout
    one_of("direction", direction, DIRECTIONS)
    if "direction" in layout.options or layout.name not in _DIRECTED:
        return layout
    if layout.name in ("arc", "mind_map"):
        one_of("direction", direction, ("right", "down"))
    options = {**layout.options, "direction": DIRECTIONS[direction]}
    return Layout(layout.name, options, layout.node_fields, layout.edge_fields, layout.nodes)
