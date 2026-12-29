"""Notes on the graph, as people write them in Python and as the view keeps them."""

from __future__ import annotations

import uuid
from collections.abc import Callable, Iterable, Mapping
from typing import Any

Find = Callable[[Any], "str | None"]

# What else the view stores about a note, such as where people dragged it.
_KEPT = {
    "author": "author",
    "color": "color",
    "created_at": "createdAt",
    "id": "id",
    "offset": "screenOffset",
    "shape": "shape",
    "small": "collapsed",
}


def to_wire(notes: Any, find_node: Find, find_edge: Find) -> list[dict[str, Any]]:
    if isinstance(notes, (str, Mapping)) or not isinstance(notes, Iterable):
        raise TypeError('notes must be a list such as [{"text": "Check this", "node": "a"}].')
    return [_note(note, find_node, find_edge) for note in notes]


def _note(note: Any, find_node: Find, find_edge: Find) -> dict[str, Any]:
    if not isinstance(note, Mapping):
        raise TypeError(f'A note must be a dictionary with "text" and "node", not {note!r}.')
    unknown = [name for name in note if name not in ("text", "node", "edge", "at", "done", *_KEPT)]
    if unknown:
        raise ValueError(
            f"A note has no field {unknown[0]!r}. "
            f"There are: text, node, edge, at, done, {', '.join(_KEPT)}."
        )
    places = [name for name in ("node", "edge", "at") if name in note]
    if len(places) != 1:
        raise ValueError('A note needs one place: "node", "edge" or "at" with x and y.')
    [place] = places
    if place == "at":
        x, y = note["at"]
        anchor: dict[str, Any] = {
            "type": "world",
            # Python counts upwards, the canvas downwards.
            "position": {"x": float(x), "y": -float(y)},
        }
    else:
        key = (find_node if place == "node" else find_edge)(note[place])
        if key is None:
            raise ValueError(f"The graph has no {place} {note[place]!r} for a note.")
        anchor = {"type": place, "id": key}
        # Above its node, so that both can be read.
        note = {"offset": {"x": 0, "y": -48}, **note}
    wire = {
        "id": str(note.get("id") or uuid.uuid4()),
        "text": str(note.get("text", "")),
        "anchor": anchor,
        **{
            wire_name: note[name]
            for name, wire_name in _KEPT.items()
            if name != "id" and note.get(name) is not None
        },
    }
    if note.get("done"):
        wire["state"] = "done"
    return wire


def from_wire(
    notes: Iterable[Mapping[str, Any]], node: Callable[[str], Any], edge: Callable[[str], Any]
) -> list[dict[str, Any]]:
    result = []
    for note in notes:
        anchor = note["anchor"]
        if anchor["type"] == "world":
            place = {"at": (anchor["position"]["x"], -anchor["position"]["y"])}
        elif anchor["type"] == "node":
            place = {"node": node(anchor["id"])}
        else:
            place = {"edge": edge(anchor["id"])}
        result.append(
            {
                "text": note["text"],
                **place,
                "done": note.get("state") == "done",
                **{name: note[wire] for name, wire in _KEPT.items() if note.get(wire) is not None},
            }
        )
    return result
