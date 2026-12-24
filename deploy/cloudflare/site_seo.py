"""Indexing policy for already reviewed Cloudflare website assets."""
from html import escape, unescape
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
# Wrangler's exact "/" header block does not detach a wildcard rule at the
# root. Match non-root paths for the indexing header and keep caching global.
LAUNCH_HEADERS = b"""/*
  Cache-Control: private, no-store
  X-Content-Type-Options: nosniff

/:file
  X-Robots-Tag: noindex, nofollow

/:directory/*
  X-Robots-Tag: noindex, nofollow
"""
FOLDERS = ("/blog/", "/docs/migrations/")
FOLDER_HEADERS = b"""
/blog/*
  ! X-Robots-Tag

/blog/demos/*
  X-Robots-Tag: noindex, nofollow

/docs/migrations/*
  ! X-Robots-Tag
"""
CONTROLS = {"_headers", "_redirects", "sitemap.xml"}

# Explicit page-level approval. Adding a file to the public archive does not
# add a search landing page. Review search intent and page content together.
PAGES = {
    "index.html": (
        "GraphSpotlight | Graph Visualization SDK for TypeScript and React",
        "Build interactive node-link graphs for dependency maps and network exploration using a TypeScript SDK with a Canvas renderer. Try the demos or build from source.",
    ),
    "gallery/index.html": (
        "Interactive Graph Visualization Examples | GraphSpotlight",
        "Explore working Canvas and MapLibre examples for dependency graphs, network outages and geographic infrastructure.",
    ),
    "docs/index.html": (
        "Graph Visualization Developer Guides | GraphSpotlight",
        "Learn to load nodes and edges, choose a layout and build an interactive network graph in JavaScript, TypeScript or React.",
    ),
    "docs/getting-started/index.html": (
        "Getting Started with the GraphSpotlight SDK",
        "Build your first Canvas network graph with TypeScript or React. Get the full preview SDK from the public source checkout or matching tarballs.",
    ),
    "docs/getting-started/react.html": (
        "Build a Network Graph in React | GraphSpotlight",
        "Render an interactive node-link graph in React with the Graph component, typed node and edge data, and selection callbacks.",
    ),
    "docs/getting-started/vanilla.html": (
        "Build a Network Graph in JavaScript or TypeScript | GraphSpotlight",
        "Mount an interactive Canvas graph from nodes and edges, handle selection and update the graph from a plain JavaScript or TypeScript app.",
    ),
    "docs/project-status.html": (
        "SDK Preview and npm Availability | GraphSpotlight",
        "Check GraphSpotlight alpha status, individual npm prereleases and source-based setup for the complete TypeScript graph visualization SDK.",
    ),
    "docs/concepts/how-it-works.html": (
        "Graph Engine, Canvas Renderer and Layouts | GraphSpotlight",
        "See how GraphSpotlight's graph model, Canvas renderer, layouts and framework bindings work together in an embedded app.",
    ),
    "docs/examples/index.html": (
        "Graph Visualization Code Examples | GraphSpotlight",
        "Find runnable SDK examples for interactive graphs, layouts and application workflows, with links to developer guides and live demos.",
    ),
    "docs/guides/layouts.html": (
        "Choose a Layout for a Network Graph | GraphSpotlight",
        "Choose a circular, grid, force or hierarchical layout for your graph and learn when to preserve positions as data changes.",
    ),
    "docs/guides/dependency-explorer.html": (
        "Build a Software Dependency Graph Explorer | GraphSpotlight",
        "Use the dependency explorer example to trace package relationships, highlight neighboring nodes and inspect dependencies in React.",
    ),
    "docs/guides/geographic-infrastructure.html": (
        "Visualize Infrastructure Networks on MapLibre | GraphSpotlight",
        "Plot network topology over a MapLibre basemap and explore routes and dependencies in a geographic infrastructure demo.",
    ),
    "docs/compare/index.html": (
        "Compare JavaScript Graph Visualization Libraries | GraphSpotlight",
        "Compare GraphSpotlight, yFiles for HTML, Ogma, React Flow, Sigma.js and Cytoscape.js by workflow, integration and licensing.",
    ),
    "docs/compare/yfiles.html": (
        "GraphSpotlight vs. yFiles for HTML | SDK Comparison",
        "Compare GraphSpotlight and yFiles for HTML for dependency investigation, diagram editing, SDK licensing and integration effort.",
    ),
    "docs/compare/ogma.html": (
        "GraphSpotlight vs. Linkurious Ogma | SDK Comparison",
        "Compare GraphSpotlight and Linkurious Ogma for embedded graph exploration, grouping, WebGL, SDK licensing and integration effort.",
    ),
    "docs/compare/react-flow.html": (
        "GraphSpotlight vs. React Flow | SDK Comparison",
        "Compare an embedded network graph explorer with a React node editor. Review layout, editing and integration tradeoffs for each workflow.",
    ),
    "docs/compare/sigma.html": (
        "GraphSpotlight vs. Sigma.js | SDK Comparison",
        "Compare the GraphSpotlight Canvas SDK and the Sigma.js WebGL renderer for interactive network exploration and data integration.",
    ),
    "docs/compare/cytoscape.html": (
        "GraphSpotlight vs. Cytoscape.js | SDK Comparison",
        "Compare GraphSpotlight and Cytoscape.js for interactive network exploration, layouts, graph analysis and application integration.",
    ),
    "docs/api/README.html": (
        "GraphSpotlight API Overview and Package Entry Points",
        "Find the documented entry points for the graph engine, renderer, layouts, interactions, adapters and framework bindings.",
    ),
    "docs/api/reference/index.html": (
        "GraphSpotlight TypeScript API Reference",
        "Browse the generated TypeScript API reference for GraphSpotlight SDK modules, exported types and function signatures.",
    ),
}
PAGES.update({
    "playground/index.html": (
        "Graph Maker: Turn CSV, JSON or Mermaid into a Graph | GraphSpotlight",
        "Paste text, CSV, JSON or a Mermaid flowchart to draw an interactive graph. Adjust the look, copy the code for React, Vue or TypeScript, or share a link.",
    ),
    "docs/migrations/index.html": (
        "Move to GraphSpotlight from Another Graph Library | GraphSpotlight",
        "Pick the migration guide for React Flow, Cytoscape.js or vis-network, with side-by-side code and converters for your graph data.",
    ),
    "docs/migrations/react-flow.html": (
        "Move a Network Graph from React Flow | GraphSpotlight",
        "Map React Flow nodes, edges, events and options to GraphSpotlight. Compare before and after code, and see which editor features have no counterpart.",
    ),
    "docs/migrations/cytoscape.html": (
        "Move a Network Graph from Cytoscape.js | GraphSpotlight",
        "Map Cytoscape.js elements, styles, layouts and events to GraphSpotlight, with before and after code and a converter for your data.",
    ),
    "docs/migrations/vis-network.html": (
        "Move a Network Graph from vis-network | GraphSpotlight",
        "Map vis-network data sets, options and events to GraphSpotlight, with before and after code and a converter for your data.",
    ),
    "react/npm-explorer/index.html": (
        "npm Dependency Explorer: See What a Package Installs | GraphSpotlight",
        "Type an npm package to see everything it installs, why each package is there, how much it adds, and which ones are deprecated or installed twice.",
    ),
    "docs/guides/npm-explorer.html": (
        "Build an npm Dependency Explorer in React | GraphSpotlight",
        "See how a React example resolves npm packages in the browser and draws them as an interactive graph with paths, sizes and duplicate versions.",
    ),
    "react/repo-map/index.html": (
        "Code Map: See Any GitHub Repository as a Graph | GraphSpotlight",
        "Enter a public GitHub repository or open a local folder to see its files, imports, import cycles and everything a change to one file could reach.",
    ),
    "docs/guides/repo-map.html": (
        "Build a Code Map of a GitHub Repository in React | GraphSpotlight",
        "See how a React example reads a repository in the browser, finds imports in ten languages and draws files as nested circles with bundled lines.",
    ),
    "react/agent-replay/index.html": (
        "Agent Replay: Watch an AI Coding Agent Work | GraphSpotlight",
        "Play the run of a coding agent as a growing graph of steps, tool calls, subagents and files. Open your own Claude Code session in your browser.",
    ),
    "docs/guides/agent-replay.html": (
        "Replay an AI Agent Run as a Graph in React | GraphSpotlight",
        "See how a React example turns a Claude Code session into a growing graph with a time slider, a camera that follows and details for every step.",
    ),
    compact.ROADMAP: (
        "Roadmap: What Comes Next | GraphSpotlight",
        "See what we are building for the next GraphSpotlight alpha, what comes later and which ideas you can vote for.",
    ),
    "docs/migrations/graphology.html": (
        "Show a Graphology Graph in GraphSpotlight | GraphSpotlight",
        "Render and explore a network that your app keeps in Graphology, for example behind a Sigma.js view, and hand changes back to it.",
    ),
    "docs/migrations/atomic-batches.html": (
        "Import Nodes and Edges in One Atomic Step | GraphSpotlight",
        "Add several nodes and edges to a graph in one step that either succeeds completely or changes nothing.",
    ),
})
# Blog pages carry their own reviewed title, description and card.
PAGES.update(dict.fromkeys(compact.BLOG))
BLOG_CARD = re.compile(r"(?:https://graphspotlight\.(?:dev|invalid))?(/blog/social/[a-z0-9-]+-[0-9a-f]{8}\.png)")
ALPHA_PAGES = {
    "index.html": (
        PAGES["index.html"][0],
        "Install the GraphSpotlight npm alpha or try interactive TypeScript and React examples for Canvas dependency maps and network exploration.",
    ),
    compact.GETTING_STARTED: (
        PAGES[compact.GETTING_STARTED][0],
        f"Install GraphSpotlight {compact.ALPHA_VERSION.decode()} from npm and build your first Canvas network graph with TypeScript or React.",
    ),
    compact.STATUS: (
        "GraphSpotlight Alpha Status and npm Availability",
        f"See which workflows the GraphSpotlight npm alpha supports. All 23 SDK packages are available at {compact.ALPHA_VERSION.decode()}.",
    ),
}
SOCIAL = {
    "/social/gallery.png": "GraphSpotlight highlights the services connected to Checkout",
    "/social/dependency-explorer.png": "GraphSpotlight workspace package dependency graph",
}
HEAD = re.compile(rb"(<head\b[^>]*>)(.*?)(</head\s*>)", re.I | re.S)
TITLE = re.compile(rb"<title\b[^>]*>.*?</title\s*>", re.I | re.S)
TAG = re.compile(rb"<(?:meta|link)\b[^>]*>", re.I)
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


