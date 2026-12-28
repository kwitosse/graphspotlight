"""Prepare a closed, asset-only Wrangler input from a reviewed, filtered release."""
import argparse
import compact
import launch_preview
import hashlib
import io
import json
import re
import tarfile
import tempfile
from pathlib import Path

from site_seo import HEADERS, PREVIEW_ROBOTS, ROBOTS, enable_launch, indexing_mode, url_path

HERE = Path(__file__).resolve().parent
MAX_FILES = 20_000
MAX_FILE = 25 * 1024 * 1024
MAX_TOTAL = 200 * 1024 * 1024  # Existing local archive safety budget.
REQUIRED = {
    "index.html", "404.html", "revision.txt", "robots.txt",
    "docs/index.html", "docs/404.html", "docs/getting-started/react.html",
    "docs/api/reference/index.html", "gallery/index.html",
    "storybook/index.html", "storybook/iframe.html", "storybook/index.json",
    "storybook/api-index.json", "geo-maplibre/react/index.html",
    "geo-maplibre/vanilla/index.html", "geo-maplibre/recipes/react/edges.csv",
    "geo-maplibre/recipes/react/nodes.csv", "geo-maplibre/recipes/vanilla/graph.json",
    "geo-maplibre/recipes/vanilla/map-source.png", "geo-maplibre/recipes/react/map-source.png",
}
SUFFIXES = {".html", ".js", ".txt", ".webp", ".css", ".json", ".svg", ".woff2", ".png", ".csv", ".xml", ".pdf"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def origin(value):
    # No credentials, port, path, query, fragment, HTML or non-ASCII host.
    label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    require(len(value) <= 261 and re.fullmatch(rf"https://(?:{label}\.)+[a-z]{{2,63}}", value),
            "Expected a lowercase HTTPS origin without trailing slash")
    return value


def read_manifest(data, profile=None, *, preview_sha256=None):
    require(profile in (None, compact.PROFILE), "Unrecognized website profile")
    files = {}
    for line in data.decode("ascii").splitlines():
        match = re.fullmatch(r"([0-9a-f]{64})  ([\w@+./-]+)", line, re.ASCII)
        require(match, "Malformed manifest")
        sha, name = match.groups()
        require(all(s and not s.startswith(".") for s in name.split("/")), "Unsafe path")
        preview = (profile == compact.PROFILE and name == launch_preview.ASSET
                   and sha == preview_sha256 == launch_preview.DIGEST)
        require(name not in files and (Path(name).suffix in SUFFIXES or preview), f"Unexpected file {name}")
        require(not name.startswith(("source/", "research/", "raw/", "evidence/"))
                and (name != compact.STATUS or profile == compact.PROFILE)
                and name.casefold() != "docs/compare.html"
                and (not name.casefold().startswith("docs/compare/") or
                     (profile == compact.PROFILE and name in {*compact.COMPARE, compact.BENCHMARKS}))
                and name not in {"storybook/coverage.json", "storybook/project.json", "source-viewer.js"},
                f"Held path {name}")
        files[name] = sha
    require(len(files) <= MAX_FILES, "Too many assets")
    require(REQUIRED <= files.keys(), f"Missing entry points {REQUIRED - files.keys()}")
    require(len({url_path(name) for name in files}) == len(files), "Ambiguous route")
    if profile == compact.PROFILE:
        require(compact.REQUIRED <= files.keys(), "Incomplete compact website")
    return files


def _stage_filtered(archive, manifest, output, reviewed, canonical=None):
    if canonical is not None:
        origin(canonical)
    revision = reviewed["revision"]
    require(re.fullmatch("[0-9a-f]{40}", revision), "Expected full source revision")
    require(not output.exists() and not output.is_symlink(), "Use a fresh output directory")
    require(archive.stat().st_size <= MAX_TOTAL, "Archive too large")
    payload = archive.read_bytes()
    hashes = manifest.read_bytes()
    require(digest(payload) == reviewed["archive_sha256"], "Unreviewed archive")
    require(digest(hashes) == reviewed["manifest_sha256"], "Unreviewed manifest")
    expected = read_manifest(hashes, reviewed.get("profile"))
    names = set()
    assets = {}
    total = pages = links = 0
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as scratch:
        stage = Path(scratch) / "stage"
        root = stage / "public"
        root.mkdir(parents=True)
        with tarfile.open(fileobj=io.BytesIO(payload), mode="r|gz") as tar:
            for item in tar:
                name = item.name.removeprefix("./")
                require(name not in names and len(names) < 2 * MAX_FILES, "Duplicate or excess member")
                names.add(name)
                if item.isdir():
                    require(name == "." or all(p and not p.startswith(".") for p in name.split("/")),
                            "Unsafe directory")
                    continue
                require(item.isfile() and not item.issparse() and name in expected, "Unexpected member")
                require(0 <= item.size <= MAX_FILE and total + item.size <= MAX_TOTAL, "Size limit")
                data = tar.extractfile(item).read()
                require(digest(data) == expected[name], f"Wrong digest for {name}")
                if name.endswith(".html"):
                    pages += 1
                    require(data.count(ROBOTS) == 1 and not re.search(rb'''<link\b[^>]*\brel\s*=\s*["']?canonical\b''', data, re.I),
                            f"Unexpected indexing metadata in {name}")
                    if canonical and not name.startswith("storybook/") and Path(name).name != "404.html":
                        link = f'<link rel="canonical" href="{canonical}{url_path(name)}">'
                        data = data.replace(ROBOTS, ROBOTS + link.encode())
                        links += 1
                total += len(data)
                require(len(data) <= MAX_FILE and total <= MAX_TOTAL, "Generated asset too large")
                target = root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
                assets[name] = digest(data)
        require(assets.keys() == expected.keys(), "Missing archive members")
        require((root / "revision.txt").read_bytes() == (revision + "\n").encode(), "Wrong revision")
        require((root / "robots.txt").read_bytes() == PREVIEW_ROBOTS, "Wrong robots policy")
        require("visuals-demos--vanilla-waterpipe" in json.loads((root / "storybook/index.json").read_bytes())["entries"],
                "Missing Waterpipe deep link")
        require(json.loads((root / "storybook/api-index.json").read_bytes())["revision"] == revision,
                "Stale Storybook API")
        workers = list((root / "geo-maplibre/assets").glob("maplibre-gl-worker-*.js"))
        require(len(workers) == 1 and any(workers[0].name.encode() in p.read_bytes()
                                        for p in workers[0].parent.glob("map-source-readiness-*.js")),
                "Missing MapLibre worker reference")
        (root / "_headers").write_bytes(HEADERS)
        config = (HERE / "worker.json").read_bytes()
        receipt = dict(reviewed, origin=canonical, pages=pages, canonicals=links, files=len(assets),
                       bytes=total, worker=workers[0].relative_to(root).as_posix(),
                       config_sha256=digest(config), headers_sha256=digest(HEADERS))
        (stage / "receipt.json").write_text(json.dumps(dict(receipt, assets=assets), sort_keys=True) + "\n")
        stage.rename(output)
    return receipt


def build(archive, manifest, output, reviewed, canonical=None, *, preview=None):
    from public_export import SOCIAL_TAGS, correct, package, verify

    require(not output.exists() and not output.is_symlink(), "Use a fresh output directory")
    require(canonical in (None, reviewed["origin"]), "Unreviewed origin")
    mode = indexing_mode(reviewed)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as scratch:
        stage = Path(scratch) / "stage"
        receipt = _stage_filtered(archive, manifest, stage, reviewed, reviewed["origin"])
        root = stage / "public"
        original = {p.relative_to(root).as_posix(): p.read_bytes()
                    for p in root.rglob("*") if p.is_file()}
        files = correct(original, reviewed["origin"], reviewed.get("profile"))
        files = launch_preview.include(files, reviewed, preview)
        if mode == "launch":
            files = enable_launch(files)
        for name in original.keys() - files.keys():
            (root / name).unlink()
        for name, data in files.items():
            if original.get(name) != data:
                (root / name).parent.mkdir(parents=True, exist_ok=True)
                (root / name).write_bytes(data)
        (stage / "wrangler.json").write_bytes((HERE / "worker.json").read_bytes())
        tree = {"public/" + name: data for name, data in files.items()}
        tree["wrangler.json"] = (stage / "wrangler.json").read_bytes()
        package(tree, stage)
        verify(stage, reviewed, stage)
        assets = {name: digest(data) for name, data in files.items() if name != "_headers"}
        receipt.update(files=len(assets), bytes=sum(len(files[n]) for n in assets), social_tags=SOCIAL_TAGS)
        if mode == "launch":
            receipt.update(indexing=mode, headers_sha256=digest(files["_headers"]))
        (stage / "receipt.json").write_text(json.dumps(dict(receipt, assets=assets), sort_keys=True) + "\n")
        stage.rename(output)
    return receipt


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--origin", type=origin)
    parser.add_argument("--preview", type=Path)
    args = parser.parse_args()
    print(json.dumps(build(args.archive, args.manifest, args.output,
                           json.loads((HERE / "reviewed.json").read_text()), args.origin, preview=args.preview), indent=2))
