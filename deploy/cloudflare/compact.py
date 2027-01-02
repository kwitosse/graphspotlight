"""Exact allowlist for the compact home and the reviewed comparison guides."""
from hashlib import sha256
from html.parser import HTMLParser
import re
import launch_preview
from urllib.parse import urljoin, urlsplit

PROFILE = "compact-v1"
# The apps on the Gallery page, in order, with the guide of each. Home shows the first five.
APPS = (
    ("react-service-map", "react/service-map/", "guides/service-map.html"),
    ("react-npm-explorer", "react/npm-explorer/", "guides/npm-explorer.html"),
    ("react-repo-map", "react/repo-map/", "guides/repo-map.html"),
    ("react-agent-replay", "react/agent-replay/", "guides/agent-replay.html"),
    ("playground", "playground/", "guides/playground.html"),
    ("react-fraud-investigation", "react/fraud-investigation/", "guides/fraud-investigation.html"),
    ("react-knowledge-graph", "react/knowledge-graph/", "concepts/data-reconciliation.html"),
    ("vanilla-spatial", "vanilla/spatial/", "concepts/spatial-graphs.html"),
    ("vanilla-what-if", "vanilla/what-if/", "concepts/graph-investigations.html"),
    ("react-explorer", "react/explorer/", "guides/dependency-explorer.html"),
    ("vanilla-waterpipe", "vanilla/waterpipe/", "concepts/custom-canvas-visuals.html"),
)
HOME_APPS = 5
APP_CARD = re.compile(rb'<article class="[^"]*" data-showcase="([^"]*)">.*?<h3><a href="([^"]*)">', re.S)
REPOSITORY = "https://github.com/kwitosse/graphspotlight"
IDEAS = REPOSITORY + "/discussions/categories/ideas"
STARTERS = {f"https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/{name}"
            for name in ("react", "vanilla", "vue", "svelte", "angular")}
# Home only links the first two of them.
HOME_STARTERS = {url for url in STARTERS if url.endswith(("/react", "/vanilla"))}
CONTRIBUTING = "docs/contributing.html"
ROADMAP = "docs/roadmap.html"
MIGRATIONS = "docs/migrations/index.html"
BENCHMARKS = "docs/compare/benchmarks.html"
FEED = "blog/feed.xml"
AGENT_GUIDE = "llms-full.txt"
AGENT_START = "docs/getting-started/agent-start.html"
HOME = "index.html"
EXAMPLES = "gallery/index.html"
STATUS = "docs/project-status.html"
GUIDE = "docs/concepts/how-it-works.html"
GETTING_STARTED = "docs/getting-started/index.html"
INSTALL = "docs/getting-started/isolated-consumers.html"
INSTALL_ANCHOR = "/" + INSTALL + "#run-the-starter-in-a-new-project"
INSTALL_CHUNK = re.compile(r"docs/assets/getting-started_isolated-consumers\.md\.[A-Za-z0-9_-]{8}\.js")
ALPHA_VERSION = b"0.1.0-alpha.11"
ALPHA_STATUS = b"GraphSpotlight is in public alpha. All 27 SDK packages are available on npm at"
ALPHA_GETTING_STARTED = (b"All 27 SDK packages are available on npm as <code>" + ALPHA_VERSION
                         + b"</code>.")
