"""Run the registered GaugeVision model files through their actual CPU estimators."""
import argparse
import json
from importlib.metadata import version
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--yolo", action="store_true", help="Also verify the authorized YOLO detector.")
    args = parser.parse_args()
    os.environ["GAUGEVISION_DEVICE"] = "cpu"
    os.environ["YOLO_OFFLINE"] = "1"
    sys.path.insert(0, str(ROOT))

    import cv2
    import torch
    import numpy as np
    from app import vision
    from app.vision_engine.estimators import NeuralKeypointEstimator, NeuralSegEstimator

    torch.set_num_threads(2)
    dial = cv2.imread(str(ROOT / "docs/assets/cv/roi.jpg"))
    if dial is None:
        raise RuntimeError("Missing the attributed MeterFL test image.")
    results = {}
    for estimator in (NeuralKeypointEstimator(), NeuralSegEstimator()):
        result = estimator.estimate(dial)
        backend = result.method.partition("/")[2]
        if backend != "pytorch_cpu" or result.angle_deg is None or not np.isfinite(result.angle_deg):
            raise RuntimeError(f"{type(estimator).__name__}: backend={backend}, "
                               f"reading={result.reject_reason}")
        results[type(estimator).__name__] = {"backend": backend, "method": result.method,
                                              "angle_deg": round(result.angle_deg, 3)}
    vision.set_vision_profile("precision")
    status = vision.vision_engine_status()
    assert status["profile"] == "precision"
    if args.yolo:
        if not status["yolo_available"]:
            raise RuntimeError("Registered YOLO detector did not load.")
        frame = cv2.imread(str(ROOT / "site/v6/assets/img/mg-08-source.jpg"))
        boxes = vision.yolo_gauge_boxes(frame)
        if not boxes:
            raise RuntimeError("YOLO produced no detections on the synthetic panel.")
        results["YOLOv8n"] = {"device": status["device"], "boxes": len(boxes),
                              "ultralytics": version("ultralytics")}
    print(json.dumps({"torch": torch.__version__, "models": results}, indent=2))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
