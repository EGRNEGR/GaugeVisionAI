"""Check or install registered GaugeVision checkpoints from an authorized directory."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
from tempfile import NamedTemporaryFile

MODELS = Path(__file__).resolve().parent.parent / "models"

def sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def model_files(source_dir: Path, models_dir: Path, *, needles_only: bool) -> list[tuple[Path, Path, str]]:
    manifest = json.loads((models_dir / "registry.json").read_text(encoding="utf-8"))
    selected = {"needle_keypoint_v31_pt", "needle_seg_v31_pt"}
    if not needles_only:
        selected.add("gauge_yolov8_legacy")

    paths = []
    for record in manifest["models"]:
        if record["model_id"] not in selected:
            continue
        filename = record["filename"]
        expected = record["sha256"].lower()
        if not re.fullmatch(r"[a-zA-Z0-9_-]+\.pt", filename) or not re.fullmatch(r"[a-f0-9]{64}", expected):
            raise ValueError(f"Invalid registry entry: {record['model_id']}")

        origin = source_dir / filename
        destination = models_dir / filename
        if not origin.is_file() or sha256(origin) != expected:
            raise ValueError(f"Missing file or SHA-256 mismatch: {filename}")
        if destination.is_symlink() or destination.exists() and (
            not destination.is_file() or sha256(destination) != expected
        ):
            raise ValueError(f"Existing destination differs: {filename}. Keep it separately before reinstalling.")
        paths.append((origin, destination, expected))
        selected.remove(record["model_id"])

    if selected:
        raise ValueError("Missing registry entries: " + ", ".join(sorted(selected)))
    return paths

def install(origin: Path, destination: Path, expected: str) -> None:
    if destination.is_file():
        if sha256(destination) != expected:
            raise ValueError(f"Destination changed: {destination.name}")
        return
    with NamedTemporaryFile(dir=destination.parent, prefix=".gaugevision-", delete=False) as stream:
        tmp = Path(stream.name)
        try:
            with origin.open("rb") as original:
                shutil.copyfileobj(original, stream)
            stream.close()
            if sha256(tmp) != expected:
                raise ValueError(f"SHA-256 changed while copying: {origin.name}")
            # Publish verified bytes atomically. An existing destination is never replaced.
            try:
                os.link(tmp, destination)
            except FileExistsError:
                if destination.is_symlink() or not destination.is_file() or sha256(destination) != expected:
                    raise
        finally:
            stream.close()
            tmp.unlink(missing_ok=True)

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Directory supplied by the rights holder or an approved channel")
    parser.add_argument("--needles-only", action="store_true", help="Select only NeedleKeypointNet and NeedleSegUNet")
    parser.add_argument("--check", action="store_true", help="Verify source SHA-256 and local conflicts without writing")
    args = parser.parse_args()
    try:
        paths = model_files(args.source.resolve(strict=True), MODELS, needles_only=args.needles_only)
        for origin, destination, expected in paths:
            if not args.check:
                install(origin, destination, expected)
            print(f"{'Verified' if args.check else 'Installed'} {destination.name}  {expected}")
    except (KeyError, OSError, ValueError) as exc:
        parser.exit(1, f"Model verification or installation failed: {exc}\n")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
