"""Reads Mermaid flowcharts and Graphviz files.

The JavaScript package ``adapter-diagram`` reads the same languages. The cases in
``python/tests/diagrams.json`` keep both alike.
"""

from __future__ import annotations

import colorsys
import html
import json
import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, NoReturn

from . import _style
from ._convert import Edge, GraphInput, Node
from ._widget import Graph

_MAX_DEPTH = 100
# Lists connect everything with everything, so a short text can stand for a lot.
_MAX_EDGES = 200_000

_CSS_NAMES = frozenset(
    "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue "
    "blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk "
    "crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki "
    "darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen "
    "darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue "
    "dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite "
    "gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki "
    "lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan "
    "lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen "
    "lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen "
    "magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen "
    "mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream "
    "mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid "
    "palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum "
    "powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown "
    "seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen "
    "steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow "
    "yellowgreen".split()
)
# Graphviz uses the X11 values of these names. CSS has others.
_X11 = {
    "gray": "#c0c0c0",
    "grey": "#c0c0c0",
    "green": "#00ff00",
    "maroon": "#b03060",
    "purple": "#a020f0",
    "lightgoldenrod": "#eedd82",
    "lightslateblue": "#8470ff",
    "mediumforestgreen": "#6b8e23",
    "navyblue": "#000080",
    "violetred": "#d02090",
}


@dataclass
class Diagram:
    graph: GraphInput
    direction: str | None = None
    title: str = ""
    # The attributes with the names of the subgraphs, from outside to inside.
    levels: list[str] = field(default_factory=list)
    # The author's own attributes of nodes and edges.
    own: tuple[list[str], list[str]] = ((), ())  # type: ignore[assignment]


@dataclass
class _Group:
    id: str
    label: str
    parent: _Group | None = None


def read_text(source: str | Path) -> str:
    return source.read_text(encoding="utf-8-sig") if isinstance(source, Path) else str(source)


class _Reader:
    """What both languages have in common."""

    def __init__(self, text: str) -> None:
        self.text = text.replace("\r\n", "\n").replace("\r", "\n").lstrip("\ufeff")
        self.at = 0
        self.nodes: dict[str, dict[str, Any]] = {}
        self.edges: list[Edge] = []
        self.groups: dict[str, _Group] = {}
        self.owners: dict[str, _Group] = {}
        self.direction: str | None = None
        self.title = ""
        # For each open subgraph the nodes and the groups that it mentions.
        self.frames: list[tuple[dict[str, None], list[_Group]]] = [({}, [])]

    def fail(self, message: str, at: int | None = None) -> NoReturn:
        at = self.at if at is None else at
        line = self.text.count("\n", 0, at) + 1
        column = at - self.text.rfind("\n", 0, at)
        raise ValueError(f"Line {line}, column {column}: {message}")

    def node(self, name: str) -> dict[str, Any]:
        self.frames[-1][0][name] = None
        return self.nodes.setdefault(name, {})

    def edge(self, source: str, target: str, directed: bool) -> Edge:
        if len(self.edges) >= _MAX_EDGES:
            self.fail(f"The diagram has more than {_MAX_EDGES:,} edges.")
        edge = Edge(len(self.edges), source, target, {}, directed)
        self.edges.append(edge)
        return edge

    def open(self) -> None:
        if len(self.frames) > _MAX_DEPTH:
            self.fail(f"Subgraphs are nested more than {_MAX_DEPTH} levels deep.")
        self.frames.append(({}, []))

    def close(self, name: str | None = None, label: str | None = None) -> dict[str, None]:
        """Without a name, the content belongs to the subgraph around it."""
        mentioned, inside = self.frames.pop()
        outer_nodes, outer_groups = self.frames[-1]
        outer_nodes.update(mentioned)
        if name is None:
            outer_groups.extend(inside)
            return mentioned
        group = self.groups.get(name)
        if group is None:
            group = self.groups[name] = _Group(name, name if label is None else label)
            outer_groups.append(group)
        elif label is not None:
            group.label = label
        for node in mentioned:
            # The subgraph that closes first keeps a node, so the innermost one does.
            self.owners.setdefault(node, group)
        for child in inside:
            if child not in _chain(group):
                child.parent = group
        return mentioned

    def connect_groups(self) -> None:
        """An edge that names a subgraph ends at a node inside, at the end or the start."""
        named = {name for name in self.groups if name in self.nodes}
        if not named:
            return
        members: dict[str, list[str]] = {name: [] for name in named}
        around = {
            node: {group.id for group in _chain(self.groups.get(node) or self.owners.get(node))}
            for node in self.nodes
        }
        for node in self.nodes:
            if node not in named:
                for name in around[node] & named:
                    members[name].append(node)
        # A subgraph without content, or with an edge to its own content, stays a node.
        kept = {name for name in named if not members[name]}
        inner: set[tuple[str, str, str]] = set()
        for edge in self.edges:
            source, target = str(edge.source), str(edge.target)
            if source in named and source in around[target]:
                kept.add(source)
            if target in named and target in around[source]:
                kept.add(target)
            if source not in named and target not in named:
                for name in around[source] & around[target] & named:
                    inner.add((name, "leaves", source))
                    inner.add((name, "enters", target))

        def member(name: str, end: str, other: str) -> str:
            free = [node for node in members[name] if (name, end, node) not in inner]
            linked = [node for node in free if (name, other, node) in inner]
            return (linked or free or members[name])[0]

        starts = {name: member(name, "leaves", "enters") for name in named - kept}
        ends = {name: member(name, "enters", "leaves") for name in named - kept}
        for edge in self.edges:
            edge.source = starts.get(str(edge.source), edge.source)
            edge.target = ends.get(str(edge.target), edge.target)
        for name in named:
            if name in kept:
                self.nodes[name].setdefault("label", self.groups[name].label)
                self.owners[name] = self.groups[name]
            else:
                del self.nodes[name]

    def finish(self) -> Diagram:
        self.connect_groups()
        names: dict[str, str] = {}
        taken: set[tuple[str | None, str]] = set()
        for group in self.groups.values():
            place = (group.parent.id if group.parent else None, group.label)
            # Two subgraphs with the same title stay two.
            names[group.id] = f"{group.label} ({group.id})" if place in taken else group.label
            taken.add(place)
        depth = 0
        nodes = []
        for name, attributes in self.nodes.items():
            attributes.setdefault("label", name)
            chain = [names[group.id] for group in reversed(_chain(self.owners.get(name)))]
            depth = max(depth, len(chain))
            for level, label in enumerate(chain, 1):
                attributes[_level(level)] = label
            nodes.append(Node(name, attributes))
        levels = [_level(level) for level in range(1, depth + 1)]
        known = {"label", "shape", "color", "line", "tooltip", "position", *levels}
        own = tuple(
            [name for name in dict.fromkeys(name for item in items for name in item.attributes)
             if name not in known]
            for items in (nodes, self.edges)
        )
        directed = any(edge.directed for edge in self.edges)
        return Diagram(
            GraphInput(nodes, self.edges, directed),
            self.direction,
            self.title,
            levels,
            own,  # type: ignore[arg-type]
        )


