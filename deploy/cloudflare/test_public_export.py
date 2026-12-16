import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

import prepare
import public_export as export


class PublicExportTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.stage = self.root / "site"
        self.tree = {"public/" + n: b"test" for n in prepare.REQUIRED}
        self.tree["wrangler.json"] = (prepare.HERE / "worker.json").read_bytes()
        self.tree["public/_headers"] = prepare.HEADERS
        self.tree["public/robots.txt"] = prepare.PREVIEW_ROBOTS
        self.tree["public/revision.txt"] = b"a\n"

    def pack(self, folder):
        export.package(self.tree, folder)
        return dict(export_sha256=prepare.digest((folder / export.ZIP).read_bytes()),
                    export_manifest_sha256=prepare.digest((folder / export.SUMS).read_bytes()),
                    export_entries=len(self.tree), export_bytes=sum(map(len, self.tree.values())), revision="a")

    def test_deterministic_order_and_timestamps(self):
        pins = self.pack(self.root)
        self.stage.mkdir()
        self.tree = dict(reversed(list(self.tree.items())))
        self.assertEqual(pins, self.pack(self.stage))
        with ZipFile(self.stage / export.ZIP) as bundle:
            self.assertEqual(bundle.namelist(), sorted(self.tree))

    def test_licenses_required_even_if_repacked(self):
        with self.assertRaisesRegex(ValueError, "Missing or modified license"):
            export.extract(self.root, self.pack(self.root), self.stage)
        self.assertFalse(self.stage.exists())

    def test_reject_wrong_pins_and_origin(self):
        pins = self.pack(self.root)
        for key in pins:
            with self.subTest(key=key), self.assertRaises(ValueError):
                export.verify(self.root, {**pins, key: "0"})
        with self.assertRaisesRegex(ValueError, "Unreviewed origin"):
            prepare.build(None, None, self.stage, {"origin": "https://graphspotlight.dev"}, "https://other.dev")

    def test_held_path(self):
        self.tree["public/../x.js"] = b"held"
        with self.assertRaisesRegex(ValueError, "Unsafe path"):
            export.extract(self.root, self.pack(self.root), self.stage)
        self.assertFalse(self.stage.exists())

    def test_no_entrypoint_or_asset_override(self):
        self.tree["wrangler.json"] = b'{"main":"index.js"}'
        with self.assertRaisesRegex(ValueError, "Control files changed"):
            export.verify(self.root, self.pack(self.root))

    def test_staged_extra_changed_and_symlink(self):
        pins = self.pack(self.root)
        with patch.object(export, "audit"):  # Only the small fixture lacks third-party dependencies.
            export.extract(self.root, pins, self.stage)
            export.verify(self.root, pins, self.stage)
            extra = self.stage / "public/extra.js"
            extra.write_bytes(b"held")
            with self.assertRaisesRegex(ValueError, "Changed staged"):
                export.verify(self.root, pins, self.stage)
            extra.unlink()
            extra.symlink_to(self.stage / "wrangler.json")
            with self.assertRaisesRegex(ValueError, "Unsafe stage"):
                export.verify(self.root, pins, self.stage)
            extra.unlink()
            (self.stage / "public/index.html").write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "Changed staged"):
                export.verify(self.root, pins, self.stage)

    def test_reviewed_substitutes(self):
        self.assertEqual(prepare.digest((prepare.HERE / "service-graph.webp").read_bytes()),
                         "abf787648355d624af9a58c987a56bf4a4c7652bc8d8cbe6f753e12531697ae7")
        self.assertEqual(len(json.loads((prepare.HERE / "synthetic-demo-assets.json").read_bytes())), 13)
        for marker in (b"npm install @graphspotlight/core", b"nunito-sans-italic", b"graphspotlight.invalid"):
            self.assertTrue(export.FORBIDDEN.search(marker))
