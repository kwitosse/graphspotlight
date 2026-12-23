"""Exact allowlist for the compact home and the reviewed comparison guides."""
from hashlib import sha256
from html.parser import HTMLParser
import re
import launch_preview
from urllib.parse import urljoin, urlsplit

PROFILE = "compact-v1"
SOURCE = "https://github.com/kwitosse/graphspotlight/blob/d1b1fd6a2535fd36028da2fc9f7c80427b2ef13c/"
CARDS = (
    ("vanilla/what-if/", "apps/storybook/src/recipes/network-outage-model.ts",
     "concepts/graph-investigations.html#what-if-reachability"),
    ("react/explorer/", "examples/react/explorer/src/main.tsx", "guides/dependency-explorer.html"),
    ("geo-maplibre/vanilla/", "examples/geo-maplibre/shared/app.ts", "guides/geographic-infrastructure.html"),
)
SOURCES = {SOURCE + path for _, path, _ in CARDS}
REPOSITORY = "https://github.com/kwitosse/graphspotlight"
STARTERS = REPOSITORY + "/tree/main/examples/starters"
ONLINE_STARTERS = {
    framework: f"https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/{framework}"
    for framework in ("react", "vanilla")
}
IDEAS = "https://github.com/kwitosse/graphspotlight/discussions/categories/ideas"
SHOWCASES = {"index.html"}
EXAMPLES = "gallery/index.html"
STATUS = "docs/project-status.html"
GUIDE = "docs/concepts/how-it-works.html"
GETTING_STARTED = "docs/getting-started/index.html"
INSTALL = "docs/getting-started/isolated-consumers.html"
INSTALL_ANCHOR = "/" + INSTALL + "#run-the-starter-in-a-new-project"
INSTALL_CHUNK = re.compile(r"docs/assets/getting-started_isolated-consumers\.md\.[A-Za-z0-9_-]{8}\.js")
ALPHA_VERSION = b"0.1.0-alpha.1"
ALPHA_STATUS = b"GraphSpotlight is in public alpha. All 23 SDK packages are available on npm at"
ALPHA_GETTING_STARTED = (b"All 23 SDK packages are available on npm as <code>" + ALPHA_VERSION
                         + b"</code>.")
