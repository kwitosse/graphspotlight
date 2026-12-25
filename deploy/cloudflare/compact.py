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
IDEAS = REPOSITORY + "/discussions/categories/ideas"
STARTERS = {f"https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/{name}"
            for name in ("react", "vanilla")}
CONTRIBUTING = "docs/contributing.html"
ROADMAP = "docs/roadmap.html"
MIGRATIONS = "docs/migrations/index.html"
FEED = "blog/feed.xml"
AGENT_GUIDE = "llms-full.txt"
SHOWCASES = {"index.html"}
EXAMPLES = "gallery/index.html"
STATUS = "docs/project-status.html"
GUIDE = "docs/concepts/how-it-works.html"
GETTING_STARTED = "docs/getting-started/index.html"
INSTALL = "docs/getting-started/isolated-consumers.html"
INSTALL_ANCHOR = "/" + INSTALL + "#run-the-starter-in-a-new-project"
INSTALL_CHUNK = re.compile(r"docs/assets/getting-started_isolated-consumers\.md\.[A-Za-z0-9_-]{8}\.js")
ALPHA_VERSION = b"0.1.0-alpha.4"
ALPHA_STATUS = b"GraphSpotlight is in public alpha. All 23 SDK packages are available on npm at"
ALPHA_GETTING_STARTED = (b"All 23 SDK packages are available on npm as <code>" + ALPHA_VERSION
                         + b"</code>.")
