"""Revision-specific public export and independent last-mile verification."""
import argparse
import compact
import launch_preview
import base64
import io
import json
import re
import tempfile
import zlib
from html import unescape
from pathlib import Path
from urllib.parse import unquote_to_bytes
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from prepare import HERE, MAX_FILE, MAX_FILES, MAX_TOTAL, digest, read_manifest, require
from site_seo import CONTROLS, indexing_mode, verify_policy

SOCIAL = re.compile(rb'(<meta (?:property="og:image"|name="twitter:image") content=")'
                    rb'https://graphspotlight\.invalid(/(?:social/(?:gallery|dependency-explorer)|blog/social/[a-z0-9-]+-[0-9a-f]{8})\.png")')
FORBIDDEN = re.compile(
    rb"sslip\.io|/workspace/scratch/|/home/(?:agent|graphspotlightci)/|/Users/[^/\s\"']+/|"
    rb"raw-exports|raw-copies|research/library-exports|graph-tool-research|"
    rb"\bkwitosse\b|graphspotlight\.invalid|docs\.example\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|"
    rb"gh[pousr]_[a-z0-9_]{30,}|github_pat_|npm_[a-z0-9]{30,}|npm install @graphspotlight|"
    rb"nunito-sans-|https?://(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)\d+\.\d+",
    re.I)
# Private names are held as digests so this public file does not disclose them.
HELD_NAMES = {(11, "8acfa4b522224e067cac5052cce3fec8ad1ef0d44ef96320cab71ca0e161c03e")}
LETTERS = re.compile(rb"[a-z]+")
SDK_INSTALL = re.compile(
    rb"\b(?:npm\s+(?:install|i|add)|pnpm\s+(?:install|i|add)|yarn\s+add|bun\s+add)"
    rb"[ \t]+[^<\r\n\"'\x60;&]*@graphspotlight", re.I)
CODE_SPANS = re.compile(rb"</?span\b[^>]*>", re.I)
SHELL_CONTINUATION = re.compile(rb"\\(?:\r?\n|\\n)")
JS_ASCII_ESCAPE = re.compile(rb"\\(?:x([0-9a-f]{2})|u00([0-9a-f]{2}))", re.I)
TEXT_SUFFIXES = (".js", ".html", ".txt", ".xml", ".svg", ".css", ".json", ".csv")
ZIP = "checked.zip"
SUMS = "checked.SHA256SUMS.txt"
SOCIAL_TAGS = 3426
SAMPLE_PDF = "eaba030d58ed91907cc5d7a26afd93be7188e4a7b098d4206911fd0b3b94356b"


# The one web font (Familjen Grotesk, SIL OFL 1.1) and the license that must sit beside it.
FONTS = {
    "public/fonts/OFL.txt": "3775f2441de413d148650ae0c5688c1065fe9db6cfc54d99eeeb92d97f832cc4",
    "public/fonts/familjen-grotesk.woff2": "414d5dfe5f3d02a327f99ad9121bd77ae931b5b754565578fb0ce4fede2de268",
}
FONT_SUFFIXES = (".woff2", ".woff", ".ttf", ".otf", ".ttc", ".eot")
# Vite writes equal pictures once, so the light and dark card of the map app share one file.
MAP_PICTURE = re.compile(r"(?:-(?:light|dark))?[.-][\w-]{8}(?=\.webp$)")
MAP_PICTURES = ["docs/assets/react-geographic-infrastructure.webp",
                "gallery/assets/react-geographic-infrastructure.webp",
                "gallery/assets/vanilla-geographic-infrastructure.webp"]


NAME = r"[\w$]+"
REACT_SOURCE_LINK = re.compile(rf"({NAME})=e=>`\$\{{{NAME}\.provenance\.repository\}}/blob/main/\$\{{e\}}`,")
DOC_SOURCE_LINK = re.compile(
    rf",({NAME})=\(e,t\)=>`\$\{{{NAME}\.provenance\.repository\}}/blob/main/"
    + re.escape(r'${e.replace(/^graph-library\//,"")}${t===void 0?"":`#L${t}`}`'))


def only_chunk(files, prefix):
    chunks = [name for name in files if re.fullmatch(re.escape(prefix) + r"[\w-]{8}\.js", name)]
    require(len(chunks) == 1, f"Expected one compiled chunk at {prefix}")
    return chunks[0]


