#!/usr/bin/env python3
"""Build a deterministic JSON manifest for a local artwork directory."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from analyse_artwork import analyse

SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".bmp"}
COMPOSITIONS = {"landscape", "portrait", "square", "ensemble", "collage"}


def build_manifest(root: Path, overrides: dict[str, str] | None = None) -> dict[str, Any]:
    root = root.resolve()
    if not root.is_dir():
        raise NotADirectoryError(f"Artwork directory does not exist: {root}")

    overrides = overrides or {}
    invalid = {path: value for path, value in overrides.items() if value not in COMPOSITIONS}
    if invalid:
        raise ValueError(f"Unsupported composition overrides: {invalid}")

    files = sorted(
        path for path in root.rglob("*")
        if path.is_file() and path.suffix.lower() in SUPPORTED_EXTENSIONS
    )
    known_paths = {path.relative_to(root).as_posix() for path in files}
    unknown_paths = sorted(set(overrides) - known_paths)
    if unknown_paths:
        raise ValueError(f"Overrides refer to missing artwork: {unknown_paths}")

    assets = []
    failures = []
    for path in files:
        relative_path = path.relative_to(root).as_posix()
        try:
            result = analyse(path, overrides.get(relative_path, "auto"))
            assets.append({
                "assetPath": relative_path,
                "sha256": result["source"]["sha256"],
                "visualProfile": result["visualProfile"],
                "analysis": result["analysis"],
                "source": result["source"],
                "rightsReview": {
                    "status": "unknown",
                    "basis": None,
                    "attribution": None,
                    "approvedForUse": False,
                },
                "spoilerReview": {
                    "status": "unreviewed",
                    "reviewedAt": None,
                },
                "visualReview": {
                    "status": "unreviewed",
                    "compositionWasOverridden": relative_path in overrides,
                },
            })
        except Exception as error:  # Keep the rest of the catalogue ingestible.
            failures.append({
                "assetPath": relative_path,
                "error": f"{type(error).__name__}: {error}",
            })

    return {
        "schemaVersion": 1,
        "analyser": "pillow-grid-saliency-v1",
        "assetCount": len(assets),
        "failureCount": len(failures),
        "assets": assets,
        "failures": failures,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Root directory containing local artwork")
    parser.add_argument("--output", type=Path, help="Manifest output path (default: <directory>/artwork-manifest.json)")
    parser.add_argument("--overrides", type=Path, help="Optional JSON object mapping relative asset paths to reviewed composition labels")
    args = parser.parse_args()

    overrides = {}
    if args.overrides:
        overrides = json.loads(args.overrides.read_text(encoding="utf-8"))
        if not isinstance(overrides, dict) or not all(
            isinstance(key, str) and isinstance(value, str)
            for key, value in overrides.items()
        ):
            raise ValueError("Overrides JSON must be an object of relative paths to composition strings.")

    manifest = build_manifest(args.directory, overrides)
    output = args.output or args.directory / "artwork-manifest.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Wrote {manifest['assetCount']} artwork profiles to {output}")
    if manifest["failureCount"]:
        print(f"{manifest['failureCount']} image(s) could not be analysed; see failures in the manifest.", file=sys.stderr)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