def _level(level: int) -> str:
    return "group" if level == 1 else f"group {level}"


def _chain(group: _Group | None) -> list[_Group]:
    """The group and those around it."""
    chain = []
    while group is not None:
        chain.append(group)
        group = group.parent
    return chain


# --- Mermaid ---

# (opening, closings, shape here, name in Mermaid). Longer openings first.
_BRACKETS = [
    ("(((", (")))",), "circle"),
    ("((", ("))",), "circle"),
    ("([", ("])",), "pill"),
    ("(-", ("-)",), "ellipse"),
    ("[[", ("]]",), "square"),
    ("[(", (")]",), "pill"),
    ("[/", ("/]", "\\]"), "square"),
    ("[\\", ("\\]", "/]"), "square"),
    ("{{", ("}}",), "hexagon"),
    ("{", ("}",), "diamond"),
    ("[", ("]",), "square"),
    ("(", (")",), "rounded-rect"),
    (">", ("]",), "square"),
]
_MERMAID_SHAPES = [
    (r"rounded|event", "rounded-rect"),
    (r"stadium|terminal|pill", "pill"),
    (r"ellipse", "ellipse"),
    (r"diam|diamond|decision|question", "diamond"),
    (r"hex|hexagon|prepare", "hexagon"),
    (r"cyl.*|db|database|h-cyl|lin-cyl|das|disk|datastore|data-store|delay", "pill"),
    (r".*circ.*|start|stop|junction|summary|bang|cloud|person", "circle"),
    (r".*tri.*|extract|manual-file", "triangle"),
    (r".*pent.*|loop-limit", "pentagon"),
]
_HEADER = re.compile(
    r"\s*(?:flowchart-elk|flowchart|graph)(?:[ \t]+(TB|TD|BT|LR|RL|[<>^v]))?[ \t]*(?=[\n;]|%%|$)"
)
_DIRECTIONS = {
    "TD": "down", "TB": "down", "v": "down", "BT": "up", "^": "up",
    "LR": "right", ">": "right", "RL": "left", "<": "left",
}  # fmt: skip
_OTHER_DIAGRAMS = re.compile(
    r"sequenceDiagram|(?:class|state)Diagram(?:-v2)?|erDiagram|gitGraph|quadrantChart|"
    r"requirementDiagram|C4\w+|zenuml|gantt|journey|mindmap|timeline|kanban|pie|architecture|"
    r"\w+-beta"
)
# A dash or an equals sign belongs to a name unless a link starts there.
_NAME = re.compile(
    r"""(?:[^\s\[\](){}<>|;@"\-=:~]+|-(?=[^>\-.\s])|=(?!=)|:(?!::)|~(?!~~))+"""
)
_EDGE_NAME = r'(?:([^\s"@;]{1,200})@)?'
_LINK = re.compile(
    rf"\s*{_EDGE_NAME}([xo<]?)(--+[-xo>]|==+[=xo>]|-?\.+-[xo>]?|~~~+)\s*"
)
_TEXT_LINK = re.compile(rf"\s*{_EDGE_NAME}([xo<]?)(--|==|-\.)\s*")
_TEXT_LINK_ENDS = {
    "--": ("--", re.compile(r"(--+[-xo>])\s*")),
    "==": ("==", re.compile(r"(==+[=xo>])\s*")),
    "-.": (".-", re.compile(r"(\.+-[xo>]?)\s*")),
}
_STATEMENT_END = re.compile(r"[ \t]*(?:$|[;\n]|%%[^\n]*)")
_KEYWORD = re.compile(
    r"(subgraph|end|direction|style|classDef|class|linkStyle|click|accTitle|accDescr)"
    r"(?=[\s;:{]|$)"
)


@dataclass
class _Vertex:
    name: str
    label: str | None = None
    shape: str | None = None
    classes: list[str] = field(default_factory=list)
    has_details: bool = False


