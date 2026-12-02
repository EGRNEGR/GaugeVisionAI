# Окружения GaugeVision AI 4.0

В исходниках доступны обе нейросети стрелки и детектор YOLOv8n. Среды развёртываются раздельно, под нужную комплектацию. `opencv-python` и `opencv-python-headless` устанавливают один модуль `cv2`, поэтому их используют в разных средах.

| Комплектация | Установочный список | Проверенные версии для Windows x64 и Python 3.12 |
| --- | --- | --- |
| Базовая и резервный CV | [requirements.txt](../requirements.txt) | [requirements-base.lock](../requirements-base.lock) |
| NeedleKeypointNet и NeedleSegUNet | [requirements-neural.txt](../requirements-neural.txt) | [requirements-neural.lock](../requirements-neural.lock) |
| Обе модели стрелки и YOLOv8n при подходящих условиях использования Ultralytics | [requirements-yolo.txt](../requirements-yolo.txt) | [requirements-yolo.lock](../requirements-yolo.lock) |

Для отдельной среды с моделями стрелки:

```powershell
py -3.12 -m venv .venv-neural
$python = '.\.venv-neural\Scripts\python.exe'
& $python -m pip install --only-binary=:all: 'pip==26.3'
& $python -m pip install --only-binary=:all: --no-deps 'torch==2.15.0+cpu' --index-url https://download.pytorch.org/whl/cpu
& $python -m pip install --only-binary=:all: -r requirements-neural.lock
& $python -m pip check
```

Для конфигурации с YOLO используйте отдельную папку `.venv-yolo` и `requirements-yolo.lock`. Следуйте условиям лицензии Ultralytics. При установке в закрытом контуре подготовьте проверенные колёса этих же версий и используйте `--no-index --find-links`. Состав PyTorch CPU и CUDA различается. Короткая приёмка проведена на CPU, а не на новом GPU-окружении. После установки подключите авторизованные веса и выполните [проверку инференса](../models/README.md).

Минимумы FastAPI 0.163.2 и PyTorch 2.15.0 закрывают ранее обнаруженные бюллетени. Сверка дополнительных пакетов выявила бюллетени для Pillow 12.3.0 и встроенного pip 24.3.1. В проверенных наборах используются Pillow 13.0.0 и pip 26.3. Для нейросетевых сред закреплён setuptools 84.2.1. [FastAPI](https://github.com/fastapi/fastapi/security/advisories/GHSA-f56c-v883-vx8r), [PyTorch](https://github.com/pytorch/pytorch/security/advisories/GHSA-v32g-mr63-3j83), [Pillow](https://github.com/python-pillow/Pillow/security/advisories), [pip](https://pypi.org/project/pip/26.3/), [setuptools](https://github.com/pypa/setuptools/security/advisories/GHSA-xmj3-9gf7-h52w).

Три набора прошли `pip check`. Установленные версии сверены с [зафиксированным срезом PyPA Advisory Database](https://github.com/pypa/advisory-database/tree/de416c2ec7dc0ac4b6fed31e963e38d777723e38). Срез базы не охватывает неизвестные уязвимости, будущие объявления и все проблемы системных библиотек. Перед выпуском повторите проверку каждого фактически установленного набора по актуальному индексу.
