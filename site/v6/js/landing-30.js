/* Browser view for the public journal. All interactive readings come from landing-30-data.js. */
(function () {
  'use strict';
  const page = document.getElementById('gv30');
  const model = window.GaugeVisionJournal30;
  if (!page || !model || page.dataset.ready) return;
  for (const [part, targetId] of [['cover', 'cover-ledger'], ['notebook', 'notebook-mount']]) {
    const insert = document.querySelector('template[data-gv-insert="' + part + '"]');
    const target = page.querySelector('#' + targetId);
    if (insert && target && !target.firstElementChild) {
      target.append(insert.content.cloneNode(true));
    }
  }
  page.dataset.ready = 'true';

  if (document.body.dataset.legacyShowcase && new URLSearchParams(location.search).get('showcase') === '1') {
    location.replace(document.body.dataset.legacyShowcase + '?showcase=1' + location.hash);
    return;
  }

  const get = selector => page.querySelector(selector);
  const all = selector => [...page.querySelectorAll(selector)];
  const fields = new Map();
  for (const field of all('[data-bind]')) {
    if (!fields.has(field.dataset.bind)) fields.set(field.dataset.bind, []);
    fields.get(field.dataset.bind).push(field);
  }
  function bind(key, value) {
    for (const node of fields.get(key)) node.textContent = value;
  }

  const device = get('#demo-device');
  const period = get('#demo-period');
  const scenario = get('#demo-scenario');
  const chart = get('#trend-chart');
  const chartLines = get('#chart-lines');
  const chartDesc = get('#chart-desc');
  const csvButton = get('#csv-download');
  const csvStatus = get('#csv-status');
  const playButtons = all('[data-play]');
  const recover = get('[data-recover]');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const announcement = get('#demo-announcement');
  const coverRows = get('#cover-ledger tbody');
  const number = new Intl.NumberFormat('ru-RU');
  const plural = new Intl.PluralRules('ru-RU');
  const readings = { one: 'отсчёт', few: 'отсчёта', many: 'отсчётов', other: 'отсчёта' };
  const cameras = { one: 'камера', few: 'камеры', many: 'камер', other: 'камеры' };
  const points = { one: 'точка', few: 'точки', many: 'точек', other: 'точки' };

  let index = model.preview;
  let chartWidth = 640;
  let timer = null;
  let view;

  function svg(name, attributes, body) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [attribute, value] of Object.entries(attributes)) node.setAttribute(attribute, value);
    if (body !== undefined) node.textContent = body;
    return node;
  }

  function drawDialScales(current) {
    const dialTicks = get('#dial-ticks');
    const dialNumbers = get('#dial-numbers');
    const dialTickNodes = [];
    const dialNumberNodes = [];
    for (let tick = 0; tick <= 50; tick++) {
      const angle = -135 + tick * 5.4;
      const major = tick % 5 === 0;
      dialTickNodes.push(svg('path', {
        class: major ? 'dial-tick major' : 'dial-tick',
        d: 'M166 61v' + (major ? 11 : 6), transform: 'rotate(' + angle + ' 166 150)'
      }));
      if (major) {
        const rad = angle * Math.PI / 180;
        dialNumberNodes.push(svg('text', {
          x: 166 + 66 * Math.sin(rad), y: 156 - 66 * Math.cos(rad)
        }, current.dialMax * tick / 50));
      }
    }
    dialTicks.replaceChildren(...dialTickNodes);
    dialNumbers.replaceChildren(...dialNumberNodes);
    const limitAngle = -135 + 270 * current.limit / current.dialMax;
    const coordinate = angle => {
      const radians = angle * Math.PI / 180;
      return (166 + 92 * Math.sin(radians)) + ' ' + (150 - 92 * Math.cos(radians));
    };
    dialTicks.prepend(svg('path', {
      class: 'dial-zone dial-zone--high',
      d: 'M' + coordinate(limitAngle) + ' A92 92 0 0 1 ' + coordinate(135)
    }));
    get('#dial-threshold').setAttribute('d', 'M166 53v12');
    get('#dial-threshold').setAttribute('transform', 'rotate(' + limitAngle + ' 166 150)');
  }

  function drawChart() {
    const height = chartWidth < 430 ? 172 : 224;
    const left = 37;
    const right = chartWidth - 8;
    const top = 10;
    const bottom = height - 27;
    const { device: selected, from, to, slots, rows } = view;
    const low = Math.min(...selected.series, selected.limit);
    const high = Math.max(...selected.series, selected.limit);
    const targetStep = (high - low || 1) / 4;
    const magnitude = 10 ** Math.floor(Math.log10(targetStep));
    const interval = [1, 2, 5, 10].find(scale => scale * magnitude >= targetStep) * magnitude;
    const firstTick = Math.floor(low / interval);
    const lastTick = Math.max(firstTick + 1, Math.ceil(high / interval));
    const min = firstTick * interval;
    const max = lastTick * interval;
    const digits = Math.max(0, -Math.floor(Math.log10(interval)));
    const x = step => from === to ? (left + right) / 2 : left + (step - from) / (to - from) * (right - left);
    const y = value => bottom - (value - min) / (max - min) * (bottom - top);
    const nodes = [svg('rect', { class: 'chart-paper', x: left, y: top, width: right - left, height: bottom - top })];
    chart.setAttribute('viewBox', '0 0 ' + chartWidth + ' ' + height);
    chart.setAttribute('width', chartWidth);
    chart.setAttribute('height', height);

    for (let mark = firstTick; mark <= lastTick; mark++) {
      const value = mark * interval;
      const position = y(value);
      nodes.push(
        svg('line', { class: 'chart-grid', x1: left, x2: right, y1: position, y2: position }),
        svg('text', { class: 'chart-text', x: left - 7, y: position + 5, 'text-anchor': 'end' }, model.display(value, digits))
      );
    }
    for (let step = from; step <= to; step++) {
      const position = x(step);
      nodes.push(svg('line', { class: 'chart-grid', x1: position, x2: position, y1: top, y2: bottom }));
    }
    nodes.push(svg('path', { class: 'chart-axis', d: 'M' + left + ' ' + top + 'V' + bottom + 'H' + right }));
    const labelSteps = [...new Set([from, Math.round((from + to) / 2), to])];
    for (const step of labelSteps) {
      nodes.push(svg('text', {
        class: 'chart-text', x: x(step), y: height - 8,
        'text-anchor': from === to ? 'middle' : step === from ? 'start' : step === to ? 'end' : 'middle'
      }, model.time(step)));
    }

    nodes.push(svg('line', { class: 'chart-limit', x1: left, x2: right, y1: y(selected.limit), y2: y(selected.limit) }));
    let previous = null;
    const path = [];
    for (const row of slots) {
      if (row) path.push((previous ? 'L' : 'M') + x(row.index) + ' ' + y(row.value));
      previous = row;
    }
    if (path.length) nodes.push(svg('path', { class: 'chart-path', d: path.join(' ') }));
    for (const row of rows) {
      const current = row === rows.at(-1);
      const pointClass = current ? 'chart-dot chart-dot--last' : 'chart-dot';
      nodes.push(svg('circle', {
        class: row.event ? 'chart-event' : pointClass, cx: x(row.index), cy: y(row.value), r: row.event || current ? 5 : 2.8,
        'data-step': row.index
      }));
    }
    chartLines.replaceChildren(...nodes);
    const range = model.time(from) + '–' + model.time(to);
    const gaps = slots.filter(row => row === null).length;
    chartDesc.textContent = selected.code + ', ' + range + ', ' + model.zoneLabel + '. '
      + rows.length + ' ' + readings[plural.select(rows.length)] + '.'
      + (gaps ? ' Интервалы без кадров разрывают линию.' : '');
    get('#chart-empty').hidden = rows.length > 0;
    bind('range', range + ' · ' + model.zoneLabel);
  }

  function drawTable() {
    const table = get('#reading-rows');
    table.replaceChildren(...view.rows.map(row => {
      const tr = document.createElement('tr');
      for (const entry of [
        row.time, view.device.code, model.display(row.value, view.device.digits) + ' ' + view.device.unit,
        row.high ? 'Выше уставки' : 'В норме'
      ]) {
        const cell = document.createElement('td');
        cell.textContent = entry;
        tr.append(cell);
      }
      return tr;
    }));
    if (!view.rows.length) {
      const row = table.insertRow();
      const cell = row.insertCell();
      cell.colSpan = 4;
      cell.textContent = 'За этот период отсчётов нет.';
    }
  }

  function drawCover() {
    const { device: selected, timeline } = view;
    const row = (time, value, author, type) => {
      const entry = document.createElement('tr');
      entry.className = type;
      for (const valueText of [time, selected.code, value, author]) {
        entry.insertCell().textContent = valueText;
      }
      return entry;
    };
    const measure = value => model.display(value, selected.digits) + ' ' + selected.unit;
    const manual = row(model.time(0), measure(selected.series[0]), 'обходчик', 'cover-manual');
    const recent = timeline.filter(Boolean).slice(-2).map(reading =>
      row(reading.time, measure(reading.value), 'камера', 'cover-camera' + (reading.high ? ' is-above' : '')));
    const entries = recent.length ? recent : [row('—', 'Нет данных', 'камера', 'cover-camera')];
    coverRows.replaceChildren(manual, ...entries);
  }

  function render() {
    view = model.buildView(device.value, scenario.value, period.value, index);
    const { device: selected, latest, freshness, delivery, lastEvent, rows, slots } = view;
    const freshText = { live: 'Свежее показание', stale: 'Отсчёт устарел', missing: 'Нет данных' }[freshness];
    const value = latest ? model.display(latest.value, selected.digits) : '—';
    const entry = freshness === 'live' ? latest.high ? 'Выше уставки' : 'В норме' : freshText;
    const cameraBack = ['camera', 'missing'].includes(scenario.value) && index >= model.recovery;
    const deliveryText = delivery.pending ? 'В очереди: ' + delivery.pending : delivery.delivered ? 'Дослано: ' + delivery.delivered : 'Связь есть';
    let event = rows.length ? 'Пересечений уставки нет' : 'За период нет отсчётов';
    if (lastEvent) event = lastEvent.time + ' · превышена уставка';
    else if (slots.includes(null) && rows.some(row => row.high)) event = 'Выше уставки · момент перехода неизвестен';
    else if (rows.some(row => row.high)) event = 'В периоде есть отсчёты выше уставки';

    if (get('#dial-title').dataset.device !== device.value) {
      drawDialScales(selected);
      get('#dial-title').dataset.device = device.value;
    }
    const needle = get('#dial-needle');
    needle.style.transform = 'rotate(' + (latest ? -135 + 270 * latest.value / selected.dialMax : -135) + 'deg)';
    needle.style.opacity = latest ? '1' : '0';
    get('#dial-title').textContent = 'Демонстрационный прибор ' + selected.code + '. '
      + (latest ? value + ' ' + selected.unit + ' в ' + latest.time + '. ' : '') + freshText;
    bind('code', selected.code);
    bind('unit', selected.unit);
    bind('value', value);
    bind('sample-time', latest ? latest.time : '—');
    bind('entry-state', entry);
    bind('limit', model.display(selected.limit, selected.digits) + ' ' + selected.unit);
    bind('freshness', freshText);
    bind('camera', freshness === 'live' ? cameraBack ? 'Кадры снова поступают' : 'Кадры поступают' : 'Кадры не поступают');
    bind('delivery', deliveryText);
    bind('event', event);
    bind('count', rows.length + ' ' + readings[plural.select(rows.length)]);
    get('.sample-status').dataset.status = freshness;
    get('[data-hero-state]').dataset.heroState = freshness === 'live' && latest.high ? 'alert' : freshness;
    get('[data-event]').dataset.event = lastEvent ? 'active' : 'none';
    csvButton.disabled = !rows.length;
    recover.disabled = scenario.value === 'normal' || index >= model.recovery;
    renderScenarioNote(freshness, latest, cameraBack, delivery);
    drawChart();
    drawTable();
    drawCover();
  }

  function renderScenarioNote(freshness, latest, cameraBack, delivery) {
    let note = 'У камеры и доставки MQTT разные состояния. Выберите отказ, чтобы увидеть его в журнале.';
    if (scenario.value === 'camera') {
      note = cameraBack ? 'Кадры снова поступают. Разрыв в тренде остался видимым.'
        : freshness === 'stale' ? 'Кадров нет. Последний достоверный отсчёт в ' + latest.time + '.'
          : 'Кадры поступают. В ' + model.time(model.outage) + ' камера перестанет давать кадры.';
    }
    if (scenario.value === 'missing') {
      note = cameraBack ? 'Первый пригодный кадр получен в ' + model.time(model.recovery) + '.'
        : 'Пригодных кадров ещё не было. Пульт показывает «Нет данных».';
    }
    if (scenario.value === 'delivery') {
      note = delivery.delivered ? 'Дослано: ' + delivery.delivered + '. Исходное время отсчётов сохранилось.'
        : delivery.pending ? 'В очереди: ' + delivery.pending + '. Новые кадры продолжают поступать.'
          : 'Связь есть. В ' + model.time(model.outage) + ' брокер станет недоступен.';
    }
    get('#scenario-note').textContent = note;
  }

  function sayState() {
    announcement.textContent = view.device.code + ' · ' + get('.sample-status').textContent.trim()
      + '. ' + get('[data-bind="event"]').textContent + '.';
  }

  function updatePlay(running) {
    playButtons[0].firstChild.nodeValue = running ? 'Начать стрелку заново ' : 'Запустить стрелку ';
    playButtons[1].textContent = running || index === model.last ? 'Повторить смену' : 'Воспроизвести смену';
  }

  function stop() {
    window.clearTimeout(timer);
    timer = null;
    updatePlay(false);
  }

  function showAt(step, announce = true) {
    stop();
    index = step;
    csvStatus.textContent = '';
    render();
    updatePlay(false);
    if (announce) sayState();
  }

  function play() {
    stop();
    csvStatus.textContent = '';
    if (motion.matches) {
      showAt(model.last);
      return;
    }
    index = 0;
    render();
    updatePlay(true);
    function tick() {
      index += 1;
      render();
      if (index === model.last) {
        stop();
        sayState();
        return;
      }
      timer = window.setTimeout(tick, 320);
    }
    timer = window.setTimeout(tick, 320);
  }

  playButtons.forEach(button => button.addEventListener('click', play));
  get('[data-finish]').addEventListener('click', () => showAt(model.last));
  recover.addEventListener('click', () => showAt(model.recovery));
  device.addEventListener('change', () => showAt(index));
  period.addEventListener('change', () => showAt(index));
  scenario.addEventListener('change', () => showAt(scenario.value === 'normal' ? model.preview : model.recovery - 1));
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  motion.addEventListener('change', () => { if (motion.matches && timer !== null) showAt(model.last); });

  csvButton.addEventListener('click', () => {
    const csv = model.csv(view);
    if (!csv) return;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'gaugevision-' + view.device.code + '-' + model.time(view.from).replace(':', '')
      + '-' + model.time(view.to).replace(':', '') + '.csv';
    page.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    csvStatus.textContent = 'В CSV выгружены ' + view.rows.length + ' ' + readings[plural.select(view.rows.length)] + '.';
  });

  const plainClick = event => !event.defaultPrevented && !event.ctrlKey && !event.metaKey
    && !event.shiftKey && !event.altKey && event.button === 0;

  for (const link of all('[data-open-demo]')) {
    link.addEventListener('click', event => {
      if (plainClick(event)) get('#demo').focus({ preventScroll: true });
    });
  }
  get('[data-open-failure]').addEventListener('click', event => {
    if (!plainClick(event)) return;
    event.preventDefault();
    const details = get('#failure-controls');
    details.open = true;
    if (location.hash !== '#failure-controls') history.pushState(null, '', '#failure-controls');
    details.querySelector('summary').focus({ preventScroll: true });
    details.scrollIntoView({ block: 'start' });
  });
  get('[data-close-engineering]').addEventListener('click', event => {
    if (!plainClick(event)) return;
    event.preventDefault();
    const details = get('#engineering');
    details.open = false;
    if (['#engineering', '#metrics', '#limits', '#accuracy'].includes(location.hash)) {
      history.replaceState(null, '', '#reliability');
    }
    details.querySelector('summary').focus();
  });

  function syncHash() {
    const aliases = { panel: 'hero', gv30: 'hero', film: 'demo', transition: 'compare', applications: 'compare',
      integration: 'scada', analytics: 'notebook-forecast', forecast: 'notebook-forecast', optimizer: 'notebook-budget',
      modernization: 'economy', spec: 'pilot', regions: 'pilot', metrics: 'notebook-protocol', limits: 'engineering', accuracy: 'engineering' };
    const name = location.hash.slice(1);
    const target = document.getElementById(Object.hasOwn(aliases, name) ? aliases[name] : name);
    if (!target || !page.contains(target)) return;
    if (target instanceof HTMLDetailsElement) target.open = true;
    if (Object.hasOwn(aliases, name)) target.scrollIntoView();
  }
  window.addEventListener('hashchange', syncHash);

  const shift = model.buildView('pressure', 'normal', 'shift', model.last);
  for (const element of all('[data-shift-sample]')) {
    const row = shift.slots[Number(element.dataset.shiftSample)];
    element.textContent = model.display(row.value, shift.device.digits) + ' ' + shift.device.unit;
  }
  get('[data-shift-event]').textContent = shift.lastEvent.time;
  bind('date-timezone', model.zoneLabel + ' · ' + model.dateLabel);
  bind('row-timezone', 'Время (' + model.zoneLabel + ')');

  const money = value => number.format(value) + ' ₽';
  const costForm = get('#cost-form');
  const costError = get('#cost-error');
  function renderCosts() {
    const values = {};
    for (const input of costForm.querySelectorAll('input,select')) {
      values[input.name] = input.value === '' ? NaN : Number(input.value);
      input.removeAttribute('aria-invalid');
    }

    const result = model.calcCosts(values);
    costError.hidden = !result.error;
    get('#cost-results').hidden = Boolean(result.error);
    if (result.error) {
      const input = costForm.elements.namedItem(result.error);
      input.setAttribute('aria-invalid', 'true');
      costError.textContent = input.labels[0].firstChild.textContent.trim() + '. '
        + (result.error === 'points' ? 'Укажите целое число от 1 до 10 000.' : 'Укажите целую сумму от 0 до 10 000 000 ₽.');
      return;
    }
    costError.textContent = '';
    get('#cost-optical').textContent = money(result.optical);
    get('#cost-digital').textContent = money(result.digital);
    get('#cost-optical-detail').textContent = number.format(result.cameras) + ' ' + cameras[plural.select(result.cameras)]
      + ' · ' + money(result.opticalStart) + ' на запуск · ' + money(result.opticalYear) + '/год на обслуживание.';
    get('#cost-digital-detail').textContent = number.format(values.points) + ' ' + points[plural.select(values.points)]
      + ' · ' + money(result.digitalStart) + ' на запуск · ' + money(result.digitalYear) + '/год на обслуживание.';
  }
  costForm.addEventListener('input', renderCosts);
  costForm.addEventListener('submit', event => event.preventDefault());

  for (const link of all('.notebook-index a')) {
    link.addEventListener('click', event => {
      if (!plainClick(event)) return;
      const leaf = get(link.hash);
      leaf.open = true;
      leaf.querySelector('summary').focus({ preventScroll: true });
    });
  }

  const funding = get('#notebook-funding');
  const optimizer = window.GV?.optimizerCore;
  if (funding && optimizer) {
    const works = [
      { code: 'P1', capex: 100, risk: 55, net: 0, mandatory: true },
      { code: 'P2', capex: 85, risk: 26, net: 0 },
      { code: 'T1', capex: 65, risk: 38, net: 0 },
      { code: 'P3', capex: 150, risk: 70, net: 0 }
    ];
    function renderPlan() {
      const budget = funding.valueAsNumber;
      get('#notebook-funding-value').value = budget;
      const plan = optimizer.solve(works, { budget, objective: 'max_risk_reduction', requires: { P3: ['P2'] } });
      const result = get('#notebook-budget-result');
      result.textContent = plan.status === 'infeasible' ? 'Для обязательной замены не хватает ' + plan.deficit + ' тыс. ₽.'
        : 'Работы на ' + plan.capex + ' тыс. ₽. Остаток ' + (budget - plan.capex) + ' тыс. ₽.';
      for (const work of all('[data-work]')) {
        const chosen = plan.picked.includes(work.dataset.work);
        work.dataset.chosen = String(chosen);
        work.lastElementChild.textContent = chosen ? 'В плане' : 'В резерве';
      }
    }
    funding.addEventListener('input', renderPlan);
    renderPlan();
  }

  new ResizeObserver(entries => {
    const width = Math.max(240, Math.round(entries[0].contentRect.width));
    if (width === chartWidth) return;
    chartWidth = width;
    drawChart();
  }).observe(chart);
  render();
  renderCosts();
  syncHash();
})();