class _Mermaid(_Reader):
    def read(self) -> Diagram:
        self._blank_settings()
        header = self._match(_HEADER)
        if not header:
            self._match(re.compile(r"\s*"))
            word = re.compile(r"[\w-]*").match(self.text, self.at)
            if word and _OTHER_DIAGRAMS.fullmatch(word[0]):
                self.fail(f"This is a Mermaid {word[0]}. Only flowcharts can be read.")
            self.fail('A flowchart starts with "flowchart" or "graph" and a direction such as LR.')
        self.direction = _DIRECTIONS.get(header[1] or "")
        self.subgraphs: list[tuple[str, str, int]] = []
        self.styles: dict[str, dict[str, str]] = {}
        self.classes: dict[str, list[str]] = {}
        self.own_styles: list[tuple[str, dict[str, str]]] = []
        self.edge_styles: list[tuple[str, dict[str, str]]] = []
        # Every link in order, because linkStyle counts invisible ones too.
        self.drawn: list[Edge | None] = []
        self.named_edges: dict[str, Edge | None] = {}
        gap = re.compile(r"(?:[\s;]+|%%[^\n]*)*")
        while True:
            self._match(gap)
            if self.at >= len(self.text):
                break
            self._statement()
        if self.subgraphs:
            self.fail('This subgraph has no "end".', self.subgraphs[-1][2])
        self._apply_styles()
        return self.finish()

    def _blank_settings(self) -> None:
        def blank(match: re.Match[str]) -> str:
            return re.sub(r"[^\n]", " ", match[0])

        front = re.match(r"\s*---[ \t]*\n(?:(.*?)\n)?[ \t]*---[ \t]*(?=\n|$)", self.text, re.DOTALL)
        if front:
            title = re.search(r"^title:[ \t]*(.+)$", front[1] or "", re.MULTILINE)
            if title:
                self.title = _unquote(title[1].strip())
            self.text = blank(front) + self.text[front.end() :]
        parts, start = [], 0
        while True:
            begin = self.text.find("%%{", start)
            end = self.text.find("}%%", begin + 3) if begin >= 0 else -1
            if end < 0:
                break
            parts += [self.text[start:begin], re.sub(r"[^\n]", " ", self.text[begin : end + 3])]
            start = end + 3
        self.text = "".join([*parts, self.text[start:]])
        self.text = re.sub(r"^[ \t]*%%.*$", blank, self.text, flags=re.MULTILINE)

    def _statement(self) -> None:
        keyword = self._match(_KEYWORD)
        if not keyword:
            return self._vertices()
        word, start = keyword[1], self.at
        if word == "subgraph":
            return self._open_subgraph()
        if word == "end":
            if not self.subgraphs:
                self.fail("There is no open subgraph to end.", start - 3)
            self._end()
            name, label, _ = self.subgraphs.pop()
            if not any(self.frames[-1]) and name not in self.groups:
                # Mermaid draws an empty subgraph as a box, so it becomes a node.
                self.close()
                self.node(name).setdefault("label", label)
            else:
                self.close(name, label)
            return None
        if word == "accDescr":
            block = self._match(re.compile(r"\s*\{[^}]*\}"))
            if not block:
                self._line()
            return None
        if word == "accTitle":
            self.title = self.title or re.sub(r"^\s*:\s*", "", self._line())
            return None
        rest = self._rest()
        target, _, value = (part.strip() for part in re.sub(r"\s+", " ", rest, count=1).partition(" "))
        if word == "direction":
            if rest not in _DIRECTIONS:
                self.fail(f"Unknown direction {json.dumps(rest)}.", start)
            if not self.subgraphs:
                self.direction = _DIRECTIONS[rest]
            return None
        if not target or (not value and word != "classDef"):
            self.fail(f'This "{word}" is incomplete.', start)
        names = [name for name in target.split(",") if name]
        if word == "click":
            self._click(target, value)
        elif word == "class":
            for name in names:
                self.classes.setdefault(name, []).append(value)
        else:
            style = _read_style(re.sub(r"^interpolate\s+\S+\s*", "", value))
            for name in names:
                if word == "classDef":
                    self.styles[name] = style
                elif word == "style":
                    self.own_styles.append((name, style))
                elif name != "default" and not name.isdecimal():
                    self.fail('"linkStyle" needs the number of a link.', start)
                else:
                    self.edge_styles.append((name, style))
        return None

    def _open_subgraph(self) -> None:
        start = self.at
        self._match(re.compile(r"[ \t]*"))
        name, label = "", None
        quoted = self._match(re.compile(r'"([^"]*)"[ \t]*'))
        if quoted:
            name = label = _clean(quoted[1])
        else:
            found = self._match(re.compile(r"(?:[^\s\[;]+|[ \t]+(?![ \t\[;\n]))*"))
            name = found[0].strip() if found else ""
            self._match(re.compile(r"[ \t]*"))
            if self.text[self.at : self.at + 1] == "[":
                self.at += 1
                label, _ = self._bracket_text(("]",), self.at - 1)
        self._end()
        if not name or re.search(r"\s", name):
            label = _clean(name) if label is None else label
            self.unnamed = getattr(self, "unnamed", 0) + 1
            name = f"subgraph-{self.unnamed}"
        self.subgraphs.append((name, name if label is None else label, start))
        self.open()

    def _vertices(self) -> None:
        first = self._vertex_list()
        chain = []
        start = first
        while True:
            match = self._match(_LINK)
            if match:
                name, tail, line = match[1], match[2], match[3]
                label = self._pipe_text()
            else:
                found = self._text_link()
                if not found:
                    break
                name, tail, line, label = found
            end = self._vertex_list()
            chain.append((start, end, name, tail, line, label))
            start = end
        self._end()
        alone = first[0] if not chain and len(first) == 1 else None
        if alone and alone.name in self.named_edges:
            edge = self.named_edges[alone.name]
            if edge and alone.label:
                edge.attributes["label"] = alone.label
            return
        if alone and alone.has_details and alone.name in self.groups:
            return
        for vertex in first:
            self._add(vertex)
        for sources, targets, name, tail, line, label in chain:
            for vertex in targets:
                self._add(vertex)
            self._add_link(sources, targets, name, tail, line, label)

    def _pipe_text(self) -> str:
        match = self._match(re.compile(r'\|\s*("[^"]*")\s*\|\s*|\|([^|]*)\|\s*'))
        return _clean(match[1] or match[2]) if match else ""

    def _text_link(self) -> tuple[str | None, str, str, str] | None:
        """``-- text -->`` and its thick and dotted forms."""
        start = self.at
        begin = self._match(_TEXT_LINK)
        if not begin:
            return None
        mark, end = _TEXT_LINK_ENDS[begin[3]]
        first = self.at
        quoted = self._match(re.compile(r'("[^"]*")\s*'))
        close = quoted and self._match(end)
        if quoted and close:
            return begin[1], begin[2], close[1], _clean(quoted[1])
        self.at = first
        # Text without quotes ends at the first closing mark of its line.
        line_end = self.text.find("\n", first)
        at = self.text.find(mark, first, line_end if line_end >= 0 else len(self.text))
        if at >= 0:
            while at > first and self.text[at - 1] == mark[0]:
                at -= 1
            self.at = at
            close = self._match(end) if at > first or self.text[at - 1] in " \t" else None
            if close:
                return begin[1], begin[2], close[1], _clean(self.text[first:at])
        self.at = start
        return None

    def _vertex_list(self) -> list[_Vertex]:
        found = [self._vertex()]
        while self._match(re.compile(r"[ \t]*&\s*")):
            found.append(self._vertex())
        return found

    def _vertex(self) -> _Vertex:
        match = self._match(_NAME)
        if not match:
            sign = self.text[self.at : self.at + 1]
            self.fail(
                f"A node cannot start with {json.dumps(sign)}."
                if sign.strip()
                else "A node is missing here."
            )
        vertex = _Vertex(match[0])
        for opening, closings, shape in _BRACKETS:
            if self.text.startswith(opening, self.at):
                start = self.at
                self.at += len(opening)
                vertex.label, _ = self._bracket_text(closings, start)
                vertex.shape = shape
                break
        while True:
            name = self._match(re.compile(r":::([\w-]+)"))
            if name:
                vertex.classes.append(name[1])
            elif self._match(re.compile(r"@\{")):
                self._details(vertex)
            else:
                return vertex

    def _bracket_text(self, closings: Iterable[str], start: int) -> tuple[str, str]:
        first = self.at
        quoted = self._match(re.compile(r'\s*("[^"]*")\s*'))
        if not quoted:
            stop = re.compile(r'[\[\]{}|"]|' + "|".join(map(re.escape, closings)))
            match = stop.search(self.text, self.at)
            self.at = match.start() if match else len(self.text)
        close = next((mark for mark in closings if self.text.startswith(mark, self.at)), None)
        if close is None:
            self.fail(
                "The bracket is not closed. Text with brackets or quotes needs quotes around it.",
                start,
            )
        label = quoted[1] if quoted else self.text[first : self.at]
        self.at += len(close)
        return _clean(label), close

    def _details(self, vertex: _Vertex) -> None:
        """``A@{ shape: cyl, label: "Orders" }``, on one or several lines."""
        start = self.at - 2
        vertex.has_details = True
        entry = re.compile(
            r"""([\w-]+)[ \t]*:[ \t]*("(?:\\.|[^"\\])*"(?=[ \t]*[,}\n])|'[^']*'(?=[ \t]*[,}\n])"""
            r"""|[^,}\n]*(?=[,}\n]))[ \t]*"""
        )
        while True:
            self._match(re.compile(r"[\s,]*"))
            if self._match(re.compile(r"\}")):
                return
            match = self._match(entry)
            if not match:
                self.fail("These details in braces cannot be read.", start)
            value = _unquote(match[2].strip())
            if match[1] == "label":
                vertex.label = _clean(value)
            elif match[1] == "shape":
                vertex.shape = next(
                    (shape for names, shape in _MERMAID_SHAPES if re.fullmatch(names, value)),
                    "square",
                )

    def _add(self, vertex: _Vertex) -> None:
        attributes = self.node(vertex.name)
        if vertex.label is not None:
            attributes["label"] = vertex.label
        if vertex.shape is not None:
            attributes["shape"] = vertex.shape
        self.classes.setdefault(vertex.name, []).extend(vertex.classes)

    def _add_link(
        self,
        sources: list[_Vertex],
        targets: list[_Vertex],
        name: str | None,
        tail: str,
        line: str,
        label: str,
    ) -> None:
        for source in sources:
            for target in targets:
                edge = None
                # Invisible links only move nodes.
                if line[0] != "~":
                    # `<--` without a second arrow is a plain line in Mermaid.
                    edge = self.edge(source.name, target.name, line[-1] in ">xo")
                    if label:
                        edge.attributes["label"] = label
                    if line.startswith("="):
                        edge.attributes["line"] = "thick"
                    elif "." in line:
                        edge.attributes["line"] = "dotted"
                self.drawn.append(edge)
                if name:
                    self.named_edges[name] = edge
                    name = None

    def _click(self, target: str, value: str) -> None:
        attributes = self.node(target)
        match = re.match(r'(?:href\s+)?"([^"]*)"(?:\s+"([^"]*)")?', value)
        tooltip = match[2] if match else (re.findall(r'"([^"]*)"\s*$', value) or [None])[0]
        if match and _is_safe_link(match[1]):
            attributes["link"] = match[1].strip()
        if tooltip:
            attributes["tooltip"] = _clean(tooltip)

    def _apply_styles(self) -> None:
        base = self.styles.get("default", {})
        found = {name: dict(base) for name in self.nodes}
        for name, classes in self.classes.items():
            for style in classes:
                found.setdefault(name, {}).update(self.styles.get(style, {}))
        for name, style in self.own_styles:
            found.setdefault(name, {}).update(style)
        for name, attributes in self.nodes.items():
            if "fill" in found[name]:
                attributes["color"] = found[name]["fill"]
        for target, style in self.edge_styles:
            if "stroke" not in style:
                continue
            if target == "default":
                chosen = self.drawn
            else:
                chosen = self.drawn[int(target) : int(target) + 1]
            for edge in chosen:
                if edge:
                    edge.attributes["color"] = style["stroke"]

    def _match(self, pattern: re.Pattern[str]) -> re.Match[str] | None:
        match = pattern.match(self.text, self.at)
        if match:
            self.at = match.end()
        return match

    def _line(self) -> str:
        match = self._match(re.compile(r"[^\n]*"))
        return match[0].strip() if match else ""

    def _rest(self) -> str:
        """The rest of a statement. Quoted text can contain a semicolon."""
        match = self._match(re.compile(r'(?:"[^"\n]*"|[^;\n"]+|")*'))
        return match[0].strip() if match else ""

    def _end(self) -> None:
        if not self._match(_STATEMENT_END):
            self._match(re.compile(r"\s*"))
            word = re.compile(r"\S{0,20}").match(self.text, self.at)
            self.fail(f"Unexpected {json.dumps(word[0] if word else '')}.")