def unlink_sources(files, react, doc):
    """Show source paths as text in the two examples that link to repository files."""
    def replace(name, pattern, replacement, expected):
        text, count = re.subn(pattern, replacement, files[name].decode())
        require(count == expected, f"Unexpected source links in {name}")
        files[name] = text.encode()

    def helper(name, pattern):
        found = pattern.findall(files[name].decode())
        require(len(found) == 1, f"Unexpected source link helper in {name}")
        replace(name, pattern, "", 1)
        return re.escape(found[0])

    link = helper(react, REACT_SOURCE_LINK)
    replace(react, rf'({NAME})\.jsx\("a",\{{href:{link}\(({NAME}\.data\.manifestPath)\),children:\2\}}\)',
            r'\1.jsx("code",{children:\2})', 2)
    link = helper(doc, DOC_SOURCE_LINK)
    replace(doc, rf'const r=document\.createElement\("a"\);r\.href={link}\(t,n\),r\.textContent=`Immutable source:',
            'const r=document.createElement("code");r.textContent=`Source path:', 1)


def correct(original, origin, profile=None):
    files = original.copy()
    alpha = profile == compact.PROFILE and compact.check_registry_status(files[compact.GETTING_STARTED])

    def edit(name, before, after):
        text = files[name].decode()
        require(text.count(before) == 1, f"Unexpected content in {name}")
        files[name] = text.replace(before, after).encode()

    tags = 0
    for name, data in original.items():
        if name.endswith(".html"):
            files[name], count = SOCIAL.subn(lambda m: m[1] + origin.encode() + m[2], data)
            require(count in (0, 2), f"Unpaired social metadata in {name}")
            tags += count
    require(tags == SOCIAL_TAGS, "Unexpected social metadata count")
    if profile == compact.PROFILE:
        feed, count = re.subn(rb"https://graphspotlight\.invalid(?=/blog/)", origin.encode(), files[compact.FEED])
        require(count == 2 * len(compact.BLOG) + 1, "Unexpected addresses in the blog feed")
        files[compact.FEED] = feed
        # The current Storybook artifact step already removes upstream fonts.
        require(not any("nunito-sans-" in name for name in files), "Unexpected font file")
        # Preserve official Markdown citations while hiding local source downloads.
        edit("preview-controls.css", 'a[href$=".md"], a[href*=".md#"]',
             f'a:not([href="{compact.SIGMA_CHANGELOG}"])[href$=".md"], a[href*=".md#"]')
    else:
        for suffix in ("regular", "italic", "bold", "bold-italic"):
            del files[f"storybook/sb-common-assets/nunito-sans-{suffix}.woff2"]
        for name in ("storybook/index.html", "storybook/iframe.html"):
            files[name], count = re.subn(rb"@font-face\s*\{[^}]*nunito-sans-[^}]*\}", b"", files[name])
            require(count == 4, f"Unexpected font declarations in {name}")
    for sub in ("", "sb-common-assets/"):
        for icon in ("favicon.svg", "favicon-wrapper.svg"):
            files["storybook/" + sub + icon] = files["favicon.svg"]
    # The map pictures show third-party map data, so none of them is shipped.
    images = sorted(MAP_PICTURE.sub("", n) for n in files if n.endswith(".webp") and "geographic-infrastructure" in n)
    require(images == MAP_PICTURES, "Unexpected map previews")
    maps = {n: data for n, data in files.items() if n.endswith(".webp") and "geographic-infrastructure" in n}
    for name in maps:
        files[name] = (HERE / "service-graph.webp").read_bytes()
    require(not set(maps.values()) & set(files.values()), "Uncleared map preview")

    # The filtered manifest pins these compiled chunks. Build hashes and minified
    # names change with every release, so locate each edit by its exact structure.
    react = only_chunk(files, "react/explorer/assets/index-")
    doc = only_chunk(files, "vanilla/documentation-references/assets/index-")
    unlink_sources(files, react, doc)
    if profile == compact.PROFILE:
        if alpha:
            repository = 'repository:"https://github.com/kwitosse/graphspotlight"'
            neutral = 'repository:"/docs/"'
            content = files[doc].decode()
            require(content.count(repository) + content.count(neutral) == 1,
                    "Unexpected Alpha documentation reference provenance")
            if repository in content:
                edit(doc, repository, neutral)
        edit(react, "Private source repository; unpublished SDK preview.",
             "Public source repository; SDK alpha available on npm." if alpha
             else "Public source repository; unpublished SDK preview.")
        # These guides now describe the public repository at source. Neither copy may fall back.
        for slug in ("dependency-explorer", "real-workflows-and-recipes"):
            chunks = [name for name in files if name.startswith("docs/assets/guides_" + slug + ".md.")
                      and name.endswith(".js") and not name.endswith(".lean.js")]
            require(len(chunks) == 1, f"Expected one hydration chunk for {slug}")
            for name in (f"docs/guides/{slug}.html", chunks[0]):
                require(b"private repository" not in files[name], f"Unexpected content in {name}")
    edit(doc, "Private repository; source links require access.",
         "Source paths identify the reviewed files. No source downloads." if profile == compact.PROFILE else
         "Private repository. Paths identify the reviewed files. No source downloads.")
    require(all(b"/blob/main/" not in files[n] for n in (doc, react)), "Private link")
    if profile != compact.PROFILE:
        for name in ("docs/getting-started/index.html", "docs/assets/getting-started_index.md.C_6U5HcT.js"):
            edit(name, "Do not copy an <code>npm install @graphspotlight/...</code> command from an old "
                 "preview page; it cannot install the current workspace packages from the public registry.",
                 "Use matching preview files from an authorized checkout. There is no public npm install for this preview.")
    return files


