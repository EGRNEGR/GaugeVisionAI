# Повторное тестирование

Результаты кандидата и публичной сборки фиксируются отдельно. Рабочая копия для тестов должна иметь ожидаемый SHA и работать под Python 3.12. Установка тестовых зависимостей выполняется внутри отдельного окружения. Для повторения проверок исходного кандидата требуется согласованный локальный комплект моделей.

```powershell
$python = '.\.venv\Scripts\python.exe'
$env:GAUGEVISION_DEVICE = 'cpu'
$env:CUDA_VISIBLE_DEVICES = ''
$env:YOLO_OFFLINE = '1'
$env:GAUGEVISION_EXPECTED_SHA = (git rev-parse HEAD)
& $python -m pip check
& $python -B scripts/release/check_runtime.py $env:GAUGEVISION_EXPECTED_SHA
& $python -X faulthandler -B -m pytest -q
& $python -B tests/acceptance/run_acceptance.py --tiers extended,hardware,industrial,long,independent --out data/acceptance.json
& $python -B scripts/industrial/authz_matrix.py --out data/authz.json
& $python -B scripts/diagnose_env.py --profile edge
```

Публичный срез на CPU (Python 3.12.9, torch 2.15.0+cpu, без весов) прошёл 383 теста и 22 подтеста при 2 пропусках, код завершения 0. Три полных прогона подряд под искусственной нагрузкой процессора завершились успешно. Ранее нестабильные проверки исправлены: бюджет интеграционного теста оптимизатора привязан к фактической стоимости обязательных позиций стенда, а гонка между остановкой воркера захвата и публикацией кадра устранена в `app/streamer.py`. Раннер вернул 55 PASS, 2 PARTIAL, 7 BLOCKED, 0 FAIL. [Публичный протокол](evidence/public_validation.json)

Раннер сохраняет `PASS`, `PARTIAL`, `BLOCKED`, `NOT_RUN`, `NO_EVIDENCE` и `FAIL`. Флаги `GV_ACCEPT_...` отражают реально выделенный ресурс. Стендовые ресурсы, включая независимую выборку, не имитируют ради зелёной матрицы. `pytest` и раннер учитывают разные единицы проверки.

[Результаты и методика](BENCHMARKS.md) | [Объектовая приёмка](pilot/FIELD_ACCEPTANCE_PROTOCOL.md)
