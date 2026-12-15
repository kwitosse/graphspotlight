import unittest

import compact
import prepare
from public_export import FORBIDDEN, checksums


def page(links):
    return "".join(f'<a href="{href}">Example</a>' for href in links).encode()


class CompactTests(unittest.TestCase):
    def setUp(self):
        self.required = {name: b"" for name in prepare.REQUIRED | compact.REQUIRED}
        self.showcase = b"Public source" + page([
            "/docs/project-status.html", "/docs/concepts/how-it-works.html",
            "/docs/compare/yfiles.html", "/docs/compare/ogma.html",
            *(href for route, path, guide in compact.CARDS
              for href in ("/" + route + "index.html", compact.SOURCE + path, "/docs/" + guide))
        ])

    def test_profile_is_explicit_and_complete(self):
        sums = checksums(self.required)
        self.assertEqual(set(prepare.read_manifest(sums, compact.PROFILE)), self.required.keys())
        for invalid in (None, "", "compact-v2"):
            with self.assertRaises(ValueError):
                prepare.read_manifest(sums, invalid)
        for name in compact.REQUIRED:
            with self.subTest(name=name), self.assertRaises(ValueError):
                prepare.read_manifest(checksums({k: v for k, v in self.required.items() if k != name}),
                                      compact.PROFILE)

    def test_reject_unreviewed_comparisons_and_raw_files(self):
        for name in ("docs/compare/draft.html", "docs/compare/ogma.md", "docs/compare/data.js",
                     "docs/compare.html", "docs/COMPARE/ogma.html",
                     "docs/compare/source.txt", "docs/compare/../index.html", "source/recipe.js",
                     "storybook/coverage.json", "geo-maplibre/source.tar"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                prepare.read_manifest(checksums({**self.required, name: b""}), compact.PROFILE)

    def test_require_reviewed_references(self):
        for name, links in compact.COMPARE.items():
            self.assertEqual(compact.checked_html(name, page(links)), page(links))
            for unexpected in ("http://www.yfiles.com/pricing", "https://unreviewed.example/",
                               "//other.example/", "data:text/html,test", "javascript:void(0)"):
                with self.assertRaises(ValueError):
                    compact.checked_html(name, page(links | {unexpected}))
            if links:
                with self.assertRaises(ValueError):
                    compact.checked_html(name, page([]))

    def test_demos_and_build_guides_use_only_reviewed_links(self):
        for route, _, guide in compact.CARDS:
            for name in (route + "index.html", "docs/" + guide.split("#")[0]):
                links = {"https://openfreemap.org/"} if route.startswith("geo-") and name.startswith("docs/") else set()
                with self.subTest(name=name):
                    self.assertEqual(compact.checked_html(name, page(links)), page(links))
                    with self.assertRaises(ValueError):
                        compact.checked_html(name, page(links | {"https://unreviewed.example/"}))

    def test_exempt_only_literal_links_on_two_pages(self):
        for name in compact.SHOWCASES:
            self.assertIsNone(FORBIDDEN.search(compact.checked_html(name, self.showcase)))
            retained = compact.checked_html(name, self.showcase + b"<script>kwitosse</script>")
            self.assertIsNotNone(FORBIDDEN.search(retained))
        with self.assertRaises(ValueError):
            compact.checked_html(compact.GUIDE, self.showcase)

    def test_reject_source_substitutions_and_missing_demos(self):
        source = next(iter(compact.SOURCES)).encode()
        for replacement in (source + b"?raw=true", source + b"/more", source.replace(b"/blob/", b"/raw/"),
                            source.replace(b"github.com", b"github.com.example.org"),
                            source.replace(b"kwitosse", b"%6bwitosse"), b"/source/index.html"):
            with self.assertRaises(ValueError):
                compact.checked_html("index.html", self.showcase.replace(source, replacement))
        for href in (b"/docs/compare/ogma.html", b"/docs/concepts/how-it-works.html",
                     b"/react/explorer/index.html", b"/docs/guides/geographic-infrastructure.html"):
            with self.assertRaises(ValueError):
                compact.checked_html("index.html", self.showcase.replace(href, b""))
        with self.assertRaises(ValueError):
            compact.checked_html("index.html", self.showcase + page(compact.SOURCES))

    def test_empty_shared_attribution_is_not_an_approved_build(self):
        with self.assertRaisesRegex(ValueError, "Scheduler"):
            compact.check_shared_notices(b"[]", b"MIT")

    def test_unapproved_status_text(self):
        with self.assertRaises(ValueError):
            compact.public_status(b"unreviewed")
        for data in (b"", b"not yet published on npm. Evidence boundaries"):
            with self.assertRaises(ValueError):
                compact.checked_html(compact.STATUS, data)
