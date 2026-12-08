"""Exercise npm and pnpm age policy against an in-memory loopback registry."""
from base64 import b64encode
from datetime import UTC, datetime, timedelta
from hashlib import sha1, sha512
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
import os
from pathlib import Path
import shutil
import re
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
import tarfile


if not __debug__:
    raise SystemExit("Release preflight requires Python without optimization.")

NAME = "release-age-only-fixture"
VERSION = "0.1.0-alpha.0"
EXPECTED = {
    "npm": ("11.19.1", {"too-new": "blocked", "old-enough": "allowed", "missing-time": "allowed"}),
    "pnpm": ("11.7.0", {"too-new": "blocked", "old-enough": "allowed", "missing-time": "blocked"}),
}
AGE_ERROR = re.compile(
    r"release[ -]?age|no matching version|ETARGET|missing.*time|NO_MATURE_MATCHING_VERSION", re.I
)


def fixture_environment(project, registry_url, tools):
    """Give package managers an empty home, config, cache and environment."""
    paths = [str(Path(tool).parent) for tool in tools]
    user_config = project / "user.npmrc"
    global_config = project / "global.npmrc"
    user_config.touch()
    global_config.touch()
    return {
        "PATH": os.pathsep.join(dict.fromkeys(paths)),
        "HOME": str(project),
        "XDG_CONFIG_HOME": str(project / "xdg-config"),
        "XDG_CACHE_HOME": str(project / "xdg-cache"),
        "XDG_DATA_HOME": str(project / "xdg-data"),
        "XDG_STATE_HOME": str(project / "xdg-state"),
        "PNPM_HOME": str(project / "pnpm-home"),
        "npm_config_userconfig": str(user_config),
        "npm_config_globalconfig": str(global_config),
        "npm_config_registry": registry_url,
        "npm_config_audit": "false",
        "npm_config_fund": "false",
        "npm_config_update_notifier": "false",
        "npm_config_fetch_retries": "0",
        "CI": "true",
    }


def check_result(manager, case, result, installed):
    _, expected = EXPECTED[manager]
    observed = "allowed" if result.returncode == 0 else "blocked"
    if observed != expected[case]:
        raise AssertionError(
            f"{manager} {case}: expected {expected[case]}, observed {observed}.\n{result.stdout}"
        )
    if observed == "allowed":
        if json.loads(installed.read_text())["version"] != VERSION:
            raise AssertionError(f"{manager} {case}: installed the wrong exact version")
    elif installed.exists() or not AGE_ERROR.search(result.stdout):
        raise AssertionError(f"{manager} {case}: expected an age-policy rejection.\n{result.stdout}")
    return observed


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
            if self.headers.get("Authorization") or self.headers.get("Proxy-Authorization"):
                self.server.auth_seen = True
                self.send_error(403)
                return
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
    names = ("node", *EXPECTED)
    tools = [shutil.which(name) for name in names]
    if not all(tools):
        raise SystemExit("Private release preflight requires Node, npm and pnpm on PATH.")
    commands = dict(zip(names, tools, strict=True))
    results = []
    with registry(package_bytes()) as server:
        server.auth_seen = False
        base = f"http://127.0.0.1:{server.server_port}"
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            for manager, (expected_cli, cases) in EXPECTED.items():
                command = commands[manager]
                with TemporaryDirectory(prefix="release-age-version-") as directory:
                    project = Path(directory)
                    version = subprocess.check_output(
                        [command, "--version"], cwd=project, text=True,
                        env=fixture_environment(project, base, tools), timeout=15,
                    ).strip()
                if version != expected_cli:
                    raise SystemExit(
                        f"Expected {manager} {expected_cli}, found {version}. "
                        "Review the expected outcomes as a test change before updating the pin."
                    )
                for case in cases:
                    with TemporaryDirectory(prefix="release-age-") as directory:
                        project = Path(directory)
                        (project / "package.json").write_text(json.dumps({
                            "name": "fixture-consumer", "private": True,
                            "dependencies": {NAME: VERSION},
                        }))
                        url = f"{base}/{case}/"
                        args = [command, "install", f"--registry={url}", "--ignore-scripts"]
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
                        result = subprocess.run(
                            args, cwd=project, text=True, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, env=fixture_environment(project, url, tools),
                            timeout=25,
                        )
                        installed = project / "node_modules" / NAME / "package.json"
                        observed = check_result(manager, case, result, installed)
                        results.append({"manager": manager, "version": version, "case": case,
                                        "observed": observed, "exit": result.returncode})
        finally:
            server.shutdown()
            worker.join()
        if server.auth_seen:
            raise AssertionError("Package manager sent authentication to the loopback registry.")
    print(json.dumps({"registry": "loopback synthetic metadata", "cases": results}, indent=2))


if __name__ == "__main__":
    run()
