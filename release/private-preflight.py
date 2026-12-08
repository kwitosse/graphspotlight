"""Verify a built neutral export and local package-manager age behavior."""
import argparse
import json
from pathlib import Path
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Built neutral export")
    parser.add_argument("transforms", type=Path, help="Private source provenance ledger")
    parser.add_argument("--evidence", type=Path, help="Optional combined JSON output")
    args = parser.parse_args()
    if not __debug__:
        parser.exit(1, "Release preflight requires Python without optimization.\n")
    release = Path(__file__).resolve().parent

    def run(name, *arguments):
        return subprocess.check_output(
            [sys.executable, "-B", str(release / name), *arguments], text=True,
        )

    run("test_private_preflight.py")
    audit = json.loads(run("verify-private-export.py", str(args.source), str(args.transforms)))
    react = next(case for case in audit["browser"]["cases"] if case["framework"] == "react")
    if react.get("reactVersion") != "19.2.9" or react["typecheck"] != "passed":
        parser.exit(1, "The private preflight requires a passed packed React 19.2.9 consumer.\n")
    optional = json.loads((args.source / "draft-output" / "packed-optionals.json").read_text())
    expected_webgl = {
        "layoutBackend": "webgl",
        "rendererBackend": "webgl",
        "layoutFallbackReason": "graph-too-large",
        "rendererFallbackReason": "webgl-unavailable",
    }
    if (optional.get("elk") != {"worker": True, "nodes": 3, "leftToRight": True}
            or optional.get("graphml") != {"nodes": 2, "edges": 1, "roundTrip": True}
            or any(optional.get("webgl", {}).get(key) != value for key, value in expected_webgl.items())
            or "swiftshader" not in optional.get("webgl", {}).get("renderer", "").lower()):
        parser.exit(1, "The private preflight requires passed GraphML, ELK Worker and software WebGL checks.\n")
    age = json.loads(run("check-registry-age.py"))
    if args.evidence is not None:
        args.evidence.write_text(json.dumps({"neutralAudit": audit, "optionalRuntime": optional, "registryAgeFixture": age}, indent=2) + "\n")
    print(f"Passed private preflight for {len(audit['packages'])} packed packages "
          f"and {len(age['cases'])} isolated registry-age cases.")


if __name__ == "__main__":
    main()

