# Повторить съёмку демонстрационного стенда

Понадобятся Git, Node.js, Playwright Chromium и окружение Python 3.12 с зависимостями приложения. Из корня публикационной копии:

```powershell
$DemoBrowser = Join-Path $env:TEMP 'gaugevision-demo-browser'
npm install --prefix $DemoBrowser playwright-core
node (Join-Path $DemoBrowser 'node_modules/playwright-core/cli.js') install chromium
$env:GV_PLAYWRIGHT_MODULE = Join-Path $DemoBrowser 'node_modules/playwright-core'
.\.venv\Scripts\python.exe -B scripts\release-demo\run.py --revision HEAD --port 18444 --output .\demo-captures
```

Команда архивирует выбранную ревизию, создаёт синтетические видеокадры, запускает сервер на loopback и снимает пульт. Для локального входа генерируется случайный пароль. Ревизию оригинальной галереи можно использовать в рабочей копии, содержащей `63063de`. Для этого укажите `--source-repo` и `--revision 63063de`.

Автоматизация проверяет ответы распознавания, данные в истории и совпадение показанного результата оптимизатора с ответом API. Смена даты прогона и времени запуска влияет на подписи и демонстрационные ряды. Сравнивайте численные утверждения с протоколами, связанными с галереей. [Галерея](../../docs/images/v4/README.md)