LEGACY_STATUS = (b"not yet published on npm", b"The complete SDK is not yet available on npm.")
LEGACY_GETTING_STARTED = (b"not yet published on npm", b"The complete SDK is not yet available")
ALPHA_STATUS_DIGEST = "ad3fcb98b243e028b625a75a1ea473ef40fa271447041e2ddad91ef22e22a2e4"
HOME_INSTALL = b"npm install @graphspotlight/react @graphspotlight/layouts"
HOME_STATUS = re.compile(rb'<a\b[^>]*\bhref="\./docs/project-status\.html"[^>]*>\s*MIT license \xc2\xb7 npm alpha\s*</a\s*>')
INSTALL_WORDS = re.compile(rb"\b(?:npm|pnpm|yarn|bun)\s+(?:install|i|add)\b", re.I)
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
        "https://www.yworks.com/blog/label/Case-Studies",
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
    "cosmos-gl": {
        "https://cosmograph.app/licensing/",
        "https://github.com/cosmosgl/graph",
        "https://openjsf.org/blog/cosmos-gl-v3",
    },
    "g6": {
        "https://g6.antv.antgroup.com/en/manual/element/edge/Polyline",
        "https://g6.antv.antgroup.com/en/manual/element/node/react-node",
        "https://g6.antv.antgroup.com/en/manual/further-reading/renderer",
        "https://g6.antv.antgroup.com/en/manual/graph/extensions",
        "https://g6.antv.antgroup.com/en/manual/whats-new/feature",
    },
    "gojs": {
        "https://gojs.net/latest/intro/SVGContext.html",
        "https://gojs.net/latest/intro/accessibility.html",
        "https://gojs.net/latest/intro/layouts.html",
        "https://gojs.net/latest/intro/links.html",
        "https://gojs.net/latest/intro/react.html",
        "https://gojs.net/latest/pricing",
        "https://gojs.net/latest/samples",
    },
    "keylines": {
        "https://cambridge-intelligence.com/keylines/",
        "https://cambridge-intelligence.com/pricing/",
        "https://cambridge-intelligence.com/pricing/procurement/",
        "https://cambridge-intelligence.com/regraph/features/",
        "https://developers.cambridge-intelligence.com/api/keylines/chart",
        "https://developers.cambridge-intelligence.com/docs/keylines/leaflet-integration",
        "https://developers.cambridge-intelligence.com/docs/regraph/graph-analysis",
        "https://developers.cambridge-intelligence.com/docs/regraph/timebar",
    },
    "react-force-graph": {
        "https://github.com/vasturiano/react-force-graph",
        "https://reagraph.dev/docs",
        "https://reagraph.dev/docs/advanced/Clustering",
        "https://reagraph.dev/docs/advanced/Selection",
        "https://reagraph.dev/docs/getting-started/Layouts",
    },
    "vis-network": {
        "https://visjs.github.io/vis-network/docs/network/",
        "https://visjs.github.io/vis-network/docs/network/layout.html",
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
    HOME, EXAMPLES, *COMPARE, BENCHMARKS, *BLOG, CONTRIBUTING, ROADMAP, MIGRATIONS, GUIDE, STATUS, "docs/index.html",
    GETTING_STARTED,
    *(route + "index.html" for _, route, _ in APPS), *("docs/" + guide for _, _, guide in APPS),
}
ALPHA_LINK_PAGES = {"docs/index.html", GETTING_STARTED, STATUS, *COMPARE}
# The header of every page ends its links with the repository, on demo pages after the source link.
HEADER_REPOSITORY = re.compile(
    rb'(>(?:Blog|Source)</a>(?:\s|<!--.*?-->)*)<a(?: class="site-link")? href="' + re.escape(REPOSITORY.encode())
    + rb'"(?: target="_(?:top|self)")?>GitHub</a>')