def _read_style(text: str) -> dict[str, str]:
    """``fill:#f9f,stroke:#333``. Commas inside brackets belong to the value."""
    style = {}
    for part in re.findall(r"(?:\([^)]*\)|\\,|[^,])+", text):
        name, _, value = part.partition(":")
        color = _css_color(value)
        if color and name.strip() in ("fill", "stroke"):
            style[name.strip()] = color
    return style


def _unquote(text: str) -> str:
    if len(text) > 1 and text[0] == text[-1] == '"':
        return re.sub(r"\\(.)", lambda sign: "\n" if sign[1] == "n" else sign[1], text[1:-1])
    return text[1:-1] if len(text) > 1 and text[0] == text[-1] == "'" else text


def _clean(text: str) -> str:
    """The plain words of a label: no quotes, markup, icons or codes for characters."""
    label = text.strip()
    if len(label) > 1 and label[0] == label[-1] == '"':
        label = label[1:-1]
    markdown = re.fullmatch(r"\s*`([^`]*)`\s*", label)
    if markdown:
        label = re.sub(r"(\*\*|__)(?=\S)([^*_]+)(?<=\S)\1", r"\2", markdown[1])
        label = re.sub(r"(?<![\w*])([*_])(?=\S)([^*_]+)(?<=\S)\1(?![\w*])", r"\2", label)
    label = _strip_tags(label.replace("\\n", "\n"))
    label = re.sub(r"(^|\s)fa[bsrldk]?:fa-[\w-]+[ \t]*", r"\1", label)
    label = re.sub(r"(?<!&)#(\d+);", r"&#\1;", label)
    label = re.sub(r"(?<!&)#(\w+);", r"&\1;", label)
    return html.unescape(label).strip()


