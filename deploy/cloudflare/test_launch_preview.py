"""Release boundaries without distributing the soundtrack to CI."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import compact
import launch_preview as clip
import prepare
from public_export import checksums
import test_compact


class PreviewTests(unittest.TestCase):
    def setUp(self):
        self.site = test_compact.CompactTests()
        self.site.setUp()
        self.files = {"index.html": self.site.showcase + clip.MARKER}
        self.pins = dict(profile=compact.PROFILE, origin="https://graphspotlight.dev",
                         preview_sha256=clip.DIGEST)

    def test_only_pinned_output_path(self):
        def manifest(path, digest=clip.DIGEST):
            return checksums(self.site.required) + f"{digest}  {path}\n".encode()

        accepted = prepare.read_manifest(manifest(clip.ASSET), compact.PROFILE, preview_sha256=clip.DIGEST)
        self.assertEqual(accepted[clip.ASSET], clip.DIGEST)
        for path, digest, profile, pin in (
            (clip.ASSET, clip.DIGEST, compact.PROFILE, None),  # upstream tar
            (clip.ASSET, clip.DIGEST, None, clip.DIGEST),
            (clip.ASSET, "0" * 64, compact.PROFILE, "0" * 64),
            ("media/other.mp4", clip.DIGEST, compact.PROFILE, clip.DIGEST),
            ("media/push.mp3", clip.DIGEST, compact.PROFILE, clip.DIGEST),
        ):
            with self.assertRaises(ValueError):
                prepare.read_manifest(manifest(path, digest), profile, preview_sha256=pin)

    def test_pairing_and_visible_credits(self):
        self.assertEqual(clip.include(self.files, {}, None), self.files)
        with self.assertRaises(ValueError):
            clip.include(self.files, self.pins, None)
        with TemporaryDirectory() as tmp, patch.object(clip, "DIGEST", prepare.digest(b"sample")), \
                patch.object(clip, "SIZE", 6):
            path = Path(tmp) / "private.mp4"
            path.write_bytes(b"sample")
            pins = {**self.pins, "preview_sha256": clip.DIGEST}
            pair = clip.include(self.files, pins, path)
            page = pair["index.html"]
            compact.checked_html("index.html", page)
            for link in clip.CREDITS:
                altered = page.replace(link.encode(), b"https://example.org/")
                with self.assertRaises(ValueError):
                    compact.checked_html("index.html", altered)
                with self.assertRaises(ValueError):
                    clip.validate({**pair, "index.html": altered}, pins)
            with self.assertRaises(ValueError):
                compact.checked_html("gallery/index.html", page)
            for wrong in ({}, {**pins, "origin": "https://example.org"}, {**pins, "profile": None}):
                with self.assertRaises(ValueError):
                    clip.validate(pair, wrong)
            for payload in (b"short", b"forged"):
                path.write_bytes(payload)
                with self.assertRaises(ValueError):
                    clip.include(self.files, pins, path)

    def test_repository_clip_is_the_silent_edit(self):
        silent = prepare.HERE.parents[1] / ".github/media/launch-preview.mp4"
        self.assertEqual(prepare.digest(silent.read_bytes()),
                         "49d4959b5d2c9c859ff7a97cde7c2fb133a15996df768db61b32c526ab53a07b")