# Every other repository link appears once on these pages.
ONCE = {HOME, "docs/index.html", EXAMPLES, GETTING_STARTED, INSTALL}
# Guides link to the source files of the examples they explain. Each address is listed.
SOURCES = {name: {REPOSITORY + "/blob/main/" + path for path in paths.split()} for name, paths in {
    "docs/concepts/data-reconciliation.html": "examples/vanilla/data-roundtrip/src/graphology-demo.ts",
    "docs/concepts/graph-data.html": "examples/vanilla/expand-collapse/src/main.ts",
    "docs/concepts/graph-investigations.html": """
        apps/storybook/src/recipes/network-outage-model.ts
        apps/storybook/src/recipes/network-outage.css
        apps/storybook/src/recipes/network-outage.tsx
    """,
    "docs/guides/agent-replay.html": """
        examples/react/agent-replay/src/layout.ts
        examples/react/agent-replay/src/player.ts
        examples/react/agent-replay/src/run-graph.tsx
        examples/react/agent-replay/src/session.ts
        examples/react/agent-replay/src/timeline.ts
    """,
    "docs/guides/analytics.html": "examples/vanilla/centrality-comparison/src/recipe.ts",
    "docs/guides/dbt-lineage.html": """
        examples/react/dbt-lineage/src/app.tsx
        examples/react/dbt-lineage/src/lineage-graph.tsx
        examples/react/dbt-lineage/src/manifest.ts
        examples/react/dbt-lineage/src/panel.tsx
        examples/react/dbt-lineage/src/search.tsx
    """,
    "docs/guides/dependency-explorer.html": """
        examples/react/explorer/src/main.tsx
        examples/react/explorer/src/workspace-data.ts
        examples/react/explorer/src/workspace-dependencies.json
        scripts/workspace-dependency-dataset.mjs
    """,
    "docs/guides/fraud-investigation.html": """
        examples/react/fraud-investigation/src/app.tsx
        examples/react/fraud-investigation/src/case.ts
        examples/react/fraud-investigation/src/graph-view.tsx
        examples/react/fraud-investigation/src/panel.tsx
        examples/react/fraud-investigation/src/sample.ts
        examples/react/fraud-investigation/src/tour.ts
    """,
    "docs/guides/graphify-viewer.html": """
        examples/react/graphify-viewer/src/app.tsx
        examples/react/graphify-viewer/src/folders.ts
        examples/react/graphify-viewer/src/graph-view.tsx
        examples/react/graphify-viewer/src/open-large.ts
        examples/react/graphify-viewer/src/read-graph.ts
    """,
    "docs/guides/hop-rings.html": "examples/vanilla/hop-rings/src/recipe.ts",
    "docs/guides/integration-inspector.html": "examples/vanilla/integration-inspector/index.html",
    "docs/guides/interactions.html": "examples/vanilla/interaction/src/main.ts",
    "docs/guides/layout-lab.html": """
        examples/vanilla/visual-recipes/src/main.ts
        examples/vanilla/visual-recipes/src/style.css
    """,
    "docs/guides/network-topology.html": "examples/vanilla/network-topology/src/main.ts",
    "docs/guides/npm-explorer.html": """
        examples/react/npm-explorer/src/insights.ts
        examples/react/npm-explorer/src/package-graph.tsx
        examples/react/npm-explorer/src/project.ts
        examples/react/npm-explorer/src/registry.ts
        examples/react/npm-explorer/src/resolve.ts
        examples/react/npm-explorer/src/rings.ts
    """,
    "docs/guides/npm-time-machine.html": """
        examples/react/npm-time-machine/src/app.tsx
        examples/react/npm-time-machine/src/history-graph.tsx
        examples/react/npm-time-machine/src/history.ts
        examples/react/npm-time-machine/src/panel.tsx
        examples/react/npm-time-machine/update-data.mjs
    """,
    "docs/guides/repo-map.html": """
        examples/react/repo-map/src/choose-files.ts
        examples/react/repo-map/src/folders-layer.ts
        examples/react/repo-map/src/github.ts
        examples/react/repo-map/src/imports.ts
        examples/react/repo-map/src/insights.ts
        examples/react/repo-map/src/map-graph.tsx
        examples/react/repo-map/src/pack.ts
    """,
    "docs/guides/service-map.html": """
        examples/react/service-map/src/context-menu.tsx
        examples/react/service-map/src/load.ts
        examples/react/service-map/src/otlp.ts
        examples/react/service-map/src/outline.ts
        examples/react/service-map/src/service-graph.tsx
        examples/react/service-map/src/service-map.ts
    """,
    "docs/guides/styling.html": "examples/vanilla/custom-styles/src/main.ts",
}.items()}
EXTERNAL = {
    **COMPARE,
    **{name: urls for name, urls in SOURCES.items() if name in REQUIRED},
    **{name: urls | {IDEAS, REPOSITORY} for name, urls in BLOG.items()},
    CONTRIBUTING: {
        "http://127.0.0.1:6006/", "http://127.0.0.1:6006/storybook/",  # the reader's own Storybook
        IDEAS, *(REPOSITORY + path for path in (
            "/discussions/categories/q-a",
            "/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22",
            "/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22",
            "/blob/main/CONTRIBUTING.md", "/issues/new/choose", "/security/policy")),
    },
    ROADMAP: {IDEAS, REPOSITORY + "/issues/384", REPOSITORY + "/issues/647"},
    BENCHMARKS: {REPOSITORY + path for path in (
        "/blob/main/benchmarks/library-comparison/results/2026-12-24-apple-m5.md",
        "/blob/main/benchmarks/sota/README.md",
        "/blob/main/benchmarks/sota/results/2026-12-30-round-6-cloud.json",
        "/blob/main/benchmarks/sota/tasks/layout-libraries.mjs", "/issues")},
    "docs/migrations/gojs.html": {"https://gojs.net/latest/pricing"},
    MIGRATIONS: {REPOSITORY + "/tree/main/examples/migrations"},
    GETTING_STARTED: STARTERS,
    INSTALL: STARTERS | {
        REPOSITORY + "/tree/main/examples/starters",
        "https://nextjs.org/docs/app/api-reference/directives/use-client",
        "https://nextjs.org/docs/app/getting-started/server-and-client-components",
    },
    HOME: HOME_STARTERS | {IDEAS, REPOSITORY},
    "docs/index.html": {IDEAS, REPOSITORY},
    EXAMPLES: {IDEAS, REPOSITORY},
    "docs/guides/geographic-infrastructure.html": {"https://openfreemap.org/"},
}
# Pages outside REQUIRED that may name the public repository, only in these links.
REPOSITORY_LINKS = {
    **{name: {url for url in urls if "/kwitosse/" in url} for name, urls in EXTERNAL.items()},
    **SOURCES,
    "docs/getting-started/react.html": STARTERS,
    "docs/getting-started/vanilla.html": STARTERS,
    "docs/getting-started/vue.html": STARTERS,
    "docs/getting-started/svelte.html": STARTERS,
    "docs/getting-started/angular.html": STARTERS,
    "docs/guides/layouts.html": {REPOSITORY + "/tree/main/examples/performance",
                                 REPOSITORY + "/blob/main/benchmarks/sota/first-picture/README.md"},
    "docs/guides/layout-guidance.html": {REPOSITORY + "/tree/main/examples/performance"},
    "docs/troubleshooting.html": {REPOSITORY + "/issues"},
    "docs/guides/other-maps.html": {REPOSITORY + "/blob/main/examples/geo-maplibre/other-maps/" + path
                                    for path in ("mapbox/mapbox-host.ts", "deckgl/deck-host.ts")},
    "docs/guides/server-images.html": {REPOSITORY + "/tree/main/examples/server"},
    "docs/guides/company-questions.html": {REPOSITORY + path for path in (
        "/blob/main/LICENSE", "/tree/main/release/sbom", "/blob/main/SECURITY.md", "/issues", "/discussions")},
    "docs/concepts/custom-layers.html": {REPOSITORY + "/tree/main/packages/layer-density#heat-map"},
    "docs/concepts/wcag.html": {REPOSITORY + "/issues/384"},
    AGENT_GUIDE: STARTERS,
    AGENT_START: set(),
}
# This script repeats the links of the docs footer.
DOCS_THEME = re.compile(r"docs/assets/chunks/theme\.[\w-]{8}\.js")
VITEPRESS_CHUNK = re.compile(r"docs/assets/([\w-]+)\.md\.[\w-]{8}(?:\.lean)?\.js")
CHUNK_PAGES = {name.removeprefix("docs/").removesuffix(".html").replace("/", "_"): name
               for name in REPOSITORY_LINKS if name.startswith("docs/")}
