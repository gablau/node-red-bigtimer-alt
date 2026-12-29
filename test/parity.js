// Automatic comparison with the original bigtimer.
// Generates random scenarios (configuration, start date, commands) and requires
// outputs and status to be identical, instant by instant, in two comparisons:
//  1. the original node against the new one in "legacy" mode, on any scenario;
//  2. the original node against the new one in its normal mode, on scenarios the
//     fixes do not concern: every day active, no override command, fixed times.
//     Sun and moon times in the messages are left out here: the new node works
//     them out once a day for the local day, the original (and legacy mode) every
//     minute and without the UTC offset.
// Both nodes use suncalc 2; the original, written for suncalc 1, through
// suncalc-as-v1.js.
// Usage:  node test/parity.js [scenarios] [seed] [--only N]
'use strict';
const path = require('path');
const assert = require('assert');
const H = require('./harness');

const OLD = path.join(__dirname, 'legacy', 'bigtimer-2.8.6-gablau.2.js');
const NEW = path.join(__dirname, '..', 'bigtimer-alt.js');

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const COUNT = Number(args[0]) || 150;
const SEED = Number(args[1]) || 20261229;
const onlyAt = process.argv.indexOf('--only');
const ONLY = onlyAt < 0 ? -1 : Number(process.argv[onlyAt + 1]);

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const SUN = ['dawn', 'dusk', 'solarnoon', 'sunrise', 'sunset', 'night', 'nightend', 'moonrise', 'moonset'];

