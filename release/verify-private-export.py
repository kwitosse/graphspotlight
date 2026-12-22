"""Audit one neutral private source export and its built output.

Usage: python3 release/verify-private-export.py <source> <source-transforms.json>
Writes the private audit to stdout. The source tree and tarballs are read-only.
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import tarfile
from urllib.parse import urlparse
import zlib


if not __debug__:
    raise SystemExit("Release preflight requires Python without optimization.")

SCOPE = "@snapshot-example/"
VERSION = "0.0.0-draft.0"
HOST = "example.invalid"
DEPENDENCY_FIELDS = (
    "dependencies", "optionalDependencies", "peerDependencies", "devDependencies"
)
NOTICE = re.compile(r"(^|[./_-])(license|notice|notices|copying)([./_-]|$)", re.I)
UNSAFE = {
    "private identifiers": (
        rb"(?<![a-z0-9])(?:kwitosse|graph-tool-research)(?![a-z0-9])"
        rb"|sslip\.io(?![a-z0-9.-])|(?<![0-9.])194\.164\.194\.141(?![0-9.])"
    ),
    "private filesystem paths": rb"/workspace/scratch/|/Users/[^/\r\n]+/|/home/agent/",
    "private registry namespace": rb"@graphspotlight(?:/|%2f|_)",
    "excluded comparison and raw export paths": (
        rb"(?:^|[\s\"'`/(])(?:(?:docs|site)/)?compare/"
        rb"|(?:^|[\s\"'`/(])(?:raw-exports|raw-copies|library-exports)(?:[\s\"'`/)]|$)"
    ),
    "unapproved vendor names": rb"\b(?:yfiles|ogma|reagraph)\b",
    "credential markers": rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[\w]{30,}|npm_[a-z0-9]{30,}|AKIA[A-Z0-9]{16}",
}
SCANNERS = {name: re.compile(pattern, re.I) for name, pattern in UNSAFE.items()}

# Private names are held as digests so this public file does not disclose them.
HELD_NAMES = {
    "8acfa4b522224e067cac5052cce3fec8ad1ef0d44ef96320cab71ca0e161c03e",
    "7b042d41597050d3a681a5246548501efb098a724c03ba3f203b9f62b3325c12",
}
WORDS = re.compile(rb"[a-z0-9]+")
PAIRS = re.compile(rb"(?<![a-z0-9])([a-z0-9]+)-(?=([a-z0-9]+))")


def sha256(raw):
    return hashlib.sha256(raw).hexdigest()


def findings(content):
    matches = [name for name, pattern in SCANNERS.items() if pattern.search(content)]
    words = set(WORDS.findall(content.lower()))
    candidates = words | {b"-".join(pair) for pair in PAIRS.findall(content.lower())}
    if any(sha256(word) in HELD_NAMES for word in candidates):
        matches.append("held names")
    return matches


def scan(location, content):
    matches = findings(content)
    if matches:
        raise ValueError(f"Public boundary finding in {location}: {', '.join(matches)}")


def controls():
    positive = (
        b"https://github.com/kwitosse/graph-tool-research",
        b"/workspace/scratch/private/secret.txt",
        b"@graphspotlight/core",
        b"/docs/compare/example.html",
        b"Compare yFiles and Ogma",
        b"-----BEGIN PRIVATE KEY-----",
    )
    for name, value in zip(SCANNERS, positive, strict=True):
        assert name in findings(value), name
    for sample in (
        b"@snapshot-example/core https://example.invalid MIT Graphora contributors",
        b"InternetExplorer ogmarkup-yfilesuffix privatekwitosse-demo",
        b"https://example.invalid/194.164.194.1412",
    ):
        assert findings(sample) == [], sample


def targets(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from targets(item)
    elif isinstance(value, list):
        for item in value:
            yield from targets(item)


def package_contents(archive, source, root_license):
    raw_archive = archive.read_bytes()
    with tarfile.open(archive, "r:gz") as tar:
        entries = tar.getmembers()
        assert len(entries) == len({entry.name for entry in entries}), archive.name
        contents = {}
        for entry in entries:
            path = PurePosixPath(entry.name)
            assert entry.isfile() and path.parts[0] == "package", entry.name
            assert ".." not in path.parts and entry.name == str(path), entry.name
            raw = tar.extractfile(entry).read()
            scan(f"{archive.name}/{entry.name}", entry.name.encode())
            scan(f"{archive.name}/{entry.name}", raw)
            contents[entry.name] = raw

    manifest = json.loads(contents["package/package.json"])
    name = manifest["name"]
    assert name.startswith(SCOPE) and name.count("/") == 1, name
    package_source = source / "packages" / name.split("/")[1]
    original = json.loads((package_source / "package.json").read_text())
    assert manifest["version"] == VERSION, f"{name}: expected exact packed version {VERSION}"
    assert manifest["private"] is True, name
    assert manifest["license"] == "MIT", name
    assert manifest["author"] == original["author"], name
    for url in (manifest["repository"]["url"], manifest["homepage"],
                manifest["bugs"]["url"], manifest["publishConfig"]["registry"]):
        assert urlparse(url).hostname == HOST, (name, url)
    for key in ("repository", "homepage", "bugs", "publishConfig", "peerDependenciesMeta"):
        assert manifest.get(key) == original.get(key), (name, key)
    assert not {"preinstall", "install", "postinstall"}.intersection(manifest.get("scripts", {})), name
    for field in ("main", "types", "module", "bin", "exports"):
        assert json.dumps(manifest.get(field)) == json.dumps(original.get(field)), (name, field)
        for target in targets(manifest.get(field)):
            assert target.startswith("./") and "package/" + target[2:] in contents, (name, target)

    allowed = {"package.json", "README.md", "CHANGELOG.md", *manifest["files"]}
    for member in contents:
        relative = member.removeprefix("package/")
        assert any(relative == item or relative.startswith(f"{item}/") for item in allowed), (name, member)
    assert contents["package/LICENSE"] == root_license, name
    notices = {member: sha256(raw) for member, raw in contents.items() if NOTICE.search(member)}
    for member in notices:
        assert contents[member] == (package_source / member.removeprefix("package/")).read_bytes(), member
    for legal in manifest["files"]:
        if NOTICE.search(legal):
            assert "package/" + legal in notices, (name, legal)

    dependencies = {}
    for field in DEPENDENCY_FIELDS:
        packed = manifest.get(field, {})
        expected = {
            dep: VERSION if value == "workspace:*" else value
            for dep, value in original.get(field, {}).items()
        }
        assert packed == expected, (name, field)
        for dependency, constraint in packed.items():
            assert not re.match(r"(?:workspace|file|link|git|github|https?):|\.?\.?/", constraint), (name, dependency)
            if dependency.startswith(SCOPE):
                assert constraint == VERSION, (name, dependency)
        dependencies[field] = packed

    return {
        "name": name,
        "version": VERSION,
        "file": archive.name,
        "size": len(raw_archive),
        "sha256": sha256(raw_archive),
        "integrity": "sha512-" + base64.b64encode(hashlib.sha512(raw_archive).digest()).decode(),
        "manifest": manifest,
        "dependencies": dependencies,
        "notices": notices,
        "members": {member: sha256(raw) for member, raw in sorted(contents.items())},
    }


def check_dependency_boundary(packages):
    dependencies = {
        package["name"]: set(package["dependencies"]["dependencies"])
        | set(package["dependencies"]["optionalDependencies"])
        for package in packages
    }

    def visits(name, seen):
        assert name not in seen, f"Package runtime dependency cycle: {name}"
        internal = {dep for dep in dependencies[name] if dep.startswith(SCOPE)}
        return internal.union(*(visits(child, seen | {name}) for child in internal))

    for name in dependencies:
        visits(name, set())
    for name in ("core", "engine", "interactions", "layouts", "renderer", "react"):
        closure = visits(SCOPE + name, set())
        assert all(dep.split("/")[-1] not in {
            "adapter-graphml", "adapter-maplibre", "layout-elk", "layout-webgl", "renderer-webgl"
        } for dep in closure), (name, sorted(closure))


def audit(source, transforms):
    controls()
    root_license = (source / "LICENSE").read_bytes()
    provenance = json.loads(transforms.read_text())
    paths = {item["path"]: item for item in provenance["sourcePaths"]}
    assert len(paths) == len(provenance["sourcePaths"])
    for name, entry in paths.items():
        raw = (source / name).read_bytes()
        assert sha256(raw) == entry["sha256"], name
        scan(name, name.encode())
        scan(name, raw)
    held = {item["path"] for item in provenance["heldAssets"]}
    assert held.isdisjoint(paths)
    assert all(not (source / name).exists() for name in held)
    for path in sorted((source / "draft-tools").iterdir()):
        assert path.is_file() and not path.is_symlink(), path
        scan(path.relative_to(source), path.read_bytes())

    output = source / "draft-output"
    packages = [package_contents(file, source, root_license) for file in sorted((output / "tarballs").glob("*.tgz"))]
    expected_packages = {SCOPE + manifest.parent.name for manifest in (source / "packages").glob("*/package.json")}
    assert len(expected_packages) == len(packages) == 23
    assert {package["name"] for package in packages} == expected_packages
    check_dependency_boundary(packages)
    packed_fixture = json.loads((output / "pack-manifest.json").read_text())
    assert {item["filename"]: item["sha256"] for item in packed_fixture} == {
        package["file"]: package["sha256"] for package in packages
    }

    site_root = output / "site"
    site_members = {}
    for path in sorted(site_root.rglob("*")):
        if path.is_dir():
            continue
        assert path.is_file() and not path.is_symlink(), path
        content = path.read_bytes()
        relative = path.relative_to(site_root).as_posix()
        scan(relative, relative.encode())
        scan(relative, content)
        site_members[relative] = sha256(content)
    for name in ("search", "navigation", "hierarchy"):
        path = site_root / "api" / "assets" / f"{name}.js"
        data = re.fullmatch(rb'window\.\w+ = "([a-zA-Z0-9+/=]+)";?\s*', path.read_bytes())
        assert data, name
        scan(f"decoded TypeDoc {name}", zlib.decompress(base64.b64decode(data[1], validate=True)))
    assert (site_root / "api" / "third-party" / "typedoc-0.28.20-LICENSE.txt").is_file()
    assert (site_root / "api" / "third-party" / "lunr-2.3.9-LICENSE.txt").is_file()
    for framework in ("vanilla", "react"):
        assert (site_root / framework / "SDK-LICENSE.txt").read_bytes() == root_license
        assert (site_root / framework / "THIRD_PARTY_NOTICES.txt").stat().st_size > 0

    browser = json.loads((output / "versioned-browser-quickstarts.json").read_text())
    assert browser["status"] == "passed"
    assert {case["framework"] for case in browser["cases"]} == {"vanilla", "react"}
    return {
        "commit": provenance["baseCommit"],
        "tree": provenance["baseTree"],
        "sourceMappings": len(paths),
        "heldAssetsAbsent": sorted(held),
        "syntheticBoundaryControls": "passed",
        "expandedTypeDocIndexes": 3,
        "tarMembersChecked": sum(len(package["members"]) for package in packages),
        "packages": packages,
        "site": site_members,
        "browser": browser,
        "publicationAuthorized": False,
        "registryProvenance": "requires separately authorized public-source publication",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("transforms", type=Path)
    args = parser.parse_args()
    print(json.dumps(audit(args.source, args.transforms), indent=2))

