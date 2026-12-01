#!/usr/bin/python3
"""Accept a checked archive from the VPS operator and switch releases atomically."""

import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import sys
import tarfile
import tempfile

ROOT = Path("/srv/graphspotlight-preview")
MAX_BYTES = 200 * 1024 * 1024
MAX_ENTRIES = 10_000
KEEP_RELEASES = 5
RELEASE_NAME = re.compile(r"[a-f0-9]{40}-[a-f0-9]{64}")


def activate(root, name):
    releases = root / "releases"
    if not RELEASE_NAME.fullmatch(name) or not (releases / name).is_dir():
        raise ValueError("Unknown release")
    next_link = root / ".current-next"
    next_link.unlink(missing_ok=True)
    next_link.symlink_to(Path("releases") / name)
    next_link.replace(root / "current")


def unpack(archive_path, site):
    site.mkdir(mode=0o750)
    total_bytes = 0
    file_count = 0
    seen = set()
    with tarfile.open(archive_path, "r|gz") as archive:
        for count, member in enumerate(archive, start=1):
            if count > MAX_ENTRIES:
                raise ValueError("Archive has too many entries")
            name = PurePosixPath(member.name)
            if name == PurePosixPath(".") and member.isdir():
                continue
            if name.is_absolute() or not name.parts or any(
                part.startswith(".") for part in name.parts
            ):
                raise ValueError("Invalid archive path")
            if name in seen or not (member.isfile() or member.isdir()):
                raise ValueError("Archive requires unique paths for regular files and directories")
            seen.add(name)
            target = site.joinpath(*name.parts)
            if member.isdir():
                target.mkdir(mode=0o750, parents=True, exist_ok=True)
                continue

            total_bytes += member.size
            file_count += 1
            if member.size < 0 or total_bytes > MAX_BYTES:
                raise ValueError("Archive exceeds 200 MiB after extraction")
            target.parent.mkdir(mode=0o750, parents=True, exist_ok=True)
            with archive.extractfile(member) as source, target.open("xb") as output:
                shutil.copyfileobj(source, output)
    return total_bytes, file_count


def validate_site(site, revision):
    if (site / "revision.txt").read_text() != revision + "\n":
        raise ValueError("Archive revision does not match the requested commit")
    for entry in (
        "index.html",
        "gallery/index.html",
        "docs/index.html",
        "docs/getting-started/react.md",
        "source-viewer.css",
    ):
        if not (site / entry).is_file():
            raise ValueError(f"Missing site entry point: {entry}")
    manifest = json.loads((site / "manifest.json").read_text())
    if not manifest["examples"]:
        raise ValueError("Empty example manifest")
    for example in manifest["examples"]:
        preview = (site / "gallery" / example["previewPath"]).resolve()
        if not preview.is_relative_to(site.resolve()) or not preview.is_file():
            raise ValueError("Missing or unsafe example path")


def deploy(root, stream, name):
    revision, sha256 = name.split("-")
    releases = root / "releases"
    release = releases / name
    with tempfile.TemporaryDirectory(prefix=".upload-", dir=root) as temporary:
        stage = Path(temporary)
        archive_path = stage / "site.tar.gz"
        digest = hashlib.sha256()
        received = 0
        with archive_path.open("xb") as output:
            while chunk := stream.read(1024 * 1024):
                received += len(chunk)
                if received > MAX_BYTES + 8 * 1024 * 1024:
                    raise ValueError("Compressed archive exceeds the upload limit")
                output.write(chunk)
                digest.update(chunk)
        if digest.hexdigest() != sha256:
            raise ValueError("Archive SHA-256 mismatch")
        site = stage / "site"
        total_bytes, file_count = unpack(archive_path, site)
        validate_site(site, revision)
        if not release.exists():
            site.rename(release)
        previous = root / "current"
        previous_target = previous.readlink().name if previous.is_symlink() else None
        activate(root, name)
    print(
        f"Activated {revision} sha256={sha256} files={file_count} "
        f"unpacked_bytes={total_bytes} archive_bytes={received} "
        f"previous={previous_target or 'none'}",
        flush=True,
    )
    retained = {name, previous_target}
    by_age = sorted(
        (entry for entry in releases.iterdir() if RELEASE_NAME.fullmatch(entry.name)),
        key=lambda entry: entry.stat().st_mtime,
        reverse=True,
    )
    for entry in by_age:
        if entry.name in retained:
            continue
        if len(retained - {None, "empty"}) < KEEP_RELEASES:
            retained.add(entry.name)
        else:
            try:
                shutil.rmtree(entry)
            except OSError as error:
                print(f"Could not prune {entry.name}: {error}", file=sys.stderr)


def main():
    os.umask(0o027)
    args = sys.argv[1:]
    with (ROOT / ".deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if len(args) == 3 and args[0] == "deploy":
            name = f"{args[1]}-{args[2]}"
            if not RELEASE_NAME.fullmatch(name):
                raise ValueError("Expected full commit SHA and archive SHA-256")
            deploy(ROOT, sys.stdin.buffer, name)
        elif len(args) == 2 and args[0] == "rollback":
            if args[1] == "empty":
                next_link = ROOT / ".current-next"
                next_link.unlink(missing_ok=True)
                next_link.symlink_to("releases/empty")
                next_link.replace(ROOT / "current")
            else:
                activate(ROOT, args[1])
            print(f"Activated {args[1]}")
        else:
            raise ValueError("Expected deploy <revision> <sha256> or rollback <release>")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, tarfile.TarError) as error:
        sys.exit(f"Deployment rejected: {error}")
