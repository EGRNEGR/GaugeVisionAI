# Архитектура GaugeVision AI 4.0

GaugeVision запускается на вычислительном узле рядом с камерами. FastAPI обслуживает веб-пульт и API. Приложение хранит интервалы качества, отсчёты и события в SQLite. Шлюз отдаёт измерения внешней диспетчерской.

```mermaid
flowchart LR
  A["Камера или файл"] --> B["Захват и FrameBroker"]
  B --> C["CV и калибровка прибора"]
  C --> D["Снимок состояния и контроль свежести"]
  D --> UI["Пульт и WebSocket"]
  D --> DB[("SQLite WAL")]
  DB --> P["История, диагностика и прогноз"]
  P --> O["Приоритеты модернизации и черновик ТЗ"]
  D --> S[("Очередь MQTT")]
  S --> M["Брокер MQTT QoS 1"]
  D --> T["Регистры Modbus TCP"]
```

| Подсистема | Реализация | Контракт |
| --- | --- | --- |
| Захват и CV | [streamer](../app/streamer.py), [stream manager](../app/stream_manager.py), [vision](../app/vision.py), [vision engine](../app/vision_engine/) | Потоки RTSP, MJPEG, USB, файл и браузерный захват. Область шкалы задаётся автоматически или вручную. Для щита каждый прибор получает отдельную калибровку |
| Свежесть | [measurement](../app/ng_contracts/measurement.py), [quality](../app/ng_contracts/quality.py), [quality log](../app/quality_log.py) | Отсчёт различает идентификатор прибора, ревизию калибровки и время. При потере свежести текущий статус меняется |
| История | [db](../app/db.py), [миграции](../app/db_migrations.py) | SQLite WAL, асинхронный доступ, агрегации и транзакционные миграции |
| Интеграции | [gateway](../app/scada_gateway.py), [store-and-forward](../app/store_forward.py) | Modbus TCP для чтения. Буфер SQLite сохраняет очередь MQTT, а подтверждение доставки управляет её удалением |
| Прогноз | [predictive analytics](../app/predictive_analytics.py), [dispatch](../app/dispatch_analyzer.py) | Расчёт уставок и ETA использует доступные отсчёты текущей калибровки и единицы измерения |
| Модернизация | [optimizer](../app/modernization_optimizer.py), [MILP](../app/investment_planner.py), [ТЗ](../app/spec_generator.py) | Допущения, бюджеты и ограничения поступают от инженера. Сервис возвращает статус решателя и формирует черновик документа |

В CV-профилях Legacy, Eco, Balanced и Precision меняются оценщики стрелки и порядок их применения. Precision может использовать два нейросетевых оценщика и OpenCV при наличии авторизованных весов. CV-PERF-01 оптимизирует локализацию в подходящих случаях. Измеренная доля вызовов и выигрыш зависят от кадров.

Двухточечная калибровка переводит угол стрелки в инженерную величину с учётом направления шкалы. Значения из разных ревизий калибровки следует анализировать отдельно. Для Modbus используйте [карту регистров](MODBUS_REGISTER_MAP.md).

## API

| Задача | Маршруты |
| --- | --- |
| Версия и доступность | `GET /api/meta`, `GET /api/health` |
| Камеры, приборы и история | `/api/cameras`, `/api/instruments`, `/api/instruments/{id}/history`, `/api/instruments/{id}/export.csv` |
| Обновления пульта | `/ws/dashboard` |
| Диагностика | `/api/vision/status`, `/api/architecture/status`, `/api/scada/status` |
| Прогноз | `/api/predictive/overview`, `/api/predictive/instrument/{id}` |
| Планирование | `POST /api/optimizer/solve`, `POST /api/optimizer/multiperiod` |
| Техническое задание | `POST /api/specs/preview`, `POST /api/specs/generate` |

Точные схемы и правила доступа задаёт [приложение FastAPI](../app/main.py). В промышленном режиме публикация OpenAPI отключена. Полноценная проверка внешней SCADA входит в объектовый протокол. Исторический стенд Ignition описан в [материалах 3.1](../integrations/ignition/README.md).

[Развёртывание](DEPLOYMENT.md) | [Безопасность](SECURITY.md) | [Ограничения](KNOWN_LIMITATIONS.md)
