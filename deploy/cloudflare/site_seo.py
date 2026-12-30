"""Indexing policy for already reviewed Cloudflare website assets."""
from html import escape, unescape
import json
import re

import compact

ORIGIN = "https://graphspotlight.dev"
ROBOTS = b'<meta name="robots" content="noindex, nofollow">'
PREVIEW_ROBOTS = b"User-agent: *\nDisallow: /\n"
HEADERS = b"""/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: private, no-store
  X-Content-Type-Options: nosniff
"""
# Browsers ask again before they reuse a page, and get a short 304 if it did
# not change. The asset folders hold files with a content hash in their name, so
# those can be reused for a day.
# They are not marked immutable, because the export corrects a few of them
# without renaming them.
REVALIDATE = "public, max-age=0, must-revalidate"
REUSE = "public, max-age=86400"
# Every held page carries its own noindex tag, which verify_policy checks. The
# header repeats it for whole folders of previews and leaves out the few approved
# pages in them. Cloudflare reads at most 100 header rules, so approved pages must
# not need a rule each.
HELD_FOLDERS = ("_binding-assets", "angular", "blog/demos", "first-graph-assets", "geo-maplibre", "performance", "react",
                "storybook", "svelte", "vanilla", "vue")
ASSET_FOLDERS = ("docs/assets", "gallery/assets", "storybook/assets")
CONTROLS = {"_headers", "_redirects", "sitemap.xml"}
SITE_DESCRIPTION = "Build interactive network graphs with JavaScript and React."

