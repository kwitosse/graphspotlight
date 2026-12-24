import unittest
from pathlib import Path

import compact
import prepare
from public_export import FORBIDDEN, checksums, scan_markers


def page(links):
    return "".join(f'<a href="{href}">Example</a>' for href in links).encode()


class CompactTests(unittest.TestCase):
    def setUp(self):
        self.required = {name: b"" for name in prepare.REQUIRED | compact.REQUIRED}
        self.showcase = b"MIT license" + compact.HOME_INSTALL + page([
            compact.IDEAS, compact.REPOSITORY, *compact.STARTERS,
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
                     "storybook/coverage.json", "geo-maplibre/source.tar",
                     "vanilla/quick-start/source.tar", "react/quick-start/source.tar"):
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
            self.assertIsNone(FORBIDDEN.search(
                compact.mask_reviewed(name, compact.checked_html(name, self.showcase))))
            retained = compact.mask_reviewed(
                name, compact.checked_html(name, self.showcase + b"<script>kwitosse</script>"))
            self.assertIsNotNone(FORBIDDEN.search(retained))
        with self.assertRaises(ValueError):
            compact.checked_html(compact.GUIDE, self.showcase)

    def test_mask_covers_only_reviewed_links_on_their_page(self):
        link = f'<a href="{compact.IDEAS}">Ideas</a>'.encode()
        self.assertIsNone(FORBIDDEN.search(compact.mask_reviewed(compact.CONTRIBUTING, link)))
        self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed(compact.GUIDE, link)))
        for changed in (link.replace(b"/ideas", b"/ideas/new"), link + b"kwitosse"):
            self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed(compact.CONTRIBUTING, changed)))

    def test_mask_covers_only_commands_for_published_packages(self):
        for command in (b"npm install @graphspotlight/react @graphspotlight/renderer-webgl</code>",
                        b"npm install --save-exact @graphspotlight/core\n</code>",
                        b"npm install @graphspotlight/core \\\n  @graphspotlight/engine</code>"):
            self.assertEqual(compact.mask_reviewed("docs/any.html", command).strip(), b"</code>")
        for command in (b"npm install @graphspotlight/unknown</code>", b"npm install @graphspotlight/reactive</code>",
                        b"npm install @graphspotlight/core@latest</code>",
                        b"npm install @graphspotlight/core other-package</code>",
                        b"npm install @graphspotlight/core\n@graphspotlight/unknown</code>",
                        b"npm install @graphspotlight/core\n@graphspotlight/engine@0.0.1</code>",
                        b"npm install @graphspotlight/core\nother-package</code>"):
            self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed("docs/any.html", command)))

    def test_commands_stay_held_before_the_npm_alpha(self):
        command = b"npm install @graphspotlight/core</code>"
        self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed("docs/any.html", command, False)))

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

    def test_feature_ideas_link_is_exact(self):
        ideas = compact.IDEAS.encode()
        gallery = page([compact.IDEAS, compact.REPOSITORY])
        self.assertIsNone(FORBIDDEN.search(compact.mask_reviewed(
            compact.EXAMPLES, compact.checked_html(compact.EXAMPLES, gallery))))
        for replacement in (b"/docs/", ideas + b"/more", ideas.replace(b"kwitosse", b"example")):
            for name, data in (("index.html", self.showcase), (compact.EXAMPLES, gallery)):
                with self.subTest(name=name), self.assertRaises(ValueError):
                    compact.checked_html(name, data.replace(ideas, replacement))

    def test_repository_links_appear_once(self):
        for name in (compact.GETTING_STARTED, compact.INSTALL, compact.EXAMPLES):
            links = compact.EXTERNAL[name]
            compact.checked_html(name, page(links))
            for link in compact.REPOSITORY_LINKS[name]:
                with self.subTest(name=name, link=link), self.assertRaisesRegex(ValueError, "Duplicate"):
                    compact.checked_html(name, page([*links, link]))

    def test_home_install_command_is_exact(self):
        command = compact.HOME_INSTALL
        for replacement in (b"", command + command, command.replace(b"layouts", b"unknown")):
            with self.subTest(replacement=replacement), self.assertRaises(ValueError):
                compact.checked_html("index.html", self.showcase.replace(command, replacement))
        with self.assertRaises(ValueError):
            scan_markers("docs/unreviewed.html", command, alpha=True)

    def test_empty_shared_attribution_is_not_an_approved_build(self):
        with self.assertRaisesRegex(ValueError, "Scheduler"):
            compact.check_shared_notices(b"[]", b"MIT")

    def test_unapproved_status_text(self):
        with self.assertRaises(ValueError):
            compact.public_status(b"unreviewed")
        for data in (b"", b"not yet published on npm. Evidence boundaries"):
            with self.assertRaises(ValueError):
                compact.checked_html(compact.STATUS, data)

    def test_public_alpha_status_uses_a_reviewed_projection(self):
        source = (Path(__file__).resolve().parents[2] / "docs/project-status.md").read_bytes()
        projected = compact.public_status(source)
        self.assertIn(compact.ALPHA_STATUS, projected)
        self.assertNotIn(b"Verified preview capabilities", projected)
        with self.assertRaises(ValueError):
            compact.public_status(source.replace(b"All 23", b"All 24"))
        old_status = b"The complete SDK is not yet available on npm."
        old_onboarding = b"The GraphSpotlight repository is public. " + old_status
        self.assertFalse(compact.check_registry_status(old_onboarding))
        self.assertEqual(compact.checked_html(compact.STATUS, old_status), old_status)
        self.assertTrue(compact.check_registry_status(compact.ALPHA_GETTING_STARTED))
        with self.assertRaises(ValueError):
            compact.check_registry_status(compact.ALPHA_GETTING_STARTED + old_onboarding)
        alpha_status = compact.ALPHA_STATUS + b" <code>0.1.0-alpha.2</code>."
        alpha_page = alpha_status + page([compact.INSTALL_ANCHOR])
        compact.checked_html(compact.STATUS, alpha_page, True)
        with self.assertRaises(ValueError):
            compact.checked_html(compact.STATUS, alpha_page + old_status, True)

    def test_public_alpha_install_routes_exclude_downloads(self):
        links = {
            *compact.EXTERNAL[compact.INSTALL],
            "/" + compact.INSTALL + "#vanilla", "/" + compact.INSTALL + "#react",
            "/docs/getting-started/vanilla.html", "/docs/getting-started/react.html",
        }
        compact.checked_html(compact.INSTALL, page(links), True)
        for missing in ("/" + compact.INSTALL + "#vanilla", "/docs/getting-started/react.html"):
            with self.assertRaises(ValueError):
                compact.checked_html(compact.INSTALL, page(links - {missing}), True)
        for held in ("/vanilla/quick-start/source.tar", "//one.example/"):
            with self.assertRaises(ValueError):
                compact.checked_html(compact.INSTALL, page(links | {held}), True)

    def test_only_reviewed_npm_command_blocks_are_exempt(self):
        guide = compact.INSTALL
        for selector in (b"", b"@" + compact.ALPHA_VERSION):
            vanilla = compact.install_block("vanilla", selector)
            react = compact.install_block("react", selector)
            approved = vanilla + react + page(sorted(compact.REPOSITORY_LINKS[guide]))
            scan_markers(guide, compact.mask_reviewed(guide, compact.checked_install_text(guide, approved)), alpha=True)
            if selector:
                with self.assertRaises(ValueError):
                    scan_markers("docs/unreviewed.html", approved, alpha=True)
            with self.assertRaises(ValueError):
                compact.checked_install_text(guide, approved + react)
            with self.assertRaises(ValueError):
                compact.checked_install_text(guide, approved.replace(b"renderer" + selector, b"renderer@latest"))
            changed = compact.checked_install_text(guide, approved + b" /workspace/scratch/x")
            with self.assertRaisesRegex(ValueError, "Held marker"):
                scan_markers(guide, compact.mask_reviewed(guide, changed), alpha=True)
        for held in (b"npm install @graphspotlight/core", b"npm i -E @graphspotlight/core@latest",
                     b"<span>npm</span> <span>install</span> @graphspotlight/core",
                     rb"npm\x20install \u0040graphspotlight/core",
                     b"npm%20install%20%40graphspotlight/core",
                     b"npm install --save-exact &#64;graphspotlight/core@latest"):
            with self.subTest(held=held), self.assertRaises(ValueError):
                scan_markers(guide, held, alpha=True)
