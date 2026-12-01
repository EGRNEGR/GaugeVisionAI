/* Deterministic data for the public website. This model has no product/API dependencies. */
(function (root, factory) {
  'use strict';
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.GaugeVisionJournal30 = model;
})(globalThis, function () {
  'use strict';

  const devices = Object.freeze({
    pressure: Object.freeze({ code: 'МН-01', unit: 'МПа', digits: 2, dialMax: 10, limit: 5.60,
      series: Object.freeze([4.40, 4.42, 4.39, 4.43, 4.44, 4.82, 5.06, 5.33, 5.62, 5.86, 5.91, 5.82, 5.74]) }),
    return: Object.freeze({ code: 'МН-02', unit: 'МПа', digits: 2, dialMax: 10, limit: 4.30,
      series: Object.freeze([2.57, 2.61, 2.64, 2.62, 2.66, 2.71, 2.86, 3.04, 3.12, 3.16, 3.23, 3.16, 3.12]) }),
    temperature: Object.freeze({ code: 'ТМ-01', unit: '°C', digits: 1, dialMax: 100, limit: 65,
      series: Object.freeze([52.7, 52.8, 53.0, 52.8, 54.2, 55.0, 57.1, 59.6, 62.3, 64.8, 65.2, 66.8, 66.0]) })
  });
  const start = 8;
  const last = 12;
  const preview = 5;
  const outage = 6;
  const recovery = 9;
  const missingEnd = 8;
  const date = '2026-11-24';
  const offset = '+03:00';
  const dateLabel = date.split('-').reverse().join('.');
  const zoneLabel = 'UTC' + offset.replace(/^([+-])0?(\d+):00$/, '$1$2');
  const scenarios = ['normal', 'camera', 'missing', 'delivery'];
  const periods = ['shift', 'recent', 'empty'];

  function time(index) {
    return String(start + index).padStart(2, '0') + ':00';
  }

  function display(value, digits) {
    return value.toFixed(digits).replace('.', ',');
  }

  function buildView(deviceKey, scenario, period, cursor) {
    const device = devices[deviceKey];
    if (!device || !scenarios.includes(scenario) || !periods.includes(period)
      || !Number.isInteger(cursor) || cursor < 0 || cursor > last) {
      throw new RangeError('Unexpected demonstration state');
    }

    let previous = null;
    const timeline = device.series.slice(0, cursor + 1).map((value, index) => {
      if ((scenario === 'camera' && index >= outage && index < recovery)
        || (scenario === 'missing' && index <= missingEnd)) return null;
      const event = previous !== null && previous.index === index - 1
        && previous.value < device.limit && value >= device.limit;
      const reading = {
        index, time: time(index), stamp: date + 'T' + time(index) + ':00' + offset,
        value, event, high: value >= device.limit
      };
      previous = reading;
      return reading;
    });

    const latest = previous;
    const cameraDown = timeline[cursor] === null;
    const freshness = !latest ? 'missing' : cameraDown ? 'stale' : 'live';
    // The scenario delays delivery of existing readings without changing their sampling times.
    const queued = scenario === 'delivery' ? Math.max(0, Math.min(cursor + 1, recovery) - outage) : 0;
    const delivery = cursor >= recovery ? { pending: 0, delivered: queued } : { pending: queued, delivered: 0 };
    const from = period === 'recent' ? Math.max(0, cursor - 2) : period === 'empty' ? -2 : 0;
    const to = period === 'empty' ? -1 : cursor;
    const slots = period === 'empty' ? [] : timeline.slice(from, to + 1);
    const rows = slots.filter(Boolean);
    const lastEvent = rows.findLast(row => row.event) || null;

    return { device, cursor, from, to, slots, rows, timeline, latest, freshness, delivery, lastEvent };
  }

  function csv(view) {
    if (!view.rows.length) return null;
    const lines = view.rows.map(row => [
      row.stamp, view.device.code, display(row.value, view.device.digits), view.device.unit,
      row.high ? 'Выше уставки' : 'В норме'
    ].join(';'));
    return '\uFEFF' + ['Время (ISO 8601);Прибор;Показание;Единица;Уставка', ...lines].join('\r\n') + '\r\n';
  }

  function manualClock(index) {
    const millis = Math.round(index * 1000 / 3);
    const hours = 8 + Math.floor(millis / 3600000);
    const minutes = Math.floor(millis / 60000) % 60;
    const seconds = Math.floor(millis / 1000) % 60;
    const pad = (value, n = 2) => String(value).padStart(n, '0');
    return pad(hours) + ':' + pad(minutes) + ':' + pad(seconds) + '.' + pad(millis % 1000, 3);
  }

  function manualView(deviceKey, session) {
    const device = devices[deviceKey];
    function reading(sample, event = false) {
      const clock = manualClock(sample.index);
      return {
        ...sample, time: clock.replace('.', ','), stamp: date + 'T' + clock + offset,
        high: sample.value >= device.limit, event
      };
    }
    const rows = session.records.map((sample, i) => reading(sample, i > 0
      && session.records[i - 1].value < device.limit && sample.value >= device.limit));
    const next = rows.at(-1);
    const latest = next?.value === session.value ? next : reading({ index: next ? next.index + 1 : 0, value: session.value });
    return {
      manual: true, device, slots: rows, rows, timeline: rows, latest, from: rows[0]?.index ?? 0, to: next?.index ?? 0,
      saved: latest === next, freshness: 'live', delivery: { pending: 0, delivered: 0 },
      lastEvent: rows.findLast(row => row.event) || null
    };
  }

  const costBounds = Object.freeze({
    points: [1, 10000],
    camera: [0, 10000000], install: [0, 10000000], server: [0, 10000000], setup: [0, 10000000],
    cameraOps: [0, 10000000], nodeOps: [0, 10000000], sensor: [0, 10000000], sensorOps: [0, 10000000]
  });

  function calcCosts(values) {
    for (const [field, [min, max]] of Object.entries(costBounds)) {
      if (!Number.isInteger(values[field]) || values[field] < min || values[field] > max) return { error: field };
    }
    const { points, group, years } = values;
    if (![1, 2, 4, 8].includes(group)) return { error: 'group' };
    if (![1, 3, 5, 10].includes(years)) return { error: 'years' };
    const cameras = Math.ceil(points / group);
    const opticalStart = cameras * (values.camera + values.install) + values.server + values.setup;
    const opticalYear = cameras * values.cameraOps + values.nodeOps;
    const digitalStart = points * values.sensor;
    const digitalYear = points * values.sensorOps;
    return {
      cameras, opticalStart, opticalYear, digitalStart, digitalYear,
      optical: opticalStart + opticalYear * years,
      digital: digitalStart + digitalYear * years
    };
  }

  return { devices, dateLabel, zoneLabel, start, last, preview, outage, recovery, time, display, buildView, manualView, csv, calcCosts };
});