def checksums(tree):
    return "".join(f"{digest(data)}  {name}\n" for name, data in sorted(tree.items())).encode()


def held_name(data, names=HELD_NAMES):
    """Return whether a held name occurs inside any run of letters, ignoring case."""
    words = set(LETTERS.findall(data.lower()))
    return any(
        digest(part) == expected
        for size, expected in names
        for part in {word[i:i + size] for word in words for i in range(len(word) - size + 1)}
    )


def scan_markers(name, data, alpha=False):
    require(not FORBIDDEN.search(data) and not held_name(data), f"Held marker in {name}")
    text = name.endswith(TEXT_SUFFIXES)
    normalized = data
    if text and b"%" in data:
        normalized = unquote_to_bytes(data)
        require(not FORBIDDEN.search(normalized) and not held_name(normalized), f"Encoded marker in {name}")
    if alpha and (text or name in {"search", "navigation", "hierarchy"}):
        if b"&" in normalized:
            normalized = unescape(normalized.decode("utf-8", errors="replace")).encode()
        normalized = JS_ASCII_ESCAPE.sub(
            lambda match: bytes.fromhex((match[1] or match[2]).decode()), normalized
        )
        normalized = SHELL_CONTINUATION.sub(b" ", CODE_SPANS.sub(b"", normalized))
        require(not SDK_INSTALL.search(compact.SDK_COMMAND.sub(b"", normalized)), f"Unreviewed SDK install in {name}")


def check_fonts(tree):
    """Accept the reviewed font with its license. Any other font file is unreviewed."""
    fonts = {name: digest(data) for name, data in tree.items()
             if name.startswith("public/fonts/") or name.lower().endswith(FONT_SUFFIXES)}
    require(fonts == FONTS, "Missing, changed or unexpected font or font license")


def audit(tree, pins):
    inventory = {name: data for name, data in tree.items()
                 if re.search("license|notice|legal|third-party-modules", name, re.I)}
    require(len(inventory) == 222 and digest(checksums(inventory)) == pins["license_inventory_sha256"],
            "Missing or modified license, notice or module list")
    entries = 0
    for name, data in inventory.items():
        if name.endswith("third-party-modules.json"):
            notices = tree[name.removesuffix("third-party-modules.json") + "THIRD_PARTY_NOTICES.txt"].decode()
            for module in json.loads(data):
                require(module["name"] + "@" + module["version"] in notices and module["license"] in notices
                        and all(f["sha256"] in notices for f in module["files"]), f"Incomplete notices at {name}")
                entries += 1
    if pins.get("profile") == compact.PROFILE:
        compact.check_shared_notices(tree["public/vanilla/third-party-modules.json"],
                                     tree["public/vanilla/THIRD_PARTY_NOTICES.txt"])
        require(entries == 232, "Unexpected compact module count")
    else:
        require(entries == 165, "Unexpected module count")
    check_fonts(tree)
    for name, sha in json.loads((HERE / "synthetic-demo-assets.json").read_bytes()).items():
        require(digest(tree["public/" + name]) == sha, f"Unreviewed sample {name}")
    is_compact = pins.get("profile") == compact.PROFILE
    alpha = is_compact and compact.check_registry_status(tree["public/" + compact.GETTING_STARTED])
    install_assets = set()
    if alpha:
        chunks = [name for name in tree if compact.INSTALL_CHUNK.fullmatch(name.removeprefix("public/"))]
        require("public/" + compact.INSTALL in tree and len(chunks) == 1, "Incomplete public npm starter")
        install_assets = {"public/" + compact.INSTALL, *chunks}
    for name, data in tree.items():
        relative = name.removeprefix("public/")
        if is_compact and (relative in compact.REQUIRED or (alpha and relative == compact.INSTALL)):
            data = compact.checked_html(relative, data, alpha)
        if name in install_assets:
            data = compact.checked_install_text(name, data)
        if is_compact:
            data = compact.mask_reviewed(relative, data, alpha)
        # One Storybook example shows a PDF that was printed from its own sample data.
        require(not name.endswith(".pdf") or digest(tree[name]) == SAMPLE_PDF, f"Unreviewed PDF {name}")
        scan_markers(name, data, alpha)
        if name.endswith(TEXT_SUFFIXES):
            require(not re.search(rb"(?m)^\s*//[#@]\s*sourceMappingURL=|/\*[#@]\s*sourceMappingURL=", data),
                    f"Source map reference in {name}")
    for index in ("search", "navigation", "hierarchy"):
        content = tree[f"public/docs/api/reference/assets/{index}.js"].split(b'"')[1]
        scan_markers(index, zlib.decompress(base64.b64decode(content, validate=True)), alpha)


