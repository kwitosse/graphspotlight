"""Post-deployment HTTPS smoke against the one approved origin. No credentials."""
import http.client
import compact
import sys
from pathlib import Path

from check_local import MISSING
from prepare import require, url_path


def smoke(site):
    http = http.client.HTTPSConnection("graphspotlight.dev", timeout=15)
    worker, = (site / "geo-maplibre/assets").glob("maplibre-gl-worker-*.js")
    targets = ["revision.txt", "robots.txt", "index.html", "docs/index.html", "docs/api/reference/index.html",
               "gallery/index.html", "storybook/index.html", "storybook/iframe.html", "storybook/index.json",
               "geo-maplibre/react/index.html", "geo-maplibre/vanilla/index.html", worker.relative_to(site).as_posix()]
    negatives = list(MISSING)
    if (site / compact.GUIDE).is_file():
        targets.extend(sorted(compact.REQUIRED))
    else:
        negatives.append("/docs/compare/")
    for name in targets + negatives:
        missing = name in negatives
        http.request("GET", name if missing else url_path(name))
        response = http.getresponse()
        body = response.read()
        require(response.status == (404 if missing else 200), f"Wrong status for {name}")
        require(response.getheader("X-Robots-Tag") == "noindex, nofollow" and
                response.getheader("Cache-Control") == "private, no-store", f"Unexpected headers for {name}")
        if not missing:
            require(body == (site / name).read_bytes(), f"Unexpected bytes at {name}")
        if name.endswith(".js") and not missing:
            require("javascript" in response.getheader("Content-Type", ""), f"Wrong worker MIME at {name}")
    http.close()


if __name__ == "__main__":
    smoke(Path(sys.argv[1]) / "public")
