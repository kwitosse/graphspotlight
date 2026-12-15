"""Exact allowlist for the compact home and the reviewed comparison guides."""
from hashlib import sha256
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

PROFILE = "compact-v1"
SOURCE = "https://github.com/kwitosse/graphspotlight/blob/d862c72843e3853afe7d0a40de5d44f6ef15e86a/"
CARDS = (
    ("vanilla/what-if/", "apps/storybook/src/recipes/network-outage-model.ts",
     "concepts/graph-investigations.html#what-if-reachability"),
    ("react/explorer/", "examples/react/explorer/src/main.tsx", "guides/dependency-explorer.html"),
    ("geo-maplibre/vanilla/", "examples/geo-maplibre/shared/app.ts", "guides/geographic-infrastructure.html"),
)
SOURCES = {SOURCE + path for _, path, _ in CARDS}
SHOWCASES = {"index.html", "gallery/index.html"}
STATUS = "docs/project-status.html"
GUIDE = "docs/concepts/how-it-works.html"
SIGMA_CHANGELOG = "https://github.com/jacomyal/sigma.js/blob/main/CHANGELOG.md"
CITATIONS = {
    "index": set(),
    "ogma": {
        "https://doc.linkurious.com/ogma/latest/",
        "https://doc.linkurious.com/ogma/latest/tutorials/transformations/",
        "https://doc.linkurious.com/ogma/latest/tutorials/grouping/",
        "https://doc.linkurious.com/ogma/latest/tutorials/renderer-state/",
        "https://doc.linkurious.com/ogma/latest/tutorials/getting-started/install.html#trial-and-licensed-builds",
    },
    "yfiles": {
        "https://www.yfiles.com/the-yfiles-sdk/web/yfiles-for-html",
        "https://www.yfiles.com/demos/layout/interactiveedgerouting/",
        "https://www.yfiles.com/demos/showcase/bpmn/",
        "https://www.yfiles.com/pricing",
        "https://docs.yworks.com/yfiles-html/dguide/license_registering/",
    },
    "cytoscape": {
        "https://js.cytoscape.org/" + fragment for fragment in
        ("", "#introduction/factsheet", "#notation/graph-model", "#init-opts/headless",
         "#collection/algorithms", "#extensions")
    },
    "sigma": {
        "https://www.sigmajs.org/concepts/rendering/",
        "https://www.sigmajs.org/how-to/interactivity/interactions-events/",
        "https://www.sigmajs.org/how-to/edges/extremities/",
        "https://graphology.github.io/mutation.html",
        "https://www.sigmajs.org/how-to/technical/migration-v3-v4/",
        SIGMA_CHANGELOG,
    },
    "react-flow": {
        "https://reactflow.dev/learn/concepts/terms-and-definitions",
        "https://reactflow.dev/learn/layouting/layouting",
        "https://reactflow.dev/learn/advanced-use/accessibility",
        "https://reactflow.dev/pro",
        "https://reactflow.dev/learn",
        "https://reactflow.dev/examples/layout/dagre",
        "https://reactflow.dev/whats-new/2026-11-16",
    },
}
COMPARE = {f"docs/compare/{slug}.html": urls for slug, urls in CITATIONS.items()}
REQUIRED = {
    *SHOWCASES, *COMPARE, GUIDE, STATUS, "docs/index.html", "docs/getting-started/index.html",
    *(route + "index.html" for route, _, _ in CARDS),
    *("docs/" + guide.split("#")[0] for _, _, guide in CARDS),
}
EXTERNAL = {
    **COMPARE,
    **{name: SOURCES for name in SHOWCASES},
    "docs/guides/geographic-infrastructure.html": {"https://openfreemap.org/"},
}


def check_shared_notices(modules, notices):
    """Protect the React dependencies of the shared vanilla analysis bundle."""
    if (sha256(modules).hexdigest() != "81a7af397bffaf458d9764cd5313957f452331c6a472e0fb473479c11ce0f724" or
            sha256(notices).hexdigest() != "18cdcbc8017b2aca3cde043528035b6ebd0c9aa9014f8b50773e6b87777491e0"):
        raise ValueError("Missing or modified shared React, React DOM and Scheduler notices")


def public_status(source):
    """Project the reviewed introduction before VitePress builds pages and search."""
    lines = source.splitlines()
    intro = b"\n".join(lines[:6] + [b""] + lines[10:15]) + b"\n"
    if sha256(intro).hexdigest() not in {
        "081efcd1bdcf429c798e08b0c53efd054bddf1ad8503b732acdfb96bbba044d6",
        "7c11c0a0f0e0ebe7ffe752b30be0233c8f81e591d1b89d4bb9b66d748c57e5b1",
    }:
        raise ValueError("Project status needs review")
    return intro


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.hrefs.extend(value for key, value in attrs if key == "href" and value)


def checked_html(name, data):
    """Check the complete outbound link set before exempting literal source attributes."""
    parser = Links()
    parser.feed(data.decode())
    parser.close()
    expected = EXTERNAL.get(name, set())
    external = set()
    local = set()
    for href in parser.hrefs:
        link = urlsplit(href)
        if "\\" in href or href.startswith("//") or href != href.strip():
            raise ValueError(f"Ambiguous link in {name}")
        if link.scheme or link.netloc:
            external.add(href)
        else:
            local.add(urljoin("/" + name, href))
    if external != expected:
        raise ValueError(f"Unreviewed or missing external link in {name}")
    if name in SHOWCASES:
        if "/" + STATUS not in local or b"Public source" not in data:
            raise ValueError(f"Missing public status link in {name}")
        for route, path, guide in CARDS:
            url = SOURCE + path
            literal = f'href="{url}"'.encode()
            if parser.hrefs.count(url) != 1 or data.count(literal) != 1:
                raise ValueError(f"Unexpected source link in {name}")
            if "/" + route + "index.html" not in local or "/docs/" + guide not in local:
                raise ValueError(f"Missing demo or guide in {name}")
            data = data.replace(literal, b'href=""')
    if name == STATUS and (
        b"Evidence boundaries" in data or not any(claim in data for claim in (
            b"not yet published on npm", b"The complete SDK is not yet available on npm."
        ))
    ):
        raise ValueError("Unexpected status page")
    if name in {"index.html", "docs/index.html"}:
        if not {"/" + GUIDE, "/docs/compare/ogma.html", "/docs/compare/yfiles.html"} <= local:
            raise ValueError(f"Missing How it works or comparison links in {name}")
    return data
