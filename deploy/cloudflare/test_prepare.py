import io
import json
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import prepare


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        self.archive = root / "filtered.tar.gz"
        self.manifest = root / "hashes"
        self.output = root / "out"
        self.revision = "a" * 40
        self.files = dict.fromkeys(prepare.REQUIRED, prepare.ROBOTS)
        self.files.update({
            "robots.txt": b"User-agent: *\nDisallow: /\n",
            "revision.txt": (self.revision + "\n").encode(),
            "storybook/index.json": b'{"entries":{"visuals-demos--vanilla-waterpipe":{}}}',
            "storybook/api-index.json": json.dumps({"revision": self.revision}).encode(),
            "geo-maplibre/assets/maplibre-gl-worker-1.js": b"// worker",
            "geo-maplibre/assets/map-source-readiness-1.js": b"maplibre-gl-worker-1.js",
        })

    def package(self, extra=None, skip=None):
        with tarfile.open(self.archive, "w:gz") as bundle:
            for path, data in self.files.items():
                if path == skip:
                    continue
                info = tarfile.TarInfo("./" + path)
                info.size = len(data)
                bundle.addfile(info, io.BytesIO(data))
            if extra:
                bundle.addfile(extra)
        self.manifest.write_text("".join(f"{prepare.digest(data)}  {name}\n"
                                         for name, data in sorted(self.files.items())))
        return dict(revision=self.revision, archive_sha256=prepare.digest(self.archive.read_bytes()),
                    manifest_sha256=prepare.digest(self.manifest.read_bytes()))

    def stage(self, receipt, canonical=None):
        return prepare._stage_filtered(self.archive, self.manifest, self.output, receipt, canonical)

    def reject(self, receipt):
        with self.assertRaises(ValueError):
            self.stage(receipt)
        self.assertFalse(self.output.exists())

    def test_no_routes_no_previews_and_separate_output(self):
        receipt = self.package()
        self.stage(receipt)
        self.assertFalse((self.output / "wrangler.json").exists())
        config = json.loads((prepare.HERE / "worker.json").read_text())
        self.assertEqual(set(config), {"name", "compatibility_date", "workers_dev", "preview_urls", "assets"})
        self.assertFalse(config["workers_dev"])
        self.assertFalse(config["preview_urls"])
        self.assertEqual(config["assets"], dict(directory="./public", html_handling="auto-trailing-slash",
                                                not_found_handling="404-page"))
        public = self.output / "public"
        self.assertEqual({p.relative_to(public).as_posix() for p in public.rglob("*") if p.is_file()},
                         set(self.files) | {"_headers"})
        for name, data in self.files.items():
            self.assertEqual((public / name).read_bytes(), data)
        with self.assertRaisesRegex(ValueError, "fresh output"):
            self.stage(receipt)

    def test_origin_is_explicit_and_preserves_noindex(self):
        self.stage(self.package(), "https://site.example")
        public = self.output / "public"
        for name, suffix in [("index.html", "/"), ("gallery/index.html", "/gallery/"),
                             ("docs/getting-started/react.html", "/docs/getting-started/react")]:
            data = (public / name).read_bytes()
            self.assertIn(prepare.ROBOTS, data)
            self.assertIn(f'href="https://site.example{suffix}"'.encode(), data)
        for name in ("404.html", "docs/404.html", "storybook/iframe.html", "storybook/index.html"):
            self.assertNotIn(b"canonical", (public / name).read_bytes())

    def test_invalid_origin(self):
        for value in ("http://site.example", "https://a.b:8142", "https://site.example/",
                      "https://a@site.example", 'https://site.example"><x>', "https://site.example?q"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                prepare.origin(value)

    def test_tampering_and_stale_revisions(self):
        receipt = self.package()
        for field in receipt:
            self.reject({**receipt, field: "0" * len(receipt[field])})
        self.files["storybook/api-index.json"] = b'{"revision":"stale"}'
        self.reject(self.package())

    def test_no_duplicates_links_extra_or_missing_members(self):
        link = tarfile.TarInfo("./link")
        link.type = tarfile.SYMTYPE
        link.linkname = "../secrets"
        for entry in (tarfile.TarInfo("./index.html"), link, tarfile.TarInfo("../index.html"),
                      tarfile.TarInfo("unlisted.js")):
            self.reject(self.package(extra=entry))
        self.reject(self.package(skip="gallery/index.html"))

    def test_no_private_or_control_files_even_in_manifest(self):
        for name in ("../secret.js", "/source.js", ".env", "docs/draft.md", "_redirects",
                     "source/a.js", "docs/compare/index.html", "storybook/coverage.json", "a.js.map"):
            self.files[name] = b"held"
            self.reject(self.package())
            del self.files[name]

    def test_limits(self):
        for key in ("MAX_FILES", "MAX_FILE"):
            with patch.object(prepare, key, 1):
                self.reject(self.package())

    def test_missing_worker_and_indexing_changes(self):
        for name in ("geo-maplibre/assets/maplibre-gl-worker-1.js", "robots.txt", "index.html"):
            data = self.files.pop(name)
            if name.endswith(("txt", "html")):
                self.files[name] = b"index"
            self.reject(self.package())
            self.files[name] = data
