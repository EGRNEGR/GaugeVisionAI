"""Generate stable, text-selectable release figures from the public evidence tables."""
from collections import Counter
import os

os.environ.setdefault("MPLBACKEND", "Agg")
import matplotlib
import matplotlib.pyplot as plt
import numpy as np

BG, FG, MUTED, ACCENT, GREY, AMBER = "#191e20", "#f0f3ed", "#bec8c6", "#92dac9", "#708d88", "#e7bb82"
matplotlib.rcParams.update({"svg.fonttype": "none", "svg.hashsalt": "gaugevision-4",
                            "font.family": "DejaVu Sans", "axes.facecolor": BG, "figure.facecolor": BG,
                            "axes.labelcolor": MUTED, "text.color": FG, "xtick.color": MUTED, "ytick.color": MUTED,
                            "axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False,
                            "axes.spines.bottom": False, "font.size": 11, "axes.unicode_minus": False})

FIGURES = {}


def canvas(key, title, caption, source, cols=1, rows=1):
    FIGURES[key] = (title, caption, source)
    fig, grid = plt.subplots(rows, cols, figsize=(11.5, 5.2 if rows == 1 else 6.4), squeeze=False)
    fig.subplots_adjust(left=.14, right=.95, top=.75, bottom=.19, hspace=.65, wspace=.55)
    fig.text(.04, .91, title, fontsize=18, fontweight="bold")
    fig.text(.04, .84, caption, fontsize=10.4, color=MUTED)
    fig.text(.04, .054, source, fontsize=9, color=MUTED)
    for ax in grid.flat:
        ax.tick_params(length=0)
    return fig, list(grid.flat)


def fmt(number, digits=1):
    return f"{number:.{digits}f}".rstrip("0").rstrip(".").replace(".", ",") if digits else str(int(number))


def bars(ax, labels, values, units="", colors=None, digits=1, custom_labels=None):
    ax.barh(range(len(values)), values, height=.7, color=colors or [GREY] * (len(values)-1) + [ACCENT])
    ax.set_yticks(range(len(labels)), labels)
    ax.invert_yaxis()
    maximum = max(values, default=1) or 1
    ax.set_xlim(0, maximum * 1.34)
    ax.set_xticks([])
    for i, val in enumerate(values):
        label = custom_labels[i] if custom_labels else fmt(val, digits) + units
        ax.text(val + maximum * .025, i, label, va="center", fontsize=10)


def save(fig, folder, key):
    path = folder / f"{key}.svg"
    fig.savefig(path, metadata={"Date": None, "Title": FIGURES[key][0], "Description": FIGURES[key][1]})
    svg = path.read_text(encoding="utf-8").splitlines()
    path.write_text("\n".join(line.rstrip() for line in svg) + "\n", encoding="utf-8", newline="\n")
    plt.close(fig)


