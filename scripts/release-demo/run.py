"""Run a loopback-only browser capture against the recorded release candidate."""

import argparse
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from zipfile import ZipFile

SCRIPTS = Path(__file__).resolve().parent
RELEASE = SCRIPTS.parents[1]
LOOPBACK = "127.0.0.1"


def wait_for_server(server: subprocess.Popen, port: int, stderr: Path) -> None:
    deadline = time.monotonic() + 50
    while time.monotonic() < deadline and server.poll() is None:
        try:
            with socket.create_connection((LOOPBACK, port), timeout=.5):
                return
        except OSError:
            time.sleep(.5)
    raise RuntimeError(f"Demo server startup failed. See {stderr}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-repo", type=Path, default=RELEASE)
    parser.add_argument("--revision", default="HEAD")
    parser.add_argument("--output", type=Path, default=RELEASE / "docs" / "images" / "v4")
    parser.add_argument("--port", type=int, default=18443)
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error("--port must be between 1024 and 65535")
    with socket.socket() as test_socket:
        test_socket.bind((LOOPBACK, args.port))

    work = Path(tempfile.mkdtemp(prefix="gaugevision-release-demo-"))
    archive = work / "candidate.zip"
    subprocess.run(
        ["git", "-C", str(args.source_repo.resolve()), "archive", "--format=zip",
         f"--output={archive}", args.revision, "--"],
        check=True,
    )
    with ZipFile(archive) as source:
        source.extractall(work)

    child_env = os.environ | {
        "PYTHONDONTWRITEBYTECODE": "1",
        "YOLO_OFFLINE": "1",
        "CUDA_VISIBLE_DEVICES": "-1",
        "YOLO_CONFIG_DIR": str(work / "yolo"),
        "GAUGEVISION_AUTH_REQUIRED": "1",
        "GAUGEVISION_ADMIN_USER": "demo",
        "GAUGEVISION_ADMIN_PASS": f"LocalDemo-{secrets.token_urlsafe(24)}",
        "GAUGEVISION_PLANT_NAME": "Demonstration Test Bench",
        "GAUGEVISION_PLANT_BRANCH": "Training Facility",
        "GAUGEVISION_MODBUS_ENABLED": "0",
        "GAUGEVISION_MQTT_ENABLED": "0",
        "GAUGEVISION_VISION_PROFILE": "legacy",
        "GAUGEVISION_DEMO_CAPTURE_PORT": str(args.port),
    }
    frames = work / "frames"
    subprocess.run(
        [sys.executable, "-B", str(SCRIPTS / "render_frames.py"), str(work), str(frames)],
        cwd=work, env=child_env, check=True,
    )
    stderr = work / "server.stderr.log"
    with (work / "server.stdout.log").open("wb") as out, stderr.open("wb") as err:
        server = subprocess.Popen(
            [sys.executable, "-B", "run.py", "--host", LOOPBACK, "--port", str(args.port),
             "--lan-ip", LOOPBACK, "--device", "cpu", "--demo", "--db", "data/screen-capture.sqlite3"],
            cwd=work, env=child_env, stdout=out, stderr=err,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        try:
            wait_for_server(server, args.port, stderr)
            subprocess.run(
                ["node", str(SCRIPTS / "capture.cjs"), str(frames), str(args.output.resolve())],
                env=child_env, check=True,
            )
        finally:
            if server.poll() is None:
                server.terminate()
                server.wait(timeout=15)


if __name__ == "__main__":
    main()