# The repository map opens with a saved map of this repository and names it once per bundle.
REPO_MAP_SAMPLE = re.compile(r"(?:react/repo-map|blog/demos)/assets/index-[\w-]{8}\.js")
# The guide for coding assistants shows one command that names the repository. The docs
# search lists the words of that command, so its index holds the owner's name once.
SKILL_COMMAND = re.compile(
    rb'(>npx</span><span class="c\d+"> skills</span><span class="c\d+"> add</span><span class="c\d+"> )'
    rb"kwitosse/graphspotlight(?=</span></span></code>)")
DOCS_SEARCH = re.compile(r"docs/assets/chunks/@localSearchIndexroot\.[\w-]{8}\.js")
PUBLISHED = (
    "adapter-csv", "adapter-diagram", "adapter-gexf", "adapter-graphml", "adapter-graphology", "adapter-maplibre",
    "adapter-neo4j", "analytics", "angular", "core", "editing", "engine", "event-timeline", "export-browser", "interactions", "layer-density", "layer-minimap",
    "layout-elk", "layout-webgl", "layouts", "react", "renderer", "renderer-webgl", "spatial", "standalone", "svelte", "vue",
)
SDK_PACKAGE = rb"@graphspotlight/(?:" + "|".join(sorted(PUBLISHED, reverse=True)).encode() + rb")"
SDK_VERSION = rb"(?:@0\.1\.0-alpha\.(?:" + b"|".join(
    b"%d" % number for number in range(int(ALPHA_VERSION.rpartition(b".")[2]), 0, -1)) + rb"))?"
# A complete command that names nothing but published packages and versions. The README
# diagram tutorial, the headless export guide, the Neo4j guide and the MapLibre guide each add their reviewed packages. A line
# may only wrap after a backslash, and the next line must not look like another package.
SDK_COMMAND = re.compile(
    rb"npm install(?: --save-(?:exact|dev))*(?:(?:[ \t\\]|(?<=\\)\r?\n|\\n|<br/>)+" + SDK_PACKAGE + SDK_VERSION + rb")+"
    rb"(?:[ \t\\\r\n]+(?:yaml typescript @types/node@24|playwright@1\.61\.1|neo4j-driver|maplibre-gl@6\.19\.0))?"
    rb"(?=\s*</code>|[`\"]|\n(?:```|(?:npm|npx|rm|mkdir) |\s*\n))")


