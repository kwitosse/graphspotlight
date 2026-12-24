"""Check the exact staged bytes through Wrangler's loopback server only."""
import http.client
import compact
import launch_preview
import sys
from pathlib import Path
from urllib.parse import quote, urlsplit, urljoin

from prepare import digest, require, url_path
from site_seo import PAGES, cache_header, redirects, robots_header

MISSING = (
    "/media/other.mp4", "/media/push.mp3", "/media/source.zip",
    "/source/", "/source-viewer.js", "/docs/getting-started/react.md", "/docs/compare/unreviewed",
    "/docs/decisions/", "/docs/launch-checklist.html", "/docs/api/reference/media/main.ts",
    "/vanilla/first-graph/source.tar", "/geo-maplibre/source.tar", "/storybook/coverage.json",
    "/storybook/project.json", "/storybook/assets/iframe.js.map", "/storybook/.storybook/manager.ts",
    "/evidence/", "/research/", "/raw/", "/sitemap.xml", "/wrangler.json", "/receipt.json",
    "/_headers", "/_redirects", "/PUBLIC-PREVIEW-SHA256SUMS", "/missing/deep/link",
    "/blog/missing", "/blog/demos/missing", "/docs/migrations/missing",
)


def check(manifest):
    files = {}
    for line in manifest.read_text().splitlines():
        sha, path = line.split("  ")
        if path.startswith("public/") and path not in {"public/_headers", "public/_redirects"}:
            files[path[7:]] = sha
    mode = "launch" if "sitemap.xml" in files else "preview"
    aliases = redirects() if mode == "launch" else {}
    client = http.client.HTTPConnection("127.0.0.1", 8787, timeout=20)

    def request(route, status, asset=None):
        client.request("GET", route, headers={"Sec-Fetch-Mode": "navigate" if asset is None or
                                              asset.endswith(".html") else "cors"})
        response = client.getresponse()
        body = response.read()
        require(response.status == status, f"{route} returned {response.status}, expected {status}")
        require(response.getheader("X-Robots-Tag") == robots_header(route, mode),
                f"Unexpected indexing header at {route}")
        require(response.getheader("Cache-Control") == cache_header(route, mode), f"{route} lost Cache-Control")
        if asset:
            require(digest(body) == files[asset], f"Wrong content at {route}")
            if asset == launch_preview.ASSET:
                require(response.getheader("Content-Type", "").split(";")[0] == launch_preview.MIME,
                        "Wrong preview MIME")
            if asset == "sitemap.xml":
                require("xml" in response.getheader("Content-Type", ""), "Wrong sitemap MIME")
            if asset.endswith(".js"):
                require("javascript" in response.getheader("Content-Type", ""), f"Wrong JS MIME at {route}")
        return response.getheader("Location")

    for name in files:
        route = quote(url_path(name))
        if route != url_path(name):
            require(request(url_path(name), 307) == route, f"Unexpected URL encoding for {name}")
        request(route, 200, name)
    deep_links = {
        "/docs": "docs/index.html",
        "/docs/api/reference/index.html": "docs/api/reference/index.html",
        "/docs/getting-started/react.html": "docs/getting-started/react.html",
        "/gallery/index.html?q=mouse": "gallery/index.html",
        "/storybook?path=/story/visuals-demos--vanilla-waterpipe": "storybook/index.html",
        "/storybook/iframe.html?id=visuals-demos--vanilla-waterpipe&viewMode=story": "storybook/iframe.html",
        "/geo-maplibre/react/index.html": "geo-maplibre/react/index.html",
        "/geo-maplibre/vanilla/index.html": "geo-maplibre/vanilla/index.html",
    }
    if compact.GUIDE in files:
        deep_links.update({"/" + n: n for n in compact.REQUIRED})
    for route, name in deep_links.items():
        query = urlsplit(route).query
        target = url_path(name) + ("?" + query if query else "")
        for _ in range(2):
            if route == target:
                break
            location = request(route, 301 if urlsplit(route).path in aliases else 307)
            require(location and location.startswith("/") and not location.startswith("//"), route)
            route = urljoin(route, location)
            require(urlsplit(route).query == query, f"Lost query for {name}")
        require(route == target, f"Unexpected redirect for {name}")
        request(route, 200, name)
    if mode == "launch":
        for alias, target in aliases.items():
            query = "?ref=seo&mode=check"
            location = request(alias + query, 301)
            require(location == target + query, f"Incorrect permanent redirect for {alias}: {location}")
        for name in PAGES:
            request(url_path(name) + "?ref=seo", 200, name)
    missing = tuple(route for route in MISSING if mode == "preview" or route != "/sitemap.xml")
    if compact.GUIDE not in files:
        missing += ("/docs/compare/",)
    for route in missing:
        request(route, 404, "docs/404.html" if route.startswith("/docs/") else "404.html")
    client.close()
    print(f"Verified {len(files)} assets, {len(deep_links)} deep links, {len(aliases)} permanent aliases, {len(missing)} HTTP 404s")


if __name__ == "__main__":
    check(Path(sys.argv[1]))
