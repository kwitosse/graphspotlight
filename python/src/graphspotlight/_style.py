"""Turns attributes, dictionaries and functions into colors, sizes and texts."""

from __future__ import annotations

import math
import re
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from numbers import Real
from typing import Any

# The palette of the widget. More colors are hard to tell apart.
MAX_CATEGORIES = 8
MAX_TEXT = 200
MAX_TOOLTIP_LINES = 12

_HEX = re.compile(r"#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})", re.IGNORECASE)
_FUNCTION = re.compile(r"(?:rgb|rgba|hsl|hsla)\([\d\s.,%/a-z+-]+\)", re.IGNORECASE)
# The names people type. Any other CSS color works as a hex value.
_NAMES = frozenset(
    "black blue brown crimson cyan gold gray green grey indigo khaki lavender lime "
    "magenta maroon navy olive orange orchid pink plum purple red salmon sienna "
    "silver skyblue steelblue tan teal tomato turquoise violet white yellow".split()
)


class CssColor(str):
    """A color that a reader has already checked, such as ``lightblue``."""


def is_missing(value: Any) -> bool:
    if value is None or type(value).__name__ in ("NaTType", "NAType"):
        return True
    return isinstance(value, Real) and math.isnan(value)


def is_number(value: Any) -> bool:
    return (
        isinstance(value, Real)
        and type(value).__name__ not in ("bool", "bool_")
        and math.isfinite(value)
    )


def is_color(value: Any) -> bool:
    return isinstance(value, CssColor) or isinstance(value, str) and bool(
        _HEX.fullmatch(value) or _FUNCTION.fullmatch(value) or value.lower() in _NAMES
    )


def text(value: Any) -> str:
    if isinstance(value, Real) and not isinstance(value, int) and is_number(value):
        number = float(value)
        result = str(int(number)) if number.is_integer() and abs(number) < 1e15 else f"{number:.4g}"
    else:
        result = str(value)
    return result if len(result) <= MAX_TEXT else result[: MAX_TEXT - 1] + "…"


class Resolver:
    """Finds the value of an option for each node or each edge."""

    def __init__(
        self,
        kind: str,
        ids: Sequence[Any],
        attributes: Sequence[Mapping[str, Any]],
        computed: Mapping[str, Callable[[], list[Any]]] | None = None,
        lookup: Callable[[Mapping[Any, Any], Any], Any] | None = None,
    ) -> None:
        self.kind = kind
        self.ids = ids
        self.attributes = attributes
        self.computed = computed or {}
        self.lookup = lookup or (lambda values, key: values.get(key))
        self.names = list(dict.fromkeys(name for row in attributes for name in row))

    def values(self, option: str, spec: Any) -> list[Any]:
        if isinstance(spec, str):
            if spec in self.names:
                return [row.get(spec) for row in self.attributes]
            if spec in self.computed:
                return self.computed[spec]()
            if not self.ids:
                return []
            known = [*self.names, *(name for name in self.computed if name not in self.names)]
            raise ValueError(
                f"{option}: no {self.kind} has an attribute {spec!r}. "
                + (f"There are: {', '.join(known)}." if known else "There are none.")
            )
        if "DegreeView" in type(spec).__name__:
            spec = dict(spec)
        if isinstance(spec, Mapping):
            return [self.lookup(spec, key) for key in self.ids]
        if callable(spec):
            return [spec(key, row) for key, row in zip(self.ids, self.attributes)]
        values = list(spec)
        if values and all(isinstance(value, (set, frozenset)) for value in values):
            groups = {key: index for index, group in enumerate(values) for key in group}
            return [groups.get(key) for key in self.ids]
        if len(values) != len(self.ids):
            raise ValueError(
                f"{option} has {len(values)} values for {len(self.ids)} {self.kind}s."
            )
        return values


