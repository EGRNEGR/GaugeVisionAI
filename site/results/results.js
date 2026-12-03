'use strict';

const data = window.GaugeVisionResults;
const el = (id) => document.getElementById(id);
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 });
const format = (value) => number.format(value);
const order = ['PASS', 'PARTIAL', 'BLOCKED', 'FAIL'];
const colors = { PASS: '#92dac9', PARTIAL: '#e7bb82', BLOCKED: '#728b93', FAIL: '#df8b82' };

function node(tag, value) {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  return element;
}

function link(href, title, download = false) {
  const anchor = node('a', title);
  anchor.href = href;
  if (download) anchor.download = '';
  return anchor;
}

function options(id, values, all = null) {
  const field = el(id);
  field.replaceChildren();
  if (all) field.add(new Option(all, ''));
  for (const [value, label] of values) field.add(new Option(label, value));
  return field;
}

function values(rows, key) {
  return [...new Set(rows.map((row) => row[key]))].map((value) => [value, value]);
}

function table(id, headings, rows) {
  const host = el(id);
  if (!rows.length) {
    host.replaceChildren(node('p', 'Для выбранных условий записей нет.'));
    return;
  }
  const wrapper = node('div');
  wrapper.className = 'tablebox';
  wrapper.tabIndex = 0;
  wrapper.setAttribute('aria-label', headings.join(', '));
  const tableNode = node('table');
  const header = tableNode.createTHead().insertRow();
  for (const heading of headings) {
    const cell = node('th', heading);
    cell.scope = 'col';
    header.append(cell);
  }
  const body = tableNode.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const value of row) tr.insertCell().textContent = value || '—';
  }
  wrapper.append(tableNode);
  host.replaceChildren(wrapper);
}

function activeRows(rows, filter) {
  return rows.filter((row) => Object.entries(filter).every(([key, id]) => {
    return !el(id).value || el(id).value === row[key];
  }));
}

function initAcceptance() {
  const acceptance = data.acceptance;
  const counts = Object.fromEntries(order.map((status) => [
    status, acceptance.filter((item) => item.status === status).length
  ]));
  el('pass-count').textContent = counts.PASS + ' / ' + acceptance.length;
  for (const status of order) {
    const color = colors[status];
    if (counts[status]) {
      const strip = node('span');
      strip.style.flex = counts[status];
      strip.style.backgroundColor = color;
      strip.title = status + ' ' + counts[status];
      el('accept-band').append(strip);
    }
    const label = node('span');
    const swatch = node('i');
    swatch.style.backgroundColor = color;
    label.append(swatch, status + ' ' + counts[status]);
    el('accept-key').append(label);
  }
  options('accept-status', order.map((key) => [key, key]), 'Все статусы');
  options('accept-area', values(acceptance, 'area'), 'Все направления');
  const render = () => {
    const filtered = activeRows(acceptance, { area: 'accept-area', status: 'accept-status' });
    el('accept-total').textContent = filtered.length + ' из ' + acceptance.length + ' критериев';
    table('accept-table', ['Критерий', 'Статус', 'Контур', 'Уровень'],
      filtered.map((row) => [row.id, row.status, row.area, row.tier]));
  };
  el('accept-area').onchange = el('accept-status').onchange = render;
  render();
}

function initSoak() {
  const soak = data.soak;
  const result = data.pilot.verification_results.conservative_soak_60m_on_63063de;
  el('soak-intro').textContent = format(soak.duration_min) + ' мин, ' + soak.cameras_count +
    ' синтетические камеры, ' + soak.gauges_count + ' приборов, CPU / Precision.';
  const facts = [
    ['Доставка MQTT', format(result.mqtt_unique_received) + ' / ' + format(result.mqtt_sent)],
    ['Опросы Modbus', result.modbus_tcp_ok + ' / ' + (result.modbus_tcp_ok + result.modbus_tcp_errors)],
    ['Возраст отсчёта P95', format(soak.reading_age_s.p95) + ' с'],
    ['Свежие после RTSP', format(soak.rtsp.observation.all_instruments_fresh_after_on_s) + ' с']
  ];
  for (const [label, value] of facts) {
    const item = node('div');
    item.append(node('dt', label), node('dd', value));
    el('soak-facts').append(item);
  }
  el('soak-note').textContent = 'Прогон MQTT и отдельная RTSP-проверка выполнены на стенде. ' +
    'Возраст считается от времени чтения, максимальное наблюдение ' + format(soak.reading_age_s.max) + ' с.';
}

