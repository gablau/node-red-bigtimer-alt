// La logica si prova da sola: nessun Node-RED, nessun orologio finto, basta passare la data.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createState, step, applyCommand, isDeferrable } = require('../lib/core');

function config(extra) {
  const cfg = { name: 't', outtopic: 'topic', outpayload1: '1', outpayload2: '0', outtext1: 'acceso', outtext2: 'spento',
    lat: 45, lon: 9, offs: 0, starttime: 420, endtime: 480, startoff: 0, endoff: 0, timeout: 1440,
    suspend: false, random: false, repeat: false, atstart: true, odd: false, even: false };
  for (const k of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']) cfg[k] = true;
  return Object.assign(cfg, extra);
}
const at = (day, h, m) => new Date(2026, 5, day, h, m, 30);   // 1 giugno 2026 = lunedì
const out1 = r => r.msgs && r.msgs[0] ? r.msgs[0].payload : null;

test('accende e spegne agli orari configurati', () => {
  const s = createState(config());
  assert.strictEqual(out1(step(s, at(1, 6, 59))), '0');
  const on = step(s, at(1, 7, 0));
  assert.strictEqual(out1(on), '1');
  assert.strictEqual(on.msgs[1].state, 'ON Auto');
  assert.strictEqual(on.msgs[2].payload, 'acceso');
  assert.deepStrictEqual(on.status, { fill: 'green', shape: 'dot', text: 'ON for 01hrs 00mins' });
  assert.strictEqual(out1(step(s, at(1, 7, 30))), null);          // nessuna ripetizione
  assert.strictEqual(out1(step(s, at(1, 8, 0))), '0');
});

test('i tre override applicati insieme non producono un ON intermedio', () => {
  const s = createState(config({ starttime: 0, endtime: 0, atstart: false }));
  step(s, at(1, 10, 0));
  for (const c of ['on_override 6:50', 'off_override 6:70', 'weekdays_override mon wed']) {
    assert.ok(isDeferrable(c));
    applyCommand(s, c);
  }
  const r = step(s, at(1, 10, 0));
  assert.strictEqual(out1(r), '0');
  assert.strictEqual(r.msgs[1].start, 410);
  assert.strictEqual(r.msgs[1].end, 430);
  assert.strictEqual(r.status.shape, 'ring');
});

test('comando schedule: tutto in un passo, oppure niente', () => {
  const s = createState(config({ atstart: false }));
  step(s, at(1, 9, 0));
  assert.strictEqual(out1(step(s, at(1, 9, 1), { command: 'schedule', on: '9:00', off: '9:30', days: ['mon'] })), '1');
  assert.throws(() => step(s, at(1, 9, 2), { command: 'schedule', on: '10:00', off: 'boh' }), /invalid "off"/);
  assert.strictEqual(s.onOverride, 540);                           // il comando sbagliato non ha cambiato nulla
  assert.strictEqual(out1(step(s, at(1, 9, 30))), '0');
});

test('una fascia oltre mezzanotte appartiene al giorno in cui inizia', () => {
  const s = createState(config({ starttime: 1430, endtime: 10, atstart: false, tue: false }));
  step(s, at(1, 23, 0));
  assert.strictEqual(out1(step(s, at(1, 23, 50))), '1');           // lunedì
  assert.strictEqual(out1(step(s, at(2, 0, 5))), null);            // martedì escluso: prosegue
  assert.strictEqual(out1(step(s, at(2, 0, 10))), '0');            // e si spegne all'ora prevista
  assert.strictEqual(out1(step(s, at(2, 23, 55))), null);          // martedì non parte
  assert.strictEqual(out1(step(s, at(3, 0, 5))), null);            // mercoledì: niente coda di martedì
});

test('in modalità legacy vale la regola originale', () => {
  const s = createState(config({ starttime: 1430, endtime: 10, atstart: false, tue: false }), { legacy: true });
  step(s, at(1, 23, 0));
  assert.strictEqual(out1(step(s, at(1, 23, 50))), '1');
  assert.strictEqual(out1(step(s, at(2, 0, 10))), null);           // OFF mai inviato
  assert.strictEqual(out1(step(s, at(3, 0, 5))), '1');             // coda senza inizio
});
