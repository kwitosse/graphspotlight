"""Unit regressions for the private release preflight."""
from io import BytesIO
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch


RELEASE = Path(__file__).resolve().parent
AUDIT = runpy.run_path(str(RELEASE / "verify-private-export.py"))
AGE = runpy.run_path(str(RELEASE / "check-registry-age.py"))


class PrivatePreflightTests(unittest.TestCase):
    def test_marker_near_misses_do_not_block_neutral_sources(self):
        scan = AUDIT["scan"]
        scan("benign.txt", b"InternetExplorer with an ogmarkup fallback and 194.164.194.1412")
        for marker in (b"Kwitosse", b"@graphspotlight/core", b"ogma"):
            with self.subTest(marker=marker), self.assertRaisesRegex(ValueError, "Public boundary"):
                scan("disallowed.txt", marker)

    def test_held_names_match_whole_words_and_hyphenated_pairs(self):
        held = {AUDIT["sha256"](b"sample"), AUDIT["sha256"](b"two-part")}
        findings = AUDIT["findings"]
        with patch.dict(findings.__globals__, {"HELD_NAMES": held}):
            for content in (b"The Sample app", b"x/two-part/y", b"a-two-part"):
                self.assertEqual(findings(content), ["held names"])
            for content in (b"samples", b"two part", b"two-parts"):
                self.assertEqual(findings(content), [])

    def test_both_cli_guards_reject_optimized_python(self):
        for name in ("verify-private-export.py", "check-registry-age.py"):
            with self.subTest(name=name):
                result = subprocess.run(
                    [sys.executable, "-O", str(RELEASE / name), "--help"],
                    capture_output=True, text=True, timeout=10,
                )
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("without optimization", result.stderr)

    def test_age_checks_assert_missing_time_for_both_pinned_clients(self):
        check = AGE["check_result"]
        with TemporaryDirectory() as temp:
            installed = Path(temp) / "installed.json"
            success = subprocess.CompletedProcess([], 0, stdout="")
            rejection = subprocess.CompletedProcess([], 1, stdout="NO_MATURE_MATCHING_VERSION")
            self.assertEqual(check("pnpm", "missing-time", rejection, installed), "blocked")
            with self.assertRaisesRegex(AssertionError, "expected blocked"):
                check("pnpm", "missing-time", success, installed)
            installed.write_text(json.dumps({"version": AGE["VERSION"]}))
            self.assertEqual(check("npm", "missing-time", success, installed), "allowed")
            with self.assertRaisesRegex(AssertionError, "expected allowed"):
                check("npm", "missing-time", rejection, installed)
            installed.write_text(json.dumps({"version": "0.1.0-alpha.1"}))
            with self.assertRaisesRegex(AssertionError, "wrong exact version"):
                check("npm", "old-enough", success, installed)

    def test_fixture_config_whitelists_environment_and_uses_empty_npmrc(self):
        inherited = {
            "NPM_TOKEN": "fixture-canary", "NPM_CONFIG_USERCONFIG": "/fixture/user.npmrc",
            "PNPM_CONFIG_GLOBALCONFIG": "/fixture/global.npmrc",
            "HTTPS_PROXY": "http://127.0.0.1:8192", "NODE_OPTIONS": "--require fixture",
        }
        with TemporaryDirectory() as temp, patch.dict(os.environ, inherited):
            project = Path(temp)
            env = AGE["fixture_environment"](project, "http://127.0.0.1:9911/", ["/usr/bin/node"])
            self.assertTrue(inherited.keys().isdisjoint(env))
            self.assertEqual(env["HOME"], str(project))
            self.assertEqual(env["npm_config_registry"], "http://127.0.0.1:9911/")
            for key in ("npm_config_userconfig", "npm_config_globalconfig"):
                config = Path(env[key])
                self.assertEqual(config.parent, project)
                self.assertEqual(config.read_bytes(), b"")

    def test_real_tar_reader_requires_the_exact_neutral_version_and_dependency_pin(self):
        read_package = AUDIT["package_contents"]
        version = AUDIT["VERSION"]
        with TemporaryDirectory() as temp:
            source = Path(temp)
            package = source / "packages" / "fixture"
            package.mkdir(parents=True)
            license_text = b"MIT fixture"
            (package / "LICENSE").write_bytes(license_text)
            manifest = {
                "name": "@snapshot-example/fixture", "version": version, "private": True,
                "license": "MIT", "author": "Fixture contributor", "files": ["LICENSE"],
                "repository": {"url": "https://example.invalid/source"},
                "homepage": "https://example.invalid/docs",
                "bugs": {"url": "https://example.invalid/support"},
                "publishConfig": {"registry": "https://example.invalid/registry/"},
                "dependencies": {"@snapshot-example/core": "workspace:*"},
            }
            (package / "package.json").write_text(json.dumps(manifest))
            archive = source / "fixture.tgz"

            def pack(packed_version, dependency):
                packed = {
                    **manifest, "version": packed_version,
                    "dependencies": {"@snapshot-example/core": dependency},
                }
                entries = {"package/LICENSE": license_text,
                           "package/package.json": json.dumps(packed).encode()}
                with tarfile.open(archive, "w:gz") as tar:
                    for name, content in entries.items():
                        info = tarfile.TarInfo(name)
                        info.size = len(content)
                        tar.addfile(info, BytesIO(content))

            pack(version, version)
            self.assertEqual(read_package(archive, source, license_text)["version"], version)
            pack("0.0.0-draft.1", version)
            with self.assertRaisesRegex(AssertionError, "expected exact packed version"):
                read_package(archive, source, license_text)
            pack(version, "^0.0.0-draft.0")
            with self.assertRaisesRegex(AssertionError, "dependencies"):
                read_package(archive, source, license_text)


if __name__ == "__main__":
    unittest.main()