def package(tree, folder):
    (folder / SUMS).write_bytes(checksums(tree))
    with ZipFile(folder / ZIP, "x") as bundle:
        for name, data in sorted(tree.items()):
            info = ZipInfo(name, (2026, 12, 14, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            bundle.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)


def verify(folder, pins, stage=None):
    archive, manifest = folder / ZIP, folder / SUMS
    require(archive.stat().st_size <= 48 * 1024**2 and manifest.stat().st_size <= 4 * 1024**2,
            "Oversized export")
    payload, sums = archive.read_bytes(), manifest.read_bytes()
    require(digest(payload) == pins["export_sha256"], "Unreviewed ZIP")
    require(digest(sums) == pins["export_manifest_sha256"], "Unreviewed export manifest")
    tree = {}
    with ZipFile(io.BytesIO(payload)) as bundle:
        members = bundle.infolist()
        require(len(members) == pins["export_entries"] <= MAX_FILES + 1, "File count")
        require(sum(m.file_size for m in members) == pins["export_bytes"] <= MAX_TOTAL, "Total size")
        for item in members:
            name = item.filename
            require(name not in tree and (name.startswith("public/") or name == "wrangler.json")
                    and item.external_attr >> 16 == 0o100644 and 0 <= item.file_size <= MAX_FILE,
                    "Unexpected ZIP member")
            tree[name] = bundle.read(item)
    require(checksums(tree) == sums, "Inconsistent contents")
    files = {n[7:]: data for n, data in tree.items() if n.startswith("public/")}
    mode = indexing_mode(pins)
    assets = {n: data for n, data in files.items() if n not in CONTROLS}
    read_manifest(checksums(assets), pins.get("profile"), preview_sha256=pins.get("preview_sha256"))
    launch_preview.validate(assets, pins)
    require(assets["revision.txt"] == (pins["revision"] + "\n").encode(), "Stale export")
    verify_policy(files, mode)
    require(tree["wrangler.json"] == (HERE / "worker.json").read_bytes(), "Control files changed")
    config = json.loads(tree["wrangler.json"])
    require(config == dict(name="graphspotlight-site", compatibility_date="2026-06-01",
                           workers_dev=False, preview_urls=False,
                           assets=dict(directory="./public", html_handling="auto-trailing-slash",
                                       not_found_handling="404-page")), "Unexpected Worker configuration")
    if stage:
        paths = [stage / "wrangler.json", stage / "public", *(stage / "public").rglob("*")]
        require(not any(p.is_symlink() or not (p.is_file() or p.is_dir()) for p in paths), "Unsafe stage")
        require({p.relative_to(stage).as_posix(): digest(p.read_bytes()) for p in paths if p.is_file()}
                == {n: digest(d) for n, d in tree.items()}, "Changed staged assets")
    audit(tree, pins)
    return tree


def extract(folder, pins, output):
    require(not output.exists() and not output.is_symlink(), "Use a fresh stage")
    tree = verify(folder, pins)
    with tempfile.TemporaryDirectory(dir=output.parent) as scratch:
        stage = Path(scratch) / "site"
        for name, data in tree.items():
            target = stage / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        stage.rename(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--extract", type=Path)
    action.add_argument("--check", type=Path)
    args = parser.parse_args()
    reviewed = json.loads((HERE / "reviewed.json").read_bytes())
    if args.extract:
        extract(args.folder, reviewed, args.extract)
    else:
        verify(args.folder, reviewed, args.check)
    print("Verified", reviewed["revision"], reviewed["export_sha256"])