# --- Graphviz ---

_DOT_SHAPES = {
    "ellipse": "ellipse", "oval": "ellipse", "egg": "ellipse",
    "circle": "circle", "point": "circle", "doublecircle": "circle", "Mcircle": "circle",
    "diamond": "diamond", "Mdiamond": "diamond",
    "triangle": "triangle",
    "pentagon": "pentagon", "house": "pentagon",
    "hexagon": "hexagon",
    "octagon": "octagon", "doubleoctagon": "octagon", "tripleoctagon": "octagon",
    "cylinder": "pill", "Mrecord": "rounded-rect",
}  # fmt: skip
_NO_OUTLINE = ("plaintext", "plain", "none", "underline")
# Drawing instructions, and what Graphviz writes for itself. The rest is the author's.
_DRAWING = re.compile(
    r"area|arrow(?:size|head|tail)|colorscheme|constraint|decorate|dir|distortion|fillcolor|"
    r"fixedsize|font(?:color|name|size)|gradientangle|headclip|height|image(?:pos|scale)?|"
    r"label(?:angle|distance|float|fontcolor|fontname|fontsize|loc)|layer|len|lhead|ltail|"
    r"margin|minlen|nojustify|ordering|orientation|penwidth|peripheries|pin|pos|regular|root|"
    r"samehead|sametail|samplepoints|showboxes|sides|skew|sortv|style|tailclip|target|width|z|"
    r"_\w*(?:draw|background)_?|bb|(?:head_|tail_|x)?lp|lheight|lwidth|rects|vertices|key"
)
_DOT_GAP = re.compile(r"(?:\s+|//[^\n]*|/\*.*?\*/|(?:(?<=\n)|\A)#[^\n]*)*", re.DOTALL)
_DOT_TOKEN = re.compile(
    r'(?P<sign>->|--|[{}\[\]=;,:+])|"(?P<quoted>(?:[^"\\]|\\.)*)"|'
    r"(?P<word>-?(?:\.\d+|\d+(?:\.\d*)?)|[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*)",
    re.DOTALL,
)


@dataclass
class _Token:
    kind: str  # "name", "end", or the sign itself
    text: str
    at: int
    quoted: bool = False
    html: bool = False


# Text and whether it is HTML.
_Values = dict[str, tuple[str, bool]]


