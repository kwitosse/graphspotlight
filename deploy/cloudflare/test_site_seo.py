"""Launch and preview contracts through the checked export entry points."""
import unittest
from unittest.mock import patch
from xml.etree import ElementTree

import compact
import prepare
import public_export
import site_seo as seo
import test_prepare


class SiteSeoTests(unittest.TestCase):
    launch_pins = dict(indexing="launch", profile=compact.PROFILE, origin=seo.ORIGIN)

    def setUp(self):
        release = test_prepare.ReleaseTests()
        release.setUp()
        self.addCleanup(release.doCleanups)
        self.release = release
        self.folder = release.output.parent
        html = b'<html><head><title>Old title</title>' + seo.ROBOTS + (
            b'<meta name="description" content="Old">'
            b'<meta property="og:url" content="https://example.invalid/alias.html">'
            b'<meta name="twitter:card" content="summary"></head><body><h1>Page</h1></body></html>'
        )
        files = self.release.files
        for name in files.keys() | compact.REQUIRED | seo.PAGES.keys() | {
            "docs/api/reference/classes/Engine.html", "docs/guides/unreviewed.html",
            "react/basic/index.html", "gallery/demo/embed.html"
        }:
            if name.endswith(".html"):
                files[name] = html
        for name in compact.BLOG:
            slug = name.split("/")[1]
            if slug != "index.html":
                card = f"/blog/social/{slug}-0123abcd.png"
                files[name] = html.replace(b"</head>", (
                    f'<meta property="og:image" content="https://graphspotlight.invalid{card}">'
                    '<meta property="og:image:alt" content="A graph"></head>').encode())
                files[card[1:]] = (prepare.HERE.parents[1] / "scripts" / "site-social-gallery.png").read_bytes()
        for image in seo.SOCIAL:
            variant = image.rsplit("/", 1)[1]
            files[image[1:]] = (prepare.HERE.parents[1] / "scripts" / f"site-social-{variant}").read_bytes()

    def package(self, mode):
        reviewed = {**self.release.package(), **self.launch_pins, "indexing": mode}
        reference = self.folder / "reference"
        pins_folder = self.folder / "pins"
        prepare._stage_filtered(self.release.archive, self.release.manifest, reference, reviewed, seo.ORIGIN)
        root = reference / "public"
        preview = {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*") if p.is_file()}
        expected = seo.enable_launch(preview) if mode == "launch" else preview
        tree = {"public/" + n: data for n, data in expected.items()}
        tree["wrangler.json"] = (prepare.HERE / "worker.json").read_bytes()
        pins_folder.mkdir()
        public_export.package(tree, pins_folder)
        reviewed.update(
            export_sha256=prepare.digest((pins_folder / public_export.ZIP).read_bytes()),
            export_manifest_sha256=prepare.digest((pins_folder / public_export.SUMS).read_bytes()),
            export_entries=len(tree), export_bytes=sum(map(len, tree.values())),
        )
        # Release-pinned binary substitutions and notices use separate fixtures.
        with patch.object(public_export, "correct", side_effect=lambda files, *_: files.copy()), \
                patch.object(public_export, "audit"):
            prepare.build(self.release.archive, self.release.manifest, self.release.output, reviewed)
            actual = public_export.verify(self.release.output, reviewed, self.release.output)
        self.assertEqual(actual, tree)
        return preview, {n.removeprefix("public/"): data for n, data in actual.items() if n.startswith("public/")}

    def test_preview_is_closed_and_has_no_search_controls(self):
        preview, actual = self.package("preview")
        self.assertEqual(actual, preview)
        self.assertEqual(actual["robots.txt"], seo.PREVIEW_ROBOTS)
        self.assertEqual(actual["_headers"], seo.HEADERS)
        self.assertNotIn("sitemap.xml", actual)
        self.assertNotIn("_redirects", actual)
        self.assertEqual(seo.indexing_mode({}), "preview")

    def test_launch_only_changes_approved_heads_and_generated_controls(self):
        preview, launch = self.package("launch")
        sitemap = ElementTree.fromstring(launch["sitemap.xml"])
        namespace = "http://www.sitemaps.org/schemas/sitemap/0.9"
        locations = [n.text for n in sitemap.findall(f"{{{namespace}}}url/{{{namespace}}}loc")]
        self.assertEqual(locations, sorted({seo.ORIGIN + seo.url_path(n) for n in seo.PAGES}))
        self.assertEqual(launch.keys() - preview.keys(), {"sitemap.xml", "_redirects"})
        self.assertEqual({n for n in preview if preview[n] != launch[n]},
                         seo.PAGES.keys() | {"_headers", "robots.txt"})
        self.assertIn(f"Sitemap: {seo.ORIGIN}/sitemap.xml".encode(), launch["robots.txt"])
        for path in ("docs/guides/unreviewed.html", "storybook/index.html", "storybook/iframe.html",
                     "docs/api/reference/classes/Engine.html", "404.html", "react/basic/index.html",
                     "gallery/demo/embed.html"):
            self.assertIn(seo.ROBOTS, launch[path])
            self.assertNotIn(seo.ORIGIN + seo.url_path(path), locations)
        name = "docs/getting-started/react.html"
        url = (seo.ORIGIN + "/docs/getting-started/react").encode()
        self.assertIn(b'<link rel="canonical" href="' + url + b'">', launch[name])
        self.assertIn(b'<meta property="og:url" content="' + url + b'">', launch[name])
        self.assertEqual(launch[name].count(b'<meta name="description"'), 1)
        self.assertIn(b'<title>Build a Network Graph in React | GraphSpotlight</title>', launch[name])
        self.assertIn(b'https://graphspotlight.dev/social/dependency-explorer.png', launch[name])
        self.assertIn(b'<meta name="twitter:card" content="summary_large_image">', launch[name])
        self.assertIn(b'<meta property="og:image:width" content="2400">', launch[name])
        self.assertIn(b'<meta property="og:image:height" content="1260">', launch[name])
        self.assertNotIn(b'noindex', launch[name])
        self.assertIn(b'/docs/getting-started/react.html /docs/getting-started/react 301\n',
                      launch["_redirects"])
        self.assertIn(b'/docs/getting-started/index.html /docs/getting-started/ 301\n',
                      launch["_redirects"])

    def test_blog_pages_keep_their_own_card_and_demos_stay_unindexed(self):
        preview, launch = self.package("launch")
        post = next(name for name in sorted(compact.BLOG) if name != "blog/index.html")
        slug = post.split("/")[1]
        self.assertIn(f"{seo.ORIGIN}/blog/social/{slug}-0123abcd.png".encode(), launch[post])
        self.assertIn(b'<meta property="og:type" content="article">', launch[post])
        self.assertIsNone(seo.robots_header("/" + post.removesuffix("index.html"), "launch", 200))
        self.assertIsNotNone(seo.robots_header("/blog/demos/stable-update/", "launch", 200))
        for route, header in (("/blog/missing", None), ("/docs/migrations/missing", None),
                              ("/blog/demos/missing", "noindex, nofollow"), ("/docs/missing", "noindex, nofollow")):
            self.assertEqual(seo.robots_header(route, "launch", 404), header)
        with self.assertRaisesRegex(ValueError, "Unexpected card"):
            seo.enable_launch({**preview, post: preview[post].replace(b"/blog/social/", b"/social/")})
        for change in (lambda d: d.replace(b'name="description"', b'name="other"'),
                       lambda d: d.replace(b"Old title", b"")):
            with self.assertRaisesRegex(ValueError, "Missing title or description|Expected one"):
                seo.page_meta(change(preview[post]))

    def test_folder_rules_need_every_page_approved(self):
        preview, _ = self.package("launch")
        page = preview["docs/migrations/index.html"]
        for extra in ("docs/migrations/new.html", "blog/new/index.html"):
            with self.subTest(extra=extra), self.assertRaisesRegex(ValueError, "Unreviewed"):
                seo.enable_launch({**preview, extra: page})
        self.assertLessEqual(seo.ALPHA_PAGES.keys(), seo.PAGES.keys())

    def test_header_rules_fit_the_host_limit(self):
        lines = seo.launch_controls()["_headers"].decode().splitlines()
        self.assertLessEqual(sum(line.startswith("/") for line in lines), 100)

    def test_alpha_head_copy_keeps_preview_controls_and_launch_routes(self):
        files = self.release.files
        onboarding = compact.GETTING_STARTED
        files[onboarding] = files[onboarding].replace(
            b"</body>", b"<p>" + compact.ALPHA_GETTING_STARTED + b"</p></body>"
        )
        files["_headers"] = seo.HEADERS
        files["robots.txt"] = seo.PREVIEW_ROBOTS
        seo.verify_policy(files, "preview")
        launch = seo.enable_launch(files)
        seo.verify_policy(launch, "launch")
        self.assertEqual(launch["_headers"], seo.launch_controls()["_headers"])
        self.assertEqual(launch["sitemap.xml"], seo.launch_controls()["sitemap.xml"])
        self.assertIn(b"Install GraphSpotlight 0.1.0-alpha.2", launch[onboarding])
        self.assertIn(b"All 23 SDK packages are available at 0.1.0-alpha.2", launch[compact.STATUS])
        self.assertIn(seo.ROBOTS, files[onboarding])

    def test_launch_fails_closed_for_unreviewed_mode_and_tampered_controls(self):
        for pins in ({"indexing": "enabled"}, {"indexing": "launch"},
                     {**self.launch_pins, "origin": "https://preview.example"}):
            with self.subTest(pins=pins), self.assertRaisesRegex(ValueError, "Indexing launch"):
                seo.indexing_mode(pins)
        _, files = self.package("launch")
        with self.assertRaisesRegex(ValueError, "preview indexing"):
            seo.verify_policy(files, "preview")
        for name in ("_headers", "_redirects", "robots.txt", "sitemap.xml",
                     "docs/index.html", "storybook/iframe.html"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                seo.verify_policy({**files, name: b"<head>tampered</head>"}, "launch")
        with self.assertRaisesRegex(ValueError, "Missing approved search pages"):
            seo.verify_policy({n: d for n, d in files.items() if n != "docs/index.html"}, "launch")
        with self.assertRaisesRegex(ValueError, "shadows"):
            seo.verify_policy({**files, "docs.html": b"shadow"}, "launch")
        self.assertEqual(seo.robots_header("/docs/?q=graph", "launch", 200), None)
        self.assertEqual(seo.robots_header("/storybook/?path=/story/x", "launch", 200), "noindex, nofollow")
        self.assertEqual(seo.robots_header("/docs/", "preview", 200), "noindex, nofollow")
