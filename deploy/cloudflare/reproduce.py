"""Full golden test using the operator's filtered inputs. No network or credentials."""
import argparse
import filecmp
import json
import tempfile
from pathlib import Path

from prepare import HERE, build, require
from public_export import ZIP, SUMS


def reproduce(archive, manifest, preview=None):
    pins = json.loads((HERE / "reviewed.json").read_bytes())
    with tempfile.TemporaryDirectory() as tmp:
        first, second = Path(tmp) / "first", Path(tmp) / "second"
        for output in (first, second):
            build(archive, manifest, output, pins, preview=preview)
        for name in (ZIP, SUMS, "receipt.json"):
            require(filecmp.cmp(first / name, second / name, shallow=False), f"Non-deterministic {name}")
        print("Two identical verified exports", pins["export_sha256"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--preview", type=Path)
    args = parser.parse_args()
    reproduce(args.archive, args.manifest, args.preview)
