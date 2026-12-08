"""Exercise npm and pnpm age policy against an in-memory loopback registry."""
from base64 import b64encode
from datetime import UTC, datetime, timedelta
from hashlib import sha1, sha512
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
import tarfile


NAME = "release-age-only-fixture"
VERSION = "0.1.0-alpha.0"


def package_bytes():
    raw = json.dumps({"name": NAME, "version": VERSION}).encode()
    buffer = BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        info = tarfile.TarInfo("package/package.json")
        info.size = len(raw)
        tar.addfile(info, BytesIO(raw))
    return buffer.getvalue()


def registry(payload):
    class Registry(BaseHTTPRequestHandler):
        def do_GET(self):
            base = f"http://127.0.0.1:{self.server.server_port}"
            case, _, package = self.path.removeprefix("/").partition("/")
            if case not in {"too-new", "old-enough", "missing-time"}:
                self.send_error(404)
                return
            if package == NAME:
                tar_url = f"{base}/{case}/package.tgz"
                manifest = {"name": NAME, "version": VERSION, "dist": {
                    "tarball": tar_url, "shasum": sha1(payload).hexdigest(),
                    "integrity": "sha512-" + b64encode(sha512(payload).digest()).decode(),
                }}
                metadata = {"name": NAME, "dist-tags": {"alpha": VERSION},
                            "versions": {VERSION: manifest}}
                if case != "missing-time":
                    when = datetime.now(UTC) - (timedelta(days=3) if case == "old-enough" else timedelta(minutes=1))
                    metadata["time"] = {VERSION: when.isoformat().replace("+00:00", "Z")}
                data = json.dumps(metadata).encode()
                mime = "application/json"
            elif package == "package.tgz":
                data, mime = payload, "application/octet-stream"
            else:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *args):
            pass

    return ThreadingHTTPServer(("127.0.0.1", 0), Registry)


def run():
    results = []
    with registry(package_bytes()) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            for manager in ("npm", "pnpm"):
                version = subprocess.check_output([manager, "--version"], text=True).strip()
                for case in ("too-new", "old-enough", "missing-time"):
                    with TemporaryDirectory(prefix="release-age-") as directory:
                        project = Path(directory)
                        (project / "package.json").write_text(json.dumps({
                            "name": "fixture-consumer", "private": True,
                            "dependencies": {NAME: VERSION},
                        }))
                        url = f"http://127.0.0.1:{server.server_port}/{case}/"
                        args = [manager, "install", f"--registry={url}", "--ignore-scripts"]
                        if manager == "npm":
                            args += ["--min-release-age=1", "--no-audit", "--no-fund",
                                     "--fetch-retries=0", f"--cache={project / 'cache'}"]
                        else:
                            (project / "pnpm-workspace.yaml").write_text(
                                "minimumReleaseAge: 1440\nminimumReleaseAgeStrict: true\n"
                                "minimumReleaseAgeIgnoreMissingTime: false\n"
                            )
                            args += ["--no-frozen-lockfile", f"--store-dir={project / 'store'}",
                                     f"--cache-dir={project / 'cache'}"]
                        result = subprocess.run(args, cwd=project, text=True, stdout=subprocess.PIPE,
                                                stderr=subprocess.STDOUT, timeout=25)
                        observed = "allowed" if result.returncode == 0 else "blocked"
                        installed = project / "node_modules" / NAME / "package.json"
                        if observed == "allowed":
                            assert json.loads(installed.read_text())["version"] == VERSION
                        else:
                            assert not installed.exists()
                            assert re.search(r"release[ -]?age|no matching version|ETARGET|missing.*time|NO_MATURE_MATCHING_VERSION",
                                             result.stdout, re.I), result.stdout
                        if case != "missing-time":
                            assert observed == ("allowed" if case == "old-enough" else "blocked"), result.stdout
                        results.append({"manager": manager, "version": version, "case": case,
                                        "observed": observed, "exit": result.returncode})
        finally:
            server.shutdown()
            worker.join()
    print(json.dumps({"registry": "loopback synthetic metadata", "cases": results}, indent=2))


if __name__ == "__main__":
    run()

