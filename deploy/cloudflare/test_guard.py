"""Exercise the release guard against two real temporary commits and a stub API."""
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

from prepare import HERE


class GuardTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.git("init", "--quiet")
        self.git("config", "user.name", "Guard test")
        self.git("config", "user.email", "guard@example.invalid")
        self.source = self.commit("index.html", "content")
        self.sha = self.commit("deploy/cloudflare/reviewed.json", json.dumps({"revision": self.source}))
        api = self.root / "gh"
        api.write_text('#!/bin/sh\nset -eu\ntest "$2" = repos/kwitosse/graphspotlight/commits/main\n'
                       'echo "$4" | grep -Fq ".commit.verification.verified == true"\necho "$VERIFIED"\n')
        api.chmod(0o700)

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, text=True).strip()

    def commit(self, name, value):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(value)
        self.git("add", name)
        self.git("-c", "commit.gpgsign=false", "commit", "-qm", "fixture")
        return self.git("rev-parse", "HEAD")

    def allows(self, **override):
        env = dict(PATH=str(self.root) + os.pathsep + os.environ["PATH"], HOME=str(self.root),
                   GITHUB_REPOSITORY="kwitosse/graphspotlight", GITHUB_REF="refs/heads/main",
                   MODE="manual", GITHUB_EVENT_NAME="workflow_dispatch", REQUESTED=self.sha,
                   GITHUB_SHA=self.sha, VERIFIED=self.sha, AFTER=self.sha)
        return subprocess.run(["bash", HERE / "guard.sh"], cwd=self.root,
                              env={**env, **override}).returncode == 0

    def test_exact_manual_or_automatic_only(self):
        self.assertTrue(self.allows())
        self.assertTrue(self.allows(MODE="auto", GITHUB_EVENT_NAME="push"))
        for mismatch in [dict(MODE=""), dict(MODE="auto"), dict(GITHUB_EVENT_NAME="push"),
                         dict(GITHUB_EVENT_NAME="pull_request"), dict(GITHUB_REF="refs/heads/feature"),
                         dict(GITHUB_REPOSITORY="fork/graphspotlight"), dict(VERIFIED=""),
                         dict(REQUESTED=self.source), dict(VERIFIED=self.source), dict(GITHUB_SHA=self.source),
                         dict(MODE="auto", GITHUB_EVENT_NAME="push", AFTER=self.source)]:
            with self.subTest(mismatch=mismatch):
                self.assertFalse(self.allows(**mismatch))

    def test_sealed_review_follows_source_without_self_pin(self):
        self.commit(".github/workflows/website.yml", "transport")
        self.commit("deploy/cloudflare/sealed.mjs", "helper")
        self.sha = self.commit("deploy/cloudflare/reviewed.json", json.dumps(
            {"revision": self.source, "sealed_sha256": "a" * 64}))
        self.assertTrue(self.allows())
        self.assertFalse(self.allows(REQUESTED=self.source))
        self.sha = self.commit("docs/index.md", "changed after sealing")
        self.assertFalse(self.allows())

    def test_stale_content(self):
        self.sha = self.commit("index.html", "new content")
        self.assertFalse(self.allows())