@dataclass
class _Scope:
    node: _Values = field(default_factory=dict)
    edge: _Values = field(default_factory=dict)
    graph: _Values = field(default_factory=dict)


class _Dot(_Reader):
    def read(self) -> Diagram:
        self.values: dict[str, _Values] = {}
        self.edge_values: list[_Values] = []
        self.merged: dict[tuple[str, ...], int] = {}
        self.known: dict[str, dict[str, None]] = {}
        self.unnamed = 0
        self._next()
        self.strict = self._keyword("strict")
        if self.strict:
            self._next()
        self.directed = self._keyword("digraph")
        if not self.directed and not self._keyword("graph"):
            self.fail('A DOT file starts with "graph" or "digraph".', self.token.at)
        self._next()
        self.name = self._take().text if self.token.kind == "name" else ""
        scope = _Scope()
        opening = self.token
        if opening.kind != "{":
            self.fail(f'Expected "{{" instead of {self._shown()}.', opening.at)
        self._next()
        self._statements(scope, opening)
        self.direction = _DIRECTIONS.get(scope.graph.get("rankdir", ("", False))[0])
        label = scope.graph.get("label")
        self.title = self._words(label) if label else self.name
        self._apply(scope)
        return self.finish()

    def _statements(self, scope: _Scope, opening: _Token) -> None:
        while self.token.kind != "}":
            if self.token.kind == "end":
                self.fail("This bracket is not closed.", opening.at)
            if self.token.kind in ";,":
                self._next()
            else:
                self._statement(scope)
        self._next()

    def _statement(self, scope: _Scope) -> None:
        for kind in ("graph", "node", "edge"):
            if self._keyword(kind):
                self._next()
                if self.token.kind != "[":
                    self.fail(f'"{kind}" needs attributes in square brackets.', self.token.at)
                self._attributes(getattr(scope, kind))
                return
        start = self.token
        is_node = not self._is_subgraph()
        if is_node:
            name = self._name()
            if self.token.kind == "=":
                self._next()
                value = self._name()
                scope.graph[name.text] = (value.text, value.html)
                return
            ends = self._node_list(name, scope)
        else:
            ends = self._subgraph(scope)
        chain = []
        while self.token.kind in ("->", "--"):
            sign = self._take()
            if (sign.kind == "->") != self.directed:
                self.fail(
                    'A digraph connects nodes with "->".'
                    if self.directed
                    else 'A graph connects nodes with "--". Use "digraph" for arrows.',
                    sign.at,
                )
            following = (
                self._subgraph(scope)
                if self._is_subgraph()
                else self._node_list(self._name(), scope)
            )
            chain.append((chain[-1][1] if chain else ends, following))
        own: _Values = {}
        if self.token.kind == "[":
            self._attributes(own)
        for sources, targets in chain:
            for source in sources:
                for target in targets:
                    self._connect(source, target, own, scope)
        if not chain and is_node:
            for node in ends:
                self.values[node].update(own)
        elif not chain and own:
            self.fail("A subgraph has no attributes in square brackets.", start.at)

    def _connect(self, source: str, target: str, own: _Values, scope: _Scope) -> None:
        # Edges with the same key are one edge, like all edges of a strict graph.
        ends = (source, target) if self.directed else tuple(sorted((source, target)))
        key = ends if self.strict else (*ends, own["key"][0]) if "key" in own else None
        if key in self.merged:
            self.edge_values[self.merged[key]].update(own)
            return
        if key is not None:
            self.merged[key] = len(self.edges)
        self.edge(source, target, self.directed)
        self.edge_values.append({**scope.edge, **own})

    def _is_subgraph(self) -> bool:
        return self.token.kind == "{" or self._keyword("subgraph")

    def _subgraph(self, outer: _Scope) -> list[str]:
        name = None
        if self._keyword("subgraph"):
            self._next()
            if self.token.kind == "name":
                name = self._take().text
        opening = self.token
        if opening.kind != "{":
            # `subgraph name` stands for a subgraph from further up.
            if name not in self.known:
                self.fail("A subgraph needs statements in braces.", opening.at)
            return list(self.known[name])
        self._next()
        scope = _Scope(dict(outer.node), dict(outer.edge))
        self.open()
        self._statements(scope, opening)
        cluster = scope.graph.get("cluster", ("", False))[0]
        if (name or "").startswith("cluster") or re.fullmatch(
            r"true|yes|[1-9]\d*", cluster, re.IGNORECASE
        ):
            self.unnamed += name is None
            label = scope.graph.get("label")
            mentioned = self.close(
                name or f"cluster-{self.unnamed}",
                (self._words(label, G=name or "") or None) if label else None,
            )
        else:
            mentioned = self.close()
        if name is not None:
            mentioned = self.known.setdefault(name, {}) | mentioned
            self.known[name] = mentioned
        return list(mentioned)

    def _node_list(self, first: _Token, scope: _Scope) -> list[str]:
        """``a, b -> c`` starts at both nodes."""
        ends = [self._node_end(first, scope)]
        while self.token.kind == ",":
            self._next()
            ends.append(self._node_end(self._name(), scope))
        return ends

    def _node_end(self, name: _Token, scope: _Scope) -> str:
        if name.html:
            self.fail("A node name cannot be HTML.", name.at)
        self.node(name.text)
        self.values.setdefault(name.text, dict(scope.node))
        while self.token.kind == ":":  # A port, such as a:north
            self._next()
            self._name()
        return name.text

    def _attributes(self, into: _Values) -> None:
        while self.token.kind == "[":
            opening = self._take()
            while self.token.kind != "]":
                if self.token.kind == "end":
                    self.fail("This bracket is not closed.", opening.at)
                if self.token.kind in (",", ";"):
                    self._next()
                    continue
                name = self._name()
                into[name.text] = ("true", False)  # A name alone means true.
                if self.token.kind == "=":
                    self._next()
                    value = self._name()
                    into[name.text] = (value.text, value.html)
            self._next()

    def _apply(self, scope: _Scope) -> None:
        # Files with a bounding box come from Graphviz and count in points.
        scale = 1 if "bb" in scope.graph else 72
        for name, attributes in self.nodes.items():
            values = self.values[name]
            text = {key: value for key, (value, _) in values.items()}
            styles = [part.strip() for part in text.get("style", "").split(",")]
            shape = text.get("shape", "")
            label = values.get("label") or values.get("xlabel")
            if label:
                if shape.lower().endswith("record") and not label[1]:
                    label = (_record_text(label[0]), False)
                attributes["label"] = self._words(label, N=name)
            if shape and shape not in _NO_OUTLINE:
                found = _DOT_SHAPES.get(shape, "square")
                is_round = found == "square" and "rounded" in styles
                attributes["shape"] = "rounded-rect" if is_round else found
            if {"filled", "radial", "wedged", "striped"} & set(styles):
                color = _dot_color(text.get("fillcolor", "")) or _dot_color(text.get("color", ""))
                if color:
                    attributes["color"] = color
            place = re.fullmatch(
                r"\s*([-+\d.e]+)[\s,]+([-+\d.e]+)(?:[\s,]+[-+\d.e]+)?!?\s*", text.get("pos", "")
            )
            if place:
                try:
                    attributes["position"] = (
                        float(place[1]) * scale,
                        float(place[2]) * scale,
                    )
                except ValueError:
                    pass
            self._take_rest(attributes, values)
        visible = []
        for edge, values in zip(self.edges, self.edge_values):
            text = {key: value for key, (value, _) in values.items()}
            styles = [part.strip() for part in text.get("style", "").split(",")]
            if "invis" in styles:  # Invisible edges only move nodes.
                continue
            visible.append(edge)
            label = values.get("label") or values.get("xlabel")
            sign = "->" if self.directed else "--"
            words = label and self._words(
                label,
                E=f"{edge.source}{sign}{edge.target}",
                T=str(edge.source),
                H=str(edge.target),
            )
            if words:
                edge.attributes["label"] = words
            color = _dot_color(text.get("color", ""))
            if color:
                edge.attributes["color"] = color
            for style in styles:
                if style in ("dashed", "dotted", "bold"):
                    edge.attributes["line"] = "thick" if style == "bold" else style
            way = text.get("dir") or ("forward" if self.directed else "none")
            if way == "back":
                edge.source, edge.target = edge.target, edge.source
            head = text.get("arrowtail" if way == "back" else "arrowhead")
            edge.directed = way == "both" or (way != "none" and head != "none")
            self._take_rest(edge.attributes, values)
        self.edges = visible

    def _take_rest(self, attributes: dict[str, Any], values: _Values) -> None:
        for name, (text, is_html) in values.items():
            if name in ("label", "xlabel", "color", "shape") or not text:
                continue
            if re.fullmatch(r"(?:edge)?(?:URL|href)", name):
                if _is_safe_link(text):
                    attributes["link"] = text.strip()
            elif not _DRAWING.fullmatch(name):
                value = html.unescape(_strip_tags(text)) if is_html else text
                attributes.setdefault(name, _number(value))

    def _words(self, value: tuple[str, bool], **names: str) -> str:
        """The words of a label with its placeholders and line breaks."""
        text, is_html = value
        if is_html:
            return html.unescape(_strip_tags(text))
        names = {"G": self.name, "L": "", **names}
        text = re.sub(
            r"\\(.)", lambda sign: "\n" if sign[1] in "nlr" else names.get(sign[1], sign[1]), text
        )
        return _tidy(html.unescape(text))

    def _keyword(self, word: str) -> bool:
        token = self.token
        return token.kind == "name" and not token.quoted and token.text.lower() == word

    def _name(self) -> _Token:
        if self.token.kind != "name":
            self.fail(f"Expected a name instead of {self._shown()}.", self.token.at)
        token = self._take()
        while token.quoted and not token.html and self.token.kind == "+":
            self._next()
            if not self.token.quoted or self.token.html:
                self.fail('Only quoted text can follow "+".', self.token.at)
            token.text += self._take().text
        return token

    def _take(self) -> _Token:
        token = self.token
        self._next()
        return token

    def _shown(self) -> str:
        return "the end of the text" if self.token.kind == "end" else json.dumps(self.token.text)

    def _next(self) -> None:
        gap = _DOT_GAP.match(self.text, self.at)
        at = gap.end() if gap else self.at
        if at >= len(self.text):
            self.token = _Token("end", "", at)
            return
        if self.text[at] == "<":
            self.token = self._html(at)
            return
        match = _DOT_TOKEN.match(self.text, at)
        if not match:
            sign = self.text[at]
            self.fail(
                "This quote is not closed." if sign == '"' else f"Unexpected {json.dumps(sign)}.",
                at,
            )
        self.at = match.end()
        if match["sign"]:
            self.token = _Token(match["sign"], match["sign"], at)
        elif match["word"]:
            self.token = _Token("name", match["word"], at)
        else:
            # Only \" and a backslash at the end of a line have a meaning here.
            text = re.sub(
                r'\\(["\n])|\\\\',
                lambda sign: sign[0] if sign[1] is None else sign[1].strip(),
                match["quoted"],
            )
            self.token = _Token("name", text, at, quoted=True)

    def _html(self, at: int) -> _Token:
        depth = 0
        for sign in re.compile(r"<!--.*?-->|[<>]", re.DOTALL).finditer(self.text, at):
            depth += {"<": 1, ">": -1}.get(sign[0], 0)
            if depth == 0:
                self.at = sign.end()
                return _Token("name", self.text[at + 1 : sign.start()], at, True, True)
        self.fail("This HTML text is not closed.", at)