# Explicit page-level approval. Adding a file to the public archive does not
# add a search landing page. Titles and descriptions live in the source of each
# page (the frontmatter in docs/), so review them there.
PAGES = {
    "index.html",
    "gallery/index.html",
    "playground/index.html",
    "templates/index.html",
    "react/agent-replay/index.html",
    "react/fraud-investigation/index.html",
    "react/graphify-viewer/index.html",
    "react/npm-explorer/index.html",
    "react/dbt-lineage/index.html",
    "react/npm-time-machine/index.html",
    "react/repo-map/index.html",
    *compact.BLOG,
    "docs/api/README.html",
    "docs/api/reference/index.html",
    "docs/api/tasks.html",
    "docs/compare/benchmarks.html",
    "docs/compare/cosmos-gl.html",
    "docs/compare/cytoscape.html",
    "docs/compare/g6.html",
    "docs/compare/gojs.html",
    "docs/compare/index.html",
    "docs/compare/keylines.html",
    "docs/compare/ogma.html",
    "docs/compare/react-flow.html",
    "docs/compare/react-force-graph.html",
    "docs/compare/sigma.html",
    "docs/compare/vis-network.html",
    "docs/compare/yfiles.html",
    "docs/concepts/accessibility-and-input.html",
    "docs/concepts/annotations.html",
    "docs/concepts/automatic-label-placement.html",
    "docs/concepts/bitmap-export.html",
    "docs/concepts/bundle-size.html",
    "docs/concepts/composable-views.html",
    "docs/concepts/continuous-simulation.html",
    "docs/concepts/custom-canvas-visuals.html",
    "docs/concepts/custom-layers.html",
    "docs/concepts/data-reconciliation.html",
    "docs/concepts/diagram-layouts.html",
    "docs/concepts/edge-bundling.html",
    "docs/concepts/edge-flow.html",
    "docs/concepts/engine-lifecycle.html",
    "docs/concepts/graph-companion.html",
    "docs/concepts/graph-data.html",
    "docs/concepts/graph-investigations.html",
    "docs/concepts/how-it-works.html",
    "docs/concepts/interactions.html",
    "docs/concepts/investigation-stories.html",
    "docs/concepts/layout-animation.html",
    "docs/concepts/layout-pipeline.html",
    "docs/concepts/layout-updates.html",
    "docs/concepts/managed-visual-assets.html",
    "docs/concepts/measured-html-nodes.html",
    "docs/concepts/minimap.html",
    "docs/concepts/nested-groups.html",
    "docs/concepts/obstacle-routing.html",
    "docs/concepts/pdf-export.html",
    "docs/concepts/react.html",
    "docs/concepts/ready-made-styles.html",
    "docs/concepts/rendering-and-layouts.html",
    "docs/concepts/reusable-exploration.html",
    "docs/concepts/saved-graph-queries.html",
    "docs/concepts/saved-views.html",
    "docs/concepts/semantic-zoom.html",
    "docs/concepts/spatial-graphs.html",
    "docs/concepts/stable-incremental-layout.html",
    "docs/concepts/structural-force-accessors.html",
    "docs/concepts/structural-layouts.html",
    "docs/concepts/style-scales.html",
    "docs/concepts/styling.html",
    "docs/concepts/svelte-angular.html",
    "docs/concepts/svg-export.html",
    "docs/concepts/version-comparison.html",
    "docs/concepts/video-export.html",
    "docs/concepts/vue.html",
    "docs/concepts/wcag.html",
    "docs/examples/index.html",
    "docs/getting-started/agent-start.html",
    "docs/getting-started/angular.html",
    "docs/getting-started/astro.html",
    "docs/getting-started/index.html",
    "docs/getting-started/isolated-consumers.html",
    "docs/getting-started/nextjs.html",
    "docs/getting-started/nuxt.html",
    "docs/getting-started/python.html",
    "docs/getting-started/react.html",
    "docs/getting-started/svelte.html",
    "docs/getting-started/sveltekit.html",
    "docs/getting-started/vanilla.html",
    "docs/getting-started/vue.html",
    "docs/getting-started/without-build.html",
    "docs/guides/agent-replay.html",
    "docs/guides/analytics.html",
    "docs/guides/common-tasks.html",
    "docs/guides/community-comparison.html",
    "docs/guides/company-questions.html",
    "docs/guides/csv-import.html",
    "docs/guides/custom-layouts.html",
    "docs/guides/data.html",
    "docs/guides/dbt-lineage.html",
    "docs/guides/dependency-explorer.html",
    "docs/guides/diagram-import.html",
    "docs/guides/editing.html",
    "docs/guides/explore-step-by-step.html",
    "docs/guides/explore.html",
    "docs/guides/fraud-investigation.html",
    "docs/guides/graphify-viewer.html",
    "docs/guides/geographic-infrastructure.html",
    "docs/guides/gexf-exchange.html",
    "docs/guides/gpu.html",
    "docs/guides/graphml-exchange.html",
    "docs/guides/group-scope.html",
    "docs/guides/headless-export.html",
    "docs/guides/hop-rings.html",
    "docs/guides/interactions.html",
    "docs/guides/lane-tables.html",
    "docs/guides/large-graphs.html",
    "docs/guides/layout-lab.html",
    "docs/guides/layouts.html",
    "docs/guides/live-data.html",
    "docs/guides/local-groups.html",
    "docs/guides/maplibre-overlay.html",
    "docs/guides/maplibre-providers.html",
    "docs/guides/neo4j.html",
    "docs/guides/network-topology.html",
    "docs/guides/npm-explorer.html",
    "docs/guides/npm-time-machine.html",
    "docs/guides/other-maps.html",
    "docs/guides/playground.html",
    "docs/guides/repo-map.html",
    "docs/guides/server-images.html",
    "docs/guides/service-map.html",
    "docs/guides/shared-values.html",
    "docs/guides/styling.html",
    "docs/guides/team-lanes.html",
    "docs/guides/temporal-filter.html",
    "docs/guides/testing.html",
    "docs/guides/timeline.html",
    "docs/index.html",
    "docs/migrations/atomic-batches.html",
    "docs/migrations/cytoscape.html",
    "docs/migrations/gojs.html",
    "docs/migrations/graphology.html",
    "docs/migrations/index.html",
    "docs/migrations/react-flow.html",
    "docs/migrations/react-force-graph.html",
    "docs/migrations/sigma.html",
    "docs/migrations/vis-network.html",
    "docs/migrations/yfiles.html",
    "docs/project-status.html",
    "docs/roadmap.html",
    "docs/troubleshooting.html",
}
# Reviewed copy for pages whose source carries none.
OVERRIDES = {
    # TypeDoc writes this page and offers no way to set its description.
    "docs/api/reference/index.html": (
        "GraphSpotlight TypeScript API Reference",
        "Browse the generated TypeScript API reference for GraphSpotlight SDK modules, exported types and function signatures.",
    ),
    # Standalone apps only have a short tab title.
    "playground/index.html": (
        "Graph Maker: Turn CSV, JSON or Mermaid into a Graph | GraphSpotlight",
        "Paste CSV, JSON, a Mermaid flowchart or a Graphviz file to draw an interactive graph. Adjust the look, copy the code for React, Vue or TypeScript, or share a link.",
    ),
    "templates/index.html": (
        "React Graph Templates to Copy Into Your App | GraphSpotlight",
        "Copy a ready-made React graph for an org chart, family tree, database schema, network plan, company ownership or fraud detection, then add your own data.",
    ),
    "react/repo-map/index.html": (
        "GitHub Repository Map: See How Files Depend on Each Other | GraphSpotlight",
        "Paste a GitHub repository to see its files, how they import each other, and which files a change to one of them could reach.",
    ),
    "react/agent-replay/index.html": (
        "AI Agent Replay: Watch a Coding Agent's Run as a Graph | GraphSpotlight",
        "Play back the run of a coding agent step by step. See every tool call, subagent and file, where it failed, and which files it changed.",
    ),
    "react/npm-explorer/index.html": (
        "npm Dependency Explorer: See What a Package Installs | GraphSpotlight",
        "Type an npm package to see everything it installs, why each package is there, how much it adds, and which ones are deprecated or installed twice.",
    ),
    "react/graphify-viewer/index.html": (
        "graphify Viewer: Explore a Large graph.json | GraphSpotlight",
        "Open the graph.json of your graphify project in the browser. Explore thousands of functions and files by folder, search and filter. Nothing is uploaded.",
    ),
    "react/dbt-lineage/index.html": (
        "dbt Lineage Explorer: Open Your manifest.json | GraphSpotlight",
        "Open the manifest.json of your dbt project in the browser. See what depends on a model, which tests failed and what is slow. Nothing is uploaded.",
    ),
    "react/npm-time-machine/index.html": (
        "npm Time Machine: See How Package Installs Changed | GraphSpotlight",
        "Play what npm install webpack, gulp, karma, eslint, mocha or express installed in every month since the first release, and see what made it grow or shrink.",
    ),
    "react/fraud-investigation/index.html": (
        "Fraud Investigation: Follow the Money in a Graph | GraphSpotlight",
        "Investigate an invented fraud case as a graph: open accounts step by step, follow payments through time and find the groups that share devices.",
    ),
}
BLOG_CARD = re.compile(r"(?:https://graphspotlight\.(?:dev|invalid))?(/blog/social/[a-z0-9-]+-[0-9a-f]{8}\.png)")
SOCIAL = {
    "/social/gallery.png": "GraphSpotlight highlights the services connected to Checkout",
    "/social/dependency-explorer.png": "GraphSpotlight workspace package dependency graph",
}
HEAD = re.compile(rb"(<head\b[^>]*>)(.*?)(</head\s*>)", re.I | re.S)
TITLE = re.compile(rb"<title\b[^>]*>(.*?)</title\s*>", re.I | re.S)
TAG = re.compile(rb"<(?:meta|link)\b[^>]*>", re.I)
STRUCTURED = re.compile(rb'<script type="application/ld\+json">.*?</script>', re.I | re.S)
ATTR = re.compile(rb"""([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""")


