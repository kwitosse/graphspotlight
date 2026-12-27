"""Exercise both transports offline, with a fake gh and synthetic bytes only."""
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

from prepare import HERE, digest
from public_export import ZIP, SUMS, package


class SealedTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.pins = self.root / "deploy/cloudflare/reviewed.json"
        self.pins.parent.mkdir(parents=True)
        self.key = "ab" * 32  # public test vector
        self.env = {"PATH": str(self.root) + os.pathsep + os.environ["PATH"]}
        package({"public/index.html": b"synthetic example"}, self.root)
        self.expected = {n: (self.root / n).read_bytes() for n in (ZIP, SUMS)}
        self.base = dict(revision="a" * 40, origin="https://graphspotlight.dev",
                         export_sha256=digest(self.expected[ZIP]),
                         export_manifest_sha256=digest(self.expected[SUMS]))
        self.media = dict(self.base, preview_sha256="b" * 64)
        self.file = self.root / "checked.gcm"
        self.out = self.root / "in"

    def seal(self, path, success=True):
        self.pins.write_text(json.dumps(self.media))
        result = subprocess.run(["node", HERE / "sealed.mjs", "seal", self.pins, self.root, path],
                                input=self.key.encode(), env=self.env, capture_output=True)
        self.assertEqual(result.returncode == 0, success)
        if success:
            self.assertEqual(result.stdout.decode(), digest(path.read_bytes()) + "\n")
            self.assertEqual(result.stderr, b"")
            return dict(self.media, sealed_sha256=digest(path.read_bytes()))
        self.assertEqual(result.stdout, b"")
        self.assertFalse(path.exists())

    def decrypt(self, pins, key, success=False, source=None):
        self.pins.write_text(json.dumps(pins, sort_keys=True))
        result = subprocess.run(["node", HERE / "sealed.mjs", "open", self.pins,
                                 source or self.file, self.out],
                                env=dict(self.env, SITE_KEY=key), capture_output=True)
        self.assertEqual(result.returncode == 0, success)
        self.assertEqual(result.stdout, b"")
        self.assertEqual(result.stderr, b"" if success else b"Sealed website input rejected.\n")
        if not success:
            self.assertFalse(self.out.exists())
        else:
            self.assertEqual({p.name: p.read_bytes() for p in self.out.iterdir()}, self.expected)
            self.assertTrue(all(p.stat().st_mode & 0o077 == 0 for p in self.out.iterdir()))

    def test_fresh_nonce_and_exact_bytes(self):
        pins = self.seal(self.file)
        other = self.root / "other"
        self.seal(other)
        data = self.file.read_bytes()
        self.assertNotEqual(data[:12], other.read_bytes()[:12])
        self.assertEqual(len(data), 32 + sum(map(len, self.expected.values())))
        for value in self.expected.values():
            self.assertNotIn(value, data)
        self.decrypt(pins, self.key, True)

    def test_bad_key_revision_or_pin_never_writes(self):
        pins = self.seal(self.file)
        for key in ("", "z" * 64, "ab" * 31, "cd" * 32):
            self.decrypt(pins, key)
        self.decrypt(self.media, self.key)
        for field in pins:
            self.decrypt(dict(pins, **{field: "d" * len(pins[field])}), self.key)
        self.decrypt(dict(pins, indexing="launch"), self.key)

    def test_authenticated_even_if_outer_hash_replaced(self):
        pins = self.seal(self.file)
        original = self.file.read_bytes()
        for index in (0, 12, -1):
            damaged = bytearray(original)
            damaged[index] ^= 1
            self.file.write_bytes(damaged)
            self.decrypt(dict(pins, sealed_sha256=digest(damaged)), self.key)
        self.file.write_bytes(original[:-1])
        self.decrypt(dict(pins, sealed_sha256=digest(original[:-1])), self.key)

    def test_refuse_changed_plain_inputs_and_oversize(self):
        for name, original in self.expected.items():
            (self.root / name).write_bytes(original + b"x")
            self.seal(self.file, False)
            (self.root / name).write_bytes(original)
        with (self.root / SUMS).open("wb") as file:
            file.truncate(4 * 1024**2 + 1)
        self.seal(self.file, False)

    def fetch(self, pins, names, success=False, **changes):
        self.pins.write_text(json.dumps(pins))
        tag = "site-" + pins["revision"]
        meta = dict(draft=False, tag_name=tag, assets=[
            dict(name=name, size=1000, state="uploaded") for name in names])
        meta.update(changes.pop("release", {}))
        (self.root / "meta").write_text(json.dumps(meta))
        gh = self.root / "gh"
        gh.write_text("""#!/bin/bash
set -eu
case "$1 $2" in
  "api repos/kwitosse/graphspotlight/commits/$TAG") echo "$TARGET";;
  "api repos/kwitosse/graphspotlight/releases/tags/$TAG") cat meta;;
  "release download")
    [[ $3 == "$TAG" && $4 == -R && $5 == kwitosse/graphspotlight && $6 == --dir ]]
    shift 6
    dir=$1; shift
    while (( $# )); do [[ $1 == --pattern ]]; cp "$2" "$dir/"; shift 2; done;;
  *) exit 1;;
esac
""")
        gh.chmod(0o700)
        env = dict(self.env, TAG=tag, TARGET=pins["revision"], MODE="manual",
                   GITHUB_REPOSITORY="kwitosse/graphspotlight", GITHUB_REPOSITORY_ID="1476540846",
                   GITHUB_SHA="c" * 40, REQUESTED="c" * 40, GITHUB_EVENT_NAME="workflow_dispatch",
                   RUNNER_TEMP=str(self.root), GITHUB_OUTPUT=str(self.root / "step"))
        result = subprocess.run(["bash", HERE / "fetch.sh"], cwd=self.root, capture_output=True,
                                env={**env, **changes})
        self.assertEqual(result.returncode == 0, success)
        if not success:
            self.assertFalse(any((self.root / n).exists() for n in ("in", "sealed", "step")))

    def test_fetch_sealed_manual_only(self):
        pins = self.seal(self.file)
        for mismatch in [dict(MODE="auto", GITHUB_EVENT_NAME="push"), dict(TARGET="c" * 40),
                         dict(GITHUB_EVENT_NAME="pull_request"), dict(REQUESTED=self.base["revision"]),
                         dict(GITHUB_REPOSITORY_ID="0"), dict(GITHUB_REPOSITORY="other/repo"),
                         dict(RUNNER_DEBUG="1"), dict(release=dict(draft=True)),
                         dict(release=dict(tag_name="site-other")), dict(release=dict(assets=[
                             dict(name="checked.gcm", state="uploaded", size=71303201)]))]:
            self.fetch(pins, ["checked.gcm"], **mismatch)
        for names in [[], [ZIP, SUMS], ["checked.gcm", ZIP], ["checked.gcm"] * 2]:
            self.fetch(pins, names)
        # The largest file that sealed.mjs can write must also download.
        self.fetch(pins, ["checked.gcm"], True, release=dict(assets=[
            dict(name="checked.gcm", state="uploaded", size=71303200)]))
        self.assertEqual((self.root / "step").read_text(), "sealed=true\n")
        self.decrypt(pins, self.key, True, self.root / "sealed/checked.gcm")

    def test_never_downgrade_and_keep_public_path(self):
        self.fetch(self.media, [ZIP, SUMS])
        for bad in ("", None, "z" * 64):
            self.fetch(dict(self.base, sealed_sha256=bad), [ZIP, SUMS])
        self.fetch(self.base, [ZIP])
        self.fetch(self.base, [ZIP, SUMS], True, MODE="auto", GITHUB_EVENT_NAME="push")
        self.assertFalse((self.root / "step").exists())
        self.assertEqual({p.name: p.read_bytes() for p in self.out.iterdir()}, self.expected)