LEGACY_STATUS = (b"not yet published on npm", b"The complete SDK is not yet available on npm.")
LEGACY_GETTING_STARTED = (b"not yet published on npm", b"The complete SDK is not yet available")
ALPHA_STATUS_DIGEST = "d17b6d5b8dc357e678f97976ae78fa0a0569881e756a61142abc49d18246e50e"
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
# Every published post, with the outbound links reviewed for it.
YFILES = "https://www.yfiles.com/"
YWORKS_DOCS = "https://docs.yfiles.com/yfiles-html/dguide/"
OGMA = "https://doc.linkurious.com/ogma/latest/"
POSTS = {
    "adding-nodes-without-moving-the-graph": set(),
    "choosing-a-graph-layout": set(),
    "exploring-a-knowledge-graph-in-react": {
        "https://neo4j.com/docs/cypher-manual/current/functions/scalar/",
    },
    "graphspotlight-yfiles-and-ogma": {
        *(YFILES + path for path in (
            "the-yfiles-sdk/web/yfiles-for-html", "the-yfiles-sdk/web/yfiles-for-html/vsdx-export",
            "the-yfiles-sdk/features/interaction", "the-yfiles-sdk/features/automatic-layouts",
            "the-yfiles-sdk/technologies/frameworks", "the-yfiles-sdk/support", "pricing", "pricing.html",
            "demos/application-features/folding/", "demos/application-features/accessibility/")),
        *(YWORKS_DOCS + path for path in ("layout-features/", "io/", "io-loading_saving/", "analysis/")),
        "https://docs.yworks.com/yfiles-html/api/EdgeRouter/",
        "https://live.yworks.com/demos/complete/map/",
        "https://www.yworks.com/products/yfiles-for-html/sla",
        *(OGMA + path for path in (
            "", "compare/sigmajs.html", "tutorials/transformations/", "tutorials/renderer-state/",
            "changelog.html", "api/ogma/algorithms.html", "api/ogma/layouts.html",
            "api/types/edgesroutingstyle.html", "examples/undo-redo.html", "examples/connect-nodes.html",
            "examples/accessibility.html")),
        "https://resources.linkurious.com/ogma-free-trial", "https://linkurious.com/pricing/",
        "https://linkurious.com/blog/open-source-graph-library-vs-commercial-graph-library/",
        "https://linkurious.com/blog/ogma-1-6-radial-layout-dijkstra-algorithm/",
    },
    "making-10000-nodes-easier-to-pan": set(),
    "making-a-canvas-graph-work-with-the-keyboard": {REPOSITORY + "/issues/new/choose"},
    "moving-a-read-only-graph-from-react-flow": set(),
    "service-map-from-opentelemetry-traces": {
        "https://opentelemetry.io/docs/specs/otel/protocol/file-exporter/",
        "https://opentelemetry.io/docs/specs/semconv/http/http-spans/",
    },
    "turn-your-data-into-a-graph": set(),
    "lines-through-folders": {REPOSITORY + "/blob/main/examples/react/repo-map/src/pack.ts"},
    "replay-a-growing-graph": {REPOSITORY + "/tree/main/examples/react/agent-replay"},
    "postgres-schema-graph": {
        "https://github.com/electric-sql/pglite",
        "https://github.com/lorint/AdventureWorks-for-Postgres",
        "https://www.postgresql.org/docs/current/infoschema-referential-constraints.html",
    },
    "dbt-lineage-graph": {
        "https://docs.getdbt.com/reference/artifacts/manifest-json",
        "https://github.com/dbt-labs/jaffle_shop_duckdb",
    },
    "typescript-import-graph": {
        "https://github.com/honojs/hono",
        "https://github.com/pahen/madge",
        "https://github.com/sverweij/dependency-cruiser",
    },
    "files-that-change-together": {"https://github.com/fastify/fastify"},
    "readme-diagram-that-updates-itself": {
        "https://docs.github.com/en/actions/concepts/security/github_token",
        "https://github.com/changesets/changesets",
    },
    "testing-a-canvas-graph-with-playwright": set(),
    "live-status-graph": set(),
}
BLOG = {"blog/index.html": set(), **{f"blog/{slug}/index.html": urls for slug, urls in POSTS.items()}}
COMPARE = {f"docs/compare/{slug}.html": urls for slug, urls in CITATIONS.items()}
REQUIRED = {
    *SHOWCASES, EXAMPLES, *COMPARE, *BLOG, CONTRIBUTING, ROADMAP, MIGRATIONS, GUIDE, STATUS, "docs/index.html",
    GETTING_STARTED,
    *(route + "index.html" for route, _, _ in CARDS),
    *("docs/" + guide.split("#")[0] for _, _, guide in CARDS),
}
ALPHA_LINK_PAGES = {"index.html", "docs/index.html", GETTING_STARTED, STATUS, *COMPARE}
EXTERNAL = {
    **COMPARE,
    **{name: urls | {IDEAS, REPOSITORY} for name, urls in BLOG.items()},
    CONTRIBUTING: {
        "http://127.0.0.1:6006/", "http://127.0.0.1:6006/storybook/",  # the reader's own Storybook
        IDEAS, *(REPOSITORY + path for path in (
            "/discussions/categories/q-a",
            "/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22",
            "/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22",
            "/blob/main/CONTRIBUTING.md", "/issues/new/choose", "/security/policy")),
    },
    ROADMAP: {IDEAS, REPOSITORY + "/issues/384"},
    MIGRATIONS: {REPOSITORY + "/tree/main/examples/migrations"},
    GETTING_STARTED: STARTERS,
    INSTALL: STARTERS | {
        REPOSITORY + "/tree/main/examples/starters",
        "https://nextjs.org/docs/app/api-reference/directives/use-client",
        "https://nextjs.org/docs/app/getting-started/server-and-client-components",
    },
    **{name: SOURCES | STARTERS | {IDEAS, REPOSITORY} for name in SHOWCASES},
    EXAMPLES: {IDEAS, REPOSITORY},
    "docs/guides/geographic-infrastructure.html": {"https://openfreemap.org/"},
}
# Pages outside REQUIRED that may name the public repository, only in these links.
REPOSITORY_LINKS = {
    **{name: {url for url in urls if "/kwitosse/" in url and url not in SOURCES} for name, urls in EXTERNAL.items()},
    "docs/getting-started/react.html": STARTERS,
    "docs/getting-started/vanilla.html": STARTERS,
    "docs/guides/layouts.html": {REPOSITORY + "/tree/main/examples/performance"},
    "docs/guides/layout-guidance.html": {REPOSITORY + "/tree/main/examples/performance"},
    AGENT_GUIDE: STARTERS,
}
VITEPRESS_CHUNK = re.compile(r"docs/assets/([\w-]+)\.md\.[\w-]{8}(?:\.lean)?\.js")
CHUNK_PAGES = {name.removeprefix("docs/").removesuffix(".html").replace("/", "_"): name
               for name in REPOSITORY_LINKS if name.startswith("docs/")}
