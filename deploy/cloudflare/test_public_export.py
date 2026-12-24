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

    def test_source_links_become_text_whatever_the_build_names_them(self):
        for link, provenance in (("ow", "fc"), ("$x", "q$")):
            react = ("const " + link + "=e=>`${" + provenance + ".provenance.repository}/blob/main/${e}`,z=1;"
                     + "".join('B.jsx("a",{href:' + link + "(" + item + ".data.manifestPath),children:" + item
                               + ".data.manifestPath})" for item in ("ue", "Ee")))
            doc = ("const a=1," + link + "=(e,t)=>`${" + provenance + ".provenance.repository}/blob/main/"
                   '${e.replace(/^graph-library\\//,"")}${t===void 0?"":`#L${t}`}`;'
                   'const r=document.createElement("a");r.href=' + link + "(t,n),r.textContent=`Immutable source:`")
            files = {"r.js": react.encode(), "d.js": doc.encode()}
            export.unlink_sources(files, "r.js", "d.js")
            self.assertEqual(files["r.js"], b'const z=1;B.jsx("code",{children:ue.data.manifestPath})'
                             b'B.jsx("code",{children:Ee.data.manifestPath})')
            self.assertEqual(files["d.js"], b'const a=1;const r=document.createElement("code");'
                             b"r.textContent=`Source path:`")
            with self.assertRaisesRegex(ValueError, "Unexpected source links"):
                export.unlink_sources({"r.js": react.replace("Ee", "ue", 1).encode(), "d.js": doc.encode()},
                                      "r.js", "d.js")

    def test_compiled_chunk_must_be_unique(self):
        files = {"x/index-AAAAAAAA.js": b"", "x/index-AAAAAAAA.css": b""}
        self.assertEqual(export.only_chunk(files, "x/index-"), "x/index-AAAAAAAA.js")
        with self.assertRaisesRegex(ValueError, "one compiled chunk"):
            export.only_chunk({**files, "x/index-BBBBBBBB.js": b""}, "x/index-")

    def test_only_the_reviewed_font_ships_and_only_with_its_license(self):
        folder = prepare.HERE.parents[1] / "examples/shared/fonts"
        fonts = {"public/fonts/" + path.name: path.read_bytes() for path in folder.iterdir()}
        export.check_fonts({**fonts, "public/index.html": b"page"})
        for name in fonts:
            for changed in ({k: v for k, v in fonts.items() if k != name}, {**fonts, name: fonts[name] + b" "}):
                with self.subTest(name=name), self.assertRaisesRegex(ValueError, "font"):
                    export.check_fonts(changed)
        copy = fonts["public/fonts/familjen-grotesk.woff2"]
        for extra in ("public/fonts/other.woff2", "public/fonts/notes.txt", "public/docs/assets/x.WOFF",
                      "public/storybook/familjen-grotesk.woff2", "public/a.ttf"):
            with self.subTest(extra=extra), self.assertRaisesRegex(ValueError, "font"):
                export.check_fonts({**fonts, extra: copy})

    def test_every_map_picture_is_recognized_whatever_its_hash(self):
        names = ["docs/assets/react-geographic-infrastructure.COED8x8G.webp",
                 "gallery/assets/react-geographic-infrastructure-CO-D8x8G.webp",
                 "gallery/assets/vanilla-geographic-infrastructure-dark-CfEDI11T.webp"]
        self.assertEqual([export.MAP_PICTURE.sub("", name) for name in names], export.MAP_PICTURES)

    def test_reviewed_substitutes(self):
        self.assertEqual(prepare.digest((prepare.HERE / "service-graph.webp").read_bytes()),
                         "abf787648355d624af9a58c987a56bf4a4c7652bc8d8cbe6f753e12531697ae7")
        self.assertEqual(len(json.loads((prepare.HERE / "synthetic-demo-assets.json").read_bytes())), 13)
        for marker in (b"npm install @graphspotlight/core", b"nunito-sans-italic", b"graphspotlight.invalid"):
            self.assertTrue(export.FORBIDDEN.search(marker))

    def test_held_names_match_inside_words_without_disclosing_them(self):
        names = {(6, prepare.digest(b"sample"))}
        for held in (b"Sample", b"runSampleProbe", b"/sample-host/", b"x" * 40 + b"SAMPLE"):
            self.assertTrue(export.held_name(held, names))
        for clear in (b"", b"samp le", b"sampl3e", b"simple"):
            self.assertFalse(export.held_name(clear, names))
        with patch.object(export.held_name, "__defaults__", (names,)):
            for data in (b"a sample", b"%73ample"):
                with self.assertRaisesRegex(ValueError, "marker in page.html"):
                    export.scan_markers("page.html", data)