def generate_charts(d, folder):
    acc = Counter(row["status"] for row in d["acceptance"])
    names = ["PASS", "PARTIAL", "BLOCKED", "FAIL"]
    fig, (ax,) = canvas("acceptance", f'{acc["PASS"]} из {sum(acc.values())} требований прошли приёмку',
        "Лабораторный раннер на коде 87d6749. Объектовые проверки имеют отдельные статусы.", "Источник: acceptance.csv / acceptance_pilot_ready.json")
    bars(ax, names, [acc[x] for x in names], colors=[ACCENT, AMBER, GREY, GREY], digits=0)
    save(fig, folder, "acceptance")

    issues = d["defects"]
    sev = Counter(row["severity"] for row in issues)
    states = Counter(row["resolution_status"] for row in issues)
    fig, (ax, bx) = canvas("defects", f'{states["FIXED"]} из {len(issues)} замечаний получили статус FIXED',
        "Отдельные статусы обозначают частичные исправления, защитные настройки и ограничения пилота.", "Источник: defects.csv / DEFECT_RESOLUTION_REGISTER.csv", 2)
    bars(ax, sorted(sev), [sev[k] for k in sorted(sev)], digits=0)
    labels = ["FIXED", "Другие статусы"]
    bars(bx, labels, [states["FIXED"], len(issues)-states["FIXED"]], colors=[ACCENT, GREY], digits=0)
    ax.set_title("Исходный приоритет", loc="left")
    bx.set_title("Итог реаудита", loc="left")
    save(fig, folder, "defects")

    tests = d["pytest"]
    fig, (ax,) = canvas("pytest", f'Набор вырос с {tests[0]["passed"]} до {tests[-1]["passed"]} прошедших тестов',
        "Состав набора менялся. Пропуски и под-тесты учитываются отдельными полями в CSV.", "Источник: pytest.csv / исторические отчёты и манифест кандидата")
    vals = [int(x["passed"]) for x in tests]
    ax.bar(range(len(vals)), vals, color=[GREY]*(len(vals)-1)+[ACCENT], width=.72)
    ax.set_xticks(range(len(vals)), [r["stage"] for r in tests]); ax.set_yticks([]); ax.set_ylim(0, max(vals)*1.2)
    for i, value in enumerate(vals):
        ax.text(i, value+5, str(value), ha="center")
    save(fig, folder, "pytest")

    versions = d["versions"]
    fig, (ax, bx) = canvas("scale", "У кандидата 4.0 больше модулей приложения и тестовых файлов",
        "Количество файлов Python по деревьям Git; для 3.1 показана техническая база 142f540.", "Источник: versions.csv. Каталоги app/ и tests/.", 2)
    selected = [v for v in versions if "archive" not in v["version"]]
    for axis, key, title in [(ax, "app_python_files", "Приложение"), (bx, "test_python_files", "Тесты")]:
        bars(axis, [r["version"].split()[0] for r in selected], [int(r[key]) for r in selected], digits=0)
        axis.set_title(title, loc="left")
    save(fig, folder, "scale")

    perf = [x for x in d["perf"] if x["cameras"] == "16" and x["warmup_s"] == "12" and x["variant"] in {"v31", "c3", "w12ti1", "w16ti1"}]
    perf.sort(key=lambda x: ["v31", "c3", "w12ti1", "w16ti1"].index(x["variant"]))
    fig, (ax, bx) = canvas("performance", "Настройка потоков повысила частоту отсчётов на 16 камерах",
        "Исследовательская серия CPU, прогрев 12 с, среднее трёх повторов. Режим 16 камер экспериментальный.", "Источник: perf.csv и perf_runs.csv. Метрики — отсчёты/с; оба графика начинаются с нуля.", 2)
    for axis, key, title in [(ax, "service_rps", "Сервисные отсчёты/с"), (bx, "fresh_usable_rps", "Уникальные свежие пригодные/с")]:
        bars(axis, [r["variant"] for r in perf], [float(r[key]) for r in perf])
        axis.set_title(title, loc="left", fontsize=12)
    save(fig, folder, "performance")

    soak = d["soak_samples"]
    fig, axes = canvas("soak", "К концу часового прогона очередь MQTT опустела",
        "Телеметрия CPU precision, три источника и 20 приборов. Каждая точка соответствует записи стенда.", "Источник: soak_samples.csv / результат pilot_precision_60m. Время от начала прогона, минуты.", cols=2, rows=2)
    fig.subplots_adjust(top=.74, bottom=.16, hspace=.8, wspace=.32, left=.09)
    minutes = [float(r["t_s"])/60 for r in soak]
    for axis, key, title in zip(axes, ["pending_count", "cpu_pct", "rss_mb", "loop_lag_p95_ms"], ["Очередь, событий", "Загрузка CPU, % узла", "RSS, МБ", "Задержка цикла p95, мс"]):
        vals = [float(r[key]) for r in soak]
        axis.plot(minutes, vals, color=ACCENT, linewidth=1.6)
        axis.set_title(title, loc="left", fontsize=11)
        axis.set_ylim(0, max(vals)*1.1); axis.set_xlim(0, max(60,minutes[-1])); axis.set_xticks([0,15,30,45,60])
        axis.tick_params(labelsize=8); axis.grid(axis="y", alpha=.13)
    save(fig, folder, "soak")

    samples = [r for r in d["cv"] if r["protocol"] == "architecture_final" and r["metric"] == "accepted"]
    fig, (ax,) = canvas("cv", "На архивном наборе 3.1 приняла больше показаний, чем 3.0",
        "Сравнение рецептов в одном протоколе architecture_final. Доля принятых кадров не равна точности считывания.", "Источник: cv.csv / comparison_summary.json. Ретроспективный набор из 985 кадров.")
    bars(ax, [r["version"] for r in samples], [float(r["value"]) for r in samples], custom_labels=[f'{fmt(float(r["value"]),2)} % ({r["numerator"]}/{r["denominator"]})' for r in samples])
    ax.set_xlim(0,115)
    save(fig, folder, "cv")

    oracle = d["math"]["oracle_pilot"]
    fig, (ax,) = canvas("math", f'Полный перебор подтвердил {oracle["matched"]} из {oracle["total"]} результатов MILP',
        "Оракул проверяет планы и корректность статуса несовместности. Размер задач ограничен N ≤ 5 и T ≤ 3.", "Источник: math.json / oracle_pilot, независимый реаудит кода 87d6749.")
    bars(ax, ["Допустимое решение", "Нет допустимого плана"], [oracle["feasible"], oracle["infeasible"]], digits=0, colors=[ACCENT, GREY])
    save(fig, folder, "math")

    historical = d["math"]["historical_forecast"]["142f540"]["metrics"]
    tp, fp, fn, _ = historical["h30_confusion"]
    fig, (ax,) = canvas("forecast-quality", "На горизонте H30 прогноз пропустил большую часть пробоев",
        "82 промышленных ряда; архивный ретроспективный протокол с ограничениями разделения данных.", "Источник: math.json / historical_forecast, ревизия 142f540. Независимый набор IND-DATA-01 остаётся BLOCKED.")
    bars(ax, ["Precision", "Recall"], [historical["h30_precision_pct"], historical["h30_recall_pct"]], colors=[GREY, AMBER],
         custom_labels=[f'{fmt(historical["h30_precision_pct"], 2)} % ({tp}/{tp+fp})', f'{fmt(historical["h30_recall_pct"], 2)} % ({tp}/{tp+fn})'])
    ax.set_xlim(0,105)
    save(fig, folder, "forecast-quality")
