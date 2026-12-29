// Simulator with a fake clock: no Node-RED, no waiting.
// Runs the node set up for an irrigation driven by messages and checks output 1.
// Usage:  node test/sim.js [path of another bigtimer.js] [--show]
'use strict';
const path = require('path');
const H = require('./harness');
const RealDate = H.RealDate;

const argv = process.argv.slice(2), show = argv.includes('--show');
const file = path.resolve(argv.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'bigtimer-alt.js'));

// No times in the node: start, end and days come from override commands.
const cfg = { name: 'Irrigation', outtopic: '', outpayload1: '1', outpayload2: '0', lat: '45', lon: '9',
  starttime: '0', endtime: '0', starttime2: 0, endtime2: 0, startoff: 0, endoff: 0, startoff2: 0, endoff2: 0, offs: 0,
  outtext1: 'IRRIGATION ON', outtext2: 'IRRIGATION OFF', timeout: '1',
  suspend: false, random: false, repeat: false, atstart: false, odd: false, even: false };
for (const k of ['sun','mon','tue','wed','thu','fri','sat','jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']) cfg[k] = true;
for (let i = 1; i <= 12; i++) for (const k of ['day','month','xday','xmonth','d','w','xd','xw']) cfg[k + i] = 0;

const WEEKDAYS = ['sun','mon','tue','wed','thu','fri','sat'], p2 = n => String(n).padStart(2, '0');
const stamp = t => { const d = new RealDate(t); return `${WEEKDAYS[d.getDay()]}${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };

// ev = { minutesFromStart: [commands] }. Returns the messages of output 1, in order.
// The node runs on its own timers (first check after 2 s, then one a minute), moved by the fake clock.
function run(conf, start, minutes, ev) {
  const events = [];
  for (const m of Object.keys(ev).map(Number).sort((a, b) => a - b)) for (const payload of ev[m]) events.push({ at: m * 60000, payload });
  return H.play(file, { ...cfg, ...conf }, start, minutes * 60000, events)
    .filter(e => e.send && e.send[0]).map(e => `${stamp(e.t)}=${e.send[0].payload}`);
}
const changes = a => a.filter((x, i) => !i || x.split('=')[1] !== a[i - 1].split('=')[1]);   // what an rbe node would let through

// The three commands a flow sends to set start, duration and days
const overrides = (h, m, dur, days) => [`on_override ${h}:${m}`, `off_override ${h}:${m + dur}`, `weekdays_override ${days}`];
const MONDAY = new RealDate(2026, 5, 1, 0, 0, 5), DAY = 1440, ALL = 'mon tue wed thu fri sat sun';
const boot = ['auto', ...overrides(6, 50, 20, ALL)];

let failures = 0;
function check(name, got, exp) {
  const ok = JSON.stringify(got) === JSON.stringify(exp); if (!ok) failures++;
  console.log((ok ? 'OK    ' : 'FAIL  ') + name); if (!ok || show) console.log('        got:     ', got.join('  ') || '(nothing)'); if (!ok) console.log('        expected:', exp.join('  '));
}
module.exports = { run, changes, overrides };
const S = (conf, start, min, ev) => changes(run(conf, start, min, ev));
const list = s => s ? s.split('  ') : [];
const at = (d, h) => new RealDate(2026, 5, d, h, 0, 5);   // 1 June 2026 is a Monday

if (require.main === module) {
  console.log('File:', file, '\n\n# Behaviour kept (same as the original bigtimer)');
  check('only the chosen days', S({}, MONDAY, 7*DAY, { 5: ['auto', ...overrides(6, 50, 20, 'mon wed fri')] }),
    list('mon1 00:05=0  mon1 06:50=1  mon1 07:10=0  wed3 06:50=1  wed3 07:10=0  fri5 06:50=1  fri5 07:10=0'));
  check('trailing space after the days', S({}, MONDAY, 7*DAY, { 5: ['auto', ...overrides(6, 50, 20, 'sat sun ')] }),
    list('mon1 00:05=0  sat6 06:50=1  sat6 07:10=0  sun7 06:50=1  sun7 07:10=0'));
  check('no day chosen ("weekdays_override "): never starts', S({}, MONDAY, 3*DAY, { 5: ['auto', ...overrides(6, 50, 20, '')] }), list('mon1 00:05=0'));
  check('"weekdays_override" without a space: configured days', S({}, MONDAY, 2*DAY, { 5: ['auto', ...overrides(6, 50, 20, 'fri')], 10: ['weekdays_override'] }),
    list('mon1 00:05=0  mon1 06:50=1  mon1 07:10=0  tue2 06:50=1  tue2 07:10=0'));
  check('minutes above 59 (off_override 6:70)', S({}, MONDAY, DAY, { 5: ['auto', 'on_override 6:50', 'off_override 6:70'] }), list('mon1 00:05=0  mon1 06:50=1  mon1 07:10=0'));
  check('manual holds the schedule, auto resumes it', S({}, MONDAY, 2*DAY, { 5: boot, 300: ['manual'], 1500: ['auto'] }), list('mon1 00:05=0  tue2 06:50=1  tue2 07:10=0'));
  check('manual during a period: stays on', S({}, MONDAY, DAY, { 5: boot, 420: ['manual'] }), list('mon1 00:05=0  mon1 06:50=1'));
  check('stop turns off at once', S({}, MONDAY, DAY, { 5: boot, 420: ['stop'] }), list('mon1 00:05=0  mon1 06:50=1  mon1 07:00=0'));
  check('quiet turns off at the end of the period', S({}, MONDAY, DAY, { 5: boot, 420: ['quiet'] }), list('mon1 00:05=0  mon1 06:50=1  mon1 07:10=0'));
  check('start inside a period: turns on', S({}, at(1, 7), 15, { 0: boot }), list('mon1 07:00=0  mon1 07:00=1  mon1 07:10=0'));
  check('end of daylight saving time', S({}, new RealDate(2026, 9, 24, 0, 0, 5), 2*DAY, { 5: boot }), list('sat24 00:05=0  sat24 06:50=1  sat24 07:10=0  sun25 06:50=1  sun25 07:10=0'));
  check('across midnight, every day', S({}, at(1, 23), DAY - 60, { 5: ['auto', ...overrides(23, 50, 20, ALL)] }).slice(-2), list('mon1 23:50=1  tue2 00:10=0'));
  check('empty OFF message: no OFF', S({ outpayload2: '' }, MONDAY, DAY, { 5: boot }), list('mon1 06:50=1'));

  console.log('\n# Defects fixed (the original bigtimer behaves differently here)');
  check('start after the start time: no phantom ON', run({}, at(1, 10), 5, { 0: boot }), list('mon1 10:00=0  mon1 10:00=0'));
  check('schedule moved from 6:50 to 7:30 at 8:00: no phantom ON', run({}, at(1, 8), 5, { 0: boot, 2: overrides(7, 30, 20, ALL) }), list('mon1 08:00=0  mon1 08:00=0  mon1 08:02=0'));
  check('schedule moved so that now is inside it: a single ON', run({}, at(1, 8), 5, { 0: boot, 2: overrides(7, 50, 20, ALL) }).slice(-1), list('mon1 08:02=1'));
  check('commands sent again at 01:00: only OFF, one for "auto" and one for the three overrides', run({}, at(2, 0), 90, { 0: boot, 60: boot }).slice(-2), list('tue2 01:00=0  tue2 01:00=0'));
  check('across midnight, next day excluded: OFF at the end of the period', S({}, at(1, 23), 2*DAY, { 5: ['auto', ...overrides(23, 50, 20, 'mon')] }).slice(-2), list('mon1 23:50=1  tue2 00:10=0'));
  check('the tail after midnight does not run if the day before was excluded', S({}, at(1, 12), 3*DAY, { 5: ['auto', ...overrides(23, 50, 20, 'tue')] }),
    list('mon1 12:05=0  tue2 23:50=1  wed3 00:10=0'));
  check('day removed during a period: OFF at once', S({}, MONDAY, DAY, { 5: boot, 420: ['weekdays_override tue'] }), list('mon1 00:05=0  mon1 06:50=1  mon1 07:00=0'));

  check('override with a value that is not valid: refused, no ON', S({}, MONDAY, DAY, { 5: boot, 10: ['on_override abc', 'on_override -5', 'off_offset_override x'] }),
    list('mon1 00:05=0  mon1 06:50=1  mon1 07:10=0'));
  check('"timer" with a negative length: refused, no ON', S({}, MONDAY, DAY, { 5: boot, 10: ['timer -5'] }), list('mon1 00:05=0  mon1 06:50=1  mon1 07:10=0'));

  console.log('\n# The "schedule" command');
  const sched = (on, off, days) => ({ command: 'schedule', on, off, days });
  check('sets times and days together', S({}, MONDAY, 7*DAY, { 5: ['auto', sched('6:50', '7:10', ['mon', 'wed'])] }),
    list('mon1 00:05=0  mon1 06:50=1  mon1 07:10=0  wed3 06:50=1  wed3 07:10=0'));
  check('after the start time: a single message, OFF', run({}, at(1, 10), 5, { 0: ['auto', sched('6:50', '6:70', 'mon tue')] }), list('mon1 10:00=0  mon1 10:00=0'));
  check('null removes the overrides, a missing key changes nothing', S({}, MONDAY, 2*DAY, { 5: ['auto', sched('6:50', '7:10', ['fri'])], 10: [{ command: 'schedule', days: null }], 800: [{ command: 'schedule', on: null, off: null }] }),
    list('mon1 00:05=0  mon1 06:50=1  mon1 07:10=0'));
  check('invalid value: the whole command is rejected', S({}, MONDAY, DAY, { 5: boot, 10: [sched('25:xx', '9:00', ['mon'])] }), list('mon1 00:05=0  mon1 06:50=1  mon1 07:10=0'));

  console.log(failures ? `\n${failures} differences` : '\nAll as expected'); process.exitCode = failures ? 1 : 0;
}
