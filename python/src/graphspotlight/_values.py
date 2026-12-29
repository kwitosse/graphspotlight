"""Values by node or edge for layouts and styles, ready for the browser part."""

from __future__ import annotations

import base64
import datetime
import math
import mimetypes
from collections.abc import Callable, Hashable, Iterable, Mapping
from pathlib import Path
from typing import Any

from . import _style

Key = Callable[[Hashable], "str | None"]
Pairs = Mapping[str, "tuple[str, Any]"]

_STATUS = ("good", "warning", "critical")
_MAX_IMAGE_BYTES = 2_000_000
# Missing values of these kinds say something. The others are mistakes.
_OPTIONAL = frozenset(
    ("group", "node", "nodes", "flag", "time", "text", "amount", "numbers", "status", "image")
)


def read_fields(owner: str, resolver: _style.Resolver, pairs: Pairs, key: Key) -> list[dict[str, Any]]:
    """One dictionary per item with the values of all fields that are not missing."""
    rows: list[dict[str, Any]] = [{} for _ in resolver.ids]
    for name, (kind, spec) in pairs.items():
        option = f"{owner}: {name}"
        for row, item, value in zip(rows, resolver.ids, _column(resolver, option, kind, spec)):
            if not isinstance(value, (list, tuple, Mapping, set)) and _style.is_missing(value):
                if kind in _OPTIONAL:
                    continue
                raise ValueError(
                    f"{option} is missing for {resolver.kind} {item!r}. "
                    "Leave such items out, or give them a value."
                )
            try:
                read = _READERS[kind](value, key)
            except (TypeError, ValueError) as error:
                raise ValueError(
                    f"{option} of {resolver.kind} {item!r} {error}, not {value!r}."
                ) from None
            if read is not None:
                row[name] = read
    return rows


def _column(resolver: _style.Resolver, option: str, kind: str, spec: Any) -> list[Any]:
    # Several attributes make one list for each item.
    if (
        kind in ("numbers", "rows")
        and isinstance(spec, (list, tuple))
        and spec
        and all(isinstance(name, str) for name in spec)
    ):
        columns = [resolver.values(option, name) for name in spec]
        values: Iterable[Any] = zip(*columns)
        if kind == "rows":
            return [dict(zip(spec, row)) for row in values]
        return [list(row) for row in values]
    return resolver.values(option, spec)


def plain(value: Any) -> Any:
    """A number or a text, whatever library the value comes from."""
    if _style.is_number(value):
        number = float(value)
        return int(number) if number.is_integer() and abs(number) < 2**53 else number
    return str(value)


def _number(value: Any, _key: Key) -> Any:
    if not _style.is_number(value):
        raise ValueError("must be a number")
    return plain(value)


def _numbers(value: Any, _key: Key) -> list[Any]:
    if isinstance(value, (str, bytes)) or not isinstance(value, Iterable):
        raise ValueError("must be a list of numbers")
    return [
        None if _style.is_missing(entry) else _number(entry, _key) for entry in value
    ]


def _group(value: Any, _key: Key) -> Any:
    return str(value) if isinstance(value, bool) else plain(value)


def _time(value: Any, _key: Key) -> Any:
    if _style.is_number(value):
        return plain(value)
    if hasattr(value, "to_pydatetime"):  # pandas
        value = value.to_pydatetime()
    elif type(value).__name__ == "datetime64":  # numpy
        return str(value)
    if isinstance(value, (datetime.datetime, datetime.date)):
        return value.isoformat()
    if isinstance(value, str):
        return value
    raise ValueError("must be a date, a date text or a number")


def _nodes(value: Any, key: Key) -> list[str]:
    alone = isinstance(value, (str, bytes)) or not isinstance(value, Iterable)
    found = (key(entry) for entry in ([value] if alone else value))
    return [entry for entry in found if entry is not None]


def _rows(value: Any, _key: Key) -> list[dict[str, Any]]:
    if isinstance(value, Mapping):
        pairs: Iterable[Any] = value.items()
    elif isinstance(value, (str, bytes)) or not isinstance(value, Iterable):
        raise ValueError("must be a dictionary or a list of names")
    else:
        pairs = [
            (entry, None) if isinstance(entry, str) else tuple(entry) for entry in value
        ]
    return [
        {"name": _style.text(name)}
        if _style.is_missing(entry)
        else {"name": _style.text(name), "value": _style.text(entry)}
        for name, entry in pairs
    ]


def _status(value: Any, _key: Key) -> str:
    if value not in _STATUS:
        raise ValueError(f"must be one of {', '.join(_STATUS)}")
    return value


def _image(value: Any, _key: Key) -> str:
    if isinstance(value, str) and value.startswith(("https://", "http://", "data:image/")):
        return value
    if isinstance(value, bytes):
        content, kind = value, _image_type(value)
    else:
        path = Path(value)
        if not path.is_file():
            raise ValueError("must be the address of a picture, a file or its bytes")
        if path.stat().st_size > _MAX_IMAGE_BYTES:
            raise ValueError("must be smaller than 2 MB")
        content, kind = path.read_bytes(), mimetypes.guess_type(path.name)[0]
    if not kind or not kind.startswith("image/"):
        raise ValueError("must be a picture such as PNG, JPEG, WebP or SVG")
    return f"data:{kind};base64,{base64.b64encode(content).decode()}"


def _image_type(content: bytes) -> str | None:
    if content[8:12] == b"WEBP":
        return "image/webp"
    for start, kind in (
        (b"\x89PNG", "image/png"),
        (b"\xff\xd8", "image/jpeg"),
        (b"GIF8", "image/gif"),
        (b"<svg", "image/svg+xml"),
    ):
        if content.startswith(start):
            return kind
    return None


_READERS: dict[str, Callable[[Any, Key], Any]] = {
    "number": _number,
    "amount": _number,
    "numbers": _numbers,
    "group": _group,
    "order": _group,
    "flag": lambda value, _key: bool(value),
    "time": _time,
    "moment": _time,
    "node": lambda value, key: key(value),
    "nodes": _nodes,
    "rows": _rows,
    "text": lambda value, _key: _style.text(value),
    "status": _status,
    "image": _image,
}


def largest(rows: list[dict[str, Any]], name: str) -> float:
    """The largest number of a field over all items, for one scale."""
    numbers = [
        abs(entry)
        for row in rows
        for entry in (row.get(name) if isinstance(row.get(name), list) else [row.get(name)])
        if entry is not None and math.isfinite(entry)
    ]
    return max(numbers, default=0) or 1
