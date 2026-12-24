"""Exercise the post-deployment check without contacting production."""
import unittest
from unittest.mock import Mock, call, patch

import check_live
import test_prepare


class LiveCheckTests(unittest.TestCase):
    @patch("http.client.HTTPSConnection", autospec=True)
    def test_preview_requests_and_rejections(self, https):
        release = test_prepare.ReleaseTests()
        release.setUp()
        self.addCleanup(release.doCleanups)
        release.stage(release.package())
        site = release.output / "public"
        release.files["index.html"] = BeaconTests.PAGE
        (site / "index.html").write_bytes(BeaconTests.PAGE)
        bodies = {check_live.url_path(name): data for name, data in release.files.items()}
        headers = {"X-Robots-Tag": "noindex, nofollow", "Cache-Control": "private, no-store",
                   "Content-Type": "application/javascript"}
        connection = https.return_value
        overrides = {}

        def respond():
            method, route = connection.request.call_args.args
            self.assertEqual(method, "GET")
            status, body, changes = overrides.get(
                route, (200 if route in bodies else 404, bodies.get(route, b"missing"), {}))
            response = Mock(status=status)
            response.read.return_value = body
            response.getheader.side_effect = (headers | changes).get
            return response

        connection.getresponse.side_effect = respond
        check_live.smoke(site)
        https.assert_called_once_with("graphspotlight.dev", timeout=15)
        for route in ("/revision.txt", "/docs/", "/storybook/iframe", "/source/", "/sitemap.xml"):
            connection.request.assert_any_call("GET", route)
        connection.close.assert_called_once()

        overrides = {"/": (200, BeaconTests.PAGE.replace(b"</body>", BeaconTests.TAG + b"</body>"), {})}
        check_live.smoke(site)

        for route, status, body, changes, error in (
            ("/revision.txt", 503, bodies["/revision.txt"], {}, "Wrong status"),
            ("/source/", 200, b"", {}, "Wrong status"),
            ("/", 200, bodies["/"], {"X-Robots-Tag": None}, "Unexpected headers"),
            ("/", 200, bodies["/"], {"Cache-Control": "public"}, "Unexpected headers"),
            ("/revision.txt", 200, b"stale", {}, "Unexpected bytes"),
        ):
            with self.subTest(route=route, error=error, headers=changes):
                overrides = {route: (status, body, changes)}
                with self.assertRaisesRegex(ValueError, error):
                    check_live.smoke(site)


class BeaconTests(unittest.TestCase):
    PAGE = b"<p>Hi</p>\n</body>\n</html>\n"
    TAG = (b'<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js/vce701823e78c43" '
           b'integrity="sha512-UKNk8Gbx+/w==" data-cf-beacon=\'{"version":"2024.11.0","token":"0"}\' '
           b'crossorigin="anonymous"></script>\n')

    def served(self, tag):
        return self.PAGE.replace(b"</body>", tag + b"</body>")

    def test_ignores_the_analytics_tag_on_pages(self):
        for tag in (b"", self.TAG, self.TAG.rstrip()):
            self.assertEqual(check_live.without_beacon("index.html", self.served(tag)), self.PAGE)

    def test_reports_everything_else(self):
        for name, body in (
            ("index.html", self.served(self.TAG * 2)),
            ("index.html", self.served(self.TAG.replace(b"cloudflareinsights.com", b"example.com"))),
            ("index.html", self.served(self.TAG.replace(b"></script>", b">alert(1)</script>"))),
            ("index.html", self.served(self.TAG.replace(b"crossorigin=", b'onload="alert(1)" crossorigin='))),
            ("index.html", self.TAG + self.PAGE),
            ("index.html", self.served(self.TAG).replace(b"Hi", b"Ho")),
            ("robots.txt", self.served(self.TAG)),
        ):
            with self.subTest(name=name, body=body):
                self.assertNotEqual(check_live.without_beacon(name, body), self.PAGE)


class DifferenceTests(unittest.TestCase):
    def test_names_the_inserted_part(self):
        message = check_live.difference("index.html", b"<p>Hi</p></body>", b"<p>Hi</p><script></body>", "1-FRA")
        self.assertIn("got 24 bytes, expected 16, cf-ray 1-FRA, first difference at byte 10: b'script>", message)

    def test_reports_a_truncated_page_and_limits_the_excerpt(self):
        self.assertIn("first difference at byte 3: b''", check_live.difference("a", b"abcdef", b"abc", None))
        self.assertLess(len(check_live.difference("a", b"", b"x" * 5000, None)), 400)


class PropagationTests(unittest.TestCase):
    @patch("time.sleep", autospec=True)
    @patch("builtins.print")
    @patch("check_live.smoke", autospec=True)
    def test_repeats_the_whole_check_until_it_passes(self, smoke, _print, sleep):
        smoke.side_effect = [ValueError("Unexpected headers"), ConnectionResetError(), None]
        check_live.wait_until_live("site", attempts=5, delay=7)
        self.assertEqual(smoke.call_args_list, [call("site")] * 3)
        self.assertEqual(sleep.call_args_list, [call(7)] * 2)

    @patch("time.sleep", autospec=True)
    @patch("builtins.print")
    @patch("check_live.smoke", autospec=True)
    def test_persistent_mismatch_still_fails(self, smoke, _print, sleep):
        smoke.side_effect = ValueError("Unexpected bytes")
        with self.assertRaisesRegex(ValueError, "Unexpected bytes"):
            check_live.wait_until_live("site", attempts=3, delay=7)
        self.assertEqual(smoke.call_count, 3)
        self.assertEqual(sleep.call_count, 2)
