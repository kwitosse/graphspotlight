import json
import unittest
from pathlib import Path

import compact
import prepare
from public_export import FORBIDDEN, checksums, scan_markers


def page(links):
    return "".join(f'<a href="{href}">Example</a>' for href in links).encode()


def app_cards(apps, prefix="./"):
    return "".join(f'<article class="showcase-card" data-showcase="{app}"><div></div>'
                   f'<h3><a href="{prefix}{route}index.html">Example</a></h3></article>'
                   for app, route, _ in apps).encode()


class CompactTests(unittest.TestCase):
    def setUp(self):
        self.required = {name: b"" for name in prepare.REQUIRED | compact.REQUIRED}
        self.posts = [f"./blog/{slug}/" for slug in sorted(compact.POSTS)[:3]]
        self.showcase = (
            b'<a class="eyebrow" href="./docs/project-status.html"\n>MIT license \xc2\xb7 npm alpha</a\n>'
            + compact.HOME_INSTALL + b"</code>" + app_cards(compact.APPS[:5]) + page([
                compact.IDEAS, compact.REPOSITORY, *compact.HOME_STARTERS, "./docs/getting-started/", "./blog/",
                "/docs/compare/yfiles.html", "/docs/compare/ogma.html", *self.posts]))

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
        for _, route, guide in compact.APPS:
            for name in (route + "index.html", "docs/" + guide):
                links = {"https://openfreemap.org/"} if route.startswith("geo-") and name.startswith("docs/") else set()
                links |= compact.SOURCES.get(name, set())
                with self.subTest(name=name):
                    self.assertEqual(compact.checked_html(name, page(links)), page(links))
                    with self.assertRaises(ValueError):
                        compact.checked_html(name, page(links | {"https://unreviewed.example/"}))

    def test_exempt_only_literal_links_on_home(self):
        name = compact.HOME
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

    def test_benchmarks_name_only_their_evidence(self):
        links = compact.EXTERNAL[compact.BENCHMARKS]
        self.assertEqual(compact.checked_html(compact.BENCHMARKS, page(links)), page(links))
        self.assertIsNone(FORBIDDEN.search(compact.mask_reviewed(compact.BENCHMARKS, page(links))))
        self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed(compact.GUIDE, page(links))))
        other = compact.REPOSITORY + "/blob/main/docs/sota/PLAN.md"
        with self.assertRaises(ValueError):
            compact.checked_html(compact.BENCHMARKS, page(links | {other}))
        with self.assertRaises(ValueError):
            compact.checked_html(compact.BENCHMARKS, page([]))

    def test_skill_command_is_reviewed_only_in_the_assistant_guide(self):
        command = (b'<code><span class="line"><span class="c2">npx</span><span class="c3"> skills</span>'
                   b'<span class="c3"> add</span><span class="c3"> kwitosse/graphspotlight</span></span></code>')
        chunk = "docs/assets/getting-started_agent-start.md.CvAwhIwe.js"
        search = "docs/assets/chunks/@localSearchIndexroot.83stHjTJ.js"
        term = b'}}],["kwitosse",{"2":{"520":1}}]'
        for name, data in ((compact.AGENT_START, command), (chunk, command), (search, term)):
            self.assertIsNone(FORBIDDEN.search(compact.mask_reviewed(name, data)))
            self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed(name, data + data)))
            self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed(compact.GUIDE, data)))
        self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed(
            compact.AGENT_START, command.replace(b"/graphspotlight", b"/other"))))

    def test_mask_covers_only_commands_for_published_packages(self):
        for command in (b"npm install @graphspotlight/react @graphspotlight/renderer-webgl</code>",
                        b"npm install --save-exact @graphspotlight/core\n</code>",
                        b"npm install @graphspotlight/core \\\n  @graphspotlight/engine</code>",
                        b"npm install @graphspotlight/core@0.1.0-alpha.3</code>",
                        b"npm install --save-dev --save-exact @graphspotlight/core \\\n  yaml typescript @types/node@24</code>",
                        b"npm install @graphspotlight/export-browser playwright@1.61.1\n</code>",
                        b"npm install @graphspotlight/react @graphspotlight/adapter-neo4j neo4j-driver</code>",
                        b"npm install @graphspotlight/engine @graphspotlight/adapter-maplibre maplibre-gl@6.19.0</code>"):
            self.assertEqual(compact.mask_reviewed("docs/any.html", command).strip(), b"</code>")
        for command in (b"npm install @graphspotlight/unknown</code>", b"npm install @graphspotlight/reactive</code>",
                        b"npm install @graphspotlight/core@latest</code>",
                        b"npm install @graphspotlight/core@0.1.0-alpha.12</code>",
                        b"npm install @graphspotlight/core other-package</code>",
                        b"npm install @graphspotlight/core neo4j-driver other-package</code>",
                        b"npm install @graphspotlight/engine maplibre-gl@6.19.0 other-package</code>",
                        b"npm install @graphspotlight/core yaml typescript @types/node@24 other-package</code>",
                        b"npm install @graphspotlight/core\n@graphspotlight/unknown</code>",
                        b"npm install @graphspotlight/core\n@graphspotlight/engine@0.0.1</code>",
                        b"npm install @graphspotlight/core\nother-package</code>"):
            self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed("docs/any.html", command)))

    def test_mask_covers_the_repository_map_sample_once(self):
        sample = b'const a="kwitosse/graphspotlight"'
        for name in ("react/repo-map/assets/index-Vcb19q-E.js", "blog/demos/assets/index-BPBQdKCc.js"):
            self.assertIsNone(FORBIDDEN.search(compact.mask_reviewed(name, sample)))
            self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed(name, sample * 2)))
        self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed("react/explorer/assets/index-Vcb19q-E.js", sample)))

    def test_commands_stay_held_before_the_npm_alpha(self):
        command = b"npm install @graphspotlight/core</code>"
        self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed("docs/any.html", command, False)))

    def test_apps_match_the_gallery_source(self):
        root = Path(__file__).resolve().parents[2] / "examples"
        manifest = {entry["id"]: entry for entry in json.loads((root / "manifest.json").read_bytes())["examples"]}
        apps = json.loads((root / "gallery/showcase.json").read_bytes())
        self.assertEqual(
            [(app["id"], *(manifest[app["id"]][key] for key in ("previewPath", "guidePath"))) for app in apps],
            [(app, f"../{route}index.html", "/docs/" + guide) for app, route, guide in compact.APPS])
        self.assertEqual([app["id"] for app in apps if app.get("home", True)],
                         [app for app, _, _ in compact.APPS[:compact.HOME_APPS]])

    def test_home_and_gallery_show_the_reviewed_apps(self):
        gallery = app_cards(compact.APPS, "../") + page([compact.IDEAS, compact.REPOSITORY])
        compact.checked_html(compact.EXAMPLES, gallery)
        for name, data in ((compact.HOME, self.showcase), (compact.EXAMPLES, gallery)):
            for before, after in ((b"react-npm-explorer", b"react-other"), (b"/playground/", b"/react/explorer/"),
                                  (b'data-showcase="playground"', b""), (b"</article>", b"</article>" + app_cards(
                                      compact.APPS[:1]))):
                with self.subTest(name=name, after=after), self.assertRaisesRegex(ValueError, "app cards"):
                    compact.checked_html(name, data.replace(before, after, 1))

    def test_home_has_no_source_link_and_keeps_its_routes(self):
        source = compact.REPOSITORY + "/blob/main/examples/react/explorer/src/main.tsx"
        with self.assertRaisesRegex(ValueError, "external link"):
            compact.checked_html(compact.HOME, self.showcase + page([source]))
        for part in (b"/docs/compare/ogma.html", b"./docs/getting-started/", b"MIT license \xc2\xb7 npm alpha",
                     self.posts[0].encode(), b"./docs/project-status.html"):
            with self.subTest(part=part), self.assertRaises(ValueError):
                compact.checked_html(compact.HOME, self.showcase.replace(part, b""))
        for post in (f"./blog/{sorted(compact.POSTS)[3]}/", "./blog/unreviewed/"):
            with self.subTest(post=post), self.assertRaisesRegex(ValueError, "three published posts"):
                compact.checked_html(compact.HOME, self.showcase + page([post]))

    def test_docs_home_links_and_footer_script(self):
        name = "docs/index.html"
        links = [compact.IDEAS, compact.REPOSITORY, "/" + compact.GUIDE, compact.INSTALL_ANCHOR,
                 "/docs/compare/ogma.html", "/docs/compare/yfiles.html"]
        self.assertIsNone(FORBIDDEN.search(
            compact.mask_reviewed(name, compact.checked_html(name, page(links), True))))
        for link in links:
            with self.subTest(link=link), self.assertRaises(ValueError):
                compact.checked_html(name, page([other for other in links if other != link]), True)
        script = b'["GitHub","' + compact.REPOSITORY.encode() + b'"],["Ideas","' + compact.IDEAS.encode() + b'"]'
        self.assertIsNone(FORBIDDEN.search(compact.mask_reviewed("docs/assets/chunks/theme.CUUYaajr.js", script)))
        for held in (b"/blob/main/x.ts", b".git"):
            self.assertIsNotNone(FORBIDDEN.search(compact.mask_reviewed(
                "docs/assets/chunks/theme.CUUYaajr.js", script.replace(b'"]', held + b'"]'))))

    def test_header_links_the_repository_besides_the_reviewed_links(self):
        header = b'<a href="./blog/">Blog</a><a href="' + compact.REPOSITORY.encode() + b'">GitHub</a>'
        self.assertIsNone(FORBIDDEN.search(compact.mask_reviewed(
            compact.HOME, compact.checked_html(compact.HOME, header + self.showcase))))
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            compact.checked_html(compact.HOME, header.replace(b"Blog", b"Other") + self.showcase)
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            compact.checked_html(compact.HOME, header * 2 + self.showcase)
        with self.assertRaisesRegex(ValueError, "external link"):
            compact.checked_html(compact.HOME, header.replace(
                b'href="' + compact.REPOSITORY.encode(), b'href="https://example.com/" data-href="'
                + compact.REPOSITORY.encode()) + self.showcase)

    def test_feature_ideas_link_is_exact(self):
        ideas = compact.IDEAS.encode()
        gallery = app_cards(compact.APPS, "../") + page([compact.IDEAS, compact.REPOSITORY])
        self.assertIsNone(FORBIDDEN.search(compact.mask_reviewed(
            compact.EXAMPLES, compact.checked_html(compact.EXAMPLES, gallery))))
        for replacement in (b"/docs/", ideas + b"/more", ideas.replace(b"kwitosse", b"example")):
            for name, data in (("index.html", self.showcase), (compact.EXAMPLES, gallery)):
                with self.subTest(name=name), self.assertRaises(ValueError):
                    compact.checked_html(name, data.replace(ideas, replacement))

    def test_repository_links_appear_once(self):
        for name in (compact.GETTING_STARTED, compact.INSTALL, compact.EXAMPLES):
            links = compact.EXTERNAL[name]
            cards = app_cards(compact.APPS, "../") if name == compact.EXAMPLES else b""
            compact.checked_html(name, cards + page(links))
            for link in compact.REPOSITORY_LINKS[name]:
                with self.subTest(name=name, link=link), self.assertRaisesRegex(ValueError, "Duplicate"):
                    compact.checked_html(name, cards + page([*links, link]))

    def test_guides_link_only_to_listed_sources(self):
        root = Path(__file__).resolve().parents[2]
        for name, links in compact.SOURCES.items():
            for link in links:
                self.assertTrue((root / link.removeprefix(compact.REPOSITORY + "/blob/main/")).is_file(), link)
            scan_markers(name, compact.mask_reviewed(name, page(links)))
            chunk = "docs/assets/" + name[5:-5].replace("/", "_") + ".md.AbCd-_12.js"
            scan_markers(chunk, compact.mask_reviewed(chunk, page(links)))
        guide = "docs/guides/service-map.html"
        listed = compact.SOURCES[guide]
        compact.checked_html(guide, page(listed))
        source = min(listed)
        for held in (source + "?raw=1", source.replace("main", "other"), source.replace("graphspotlight", "private"),
                     min(compact.SOURCES["docs/guides/repo-map.html"])):
            with self.subTest(held=held):
                with self.assertRaises(ValueError):
                    compact.checked_html(guide, page(listed | {held}))
                with self.assertRaises(ValueError):
                    scan_markers(guide, compact.mask_reviewed(guide, page([held])))

    def test_home_install_command_is_exact(self):
        command = compact.HOME_INSTALL
        for replacement in (b"", command + command, command.replace(b"layouts", b"unknown"),
                            command + b" other", command + b"</code>npm i jest", command + b"</code>pnpm add jest"):
            with self.subTest(replacement=replacement), self.assertRaises(ValueError):
                compact.checked_html("index.html", self.showcase.replace(command, replacement))
        with self.assertRaises(ValueError):
            scan_markers("docs/unreviewed.html", command, alpha=True)

    def test_empty_shared_attribution_is_not_an_approved_build(self):
        with self.assertRaisesRegex(ValueError, "shared notices"):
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
            compact.public_status(source.replace(b"All 27", b"All 28"))
        old_status = b"The complete SDK is not yet available on npm."
        old_onboarding = b"The GraphSpotlight repository is public. " + old_status
        self.assertFalse(compact.check_registry_status(old_onboarding))
        self.assertEqual(compact.checked_html(compact.STATUS, old_status), old_status)
        self.assertTrue(compact.check_registry_status(compact.ALPHA_GETTING_STARTED))
        with self.assertRaises(ValueError):
            compact.check_registry_status(compact.ALPHA_GETTING_STARTED + old_onboarding)
        alpha_status = compact.ALPHA_STATUS + b" <code>0.1.0-alpha.11</code>."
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
