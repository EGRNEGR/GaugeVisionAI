"""Render explicitly labelled synthetic dial frames using GaugeVision AI."""

from pathlib import Path
import math
import sys

import cv2

repo = Path(sys.argv[1]).resolve()
output = Path(sys.argv[2]).resolve()
sys.path.insert(0, str(repo))
from app.stream_manager import render_gauge_frame


def main() -> None:
    output.mkdir(parents=True, exist_ok=True)
    for index in range(48):
        value = 12.95 + 0.75 * math.sin(index / 47 * 2 * math.pi) + 2.45 * (index / 47) ** 2
        image = render_gauge_frame(
            code="K1-R01", name="MTP-160", unit="MPa", value=value,
            v_min=0, v_max=16, width=1280, height=720,
        )
        cv2.putText(image, "SYNTHETIC INPUT  /  MTP-160", (45, 668),
                    cv2.FONT_HERSHEY_SIMPLEX, .68, (169, 178, 186), 1, cv2.LINE_AA)
        path = output / f"{index:02}.jpg"
        if not cv2.imwrite(str(path), image, [cv2.IMWRITE_JPEG_QUALITY, 90]):
            raise OSError(f"Cannot save {path}")


if __name__ == "__main__":
    main()