def launch_controls():
    urls = sorted(url_path(name) for name in PAGES)
    aliases = redirects()
    # One rule covers each folder in which every page is approved: Cloudflare reads at most 100 header rules.
    exceptions = sorted(route for route in (set(urls) | aliases.keys()) - {"/"}
                        if not route.startswith(FOLDERS))
    return {
        "_headers": LAUNCH_HEADERS + "".join(
            f"\n{url}\n  ! X-Robots-Tag\n" for url in exceptions
        ).encode() + FOLDER_HEADERS,
        "_redirects": "".join(f"{alias} {target} 301\n" for alias, target in aliases.items()).encode(),
        "robots.txt": f"User-agent: *\nDisallow:\nSitemap: {ORIGIN}/sitemap.xml\n".encode(),
        "sitemap.xml": (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            + "".join(f"  <url><loc>{ORIGIN}{escape(url)}</loc></url>\n" for url in urls)
            + "</urlset>\n"
        ).encode(),
    }


def page_meta(data):
    """Read the title, description and card that a blog page declares for itself."""
    head = HEAD.search(data)
    title = TITLE.search(head[2]) if head else None
    if not title:
        raise ValueError("Expected one page title")
    meta = {}
    for tag in TAG.findall(head[2]):
        attrs = {key.lower(): (a or b or c).decode() for key, a, b, c in ATTR.findall(tag)}
        meta.setdefault(attrs.get(b"name") or attrs.get(b"property"), unescape(attrs.get(b"content", "")))
    text = unescape(re.sub(rb"<[^>]*>", b"", title[0]).decode())
    if not text or not meta.get("description"):
        raise ValueError("Missing title or description")
    card = BLOG_CARD.fullmatch(meta.get("og:image", ""))
    return text, meta["description"], (card[1], meta.get("og:image:alt")) if card else None


