"""Attributes that the filter and the table show."""

from __future__ import annotations

import datetime
from collections.abc import Iterable, Mapping
from typing import Any

from . import _style, _values

# More different numbers than this get a range with two handles instead of a list.
_LISTED_NUMBERS = 8

Column = dict[str, Any]


class Columns:
    """Collects attributes of the nodes and edges, each of them once."""

    def __init__(self, nodes: _style.Resolver, edges: _style.Resolver) -> None:
        self._resolvers = {"nodes": nodes, "edges": edges}
        self.columns: dict[str, list[Column]] = {"nodes": [], "edges": []}
        self._rows: dict[str, list[list[Any]]] = {"nodes": [], "edges": []}

    def filters(self, spec: Any) -> list[dict[str, Any]]:
        """One list or range for each attribute, for nodes and edges together."""
        return [
            _facet(name, {part: self._add(part, name) for part in parts}, self._found)
            for name, parts in self._read("filters", spec)
        ]

    def table(self, spec: Any, names: list[str]) -> dict[str, list[int]] | None:
        """The columns next to the labels. ``True`` takes all that fit in a cell."""
        if spec is None or spec is False:
            return None
        return self._all(names) if spec is True else self._chosen("table", spec)

    def patterns(self, spec: Any, names: list[str]) -> dict[str, Any] | None:
        """What can be equal in a pattern. ``True`` offers all, a list also asks for it."""
        if spec is None or spec is False:
            return None
        shown = self._all(names) if spec is True else self._chosen("patterns", spec)
        return {**shown, "chosen": spec is not True}

    def events(self, spec: Any) -> list[int] | None:
        """One attribute of the edges with a moment, or two with a start and an end."""
        if spec is None:
            return None
        found = self.timeline(spec, "events")
        if found is None or "edges" not in found:
            if not self._resolvers["edges"].ids:
                return None
            raise ValueError("events must be an attribute of the edges, such as their date.")
        return found["edges"]

    def _all(self, names: list[str]) -> dict[str, list[int]]:
        shown: dict[str, list[int]] = {"nodes": [], "edges": []}
        for part, resolver in self._resolvers.items():
            for name in resolver.names:
                values = _read_column(resolver, name)
                # The names of the nodes already show.
                is_name = part == "nodes" and [_style.text(value) for value in values] == names
                if _fits(values) and not is_name:
                    shown[part].append(self._add(part, name))
        return shown

    def _chosen(self, option: str, spec: Any) -> dict[str, list[int]]:
        shown: dict[str, list[int]] = {"nodes": [], "edges": []}
        for name, parts in self._read(option, spec):
            for part in parts:
                shown[part].append(self._add(part, name))
        return shown

    def timeline(self, spec: Any, option: str = "timeline") -> dict[str, list[int]] | None:
        """One attribute with a moment, or two with a start and an end."""
        if spec is None:
            return None
        found = self._read(option, spec)
        if len(found) > 2:
            raise ValueError(f"{option} must be one attribute, or two for a start and an end.")
        places = {}
        for part in ("nodes", "edges"):
            if all(part in parts for _, parts in found):
                places[part] = [self._add(part, name) for name, _ in found]
        if not places and len(found) == 2 and all(parts for _, parts in found):
            raise ValueError(f"{option}: the start and the end must belong to the same items.")
        for part, indices in places.items():
            for index in indices:
                column = self.columns[part][index]
                values = [value for value in self._rows[part][index] if value is not None]
                if column["kind"] == "text" and not all(map(_is_time_text, values)):
                    raise ValueError(
                        f"{option}: {column['label']!r} must have dates or numbers. "
                        "pandas.to_datetime turns texts into dates."
                    )
        return places or None

    def of(self, part: str, index: int) -> list[Any] | None:
        """The values of one node or edge, in the order of the columns."""
        columns = self._rows[part]
        return [column[index] for column in columns] if columns else None

    def _read(self, option: str, spec: Any) -> list[tuple[Any, list[str]]]:
        if spec is None:
            return []
        names = [spec] if isinstance(spec, str) else spec
        if isinstance(names, Mapping) or not isinstance(names, Iterable):
            raise TypeError(f"{option} must be the name of an attribute or a list of names.")
        found = []
        for name in dict.fromkeys(names):
            parts = [
                part
                for part, resolver in self._resolvers.items()
                if name in resolver.names or name in resolver.computed
            ]
            if not parts and any(resolver.ids for resolver in self._resolvers.values()):
                known = dict.fromkeys(
                    other
                    for resolver in self._resolvers.values()
                    for other in (*resolver.names, *resolver.computed)
                )
                raise ValueError(
                    f"{option}: no node or edge has an attribute {name!r}. "
                    f"There are: {', '.join(map(str, known))}."
                )
            found.append((name, parts))
        return found

    def _add(self, part: str, name: Any) -> int:
        columns = self.columns[part]
        for index, column in enumerate(columns):
            if column["label"] == str(name):
                return index
        values = [
            None if _style.is_missing(value) else value
            for value in _read_column(self._resolvers[part], name)
        ]
        present = [value for value in values if value is not None]
        if present and all(_style.is_number(value) for value in present):
            kind, read = "number", _values.plain
        elif present and all(_is_time(value) for value in present):
            kind, read = "time", _time
        else:
            kind, read = "text", _text
        columns.append({"label": str(name), "kind": kind})
        self._rows[part].append([None if value is None else read(value) for value in values])
        return len(columns) - 1

    def _found(self, part: str, index: int) -> tuple[str, list[Any]]:
        return self.columns[part][index]["kind"], self._rows[part][index]