const metrics = {
  service_rps: ['Сервисные отсчёты', 'отсчётов/с', 'Частота опубликованных сервисом позиций. Повторные значения могут учитываться.'],
  fresh_usable_rps: ['Уникальные свежие пригодные', 'отсчётов/с', 'Дедуплицированные свежие значения, прошедшие критерии пригодности стенда.'],
  capture_age_p95_s: ['Capture age P95', 'с', 'Возраст кадра от времени захвата.'],
  poll_age_p95_s: ['Poll age P95', 'с', 'Возраст в точке опроса по определению нагрузочного раннера.'],
  cpu_pct_one_core: ['Загрузка CPU', '%', 'Один полностью занятый логический процессор соответствует 100%.'],
  rss_peak_mb: ['Пик RSS', 'МБ', 'Пиковая резидентная память процесса.'],
  ok_share: ['Доля статусов OK', '%', 'Доля статусов качества по конфигурации стенда. Метрологическая точность оценивается отдельно.']
};
const profileNames = { v31: '3.1', c3: 'C3, w2', w8: 'w8', w12: 'w12',
  w16: 'w16', w12ti1: 'w12, ti1', w16ti1: 'w16, ti1' };

function initPerformance() {
  const performance = data.perf;
  options('cameras', values(performance, 'cameras')).value = '16';
  options('warmup', values(performance, 'warmup_s').map(([key]) => [key, key + ' с'])).value = '12';
  options('metric', Object.entries(metrics).map(([key, [title]]) => [key, title]));
  const render = () => {
    const key = el('metric').value;
    const [title, unit, method] = metrics[key];
    const rows = activeRows(performance, { cameras: 'cameras', warmup_s: 'warmup' })
      .sort((a, b) => Object.keys(profileNames).indexOf(a.variant) - Object.keys(profileNames).indexOf(b.variant));
    const baseline = rows.find((row) => row.variant === 'v31');
    const read = (row) => row[key] === '' || row[key] == null ? null : Number(row[key]) * (key === 'ok_share' ? 100 : 1);
    const base = baseline ? read(baseline) : null;
    const relative = el('units').value === 'relative';
    const plotted = rows.map((row) => {
      const value = read(row);
      return [row, value, relative && base ? (value / base - 1) * 100 : value];
    }).filter(([, value]) => value !== null);
    el('perf-title').textContent = title;
    el('perf-method').textContent = method + ' Показано среднее по каждому профилю для выбранного прогрева.';
    const mount = el('perf-bars');
    mount.replaceChildren();
    if (relative && !base) {
      mount.append(node('p', 'Для этого сравнения требуется ненулевой результат 3.1.'));
      el('perf-note').textContent = '';
    } else {
      const span = Math.max(1, ...plotted.map(([, , plottedValue]) => Math.abs(plottedValue)));
      for (const [row, absolute, plottedValue] of plotted) {
        const name = profileNames[row.variant] || row.variant;
        const caption = (relative && plottedValue > 0 ? '+' : '') + format(plottedValue) + ' ' + (relative ? '%' : unit);
        const line = node('div');
        line.className = 'bar-row';
        line.tabIndex = 0;
        line.title = name + ': ' + format(absolute) + ' ' + unit + (relative ? ' | ' + caption : '');
        line.setAttribute('aria-label', line.title);
        const label = node('span', name);
        label.className = 'name';
        const scale = node('div');
        scale.className = relative ? 'bar-scale signed' : 'bar-scale';
        const bar = node('div');
        bar.className = row === baseline ? 'bar baseline' : 'bar';
        const percent = 100 * Math.abs(plottedValue) / span;
        bar.style.width = (relative ? percent / 2 : percent) + '%';
        if (relative) bar.style.marginLeft = (plottedValue < 0 ? 50 - percent / 2 : 50) + '%';
        scale.append(bar);
        const value = node('span', caption);
        value.className = 'value';
        line.append(label, scale, value);
        mount.append(line);
      }
      el('perf-note').textContent = relative
        ? 'Ноль — значение 3.1. Знак показывает направление изменения, выгодность зависит от метрики.'
        : 'Абсолютная шкала начинается с нуля. Наведите указатель или перейдите к строке клавишей Tab.';
    }
    table('perf-table', ['Профиль', 'Значение, ' + unit, 'Повторы', 'Источник'],
      plotted.map(([row, absolute]) => [profileNames[row.variant], format(absolute), row.repeats, row.source]));
  };
  for (const id of ['cameras', 'warmup', 'metric', 'units']) el(id).onchange = render;
  render();
}