def indexing_mode(pins):
    mode = pins.get("indexing", "preview")
    if mode == "preview" or (mode == "launch" and pins.get("profile") == compact.PROFILE
                             and pins.get("origin") == ORIGIN):
        return mode
    raise ValueError("Indexing launch requires the reviewed compact profile and production origin")


def url_path(name):
    if name == "index.html" or name.endswith("/index.html"):
        return "/" + name[:-len("index.html")]
    return "/" + name.removesuffix(".html")


def redirects():
    rules = {}
    for name in sorted(PAGES):
        target = url_path(name)
        aliases = ["/" + name]
        if target.endswith("/"):
            aliases.append(target + "index")
            if target != "/":
                aliases.extend((target[:-1], target[:-1] + ".html"))
        else:
            aliases.append(target + "/")
        for alias in aliases:
            if alias in rules:
                raise ValueError(f"Duplicate search redirect {alias}")
            rules[alias] = target
    return rules


def under(route, folders):
    return route.startswith(tuple(f"/{folder}/" for folder in folders))


def opened():
    """The approved pages inside a held folder, with their redirects."""
    routes = {url_path(name) for name in PAGES} | redirects().keys()
    return sorted(route for route in routes if under(route, HELD_FOLDERS))


def launch_headers():
    rules = [("/*", (f"Cache-Control: {REVALIDATE}", "X-Content-Type-Options: nosniff"))]
    rules += [(f"/{folder}/*", ("X-Robots-Tag: noindex, nofollow",)) for folder in HELD_FOLDERS]
    rules += [(route, ("! X-Robots-Tag",)) for route in opened()]
    # Cloudflare joins repeated headers, so drop the general value first.
    rules += [(f"/{folder}/*", ("! Cache-Control", f"Cache-Control: {REUSE}")) for folder in ASSET_FOLDERS]
    return "\n".join(route + "\n" + "".join(f"  {line}\n" for line in lines) for route, lines in rules).encode()