def mask_reviewed(name, data, alpha=True):
    """Hide reviewed repository links and install commands from the marker scan, nothing else."""
    chunk = VITEPRESS_CHUNK.fullmatch(name)
    page = CHUNK_PAGES.get(chunk[1], name) if chunk else name
    links = {REPOSITORY} | REPOSITORY_LINKS.get("docs/index.html" if DOCS_THEME.fullmatch(name) else page, set())
    for link in links:
        data = re.sub(rb"(?<=[\"(])" + re.escape(link.encode()) + rb"(?=[\")])", b"", data)
    if REPO_MAP_SAMPLE.fullmatch(name):
        data = data.replace(b'"kwitosse/graphspotlight"', b'""', 1)
    if page == AGENT_START:
        data = SKILL_COMMAND.sub(rb"\1", data, count=1)
    if DOCS_SEARCH.fullmatch(name):
        data = data.replace(b'["kwitosse",{', b'["",{', 1)
    return SDK_COMMAND.sub(b"", data) if alpha else data


def check_shared_notices(modules, notices):
    """Protect the notices of the shared vanilla pages."""
    if (sha256(modules).hexdigest() != "4c415ad15d113b623665e10b3f2a6948affee280539271dab631e4271da35bd1" or
            sha256(notices).hexdigest() != "6311b840e67186aed1358b67f257015e40ff41307078cbc2515bfbb26682cda2"):
        raise ValueError("Missing or modified shared notices")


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
    """Mask two exact commands on the reviewed guide and hydration asset."""
    for framework in ("vanilla", "react"):
        blocks = [install_block(framework, version) for version in (b"", b"@" + ALPHA_VERSION)]
        if sum(data.count(block) for block in blocks) != 1:
            raise ValueError(f"Unexpected {framework} npm command in {name}")
        for block in blocks:
            data = data.replace(block, b"<pre><code></code></pre>")
    return data


def check_apps(name, data):
    """Require the reviewed app cards in their order, each with its own link."""
    apps = APPS[:HOME_APPS] if name == HOME else APPS
    cards = [(app.decode(), urljoin("/" + name, href.decode())) for app, href in APP_CARD.findall(data)]
    if (cards != [(app, "/" + route + "index.html") for app, route, _ in apps]
            or data.count(b"data-showcase=") != len(apps)):
        raise ValueError(f"Unexpected app cards in {name}")


def checked_home(data, local):
    """Check what only Home shows. The result leaves out its reviewed install command."""
    if len(HOME_STATUS.findall(data)) != 1:
        raise ValueError("Missing public status link on Home")
    if "/docs/getting-started/" not in local:
        raise ValueError("Missing getting started link on Home")
    posts = {link for link in local if link.startswith("/blog/") and link != "/blog/"}
    if len(posts) != 3 or not posts <= {f"/blog/{slug}/" for slug in POSTS}:
        raise ValueError("Expected three published posts on Home")
    if not data.count(HOME_INSTALL) == len(re.findall(re.escape(HOME_INSTALL) + rb"\s*</code", data)) == 1:
        raise ValueError("Unexpected npm command on Home")
    data = data.replace(HOME_INSTALL, b"")
    if INSTALL_WORDS.search(data):
        raise ValueError("Unexpected npm command on Home")
    return data


def checked_html(name, data, alpha=False):
    """Check the complete outbound link set. The result is for mask_reviewed and the marker scan only."""
    data = HEADER_REPOSITORY.sub(rb"\1", data, count=1)
    parser = Links()
    parser.feed(data.decode())
    parser.close()
    expected = EXTERNAL.get(name, set())
    if name == HOME and launch_preview.FRAGMENT in data:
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
    if name in {HOME, EXAMPLES}:
        check_apps(name, data)
    if name == HOME:
        data = checked_home(data, local)
    once = {link for link in expected if "/kwitosse/" in link} if name in ONCE else expected & {IDEAS}
    if any(parser.hrefs.count(link) != 1 for link in once):
        raise ValueError(f"Duplicate repository link in {name}")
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
    if name in {HOME, "docs/index.html"}:
        if not {"/docs/compare/ogma.html", "/docs/compare/yfiles.html"} <= local:
            raise ValueError(f"Missing comparison links in {name}")
    if name == "docs/index.html" and "/" + GUIDE not in local:
        raise ValueError(f"Missing How it works link in {name}")
    return data
