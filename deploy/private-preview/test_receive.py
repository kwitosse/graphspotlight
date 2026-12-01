"""Exercise the receiver's deploy and rollback commands with isolated fixtures."""

from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
import sys
import tarfile
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import receive


def archive(entries):
    body = io.BytesIO()
    with tarfile.open(fileobj=body, mode="w:gz") as output:
        for name, data in entries.items():
            file = tarfile.TarInfo(name)
            file.size = len(data)
            output.addfile(file, io.BytesIO(data))
    return body.getvalue()


class PreviewReceiverTests(unittest.TestCase):
    revision = "1" * 40
    files = {
        "index.html": b"Home",
        "gallery/index.html": b"Gallery",
        "docs/index.html": b"Docs",
        "docs/getting-started/react.md": b"Guide",
        "source-viewer.css": b"a {}",
        "revision.txt": (revision + "\n").encode(),
        "manifest.json": json.dumps({"examples": [{"previewPath": "index.html"}]}).encode(),
    }

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        (self.root / "releases" / "empty").mkdir(parents=True)
        self.current = self.root / "current"
        self.current.symlink_to("releases/empty")

    def command(self, *arguments, body=b""):
        with (
            patch.object(receive, "ROOT", self.root),
            patch.object(sys, "argv", ["receive.py", *arguments]),
            patch.object(sys, "stdin", SimpleNamespace(buffer=io.BytesIO(body))),
            patch.object(receive.os, "umask"),
            redirect_stdout(io.StringIO()),
        ):
            receive.main()

    def send(self, files, sha256=None):
        body = archive(files)
        sha256 = sha256 or hashlib.sha256(body).hexdigest()
        self.command("deploy", self.revision, sha256, body=body)
        return f"{self.revision}-{sha256}"

    def test_verified_archive_activates_and_can_roll_back_to_empty(self):
        release = self.send(self.files)
        self.assertEqual(self.current.readlink(), Path("releases") / release)
        self.assertEqual((self.current / "revision.txt").read_bytes(), self.files["revision.txt"])
        self.command("rollback", "empty")
        self.assertEqual(self.current.readlink(), Path("releases/empty"))
        self.command("rollback", release)
        self.assertEqual(self.current.readlink(), Path("releases") / release)

    def test_invalid_digest_preserves_current_release(self):
        original = self.send(self.files)
        with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
            self.send(self.files, "f" * 64)
        self.assertEqual(self.current.readlink(), Path("releases") / original)

    def test_rejects_hidden_archive_entries(self):
        with self.assertRaisesRegex(ValueError, "Invalid archive path"):
            self.send({**self.files, ".private": b"hidden"})
        self.assertEqual(self.current.readlink(), Path("releases/empty"))

    def test_size_limit_applies_to_extracted_files(self):
        combined = sum(map(len, self.files.values()))
        with patch.object(receive, "MAX_BYTES", combined - 1):
            with self.assertRaisesRegex(ValueError, "after extraction"):
                self.send(self.files)
        self.assertEqual(self.current.readlink(), Path("releases/empty"))


if __name__ == "__main__":
    unittest.main()