function scenario(seed) {
  const r = H.rng(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = a => a[Math.floor(r() * a.length)];
  const chance = p => r() < p;
  const maybeStr = v => chance(0.5) ? String(v) : v;

  // Start: any date, often close to a clock change or to the end of a month.
  const anchors = [[2026, 2, 28], [2026, 9, 24], [2027, 2, 27], [2026, 11, 30], [2026, 1, 27], [2028, 1, 28]];
  let start;
  if (chance(0.3)) { const a = pick(anchors); start = new H.RealDate(a[0], a[1], a[2], int(0, 23), int(0, 59), int(0, 59), int(0, 999)); }
  else start = new H.RealDate(2026, int(0, 23), int(1, 28), int(0, 23), int(0, 59), int(0, 59), int(0, 999));
  const durMin = pick([90, 240, 1500, 1500, 3000, 4400]);
  const mid = start.getHours() * 60 + start.getMinutes();
  const near = () => (mid + int(-30, 240) + 1440) % 1440;   // times that fall inside the scenario
  const timeVal = end => {
    const x = r();
    if (x < 0.45) return near();
    if (x < 0.6) return int(0, 95) * 15;
    if (x < 0.7) return int(0, 1439);
    if (x < 0.8) return pick([0, 1439]);
    if (x < 0.92 || !end) return 5000 + int(0, 8);
    return pick([10001, 10002, 10005, 10010, 10015, 10030, 10060, 10090, 10120]);
  };
  const offset = () => chance(0.7) ? 0 : int(-45, 45);
  const dateNear = () => { const d = new H.RealDate(+start + int(-1, 3) * 86400000); return [d.getDate(), d.getMonth() + 1]; };

  const cfg = {
    name: pick(['Big Timer', 'Irrigation', '']), outtopic: pick(['', 'cmnd/x/power1']),
    outpayload1: pick(['1', '1', 'ON', 'true', '']), outpayload2: pick(['0', '0', 'OFF', '', '']),
    outtext1: pick(['', 'STARTED']), outtext2: pick(['', 'ENDED']),
    lat: maybeStr(pick([45, 51.025, -33.9, 0, 69.6, 78.2])), lon: maybeStr(pick([9, -1.4, 151.2, 0, 18.9])),
    starttime: maybeStr(timeVal(false)), endtime: maybeStr(timeVal(true)),
    startoff: maybeStr(offset()), endoff: maybeStr(offset()),
    offs: chance(0.85) ? 0 : maybeStr(int(-5, 5)),
    timeout: pick(['1', '1440', 1440, '5', 3, '0', 0, '']),
    suspend: chance(0.05), random: chance(0.1), repeat: chance(0.4), atstart: chance(0.5),
    odd: chance(0.08), even: chance(0.08)
  };
  for (const k of DAYS) cfg[k] = chance(0.85);
  for (const k of MONTHS) cfg[k] = chance(0.9);
  if (chance(0.1)) for (const k of DAYS) cfg[k] = false;

  const oldFlow = chance(0.3);   // node saved by an old version: the newer fields are missing
  if (!oldFlow) {
    const second = chance(0.35);
    cfg.starttime2 = second ? maybeStr(timeVal(false)) : 0;
    cfg.endtime2 = second ? maybeStr(timeVal(true)) : 0;
    cfg.startoff2 = maybeStr(offset()); cfg.endoff2 = maybeStr(offset());
    cfg.comment = '';
    for (const k of ['randon1', 'randoff1', 'randon2', 'randoff2']) cfg[k] = chance(0.1);
  }
  const lists = [['day', 'month', oldFlow ? 5 : 12, dateNear], ['d', 'w', oldFlow ? 5 : 6, () => [int(1, 7), int(0, 5)]]];
  if (!oldFlow || chance(0.5)) lists.push(['xday', 'xmonth', oldFlow ? 6 : 12, dateNear], ['xd', 'xw', oldFlow ? 5 : 6, () => [int(1, 7), int(0, 5)]]);
  for (const [a, b, n, gen] of lists) {
    for (let i = 1; i <= n; i++) {
      const v = chance(0.06) ? gen() : [0, 0];
      cfg[a + i] = chance(0.1) ? '' : maybeStr(v[0]);
      cfg[b + i] = chance(0.1) ? '' : maybeStr(v[1]);
    }
  }

  const hm = () => { const t = near(); return Math.floor(t / 60) + ':' + (t % 60 + (chance(0.3) ? int(0, 60) : 0)); };
  const timeArg = () => pick([hm, hm, hm, () => String(near()), () => pick(SUN), () => Math.floor(near() / 60) + ' ' + near() % 60, () => '', () => 'x:y', () => '1:2:3'])();
  const dayList = () => DAYS.filter(() => chance(0.5)).join(' ');
  const commands = [
    () => pick(['on', 'off', '1', '0', 1, 0, 'ON', 'Off']),
    () => pick(['auto', 'default', 'AUTO']),
    () => pick(['manual', 'manual', 'manual on', 'manual off', 'manual 1', 'manual 0']),
    () => pick(['stop', 'quiet', 'sync', 'toggle', 'toggle']),
    () => 'on_override ' + timeArg(), () => 'off_override ' + timeArg(),
    () => pick(['on_override', 'off_override', 'on_offset_override', 'off_offset_override', 'weekdays_override', 'geo_override']),
    () => pick(['on_offset_override ', 'off_offset_override ']) + pick([String(int(-30, 30)), '0:' + int(1, 40), '']),
    () => 'weekdays_override ' + pick([dayList(), dayList(), '', dayList() + ' ', 'foo bar', 'MON  tue']),
    () => pick(['timer ', 'timeoff ']) + pick(['5', '90', '2 m', '3 mins', '0', '', 'x', '1 s']),
    () => 'away' + pick(['', ' 5', ' 30', ' 2 hrs', ' 1 days', ' 3 x', ' 0']),
    () => 'geo_override' + pick(['', ' 9 45', ' -1.4 51', ' x y', ' 9']),
    () => pick(['foo', 5, -1, true, false, null, '', ' ', {}, { command: 'schedule', on: '6:50' }, ['on'], [], 'on  ', '  auto']),
  ];
  const burst = () => { const t = near(), d = int(1, 90); return [`on_override ${Math.floor(t / 60)}:${t % 60}`, `off_override ${Math.floor(t / 60)}:${t % 60 + d}`, 'weekdays_override ' + dayList()]; };

  const events = [];
  for (let n = int(0, 14); n > 0; n--) {
    const at = chance(0.5) ? int(0, Math.min(durMin, 300) * 60000) : int(0, durMin * 60000);
    if (chance(0.25)) burst().forEach((payload, i) => events.push({ at: at + i, payload }));
    else events.push({ at, payload: pick(commands)() });
  }
  events.sort((a, b) => a.at - b.at);
  return { cfg, start, durMs: durMin * 60000, events };
}

// The same scenario without what the fixes change on purpose.
function untouchedByFixes(sc) {
  const cfg = { ...sc.cfg, odd: false, even: false };
  for (const k of [...DAYS, ...MONTHS]) cfg[k] = true;
  for (const k of Object.keys(cfg)) if (/^x?(day|month|d|w)\d+$/.test(k)) cfg[k] = 0;
  for (const k of ['starttime', 'endtime', 'starttime2', 'endtime2']) {   // dawn, sunset... become fixed times
    const v = Number(cfg[k]);
    if (v >= 5000 && v <= 5008) cfg[k] = 300 + (v - 5000) * 100;
  }
  const events = sc.events.filter(e => typeof e.payload !== 'object' && !/override/i.test(String(e.payload)));
  return { ...sc, cfg, events };
}

const SUN_FIELDS = ['dusk', 'dawn', 'solarNoon', 'sunrise', 'sunset', 'night', 'nightEnd', 'moonrise', 'moonset'];
function withoutSunTimes(trace) {
  for (const e of trace) if (e.send && e.send[1]) for (const k of SUN_FIELDS) delete e.send[1][k];
  return trace;
}

function firstDifference(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    try { assert.deepStrictEqual(b[i], a[i]); } catch (e) { return { index: i, old: a[i], new: b[i] }; }
  }
  return null;
}

