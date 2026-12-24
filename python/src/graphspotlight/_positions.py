"""Conversion between Python positions and the ones on the canvas."""

from __future__ import annotations

import math
from collections.abc import Hashable, Mapping
from typing import Any

# Average room per node on the canvas, in pixels at 100 % zoom.
_ROOM = 90


class Positions(dict):
    """Positions of a view as ``{node: (x, y)}``, with y pointing up.

    They fit ``networkx.draw(G, pos=...)``. Passed back to a ``Graph``, they keep
    their distances, while positions from elsewhere are scaled to a readable size.
    """


def to_canvas(positions: Mapping[Hashable, Any]) -> dict[Hashable, tuple[float, float]]:
    points: dict[Hashable, tuple[float, float]] = {}
    for node, point in positions.items():
        try:
            x, y = (float(value) for value in point)
        except (TypeError, ValueError):
            raise ValueError(
                f"The position of node {node!r} must be two numbers, not {point!r}."
            ) from None
        if not (math.isfinite(x) and math.isfinite(y)):
            raise ValueError(f"The position of node {node!r} is not finite.")
        points[node] = (x, y)
    if not points:
        return {}
    if isinstance(positions, Positions):
        return {node: (x, -y) for node, (x, y) in points.items()}

    # Layouts such as networkx.spring_layout return values between -1 and 1.
    xs = [x for x, _ in points.values()]
    ys = [y for _, y in points.values()]
    extent = max(max(xs) - min(xs), max(ys) - min(ys))
    scale = _ROOM * math.sqrt(len(points)) / extent if extent > 0 else 1
    left, bottom = min(xs), min(ys)
    return {
        node: ((x - left) * scale, -(y - bottom) * scale)
        for node, (x, y) in points.items()
    }
