"""Check the exact application imported by release commands."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path


def main() -> None:
    root = Path(__file__).resolve().parents[2]
    sys.path.insert(0, str(root))

    import app
    from app import config
    from app.main import app as api

    sha = subprocess.check_output(
        ["git", "-C", str(root), "rev-parse", "HEAD"], text=True
    ).strip()
    if len(sys.argv) != 2 or sys.argv[1] != sha:
        raise SystemExit(f"Unexpected checkout revision: {sha}")
    if Path(app.__file__).resolve() != root / "app" / "__init__.py":
        raise SystemExit(f"Unexpected import: {app.__file__}")
    if api.version != "4.0.0" or config.YOLO_DEVICE != "cpu":
        raise SystemExit(f"Unexpected version or CV device: {api.version}, {config.YOLO_DEVICE}")
    print(f"{sha} | {app.__file__} | Python {sys.version.split()[0]} | API {api.version} | CPU")


if __name__ == "__main__":
    main()
