"""Post-deployment HTTPS smoke against the one approved origin. No credentials."""
import http.client
import compact
import launch_preview
import re
import sys
import time
from pathlib import Path

from check_local import MISSING
from prepare import require, url_path
from site_seo import PAGES, cache_header, redirects, robots_header


# Cloudflare Web Analytics is on for this zone: the edge adds this one tag before </body>.
BEACON = re.compile(rb'<script type="module" src="https://static\.cloudflareinsights\.com/beacon\.min\.js/'
                    rb'[0-9a-z]+"(?: (?:integrity|data-cf-beacon|crossorigin)(?:="[^"<>]*"|=\'[^\'<>]*\')?)*'
                    rb'></script>\n?(?=</body>)')


def without_beacon(name, body):
    """Remove at most one analytics tag from a page. Every other byte must still match the release."""
    return BEACON.sub(b"", body, count=1) if name.endswith(".html") else body


def difference(name, expected, body, ray):
    """Say what the edge returned instead, without printing a whole page."""
    start = next((i for i, (a, b) in enumerate(zip(expected, body)) if a != b), min(len(expected), len(body)))
    return (f"Unexpected bytes at {name}: got {len(body)} bytes, expected {len(expected)}, cf-ray {ray}, "
            f"first difference at byte {start}: {body[start:start + 200]!r}")


def smoke(site):
    connection = http.client.HTTPSConnection("graphspotlight.dev", timeout=15)
    worker, = (site / "geo-maplibre/assets").glob("maplibre-gl-worker-*.js")
    targets = ["revision.txt", "robots.txt", "index.html", "docs/index.html", "docs/api/reference/index.html",
               "gallery/index.html", "storybook/index.html", "storybook/iframe.html", "storybook/index.json",
               "geo-maplibre/react/index.html", "geo-maplibre/vanilla/index.html", worker.relative_to(site).as_posix()]
    # One file with a content hash in its name, which browsers may keep for a day.
    targets.extend(path.relative_to(site).as_posix() for path in sorted((site / "docs/assets").glob("*.css"))[:1])
    mode = "launch" if (site / "sitemap.xml").is_file() else "preview"
    negatives = [route for route in MISSING if mode == "preview" or route != "/sitemap.xml"]
    if mode == "launch":
        targets = sorted(set(targets) | PAGES | {"sitemap.xml", "social/gallery.png",
                                                        "social/dependency-explorer.png"})
    if (site / launch_preview.ASSET).is_file():
        targets.append(launch_preview.ASSET)
    if (site / compact.GUIDE).is_file():
        targets.extend(sorted(compact.REQUIRED))
    else:
        negatives.append("/docs/compare/")
    for name in targets + negatives:
        missing = name in negatives
        route = name if missing else url_path(name)
        status = 404 if missing else 200
        connection.request("GET", route)
        response = connection.getresponse()
        body = response.read()
        require(response.status == status, f"Wrong status for {name}")
        require(response.getheader("X-Robots-Tag") == robots_header(route, mode) and
                response.getheader("Cache-Control") == cache_header(route, mode), f"Unexpected headers for {name}")
        if not missing:
            expected = (site / name).read_bytes()
            body = without_beacon(name, body)
            require(body == expected, difference(name, expected, body, response.getheader("CF-Ray")))
        if name == launch_preview.ASSET:
            require(response.getheader("Content-Type", "").split(";")[0] == launch_preview.MIME,
                    "Wrong preview MIME")
        if name == "sitemap.xml":
            require("xml" in response.getheader("Content-Type", ""), "Wrong sitemap MIME")
        if name in {"social/gallery.png", "social/dependency-explorer.png"}:
            require(response.getheader("Content-Type", "").startswith("image/png"), f"Wrong image MIME at {name}")
        if name.endswith(".js") and not missing:
            require("javascript" in response.getheader("Content-Type", ""), f"Wrong worker MIME at {name}")
    if mode == "launch":
        for alias, target in redirects().items():
            query = "?ref=seo"
            connection.request("GET", alias + query)
            response = connection.getresponse()
            response.read()
            require(response.status == 301 and response.getheader("Location") == target + query,
                    f"Unexpected canonical redirect for {alias}")
            require(response.getheader("X-Robots-Tag") is None and
                    response.getheader("Cache-Control") == cache_header(alias, mode),
                    f"Unexpected headers for alias {alias}")
    connection.close()


def wait_until_live(site, attempts=13, delay=10):
    """Repeat the complete check while the edge may still serve the previous version."""
    for attempt in range(1, attempts + 1):
        try:
            return smoke(site)
        except (ValueError, OSError, http.client.HTTPException) as error:
            if attempt == attempts:
                raise
            print(f"Attempt {attempt} of {attempts}: {error or type(error).__name__}. "
                  f"Repeating every check in {delay} seconds.", flush=True)
            time.sleep(delay)


if __name__ == "__main__":
    wait_until_live(Path(sys.argv[1]) / "public")