def launch_controls():
    urls = sorted(url_path(name) for name in PAGES)
    return {
        "_headers": launch_headers(),
        "_redirects": "".join(f"{alias} {target} 301\n" for alias, target in redirects().items()).encode(),
        "robots.txt": f"User-agent: *\nDisallow:\nSitemap: {ORIGIN}/sitemap.xml\n".encode(),
        "sitemap.xml": (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            + "".join(f"  <url><loc>{ORIGIN}{escape(url)}</loc></url>\n" for url in urls)
            + "</urlset>\n"
        ).encode(),
    }


def social_tags(files, name, title, description, url, card=None):
    image = card[0] if card else "/social/gallery.png" if name in {compact.HOME, compact.EXAMPLES} else "/social/dependency-explorer.png"
    png = files.get(image[1:], b"")
    if len(png) < 24 or png[:8] != b"\x89PNG\r\n\x1a\n" or png[12:16] != b"IHDR":
        raise ValueError(f"Missing or invalid card asset {image}")
    alt = card[1] if card else SOCIAL[image]
    if not alt:
        raise ValueError(f"Missing card description in {name}")
    width, height = (int.from_bytes(png[i:i + 4], "big") for i in (16, 20))
    og = {
        "type": "article" if card else "website", "site_name": "GraphSpotlight", "title": title,
        "description": description, "url": url, "image": ORIGIN + image,
        "image:alt": alt, "image:width": str(width), "image:height": str(height),
    }
    twitter = {
        "card": "summary_large_image", "title": title, "description": description,
        "image": ORIGIN + image, "image:alt": alt,
    }
    return (
        "".join(f'<meta property="og:{key}" content="{escape(value)}">' for key, value in og.items())
        + "".join(f'<meta name="twitter:{key}" content="{escape(value)}">' for key, value in twitter.items())
    )


def attributes(tag):
    return {key.lower(): a or b or c for key, a, b, c in ATTR.findall(tag)}


def page_copy(files, name):
    """Read the title and description a page brings from its source."""
    if name in OVERRIDES:
        return OVERRIDES[name]
    head = HEAD.search(files[name])
    titles = TITLE.findall(head[2]) if head else []
    descriptions = [attrs.get(b"content", b"") for attrs in map(attributes, TAG.findall(head[2] if head else b""))
                    if attrs.get(b"name", b"").lower() == b"description"]
    if len(titles) != 1:
        raise ValueError(f"Expected one page title in {name}")
    if len(descriptions) != 1:
        raise ValueError(f"Expected one page description in {name}")
    title, description = (unescape(text.decode()).strip() for text in (titles[0], descriptions[0]))
    if not title or not description or description.startswith(SITE_DESCRIPTION):
        raise ValueError(f"Search page needs its own title and description: {name}")
    return title, description


def page_card(files, name):
    """Read the social card that a blog post declares for itself."""
    if name not in compact.BLOG:
        return None
    meta = {attrs.get(b"property"): unescape(attrs.get(b"content", b"").decode())
            for attrs in map(attributes, TAG.findall(HEAD.search(files[name])[2]))}
    card = BLOG_CARD.fullmatch(meta.get(b"og:image", ""))
    if (card is None) != (name == "blog/index.html"):
        raise ValueError(f"Unexpected card in {name}")
    return card and (card[1], meta.get(b"og:image:alt"))


