"""Exercise the preview operator command with local stubs only."""

import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent


class PreviewOperatorTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        directory = Path(scratch.name)
        self.trace = directory / "trace"
        self.bash = shutil.which("bash")
        self.assertIsNotNone(self.bash)
        self.env = {
            "PATH": str(directory),
            "TRACE": str(self.trace),
            "GRAPHSPOTLIGHT_PREVIEW_ORIGIN": "https://preview.example.invalid:8443/",
            "GRAPHSPOTLIGHT_PREVIEW_SSH_HOST": "preview-test",
            "HTTP_CODE": "401",
        }
        self.stub(
            directory / "curl",
            "printf 'curl %s\\n' \"${@: -1}\" >> \"$TRACE\"\n"
            "printf '%s' \"$HTTP_CODE\"\n",
        )
        self.stub(
            directory / "ssh",
            "printf 'ssh %s\\n' \"$*\" >> \"$TRACE\"\n"
            "printf 'releases/synthetic\\n'\n",
        )

    @staticmethod
    def stub(path, content):
        path.write_text("#!/bin/bash\n" + content, encoding="utf-8")
        path.chmod(0o700)

    def invoke(self, *args, **config):
        env = {**self.env, **config}
        return subprocess.run(
            [self.bash, str(HERE / "run.sh"), *args],
            env=env,
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )

    def test_check_uses_explicit_origin_and_pinned_alias(self):
        result = self.invoke("check")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("releases/synthetic", result.stdout)
        calls = self.trace.read_text(encoding="utf-8").splitlines()
        self.assertEqual(
            calls[:4],
            [
                "curl https://preview.example.invalid:8443/",
                "curl https://preview.example.invalid:8443/source/",
                "curl https://preview.example.invalid:8443/docs/getting-started/react.md",
                "curl https://preview.example.invalid:8443/revision.txt",
            ],
        )
        self.assertEqual(len(calls), 5)
        self.assertIn("StrictHostKeyChecking=yes", calls[4])
        self.assertIn(" preview-test ", calls[4])
        self.assertIn("readlink", calls[4])

    def test_rejects_missing_or_unsafe_config_before_network_commands(self):
        for config in (
            {"GRAPHSPOTLIGHT_PREVIEW_ORIGIN": ""},
            {"GRAPHSPOTLIGHT_PREVIEW_ORIGIN": "http://preview.example.invalid"},
            {"GRAPHSPOTLIGHT_PREVIEW_ORIGIN": "https://preview.example.invalid/path"},
            {"GRAPHSPOTLIGHT_PREVIEW_SSH_HOST": ""},
            {"GRAPHSPOTLIGHT_PREVIEW_SSH_HOST": "-oProxyCommand=false"},
        ):
            with self.subTest(config=config):
                result = self.invoke("check", **config)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("Set GRAPHSPOTLIGHT_PREVIEW_", result.stderr)
                self.assertFalse(self.trace.exists())

    def test_unprotected_preview_stops_before_ssh(self):
        result = self.invoke("check", HTTP_CODE="200")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Expected anonymous HTTP 401", result.stderr)
        self.assertEqual(
            self.trace.read_text(encoding="utf-8").splitlines(),
            ["curl https://preview.example.invalid:8443/"],
        )

    def test_deploy_rejects_invalid_revision_before_network_commands(self):
        result = self.invoke("deploy", "not-a-full-sha")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Usage:", result.stderr)
        self.assertFalse(self.trace.exists())


if __name__ == "__main__":
    unittest.main()