def _facet(name: Any, places: dict[str, int], found: Any) -> dict[str, Any]:
    columns = [found(part, index) for part, index in places.items()]
    kinds = {kind for kind, _ in columns}
    different = {value for _, values in columns for value in values if not isinstance(value, list)}
    is_range = kinds == {"time"} or (kinds == {"number"} and len(different) > _LISTED_NUMBERS)
    return {"label": str(name), "range": is_range, **places}


def _read_column(resolver: _style.Resolver, name: Any) -> list[Any]:
    if name in resolver.names:
        return [row.get(name) for row in resolver.attributes]
    return resolver.computed[name]()


def _is_time(value: Any) -> bool:
    return (
        isinstance(value, datetime.date)
        or hasattr(value, "to_pydatetime")
        or type(value).__name__ == "datetime64"
    )


def _is_time_text(value: Any) -> bool:
    """Such as 2026-05-01, with or without a time."""
    try:
        datetime.datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return False
    return True


def fields(resolver: _style.Resolver) -> list[dict[str, Any]]:
    """What a comparison looks at, by name."""
    rows: list[dict[str, Any]] = [{} for _ in resolver.ids]
    for name in resolver.names:
        for row, value in zip(rows, _read_column(resolver, name)):
            if not _style.is_missing(value) and not isinstance(value, (Mapping, bytes)):
                row[str(name)] = (
                    _values.plain(value) if _style.is_number(value) else _text(value)
                )
    return rows


def _time(value: Any) -> str:
    """Without a time zone, the browser shows the same hour as Python."""
    if hasattr(value, "to_pydatetime"):  # pandas
        value = value.to_pydatetime(warn=False)
    elif type(value).__name__ == "datetime64":  # numpy
        return str(value.astype("datetime64[ms]"))
    if isinstance(value, datetime.datetime):
        return value.isoformat(timespec="milliseconds")
    return f"{value.isoformat()}T00:00"


def _text(value: Any) -> str | list[str]:
    if isinstance(value, (list, tuple, set, frozenset)):
        return [_style.text(entry) for entry in value]
    return _style.text(value)


def _fits(values: list[Any]) -> bool:
    """Whether a cell can show the values, unlike a dictionary or a picture."""
    present = [value for value in values if not _style.is_missing(value)]
    return bool(present) and all(
        isinstance(value, (str, bool)) or _style.is_number(value) or _is_time(value)
        for value in present
    )
