'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const model = require('../js/landing-30-data.js');

test('the same timeline drives value, threshold event, time and export', () => {
  const view = model.buildView('pressure', 'normal', 'shift', model.last);
  assert.equal(view.slots.length, 13);
  assert.equal(view.latest.stamp, '2026-11-24T20:00:00+03:00');
  assert.equal(view.latest.value, 5.74);
  assert.equal(view.lastEvent.time, '16:00');
  assert.equal(view.lastEvent.value, 5.62);
  assert.equal(view.rows.filter(row => row.event).length, 1);
  assert.match(model.csv(view), /^\uFEFFВремя \(ISO 8601\);Прибор;Показание;Единица;Уставка\r\n/);
  assert.match(model.csv(view), /2026-11-24T20:00:00\+03:00;МН-01;5,74;МПа;Выше уставки\r\n$/);
  assert.deepEqual(model.buildView('pressure', 'normal', 'shift', model.last), view);
});

test('filter scopes table and export to a device and period, including an empty period', () => {
  const recent = model.buildView('temperature', 'normal', 'recent', model.last);
  assert.deepEqual(recent.rows.map(row => row.time), ['18:00', '19:00', '20:00']);
  assert.match(model.csv(recent), /ТМ-01;65,2;°C/);
  assert.equal(model.csv(recent).split('\r\n').length, 5);
  assert.doesNotMatch(model.csv(recent), /МН-01|17:00/);
  assert.equal(model.csv(model.buildView('return', 'normal', 'empty', model.last)), null);
});

test('missing frames keep their gaps while delivery replay preserves sampling times', () => {
  const stale = model.buildView('pressure', 'camera', 'shift', model.recovery - 1);
  assert.equal(stale.freshness, 'stale');
  assert.equal(stale.latest.time, '13:00');
  assert.deepEqual(stale.slots.slice(-3), [null, null, null]);
  const resumed = model.buildView('pressure', 'camera', 'shift', model.last);
  assert.equal(resumed.freshness, 'live');
  assert.equal(resumed.lastEvent, null);
  const none = model.buildView('pressure', 'missing', 'shift', model.recovery - 1);
  assert.equal(none.freshness, 'missing');
  assert.equal(none.latest, null);
  assert.equal(model.csv(none), null);
  const pending = model.buildView('pressure', 'delivery', 'shift', model.recovery - 1);
  assert.equal(pending.freshness, 'live');
  assert.deepEqual(pending.delivery, { pending: 3, delivered: 0 });
  const delivered = model.buildView('pressure', 'delivery', 'shift', model.last);
  assert.deepEqual(delivered.delivery, { pending: 0, delivered: 3 });
  assert.equal(model.csv(delivered), model.csv(model.buildView('pressure', 'normal', 'shift', model.last)));
});

test('costs count full cameras for incomplete groups and reject invalid input', () => {
  const inputs = { points: 10, group: 4, years: 3, camera: 25000, install: 8000, server: 150000, setup: 50000,
    cameraOps: 8000, nodeOps: 15000, sensor: 104880, sensorOps: 8000 };
  assert.deepEqual(model.calcCosts(inputs), {
    cameras: 3, opticalStart: 299000, opticalYear: 39000, digitalStart: 1048800, digitalYear: 80000,
    optical: 416000, digital: 1288800
  });
  assert.equal(model.calcCosts({ ...inputs, points: 5 }).optical, 359000);
  assert.equal(model.calcCosts({ ...inputs, points: 1 }).optical, 302000);
  for (const value of [0, -1, 0.5, 10001, '', NaN, Infinity]) {
    assert.equal(model.calcCosts({ ...inputs, points: value }).error, 'points');
  }
  assert.equal(model.calcCosts({ ...inputs, camera: -1 }).error, 'camera');
  assert.equal(model.calcCosts({ ...inputs, camera: 0 }).optical, 341000);
});

test('a live dial preview is separate from the measurements written to the journal', () => {
  const empty = model.manualView('pressure', { value: 4.82, records: [] });
  assert.equal(empty.latest.value, 4.82);
  assert.equal(empty.saved, false);
  assert.equal(model.csv(empty), null);

  const records = [{ index: 0, value: 4.4 }, { index: 1, value: 6.31 }];
  const preview = model.manualView('pressure', { value: 7.18, records });
  assert.equal(preview.latest.value, 7.18);
  assert.equal(preview.saved, false);
  assert.equal(preview.lastEvent.time, '08:00:00,333');
  assert.match(model.csv(preview), /2026-11-24T08:00:00\.333\+03:00;МН-01;6,31;МПа;Выше уставки/);
  assert.doesNotMatch(model.csv(preview), /7,18/);

  const saved = model.manualView('pressure', { value: 7.18, records: [...records, { index: 2, value: 7.18 }] });
  assert.equal(saved.saved, true);
  assert.equal(saved.latest.time, '08:00:00,667');
  assert.match(model.csv(saved), /08:00:00\.667\+03:00;МН-01;7,18/);
});
