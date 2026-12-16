"""Exercise the post-deployment check without contacting production."""
import unittest
from unittest.mock import Mock, patch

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