const milestones = {
  '1.0': 'Один стрелочный прибор, отдельный поток, локальная история.',
  '2.0': 'Оптическая локализация и стендовые сценарии работы со шкалами.',
  '3.0': 'Многоприборный щит, диспетчеризация, анализ истории и SCADA.',
  '3.1 archive': 'Архивный исходный снимок 3.1.',
  '3.1 baseline': 'Базовая линия 3.1, нейросети стрелки, профили CV и повторная инженерная проверка.',
  '4.0 candidate': 'Многопериодное планирование, свежесть, миграции и комплект пилотной приёмки.'
};
function initHistory() {
  options('version', values(data.versions, 'version')).value = '4.0 candidate';
  const render = () => {
    const version = data.versions.find((item) => item.version === el('version').value);
    const stamp = node('p', version.source_sha);
    stamp.className = 'tag';
    const history = el('version-history');
    history.replaceChildren(node('h3', 'GaugeVision ' + version.version), stamp,
      node('p', milestones[version.version]),
      node('p', version.app_python_files + ' файлов Python в app/, ' + version.test_python_files + ' в tests/.'));
    if (version.local_publication_ref_sha) {
      history.append(link('https://github.com/EGRNEGR/GaugeVisionAI/tree/' + version.local_publication_ref_sha,
        'Публичный исторический срез'));
    }
    const historicalCV = data.cv.filter((row) => row.version === version.version.split(' ')[0]);
    if (historicalCV.length) {
      history.append(node('p', 'Есть результаты CV в архивных протоколах.'),
        link('assets/data/cv.csv', 'Скачать показатели CV', true));
    }
  };
  el('version').onchange = render;
  table('test-history', ['Этап', 'Ревизия', 'Passed', 'Skipped', 'Подтесты', 'Источник'],
    data.pytest.map((row) => [row.stage, row.sha.slice(0, 7), row.passed, row.skipped, row.subtests, row.source]));
  render();
}

function initIssues() {
  options('issue-domain', values(data.defects, 'domain'), 'Все направления');
  options('severity', values(data.defects, 'severity').sort(), 'Все приоритеты');
  options('resolution', values(data.defects, 'resolution_status'), 'Все решения');
  const render = () => {
    const filtered = activeRows(data.defects, { domain: 'issue-domain', severity: 'severity', resolution_status: 'resolution' });
    el('issue-total').textContent = filtered.length + ' из ' + data.defects.length + ' замечаний';
    table('issue-table', ['Замечание', 'Приоритет', 'Направление', 'Итог', 'Ревизия'],
      filtered.map((row) => [row.id, row.severity, row.domain, row.resolution_status, row.fix_commit]));
  };
  for (const id of ['issue-domain', 'severity', 'resolution']) el(id).onchange = render;
  render();
}

function bindVisual(kind, items, preferred) {
  const select = options(kind + '-select', Object.entries(items).map(([key, fields]) => [key, fields[0]]));
  select.value = preferred;
  const render = () => {
    const key = select.value;
    const [title, caption] = items[key];
    const stem = 'assets/figures/' + key;
    const image = el(kind + '-img');
    image.src = stem + '.svg';
    image.alt = title;
    el(kind + '-caption').textContent = caption;
    el(kind + '-open').href = el(kind + '-download').href = image.src;
    if (kind === 'diagram') el('diagram-source').href = stem + '.mmd';
  };
  select.onchange = render;
  render();
}

function initDownloads() {
  for (const [file, label] of Object.entries(data.files)) {
    const anchor = link('assets/data/' + file, label, true);
    anchor.append(node('small', file));
    el('download-list').append(anchor);
  }
  for (const shot of data.gallery.screenshots) {
    const figure = node('figure');
    const href = 'assets/gallery/' + shot.file;
    const anchor = link(href);
    const image = node('img');
    image.src = href;
    image.alt = shot.description;
    image.loading = 'lazy';
    image.width = shot.width;
    image.height = shot.height;
    anchor.append(image);
    const caption = node('figcaption');
    caption.append(node('strong', shot.title), shot.description);
    figure.append(anchor, caption);
    el('gallery-list').append(figure);
  }
}

el('candidate').textContent = data.pilot.candidate.commit_sha.slice(0, 7);
el('code-sha').textContent = data.pilot.candidate.code_sha_integrated.slice(0, 7);
initAcceptance();
initSoak();
initPerformance();
initHistory();
initIssues();
bindVisual('figure', data.figures, 'soak');
bindVisual('diagram', data.diagrams, 'architecture');
initDownloads();