let failed = 0, sends = 0, ons = 0;
function compare(i, label, sc, newCfg, prepare) {
  const a = prepare(H.play(OLD, sc.cfg, sc.start, sc.durMs, sc.events, SEED + i));
  const b = prepare(H.play(NEW, newCfg, sc.start, sc.durMs, sc.events, SEED + i));
  for (const e of a) if (e.send && e.send[0]) { sends++; if (e.send[0].value) ons++; }
  const d = firstDifference(a, b);
  if (d) {
    failed++;
    console.log(`FAIL  scenario ${i}, ${label} (node test/parity.js ${COUNT} ${SEED} --only ${i})`);
    if (failed <= 3 || ONLY >= 0) {
      const when = new H.RealDate((d.old || d.new).t);
      console.log('  start', sc.start.toString(), '- first difference at', when.toString(), 'entry', d.index);
      console.log('  config  ', JSON.stringify(sc.cfg));
      console.log('  commands', JSON.stringify(sc.events.filter(e => e.at <= (d.old || d.new).t - sc.start)));
      console.log('  original', JSON.stringify(d.old));
      console.log('  new     ', JSON.stringify(d.new));
    }
  }
}
for (let i = 0; i < COUNT; i++) {
  if (ONLY >= 0 && i !== ONLY) continue;
  const sc = scenario(SEED + i);
  compare(i, 'legacy', sc, { ...sc.cfg, legacy: true }, t => t);
  const plain = untouchedByFixes(sc);
  compare(i, 'no overrides', plain, plain.cfg, withoutSunTimes);
}
console.log(failed
  ? `\n${failed} comparisons differ, out of ${COUNT} scenarios`
  : `Parity with the original bigtimer: ${ONLY >= 0 ? 1 : COUNT} scenarios, two comparisons each, all identical (${sends} messages on output 1, ${ons} ON)`);
process.exitCode = failed ? 1 : 0;
