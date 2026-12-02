"""Source-backed diagrams exported as both editable Mermaid and standalone SVG."""
from html import escape
from pathlib import Path

# Every layer contains parallel nodes. Links are zero-based node IDs in reading order.
DIAGRAMS = {
    "architecture": ("Архитектура узла", "app/main.py, app/scada_gateway.py, app/db.py",
        [["Камеры|RTSP / WSS"], ["Обработка кадра|GaugePipeline"], ["Сервис измерений|GaugeService"], ["История|SQLite", "Пульт и АСУ ТП|HTTP / WS / шлюз"]],
        [(0, 1), (1, 2), (2, 3), (2, 4)]),
    "cv-pipeline": ("От кадра к углу стрелки", "app/vision.py, app/multigauge.py, app/vision_engine/estimators.py",
        [["Кадр источника|BGR"], ["Область шкалы|детекция и привязка ROI"], ["Стрелка|precision: fusion"], ["Значение|калибровка и валидация"]],
        [(0, 1), (1, 2), (2, 3)]),
    "measurement-path": ("Путь показания на пульт", "app/streamer.py, app/main.py, static/js/console/",
        [["Видеопоток|кадр источника"], ["Конвейер прибора|значение и время"], ["GaugeService|состояние измерения"], ["Пульт|REST и WebSocket"]],
        [(0, 1), (1, 2), (2, 3)]),
    "freshness": ("Свежесть показания", "app/demo.py, app/scada_gateway.py, docs/pilot/PILOT_DEPLOYMENT_GUIDE.md",
        [["Время кадра|frame_age_s", "Время отсчёта|reading_age_s"], ["Состояние|compute_live_states"], ["Свежие данные|valid / hold¹", "Данные устарели|no_fresh_data"], ["Пульт и шлюз|состояние и значение"]],
        [(0, 2), (1, 2), (2, 3), (2, 4), (3, 5), (4, 5)]),
    "history": ("Хранение измерений", "app/main.py, app/db.py, app/quality_log.py",
        [["Результат CV|GaugeReading"], ["Буфер отсчётов|запись пакетами", "Качество|события и причины"], ["Хранилище|SQLite"], ["История и тренд|запрос периода"]],
        [(0, 1), (0, 2), (1, 3), (2, 3), (3, 4)]),
    "forecast": ("Прогноз по истории прибора", "app/predictive_analytics.py, app/prediction_events.py",
        [["История отсчётов|значения и время"], ["Тренд и шум|робастная оценка"], ["Прогноз|уровень и интервал"], ["Пульт аналитика|риск выхода за уставку"]],
        [(0, 1), (1, 2), (2, 3)]),
    "optimizer": ("Выбор работ в рамках бюджета", "app/modernization_optimizer.py, app/ilp_solver.py, app/investment_planner.py",
        [["Паспорта|затраты и риск", "Ограничения|бюджет и периоды"], ["Кандидаты|оценка полезности"], ["Решатель|MILP / HiGHS"], ["Результат|статус и план"]],
        [(0, 2), (2, 3), (1, 3), (3, 4)]),
    "integrations": ("Интеграции с АСУ ТП", "app/scada_gateway.py, app/store_forward.py, integrations/ignition/",
        [["Измерения|состояние и возраст"], ["Modbus TCP|регистры чтения", "Буфер доставки|store-and-forward"], ["Ignition|теги Modbus", "Брокер MQTT|подтверждение QoS 1"]],
        [(0, 1), (0, 2), (1, 3), (2, 4)]),
    "mqtt": ("Доставка с подтверждением MQTT", "app/store_forward.py, app/scada_gateway.py",
        [["Событие|event_uuid"], ["Очередь SQLite|pending"], ["Отправка MQTT|PUBLISH QoS 1"], ["PUBACK|отметка отправки", "Сбой доставки|повтор из очереди"]],
        [(0, 1), (1, 2), (2, 3), (2, 4)]),
    "backups": ("Резервирование и восстановление", "scripts/backup_db.py, app/db_migrations.py",
        [["История|gaugevision.db", "Очередь|store_forward.db"], ["Онлайн-копии|SQLite backup API"], ["Проверка копий|SHA-256 и целостность"], ["Восстановление|проверка обеих БД"]],
        [(0, 2), (1, 2), (2, 3), (3, 4)]),
    "topology": ("Топология ограниченного пилота", "deploy/profiles/pilot-precision.env, docs/pilot/FIELD_ACCEPTANCE_PROTOCOL.md",
        [["Приборы|4–8 шкал"], ["Видеовход|1–4 камеры"], ["Локальный узел|CPU, precision"], ["Рабочее место|HTTPS / WSS", "Контур объекта|Modbus TCP / MQTT"]],
        [(0, 1), (1, 2), (2, 3), (2, 4)]),
}


def diagram_exports(folder: Path) -> None:
    for key, (title, source, layers, links) in DIAGRAMS.items():
        width, height = 1000, 286
        gap = (width - 72) / len(layers)
        box = gap - 28
        nodes = [(36 + col * gap, 113 if len(layer) == 1 else 77 + row * 78, label)
                 for col, layer in enumerate(layers) for row, label in enumerate(layer)]
        parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" role="img" aria-labelledby="t d">',
                 f'<title id="t">{escape(title)}</title><desc id="d">{escape(source)}</desc>',
                 '<defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="#90cfc1"/></marker></defs>',
                 '<rect width="100%" height="100%" fill="#191e20"/>',
                 f'<g font-family="Arial, sans-serif"><text x="36" y="46" font-size="26" fill="#f3f5ef">{escape(title)}</text>']
        mermaid = ["flowchart LR"]
        for index, (_, _, label) in enumerate(nodes):
            mermaid.append(f'  n{index}["{label.replace("|", "<br/>")}"]')
        for start, end in links:
            x1, y1, _ = nodes[start]
            x2, y2, _ = nodes[end]
            bend = (x1 + box + x2) / 2
            parts.append(f'<path d="M{x1+box},{y1+30} C{bend},{y1+30} {bend},{y2+30} {x2-4},{y2+30}" fill="none" stroke="#90cfc1" stroke-width="2" marker-end="url(#arrow)"/>')
            mermaid.append(f'  n{start} --> n{end}')
        for x, y, label in nodes:
            main, sub = map(escape, label.split("|"))
            parts += [f'<rect x="{x}" y="{y}" width="{box}" height="60" rx="4" fill="#253033" stroke="#455757"/>',
                      f'<text x="{x+11}" y="{y+25}" font-size="17" font-weight="bold" fill="#f3f5ef">{main}</text>',
                      f'<text x="{x+11}" y="{y+46}" font-size="14" fill="#b9c9c6">{sub}</text>']
        if key == "freshness":
            parts.append('<text x="36" y="234" font-size="14" fill="#c4d2cc">¹ Hold — краткое удержание последнего достоверного отсчёта. Просроченный отсчёт помечается stale.</text>')
        parts.append(f'<text x="36" y="260" font-size="13" fill="#a9b5b4">{escape(source)}</text></g></svg>')
        (folder / f"{key}.mmd").write_text("\n".join(mermaid) + "\n", encoding="utf-8")
        (folder / f"{key}.svg").write_text("\n".join(parts) + "\n", encoding="utf-8")
