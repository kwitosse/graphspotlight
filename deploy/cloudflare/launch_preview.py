"""One synchronized clip, supplied privately at release time. No media in the input tar."""
from hashlib import sha256
from pathlib import Path

ASSET = "media/launch-preview.mp4"
MIME = "video/mp4"
SIZE = 3_523_114
DIGEST = "a2924bccbd5862f6a299b0ea4d5b2803cca2b15e8cf13ed374a9c6625f09079e"
CREDITS = {"https://youtu.be/k0wuwEDkgbY", "https://onsound.eu/", "https://onsound.eu/licensing/"}
FRAGMENT = Path(__file__).with_name("launch-preview.html").read_bytes()
MARKER = b'<section class="showcase" aria-labelledby="showcase-title">'


def validate(files, pins):
    home = files["index.html"]
    if "preview_sha256" not in pins:
        if ASSET in files or ASSET.encode() in home or b'id="launch-preview"' in home:
            raise ValueError("Unexpected feature preview")
        return
    import compact
    if (pins.get("profile") != compact.PROFILE or pins.get("origin") != "https://graphspotlight.dev"
            or pins["preview_sha256"] != DIGEST):
        raise ValueError("Unreviewed preview settings")
    video = files.get(ASSET, b"")
    if len(video) != SIZE or sha256(video).hexdigest() != DIGEST:
        raise ValueError("Wrong feature preview bytes")
    if home.count(FRAGMENT + MARKER) != 1 or home.count(ASSET.encode()) != 1:
        raise ValueError("Missing or changed player and credits")


def include(files, pins, path):
    if path is not None:
        if path.is_symlink() or not path.is_file() or path.stat().st_size != SIZE:
            raise ValueError("Expected one regular preview file of the reviewed size")
        if ASSET in files or files["index.html"].count(MARKER) != 1:
            raise ValueError("Unexpected preview placement")
        files = {**files, ASSET: path.read_bytes(),
                 "index.html": files["index.html"].replace(MARKER, FRAGMENT + MARKER)}
    validate(files, pins)
    return files
