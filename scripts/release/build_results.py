"""Rebuild site/results/assets and docs/release/figures from the public 4.0 evidence.

From the repository root:
    python -m pip install matplotlib==3.11.2
    python scripts/release/build_results.py

The shipped dashboard needs only a browser. Raw benchmark logs are unnecessary to rebuild it.
"""
import argparse
import csv
import json
from pathlib import Path
import shutil

from result_charts import FIGURES, generate_charts
from result_diagrams import DIAGRAMS, diagram_exports

ROOT = Path(__file__).resolve().parents[2]
FILES = {
    "pilot.json": "Манифест кандидата", "acceptance.csv": "Приёмка кандидата",
    "public_validation.json": "Повтор публичной сборки",
    "acceptance_history.csv": "История приёмки", "defects.csv": "Реестр замечаний",
    "versions.csv": "Исходные деревья версий", "pytest.csv": "История набора pytest",
    "cv.csv": "Метрики распознавания", "perf.csv": "Средние по профилям CPU",
    "perf_runs.csv": "Отдельные прогоны CPU", "math.json": "Оракулы MILP и прогноз",
    "scale.csv": "Объём изменений Git", "soak.json": "Часовой прогон",
    "soak_samples.csv": "Временной ряд часового прогона",
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evidence", type=Path, default=ROOT / "docs/evidence")
    parser.add_argument("--gallery", type=Path, default=ROOT / "docs/images/v4")
    parser.add_argument("--v6", type=Path, default=ROOT / "site/v6")
    args = parser.parse_args()
    assets = ROOT / "site/results/assets"
    figures = ROOT / "docs/release/figures"
    for folder in [assets/"data", assets/"figures", assets/"gallery", assets/"fonts", figures]:
        folder.mkdir(parents=True, exist_ok=True)
    data = {}
    for filename in FILES:
        path = args.evidence / filename
        with path.open(encoding="utf-8-sig", newline="") as stream:
            data[path.stem] = json.load(stream) if path.suffix == ".json" else list(csv.DictReader(stream))
        shutil.copyfile(path, assets / "data" / filename)
    generate_charts(data, figures)
    diagram_exports(figures)
    for name in FIGURES:
        shutil.copyfile(figures / f"{name}.svg", assets / "figures" / f"{name}.svg")
    for name in DIAGRAMS:
        for ext in ["mmd", "svg"]:
            filename = f"{name}.{ext}"
            shutil.copyfile(figures / filename, assets / "figures" / filename)

    gallery = json.loads((args.gallery / "manifest.json").read_text(encoding="utf-8-sig"))
    if gallery["candidate"] != data["pilot"]["candidate"]["commit_sha"]:
        raise ValueError("Gallery candidate differs from the evidence manifest")
    for shot in gallery["screenshots"]:
        name = shot["file"]
        if Path(name).name != name or not name.endswith(".png"):
            raise ValueError(f"Unexpected screenshot name: {name}")
        shutil.copyfile(args.gallery / name, assets / "gallery" / name)
    shutil.copyfile(args.gallery / "manifest.json", assets / "gallery/manifest.json")
    # Use the same offline type resources as the landing. The relative URLs in this sheet
    # resolve within site/results/assets, including when opening index.html from disk.
    fonts_css = (args.v6 / "css/fonts.css").read_text(encoding="utf-8-sig").replace("../assets/fonts/", "fonts/")
    (assets / "fonts.css").write_text(fonts_css, encoding="utf-8")
    for font in (args.v6 / "assets/fonts").glob("*.woff2"):
        shutil.copyfile(font, assets/"fonts"/font.name)

    data["figures"] = FIGURES
    data["diagrams"] = {key: values[:2] for key, values in DIAGRAMS.items()}
    data["gallery"] = gallery
    data["files"] = FILES
    for key in ["perf_runs", "soak_samples"]:
        del data[key]
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    (assets / "results-data.js").write_text(f"window.GaugeVisionResults = {payload};\n", encoding="utf-8")
    print(f"{len(FIGURES)} charts, {len(DIAGRAMS)} diagrams, {len(gallery['screenshots'])} screenshots, {len(FILES)} evidence files")


if __name__ == "__main__":
    main()
