"""A page of its own for a view."""

from __future__ import annotations

import html
import json
from collections.abc import Mapping
from typing import Any

_PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<style>
:root {{ color-scheme: light dark; }}
html, body {{ height: 100%; margin: 0; }}
body {{ box-sizing: border-box; padding: 12px; }}
#graph {{ height: 100%; }}
#graph > .graphspotlight {{ height: 100% !important; min-height: 320px; }}
{style}
</style>
</head>
<body>
<div id="graph"></div>
<script type="application/json" id="state">{state}</script>
<script type="application/json" id="code">{script}</script>
<script type="module">
const state = JSON.parse(document.getElementById('state').textContent)
const listeners = new Map()
const model = {{
  get: (name) => state[name],
  set: (name, value) => {{ state[name] = value }},
  save_changes() {{}},
  on(event, handler) {{ listeners.set(handler, event) }},
  off(event, handler) {{ listeners.delete(handler) }}
}}
// Browsers load a large script much faster from a blob than from a data URL.
const code = JSON.parse(document.getElementById('code').textContent)
const url = URL.createObjectURL(new Blob([code], {{ type: 'text/javascript' }}))
const {{ default: widget }} = await import(url)
URL.revokeObjectURL(url)
widget.render({{ model, el: document.getElementById('graph') }})
</script>
</body>
</html>
"""


def page(*, title: str, script: str, style: str, state: Mapping[str, Any]) -> str:
    return _PAGE.format(
        title=html.escape(title),
        style=style,
        state=_embed(state),
        script=_embed(script),
    )


def _embed(value: Any) -> str:
    # "<" could end the script element early.
    return json.dumps(value, ensure_ascii=False, allow_nan=False).replace("<", "\\u003c")