def _record_text(text: str) -> str:
    r"""``{<in> Orders | open \| late}`` holds one line for each field."""

    def read(part: re.Match[str]) -> str:
        found = part[0]
        if re.fullmatch(r"\\[{}|<> ]", found):
            return found[1]
        # The name of a port is not part of the text.
        return "" if found[0] == "<" else "\\n" if found in "{}|" else found

    return re.sub(r"\\.|<[^<>]*>|[{}|]", read, text)


def _number(text: str) -> Any:
    """Own values such as weight=3 can then set sizes and colors."""
    if re.fullmatch(r"-?(?:0|[1-9]\d{0,14})", text):
        return int(text)
    return float(text) if re.fullmatch(r"-?(?:0|[1-9]\d{0,14})?\.\d+", text) else text


def _dot_color(text: str) -> str | None:
    """A name, ``#rrggbb``, or hue, saturation and value. The first one of a list."""
    name = text.split(":")[0].split(";")[0].strip().lower()
    if name in _X11:
        return _style.CssColor(_X11[name])
    shade = re.fullmatch(r"gr[ae]y(\d{1,3})", name)
    if shade and int(shade[1]) <= 100:
        return _style.CssColor("#" + f"{round(int(shade[1]) * 2.55 + 1e-9):02x}" * 3)
    hsv = re.fullmatch(r"(\d*\.?\d+)[\s,]+(\d*\.?\d+)[\s,]+(\d*\.?\d+)", name)
    if hsv:
        parts = colorsys.hsv_to_rgb(*(min(1.0, float(part)) for part in hsv.groups()))
        return _style.CssColor("#" + "".join(f"{round(part * 255):02x}" for part in parts))
    # `steelblue3` is a darker steelblue in X11.
    is_step = re.fullmatch(r"[a-z]+[1-4]", name)
    return _css_color(name) or (_dot_color(name[:-1]) if is_step else None)