API_MODULE = re.compile(r"docs/api/reference/modules/_graphspotlight_[\w-]+\.html")
PUBLISHED = (
    "adapter-csv", "adapter-gexf", "adapter-graphml", "adapter-graphology", "adapter-maplibre", "adapter-neo4j",
    "analytics", "angular", "core", "editing", "engine", "export-browser", "interactions", "layer-density", "layer-minimap",
    "layout-elk", "layout-webgl", "layouts", "react", "renderer", "renderer-webgl", "spatial", "svelte", "vue",
)
SDK_PACKAGE = rb"@graphspotlight/(?:" + "|".join(sorted(PUBLISHED, reverse=True)).encode() + rb")"
# A complete command that names nothing but published packages. A line may only
# wrap after a backslash, and the next line must not look like another package.
SDK_COMMAND = re.compile(
    rb"npm install(?: --save-exact)?(?:(?:[ \t\\]|(?<=\\)\r?\n|\\n|<br/>)+" + SDK_PACKAGE + rb")+"
    rb"(?=\s*</code>|`|\n(?:```|npm |\s*\n))")


def mask_reviewed(name, data, alpha=True):
    """Hide reviewed repository links and install commands from the marker scan, nothing else."""
    chunk = VITEPRESS_CHUNK.fullmatch(name)
    page = CHUNK_PAGES.get(chunk[1], name) if chunk else name
    links = {REPOSITORY} if API_MODULE.fullmatch(name) else REPOSITORY_LINKS.get(page, set())
    for link in links:
        data = re.sub(rb"(?<=[\"(])" + re.escape(link.encode()) + rb"(?=[\")])", b"", data)
    return SDK_COMMAND.sub(b"", data) if alpha else data


def check_shared_notices(modules, notices):
    """Protect the React and d3-force notices of the shared vanilla analysis bundle."""
    if (sha256(modules).hexdigest() != "aee02da76aafd82b5d43258520ac375503586db1e791c61245b2b0f62143fd07" or
            sha256(notices).hexdigest() != "26e4e3e34682ef7786ce79ff5136e3d1338ebde5f3a8dd28314b08be94319ac9"):
        raise ValueError("Missing or modified shared React, Scheduler and d3-force notices")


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


def checked_install_text(name, data):
    """Mask two exact commands for marker scans on the reviewed guide and hydration asset."""
    for framework in ("vanilla", "react"):
        blocks = [install_block(framework, version) for version in (b"", b"@" + ALPHA_VERSION)]
        if sum(data.count(block) for block in blocks) != 1:
            raise ValueError(f"Unexpected {framework} npm command in {name}")
        for block in blocks:
            data = data.replace(block, b"<pre><code></code></pre>")
    return data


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
        for route, path, guide in CARDS:
            url = SOURCE + path
            literal = f'href="{url}"'.encode()
            if parser.hrefs.count(url) != 1 or data.count(literal) != 1:
                raise ValueError(f"Unexpected source link in {name}")
            if "/" + route + "index.html" not in local or "/docs/" + guide not in local:
                raise ValueError(f"Missing demo or guide in {name}")
            data = data.replace(literal, b'href=""')
        if data.count(HOME_INSTALL) != 1:
            raise ValueError(f"Unexpected npm command in {name}")
    if IDEAS in expected and parser.hrefs.count(IDEAS) != 1:
        raise ValueError(f"Unexpected feature ideas link in {name}")
    if name == STATUS:
        status = b" ".join(data.split())
        legacy = any(claim in status for claim in LEGACY_STATUS)
        alpha_claim = ALPHA_STATUS + b" <code>" + ALPHA_VERSION + b"</code>."
        if b"Evidence boundaries" in data or (alpha and (legacy or alpha_claim not in status)) or (
            not alpha and not legacy
        ):
            raise ValueError("Unexpected status page")
    # Getting started links to the whole installation guide, the other pages to its first section.
    install_link = "/" + INSTALL if name == GETTING_STARTED else INSTALL_ANCHOR
    if alpha and name in ALPHA_LINK_PAGES and install_link not in local:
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