def social_tags(files, name, title, description, url, card=None):
    image = card[0] if card else "/social/gallery.png" if name in {*compact.SHOWCASES, compact.EXAMPLES} else "/social/dependency-explorer.png"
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


def launch_html(files, name):
    """Replace the controlled head metadata with one set of launch values."""
    onboarding = files.get(compact.GETTING_STARTED, b"")
    card = None
    if name in compact.BLOG:
        title, description, card = page_meta(files[name])
        if (card is None) != (name == "blog/index.html"):
            raise ValueError(f"Unexpected card in {name}")
    else:
        title, description = ALPHA_PAGES.get(name, PAGES[name]) if compact.has_npm_alpha(onboarding) else PAGES[name]
    url = ORIGIN + url_path(name)
    tags = (
        f'<title>{escape(title)}</title><meta name="description" content="{escape(description)}">'
        f'<link rel="canonical" href="{url}">'
        + social_tags(files, name, title, description, url, card)
    ).encode()

    def remove_seo(match):
        attrs = {key.lower(): a or b or c for key, a, b, c in ATTR.findall(match[0])}
        keys = (attrs.get(b"name", b"").lower(), attrs.get(b"property", b"").lower())
        if any(k in {b"description", b"robots", b"googlebot", b"bingbot"}
               or k.startswith((b"og:", b"twitter:")) for k in keys):
            return b""
        if b"canonical" in attrs.get(b"rel", b"").lower().split():
            return b""
        return match[0]

    def replace_head(match):
        body, count = TITLE.subn(b"", match[2])
        if count != 1:
            raise ValueError(f"Expected one page title in {name}")
        return match[1] + TAG.sub(remove_seo, body) + tags + match[3]

    data, count = HEAD.subn(replace_head, files[name])
    if count != 1:
        raise ValueError(f"Expected one page head in {name}")
    return data


def launch_pages(files):
    missing = PAGES.keys() - files.keys()
    if missing:
        raise ValueError(f"Missing approved search pages: {sorted(missing)}")
    posts = {name for name in files if name.startswith("blog/") and name.endswith(".html")
             and not name.startswith("blog/demos/")}
    if posts != compact.BLOG.keys():
        raise ValueError(f"Unreviewed blog pages: {sorted(posts ^ compact.BLOG.keys())}")
    # One header rule opens this folder, so every page in it needs its own approval.
    guides = {name for name in files if name.startswith("docs/migrations/") and name.endswith(".html")}
    if guides - PAGES.keys():
        raise ValueError(f"Unreviewed migration pages: {sorted(guides - PAGES.keys())}")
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


def robots_header(route, mode, status):
    if mode == "launch" and status == 301:
        return None
    if mode == "launch" and status == 200 and route.partition("?")[0] in {url_path(name) for name in PAGES}:
        return None
    # A folder rule also reaches missing pages. The error page itself keeps its noindex tag.
    if mode == "launch" and route.startswith(FOLDERS) and not route.startswith("/blog/demos/"):
        return None
    return "noindex, nofollow"