LEGACY_STATUS = (b"not yet published on npm", b"The complete SDK is not yet available on npm.")
LEGACY_GETTING_STARTED = (b"not yet published on npm", b"The complete SDK is not yet available")
ALPHA_STATUS_DIGEST = "f75f34f92508316c9bcbe0e24b45cfc5132ad482f43b6a3dc5ced8d2d3ab801d"
HOME_INSTALL = b"npm install @graphspotlight/react @graphspotlight/layouts"
SIGMA_CHANGELOG = "https://github.com/jacomyal/sigma.js/blob/main/CHANGELOG.md"
CITATIONS = {
    "index": set(),
    "ogma": {
        "https://doc.linkurious.com/ogma/latest/",
        "https://doc.linkurious.com/ogma/latest/changelog.html",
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
        "https://www.yworks.com/products/yfiles-for-html/sla",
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
    *SHOWCASES, EXAMPLES, *COMPARE, GUIDE, STATUS, "docs/index.html", GETTING_STARTED,
    *(route + "index.html" for route, _, _ in CARDS),
    *("docs/" + guide.split("#")[0] for _, _, guide in CARDS),
}
ALPHA_LINK_PAGES = {"index.html", "docs/index.html", GETTING_STARTED, STATUS, *COMPARE}
INSTALL_REPOSITORY_LINKS = {STARTERS, *ONLINE_STARTERS.values()}
EXTERNAL = {
    **COMPARE,
    INSTALL: {
        "https://nextjs.org/docs/app/api-reference/directives/use-client",
        "https://nextjs.org/docs/app/getting-started/server-and-client-components",
        *INSTALL_REPOSITORY_LINKS,
    },
    GETTING_STARTED: set(ONLINE_STARTERS.values()),
    **{name: SOURCES | {IDEAS, REPOSITORY, *ONLINE_STARTERS.values()} for name in SHOWCASES},
    EXAMPLES: {IDEAS, REPOSITORY},
    "docs/guides/geographic-infrastructure.html": {"https://openfreemap.org/"},
}


def check_shared_notices(modules, notices):
    """Protect the React dependencies of the shared vanilla analysis bundle."""
    if (sha256(modules).hexdigest() != "81a7af397bffaf458d9764cd5313957f452331c6a472e0fb473479c11ce0f724" or
            sha256(notices).hexdigest() != "18cdcbc8017b2aca3cde043528035b6ebd0c9aa9014f8b50773e6b87777491e0"):
        raise ValueError("Missing or modified shared React, React DOM and Scheduler notices")


def public_status(source):
    """Project the reviewed introduction before VitePress builds pages and search."""
    alpha_intro, separator, _ = source.partition(b"\n\n## Verified preview capabilities")
    if separator and sha256(alpha_intro + b"\n").hexdigest() == ALPHA_STATUS_DIGEST:
        return alpha_intro + b"\n"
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


def has_npm_alpha(onboarding):
    return ALPHA_GETTING_STARTED in b" ".join(onboarding.split())


def check_registry_status(onboarding):
    if has_npm_alpha(onboarding):
        if any(claim in onboarding for claim in LEGACY_GETTING_STARTED):
            raise ValueError("Mixed SDK registry claims")
        return True
    if not (b"The GraphSpotlight repository is public." in onboarding
            and any(claim in onboarding for claim in LEGACY_GETTING_STARTED)):
        raise ValueError("Check source and registry availability before release")
    return False


def install_block(framework, version):
    packages = {
        "vanilla": (b"core", b"engine", b"interactions", b"layouts", b"renderer"),
        "react": (b"react", b"layouts"),
    }[framework]
    command = b"npm install --save-exact " + b" ".join(
        b"@graphspotlight/" + package + version for package in packages
    )
    return b"<pre><code>" + command + b"</code></pre>"


def mask_links(name, data, links):
    """Blank reviewed links that name the repository, each used exactly once."""
    for link in sorted(links):
        literal = f'href="{link}"'.encode()
        if data.count(literal) != 1:
            raise ValueError(f"Unexpected repository link in {name}")
        data = data.replace(literal, b'href=""')
    return data


def checked_install_text(name, data):
    """Mask two exact commands and the starter links on the reviewed guide and hydration asset."""
    for framework in ("vanilla", "react"):
        blocks = [install_block(framework, version) for version in (b"", b"@" + ALPHA_VERSION)]
        if sum(data.count(block) for block in blocks) != 1:
            raise ValueError(f"Unexpected {framework} npm command in {name}")
        for block in blocks:
            data = data.replace(block, b"<pre><code></code></pre>")
    return mask_links(name, data, INSTALL_REPOSITORY_LINKS)


def checked_html(name, data, alpha=False):
    """Check the complete outbound link set before exempting literal source attributes."""
    parser = Links()
    parser.feed(data.decode())
    parser.close()
    expected = EXTERNAL.get(name, set())
    if name == "index.html" and launch_preview.FRAGMENT in data:
        if any(parser.hrefs.count(link) != 1 for link in launch_preview.CREDITS):
            raise ValueError("Missing or duplicate preview credit")
        expected = expected | launch_preview.CREDITS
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
        if "/" + STATUS not in local or b"MIT license" not in data:
            raise ValueError(f"Missing public status link in {name}")
        for route, _, guide in CARDS:
            if "/" + route + "index.html" not in local or "/docs/" + guide not in local:
                raise ValueError(f"Missing demo or guide in {name}")
        if data.count(HOME_INSTALL) != 1:
            raise ValueError(f"Unexpected npm command in {name}")
        data = data.replace(HOME_INSTALL, b"")
    if name in {*SHOWCASES, EXAMPLES, GETTING_STARTED}:
        links = {link for link in expected if "/kwitosse/" in link}
        if any(parser.hrefs.count(link) != 1 for link in links):
            raise ValueError(f"Duplicate repository link in {name}")
        data = mask_links(name, data, links)
    if name == STATUS:
        status = b" ".join(data.split())
        legacy = any(claim in status for claim in LEGACY_STATUS)
        alpha_claim = ALPHA_STATUS + b" <code>" + ALPHA_VERSION + b"</code>."
        if b"Evidence boundaries" in data or (alpha and (legacy or alpha_claim not in status)) or (
            not alpha and not legacy
        ):
            raise ValueError("Unexpected status page")
    if alpha and name in ALPHA_LINK_PAGES and INSTALL_ANCHOR not in local:
        raise ValueError(f"Missing npm starter link in {name}")
    if alpha and name in COMPARE and any(claim in b" ".join(data.split()) for claim in LEGACY_STATUS):
        raise ValueError(f"Obsolete npm status in {name}")
    if alpha and name == INSTALL:
        required = {
            "/" + INSTALL + "#vanilla", "/" + INSTALL + "#react",
            "/docs/getting-started/vanilla.html", "/docs/getting-started/react.html",
        }
        if not required <= local or any(urlsplit(href).path.endswith((".tar", ".tar.gz", ".zip"))
                                        for href in local):
            raise ValueError("Unexpected links in the public npm starter guide")
    if name in {"index.html", "docs/index.html"}:
        if not {"/" + GUIDE, "/docs/compare/ogma.html", "/docs/compare/yfiles.html"} <= local:
            raise ValueError(f"Missing How it works or comparison links in {name}")
    return data