# --- Both ---


def _css_color(text: str) -> str | None:
    color = text.strip().lower()
    return _style.CssColor(color) if color in _CSS_NAMES or _style.is_color(color) else None


def _strip_tags(text: str) -> str:
    # Only up to the last end of a comment, or many open ones take very long.
    end = text.rfind("-->") + 3 if "-->" in text else 0
    text = re.sub(r"<!--.*?-->", "", text[:end], flags=re.DOTALL) + text[end:]
    text = re.sub(r"<br\b[^<>]*>|</(?:tr|p|div|li)\s*>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"</t[dh]\s*>", " ", text, flags=re.IGNORECASE)
    return _tidy(re.sub(r"</?[a-z][^<>]*>", "", text, flags=re.IGNORECASE))


def _tidy(text: str) -> str:
    lines = (re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n"))
    return "\n".join(line for line in lines if line)


def _is_safe_link(address: str) -> bool:
    """Diagrams can come from anyone."""
    link = address.strip()
    if not link or re.search(r"[\x00-\x1f]", link):
        return False
    scheme = re.match(r"([a-z][a-z\d+.-]*):", link, re.IGNORECASE)
    return scheme is None or scheme[1].lower() in ("http", "https", "mailto")


def read_mermaid(source: str | Path) -> Diagram:
    return _Mermaid(read_text(source)).read()


def read_dot(source: str | Path) -> Diagram:
    return _Dot(read_text(source)).read()


def from_mermaid(source: str | Path, **options: Any) -> Graph:
    """Show a Mermaid flowchart. ``source`` is its text, or a ``Path`` to a file.

    Nodes, links, subgraphs, shapes and colors come from the text. Every option of
    ``Graph`` works and wins over the text. Settings, icons and pictures are left out,
    and so are other diagrams such as sequence diagrams.
    """
    return _show(read_mermaid(source), options)


def from_dot(source: str | Path, **options: Any) -> Graph:
    """Show a Graphviz graph. ``source`` is its text in DOT, or a ``Path`` to a file.

    Nodes, edges, clusters, labels, shapes, colors and positions come from the text.
    Your own attributes, such as ``team=Web``, work in every option of ``Graph``.
    """
    return _show(read_dot(source), options)


def _show(diagram: Diagram, options: dict[str, Any]) -> Graph:
    nodes, edges = diagram.graph.nodes, diagram.graph.edges
    positions = {node.id: node.attributes.pop("position", None) for node in nodes}
    found: dict[str, Any] = {
        "layout": "layers",
        "node_style": "box",
        "title": diagram.title.replace("\n", " "),
        "group": diagram.levels or None,
        "node_tooltip": diagram.own[0] or "tooltip",
        "edge_tooltip": diagram.own[1] or False,
    }
    if "layout" not in options:
        found["direction"] = diagram.direction or "down"
        if nodes and None not in positions.values():
            found["positions"] = positions
    for option, name, items in (
        ("node_shape", "shape", nodes),
        ("node_color", "color", nodes),
        ("node_tooltip", "tooltip", nodes),
        ("edge_label", "label", edges),
        ("edge_color", "color", edges),
        ("edge_line", "line", edges),
    ):
        if any(name in item.attributes for item in items):
            if option != "node_tooltip" or not diagram.own[0]:
                found[option] = name
        elif found.get(option) == name:
            found[option] = False
    return Graph(diagram.graph, **{**found, **options})
