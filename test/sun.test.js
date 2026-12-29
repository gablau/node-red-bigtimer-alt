// Sun and moon times.
'use strict';
process.env.TZ = 'Europe/Rome';
const test = require('node:test');
const assert = require('node:assert');
const { createSun, createLegacySun } = require('../lib/sun');

const SUN = ['dawn', 'dusk', 'solarNoon', 'sunrise', 'sunset', 'night', 'nightEnd'];
const at = (month, day, h, m) => new Date(2026, month, day, h, m || 0, 0);

test('Milan on 21 June: the times are the expected ones', () => {
  const s = createSun()(at(5, 21, 12), 45.46, 9.19);
  const near = (value, hh, mm) => assert.ok(Math.abs(value - (hh * 60 + mm)) <= 3, `${value} is far from ${hh}:${mm}`);
  near(s.sunrise, 5, 34);
  near(s.sunset, 21, 15);
  near(s.solarNoon, 13, 25);
  assert.ok(s.dawn < s.sunrise && s.sunset < s.dusk && s.dusk < s.night);
});

test('the times are the same at any hour of the day', () => {
  for (const [month, day] of [[0, 15], [2, 29], [5, 21], [9, 25], [11, 31]]) {      // both clock changes included
    for (const [lat, lon] of [[45, 9], ['51.025', '-1.4'], [-33.9, 151.2]]) {
      const noon = createSun()(at(month, day, 12), lat, lon);
      for (const h of [3, 9, 15, 23]) {
        const other = createSun()(at(month, day, h, 30), lat, lon);
        for (const k of SUN) assert.strictEqual(other[k], noon[k], `${k} at ${h}:30 on ${day}/${month + 1} at ${lat},${lon}`);
      }
    }
  }
});

test('the times are worked out again only when the day or the place changes', () => {
  const sun = createSun();
  const a = sun(at(5, 1, 8), 45, 9);
  assert.strictEqual(sun(at(5, 1, 20), 45, 9), a);
  assert.notStrictEqual(sun(at(5, 2, 8), 45, 9), a);
  const b = sun(at(5, 2, 9), 45, 9);
  assert.notStrictEqual(sun(at(5, 2, 9), 51, -1), b);
});

test('called as the original does, the times are those of the day before in the first hours of the night', () => {
  const legacy = createLegacySun();
  const pick = s => SUN.map(k => s[k]);
  // at midday the two ways agree, all year round
  for (let day = 1; day <= 365; day++) {
    const noon = new Date(2026, 0, day, 12, 0, 0);
    assert.deepStrictEqual(pick(legacy(noon, 45, 9)), pick(createSun()(noon, 45, 9)));
  }
  // half past midnight in April: the original still has yesterday's times
  const night = legacy(at(3, 15, 0, 30), 45, 9);
  assert.deepStrictEqual(pick(night), pick(createSun()(at(3, 14, 12), 45, 9)));
  assert.notDeepStrictEqual(pick(night), pick(createSun()(at(3, 15, 0, 30), 45, 9)));
});

test('no error where the sun does not set, or with invalid coordinates', () => {
  const polar = createSun()(at(5, 21, 12), 78.2, 15.6);
  assert.ok(Number.isNaN(polar.sunrise) && Number.isNaN(polar.sunset));
  assert.ok(Number.isFinite(polar.solarNoon));
  for (const bad of [[undefined, undefined], ['', ''], ['x', 9], [NaN, NaN]]) {
    const s = createSun()(at(5, 21, 12), bad[0], bad[1]);
    assert.strictEqual(typeof s.moonrise, 'number');
  }
  assert.doesNotThrow(() => createSun()(new Date(NaN), 45, 9));
});
