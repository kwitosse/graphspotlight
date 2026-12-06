"""Run with python3 deploy/private-preview/test_nginx.py (requires nginx and curl)."""

import base64
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import unittest


class PreviewNginxTests(unittest.TestCase):
    def test_raw_text_charset(self):
        nginx = os.environ.get("NGINX_BIN") or shutil.which("nginx")
        self.assertTrue(nginx, "Install nginx or set NGINX_BIN")
        mime_types = os.environ.get("NGINX_MIME_TYPES", "/etc/nginx/mime.types")
        source = Path(__file__).with_name("nginx.conf").read_text()
        self.assertIn("listen 8080;", source)
        with tempfile.TemporaryDirectory(dir="/tmp") as directory:
            root = Path(directory)
            site = root / "site"
            sock = root / "nginx.sock"
            config = root / "nginx.conf"
            password_file = root / "htpasswd"
            # Fixture-only Basic auth, using nginx's supported {SHA} file format.
            digest = base64.b64encode(hashlib.sha1(b"fixture").digest()).decode()
            password_file.write_text(f"reader:{{SHA}}{digest}\n")
            config.write_text(
                source.replace("/tmp/", f"{root}/")
                .replace("/etc/nginx/mime.types", mime_types)
                .replace("/site/current", str(site))
                .replace("/run/preview.htpasswd", str(password_file))
                .replace("listen 8080;", f"listen unix:{sock};")
            )

            text = "Größe → 東京\n".encode()
            types = {
                "docs/guides/example.md": "text/plain; charset=utf-8",
                "source/example.ts": "text/plain; charset=utf-8",
                "source/revisions/test/example.tsx": "text/plain; charset=utf-8",
                "index.html": "text/html",
                "example.mjs": "application/javascript",
                "download.bin": "application/octet-stream",
            }
            bodies = dict.fromkeys(types, text)
            bodies["download.bin"] = bytes(range(256))
            for name in types:
                file = site / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(bodies[name])

            command = [nginx, "-p", directory, "-c", str(config), "-e", "stderr"]
            with subprocess.Popen(command + ["-g", "daemon off; master_process off;"]) as server:
                try:
                    deadline = time.monotonic() + 5
                    while not sock.exists():
                        self.assertIsNone(server.poll(), "nginx exited during startup")
                        self.assertLess(time.monotonic(), deadline, "nginx startup timed out")
                        time.sleep(0.02)
                    body = root / "body"
                    headers = root / "headers"

                    def request(name, *auth):
                        result = subprocess.check_output([
                            "curl", "--disable", "--silent", "--show-error", "--max-time", "5",
                            "--unix-socket", str(sock), "--noproxy", "*", *auth,
                            "--output", str(body), "--dump-header", str(headers),
                            "--write-out", "%{http_code} %{content_type}",
                            f"http://localhost/{name}",
                        ], text=True)
                        lines = headers.read_bytes().lower().splitlines()
                        self.assertEqual(sum(line.startswith(b"content-type:") for line in lines), 1)
                        self.assertIn(b"cache-control: private, no-store", lines)
                        self.assertIn(b"x-content-type-options: nosniff", lines)
                        return result

                    self.assertEqual(request("source/example.ts"), "401 text/html")
                    for name, expected in types.items():
                        with self.subTest(path=name):
                            self.assertEqual(request(name, "-u", "reader:fixture"), f"200 {expected}")
                            self.assertEqual(body.read_bytes(), bodies[name])
                finally:
                    server.terminate()


if __name__ == "__main__":
    unittest.main()