def structured_data(name, title, url):
    """Name the site for search results and place docs pages below the docs."""
    if name == "index.html":
        data = {"@type": "WebSite", "name": "GraphSpotlight", "url": url}
    elif name.startswith("docs/") and name != "docs/index.html":
        items = [("Docs", ORIGIN + "/docs/"), (title.removesuffix(" | GraphSpotlight"), url)]
        data = {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": i, "name": label, "item": link}
            for i, (label, link) in enumerate(items, 1)
        ]}
    else:
        return ""
    # A closing tag inside a title must not end the script.
    text = json.dumps({"@context": "https://schema.org", **data}, ensure_ascii=False).replace("<", "\\u003c")
    return f'<script type="application/ld+json">{text}</script>'


def launch_html(files, name):
    """Replace the controlled head metadata with one set of launch values."""
    title, description = page_copy(files, name)
    url = ORIGIN + url_path(name)
    tags = (
        f'<title>{escape(title)}</title><meta name="description" content="{escape(description)}">'
        f'<link rel="canonical" href="{url}">'
        + social_tags(files, name, title, description, url, page_card(files, name))
        + structured_data(name, title, url)
    ).encode()

    def remove_seo(match):
        attrs = attributes(match[0])
        keys = (attrs.get(b"name", b"").lower(), attrs.get(b"property", b"").lower())
        if any(k in {b"description", b"robots", b"googlebot", b"bingbot"}
               or k.startswith((b"og:", b"twitter:")) for k in keys):
            return b""
        if b"canonical" in attrs.get(b"rel", b"").lower().split():
            return b""
        return match[0]

    def replace_head(match):
        body, count = TITLE.subn(b"", STRUCTURED.sub(b"", match[2]))
        if count != 1:
            raise ValueError(f"Expected one page title in {name}")
        return match[1] + TAG.sub(remove_seo, body) + tags + match[3]

    data, count = HEAD.subn(replace_head, files[name])
    if count != 1:
        raise ValueError(f"Expected one page head in {name}")
    return data


def launch_pages(files):
    missing = PAGES - files.keys()
    if missing:
        raise ValueError(f"Missing approved search pages: {sorted(missing)}")
    posts = {name for name in files if name.startswith("blog/") and name.endswith(".html")
             and not name.startswith("blog/demos/")}
    if posts != compact.BLOG.keys():
        raise ValueError(f"Unreviewed blog pages: {sorted(posts ^ compact.BLOG.keys())}")
    # A new migration guide must not stay hidden from search by accident.
    guides = {name for name in files if name.startswith("docs/migrations/") and name.endswith(".html")}
    if guides - PAGES:
        raise ValueError(f"Unreviewed migration pages: {sorted(guides - PAGES)}")
    descriptions = {}
    for name in sorted(PAGES):
        description = page_copy(files, name)[1]
        if description in descriptions:
            raise ValueError(f"{name} and {descriptions[description]} share a description")
        descriptions[description] = name
    # Fail if an alias would hide a distinct reviewed asset.
    if redirects().keys() & {url_path(name) for name in files}:
        raise ValueError("Search redirect shadows a reviewed route")


def enable_launch(files):
    launch_pages(files)
    if {"_redirects", "sitemap.xml"} & files.keys():
        raise ValueError("Unexpected launch controls in preview input")
    return {**files, **{name: launch_html(files, name) for name in PAGES}, **launch_controls()}


def verify_policy(files, mode):
    if mode == "preview":
        if (files.get("_headers") != HEADERS or files.get("robots.txt") != PREVIEW_ROBOTS
                or {"_redirects", "sitemap.xml"} & files.keys()):
            raise ValueError("Control files changed or preview indexing enabled")
        return
    launch_pages(files)
    for name, content in launch_controls().items():
        if files.get(name) != content:
            raise ValueError(f"Unexpected launch control {name}")
    for name, data in files.items():
        if name in PAGES:
            if data != launch_html(files, name):
                raise ValueError(f"Unexpected launch metadata in {name}")
        elif name.endswith(".html"):
            head = HEAD.search(data)
            if not head or head[2].count(ROBOTS) != 1:
                raise ValueError(f"Held page lost noindex in {name}")


def robots_header(route, mode):
    """The indexing header for a route. Held pages outside these folders carry a noindex tag instead."""
    path = route.partition("?")[0]
    if mode == "launch" and (not under(path, HELD_FOLDERS) or path in opened()):
        return None
    return "noindex, nofollow"


def cache_header(route, mode):
    if mode == "preview":
        return "private, no-store"
    return REUSE if under(route, ASSET_FOLDERS) else REVALIDATE
