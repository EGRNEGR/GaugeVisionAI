# Подключение моделей GaugeVision AI 4.0

Эта редакция содержит архитектуры NeedleKeypointNet и NeedleSegUNet, загрузчики PyTorch и ONNX Runtime, поддержку детектора YOLOv8n и исходные профили Legacy, Eco, Balanced и Precision. Публичный Git-срез содержит реестр проверенных SHA-256. Рабочие файлы весов поставляются по согласованному с правообладателем каналу.

| Назначение | Файлы | Кто подтверждает выдачу |
| --- | --- | --- |
| Координаты центра и кончика | `needle_keypoint_v31.pt` | Правообладатель GaugeVision с учётом условий MeterFL |
| Сегментация стрелки и рисок | `needle_seg_v31.pt` | Правообладатель GaugeVision с учётом условий MeterFL |
| Детекция циферблата | `gauge_yolov8.pt` | Правообладатель GaugeVision после подтверждения датасета и применимости лицензии Ultralytics |

Свяжитесь с [правообладателем GaugeVision](https://github.com/EGRNEGR) и запросите файлы нужной комплектации, согласованную лицензию и подтверждение происхождения. Закреплённые SHA-256 сверяйте с [реестром](registry.json). Финальную редакцию лицензии на веса фиксируют отдельно от библиотек PyTorch и ONNX Runtime.

Остановите приложение и выполните команды из корня отдельной рабочей копии. Для двух моделей стрелки:

```powershell
python -B scripts/install_models.py 'D:/Approved/GaugeVision-3.1-Weights' --needles-only --check
python -B scripts/install_models.py 'D:/Approved/GaugeVision-3.1-Weights' --needles-only
$env:GAUGEVISION_VISION_PROFILE = 'precision'
.\.venv-neural\Scripts\python.exe -B run.py --host 127.0.0.1 --port 8443 --device cpu --demo
```

Для разрешённой комплектации с YOLO используйте её отдельную Python-среду и уберите `--needles-only`. Проверьте статус в пульте после перезапуска. `/api/vision/status` для авторизованного оператора показывает активный профиль, доступность YOLO и наличие файлов в реестре. Команда `python -B scripts/check_neural.py` проверяет фактический инференс. Для полной конфигурации добавьте `--yolo`. Защищённое хранилище модели находится в `models/`. Установщик проверяет все исходные файлы до записи, не загружает их в Python и не заменяет файлы с другим хешем.

Собственные экспортированные ONNX-артефакты подключаются через тот же реестр при наличии авторизованной сборки, записи модели и SHA-256. Для трёх подтверждённых чекпоинтов этого выпуска используется PyTorch. [Окружения и зависимости](../docs/DEPENDENCIES.md), [лицензии и происхождение](../docs/MODEL_LICENSING.md), [протокол CV](../reports/comprehensive_improvement/CV_ACCEPTANCE_RECHECK.md).