def colors(
    resolver: Resolver, option: str, spec: Any, limit: int = MAX_CATEGORIES
) -> tuple[list[Any], dict[str, Any] | None]:
    """Returns one color value per item and the scale for the legend."""
    if spec is None:
        return [None] * len(resolver.ids), None
    if is_color(spec) and spec not in resolver.names:
        return [spec] * len(resolver.ids), None
    values = resolver.values(option, spec)
    present = [value for value in values if not is_missing(value)]
    if not present:
        return [None] * len(values), None
    if all(is_color(value) for value in present):
        return [None if is_missing(value) else value for value in values], None

    title = spec if isinstance(spec, str) else getattr(spec, "name", None)
    title = text(title) if isinstance(title, str) and title != "<lambda>" else "Color"
    groups = not isinstance(spec, (str, Mapping)) and _are_groups(spec)
    if groups:
        title = "Group"
    if not groups and all(is_number(value) for value in present):
        computed = isinstance(spec, str) and spec not in resolver.names
        if computed or not _are_group_numbers(present, limit):
            low, high = float(min(present)), float(max(present))
            span = high - low
            return [
                None
                if is_missing(value) or not is_number(value)
                else ((float(value) - low) / span if span else 1.0)
                for value in values
            ], {
                "kind": "range",
                "title": title,
                "min": text(low),
                "max": text(high),
                "domain": [float(low), float(high)],
                "other": None if len(present) == len(values) else "No value",
            }

    labels = [None if is_missing(value) else text(value) for value in values]
    counts = Counter(label for label in labels if label is not None)
    common = [label for label, _ in counts.most_common(limit)]
    # Sorted, so that a new item does not repaint the other groups.
    shown = sorted(common, key=_natural)
    index = {label: position for position, label in enumerate(shown)}
    rest = len(counts) - len(shown)
    other = None
    if rest:
        other = f"{rest} more"
    elif None in labels:
        other = "No value"
    return [index.get(label) for label in labels], {
        "kind": "categories",
        "title": title,
        "labels": shown,
        "other": other,
    }


def _are_groups(spec: Any) -> bool:
    return (
        isinstance(spec, (list, tuple))
        and bool(spec)
        and all(isinstance(value, (set, frozenset)) for value in spec)
    )


def _are_group_numbers(values: Sequence[Any], limit: int) -> bool:
    """Whether numbers count groups, like the result of a clustering: 0, 1, 2, …"""
    distinct = {float(value) for value in values}
    low, high = min(distinct), max(distinct)
    return (
        low in (0, 1)
        and high - low + 1 == len(distinct) <= limit
        and all(value.is_integer() for value in distinct)
    )


def _natural(value: str) -> list[tuple[int, Any]]:
    return [
        (0, int(part)) if part.isdigit() else (1, part.lower())
        for part in re.split(r"([0-9]+)", value)
        if part
    ]


def sizes(resolver: Resolver, option: str, spec: Any) -> list[float | None]:
    """Shares of the largest value, so that zero is the smallest size."""
    values = resolver.values(option, spec)
    for value in values:
        if not is_missing(value) and not is_number(value):
            raise ValueError(f"{option} needs numbers, not {value!r}.")
    numbers = [None if is_missing(value) else max(0.0, float(value)) for value in values]
    largest = max((value for value in numbers if value is not None), default=0)
    return [
        None if value is None else (value / largest if largest else 0.0) for value in numbers
    ]


def labels(resolver: Resolver, option: str, spec: Any, default: Callable[[Any], str]) -> list[str]:
    if spec is False:
        return [""] * len(resolver.ids)
    if spec is None:
        spec = "label" if "label" in resolver.names else None
    if spec is None:
        return [default(key) for key in resolver.ids]
    return [
        default(key) if is_missing(value) else text(value)
        for key, value in zip(resolver.ids, resolver.values(option, spec))
    ]


def tooltips(
    resolver: Resolver, option: str, spec: Any, headings: Sequence[str]
) -> list[str | None]:
    if spec is False:
        return [None] * len(resolver.ids)
    if spec is None or spec is True:
        names = resolver.names
    elif isinstance(spec, (list, tuple)) and all(isinstance(name, str) for name in spec):
        for name in spec:
            if name not in resolver.names:
                resolver.values(option, name)
        names = list(spec)
    else:
        return [
            None if is_missing(value) else text(value)
            for value in resolver.values(option, spec)
        ]
    columns = {
        name: resolver.values(option, name)
        for name in names
        if name != "label" or spec not in (None, True)
    }
    result = []
    for index, heading in enumerate(headings):
        lines = [
            f"{name}: {text(values[index])}"
            for name, values in columns.items()
            if not is_missing(values[index])
        ]
        if len(lines) > MAX_TOOLTIP_LINES:
            rest = len(lines) - MAX_TOOLTIP_LINES
            lines = [*lines[:MAX_TOOLTIP_LINES], f"{rest} more"]
        result.append("\n".join([heading, *lines]))
    return result
