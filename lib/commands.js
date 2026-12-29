'use strict';
// Input commands. Text commands keep the exact grammar of the original bigtimer;
// the object command "schedule" is new and sets start, end and weekdays in one go.

const SUN_CODES = {
  dawn: 5000, dusk: 5001, solarnoon: 5002, sunrise: 5003, sunset: 5004,
  night: 5005, nightend: 5006, moonrise: 5007, moonset: 5008
};
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// Commands that only change the schedule. The node may collect a burst of these
// and evaluate the result once (see bigtimer-alt.js).
const DEFERRABLE = new Set([
  'on_override', 'off_override', 'on_offset_override', 'off_offset_override',
  'weekdays_override', 'geo_override'
]);

// msg.payload -> lower-case words, or null when the payload is not a command.
// Same coercions as the original: 1/0 are accepted as numbers, runs of spaces
// collapse to one, a trailing space yields a final empty word.
function tokens(payload) {
  if (payload == 1 || payload === 0) payload = payload.toString();
  if (!(payload > '')) return null;
  return payload.toString().replace(/ +(?= )/g, '').toLowerCase().split(' ');
}

function isSchedule(payload) {
  return payload !== null && typeof payload === 'object' && !Array.isArray(payload) &&
    !Buffer.isBuffer(payload) && typeof payload.command === 'string' &&
    payload.command.trim().toLowerCase() === 'schedule';
}

function isDeferrable(payload) {
  if (isSchedule(payload)) return false;
  let t;
  try { t = tokens(payload); } catch (e) { return false; }
  return t !== null && DEFERRABLE.has(t[0]);
}

// An error the node can show in the user's language: `key` and `values` are those
// of the entry under "errors" in locales/<language>/bigtimer-alt.json.
function commandError(message, key, values) {
  return Object.assign(new Error(message), { key, values });
}

// A value as it appears in an error: quoted, on one line, never long.
function shown(v) {
  let text;
  try { text = JSON.stringify(v); } catch (e) { text = undefined; }
  if (text === undefined) text = String(v);
  return text.length > 60 ? text.slice(0, 60) + '...' : text;
}

// The original node takes any text as a value: "on_override abc" gives a start
// time that is not a number, and the output switches on at once. Such values are
// refused here, and the command changes nothing. Legacy mode keeps the original.
function valid(s, t, value, ok) {
  if (s.legacy || ok(value)) return value;
  const text = shown(t.slice(1).join(' '));
  throw commandError(t[0] + ': invalid value: ' + text, 'value', { command: t[0], value: text });
}

const isTime = v => v === -1 || (Number.isFinite(v) && v >= 0);   // -1 is "no override"
const isLongitude = v => Number.isFinite(v) && Math.abs(v) <= 180;
const isLatitude = v => Number.isFinite(v) && Math.abs(v) <= 90;
// "timer abc" cancels the countdown, as in the original; a negative or endless one is refused
const isCountdown = v => Number.isNaN(v) || (v >= 0 && Number.isFinite(v * 60));

// "x_override", "x_override 6:50", "x_override 410", "x_override dusk", "x_override 6 50".
// Minutes may exceed 59 ("6:70"). Returns minutes, a sun code, or -1 for "no override".
function timeArg(t, current) {
  switch (t.length) {
    case 1: return -1;
    case 2: {
      const hm = t[1].split(':');
      if (hm.length == 2) return Number(hm[0]) * 60 + Number(hm[1]);
      return Object.hasOwn(SUN_CODES, t[1]) ? SUN_CODES[t[1]] : Number(t[1]);
    }
    case 3: return Number(t[1]) * 60 + Number(t[2]);
    default: return current;
  }
}

function setWeekdays(s, names) {
  s.weekdaysOverride = 1;
  for (const k of DAY_KEYS) s.days[k] = false;
  for (const name of names) if (DAY_KEYS.includes(name)) s.days[name] = true;
}

function resetWeekdays(s) {
  s.weekdaysOverride = -1;
  for (const k of DAY_KEYS) s.days[k] = s.cfg[k];
}

function manualOverride(s, state) {
  if (s.permanentManual == 0) s.temporaryManual = 1;
  s.timeout = s.cfg.timeout;
  s.change = 1;
  s.manualState = state;
  s.stopped = 0;
}

// Back to the one-minute tick; the interval is restarted.
function minuteTick(s) {
  s.precision = 0;
  s.oneMinute = 60000;
  s.rearm = true;
}

function countdown(s, t, state) {
  let length = valid(s, t, Number(t[1]), isCountdown);
  if (!s.legacy) length = Math.ceil(length);   // a fraction would never reach zero
  s.precision = length;
  if (s.precision) {
    s.oneMinute = 1000;
    s.precision++;
    if (t[2] > '' && t[2].startsWith('m')) { s.oneMinute = 60000; s.precision *= 60; }
    manualOverride(s, state);
  } else {
    s.oneMinute = 60000;
    s.temporaryManual = 0;
    s.change = 1;
    s.stopped = 0;
  }
  s.rearm = true;
}

function applyText(s, t) {
  switch (t[0]) {
    case 'geo_override':
      if (t.length == 3) {
        const lon = valid(s, t, Number(t[1]), isLongitude), lat = valid(s, t, Number(t[2]), isLatitude);
        s.lonOverride = lon; s.latOverride = lat;
      } else { s.lonOverride = -1; s.latOverride = -1; }
      s.change = 1;
      break;

    case 'away':
      s.awayMinutes = t[1] === undefined ? 0 : Number(t[1]);
      if (t[2] === undefined) s.awayMod = 'mins';
      else if (t[2].startsWith('h')) s.awayMod = 'hrs';
      else if (t[2].startsWith('d')) s.awayMod = 'days';
      s.awayDisp = 0;
      s.awayMinutes++;
      break;

    case 'sync': s.change = 1; break;

    case 'toggle': manualOverride(s, s.actualState == 0 ? 1 : 0); break;

    case 'on':
    case '1':
      minuteTick(s);
      s.temporaryManual = 1;
      manualOverride(s, 1);
      break;

    case 'off':
    case '0':
      minuteTick(s);
      s.temporaryManual = 0;
      manualOverride(s, 0);
      break;

    case 'default':
    case 'auto':
      minuteTick(s);
      s.temporaryManual = 0;
      s.permanentManual = 0;
      s.change = 1;
      s.stopped = 0;
      break;

    case 'manual':
      // Freezes the state of the last evaluation, unless "manual on" / "manual off".
      if (s.temporaryManual == 0) {
        s.manualState = s.autoState;
        if (t[1] === '1' || t[1] === 'on') s.manualState = 1;
        else if (t[1] === '0' || t[1] === 'off') s.manualState = 0;
      }
      s.temporaryManual = 0;
      s.permanentManual = 1;
      s.change = 1;
      s.stopped = 0;
      break;

    case 'stop': s.stopped = 1; s.change = 1; s.manualState = 0; s.permanentManual = 1; break;
    case 'quiet': s.stopped = 1; s.change = 0; break;

    case 'on_override': s.onOverride = valid(s, t, timeArg(t, s.onOverride), isTime); s.change = 1; break;
    case 'off_override': s.offOverride = valid(s, t, timeArg(t, s.offOverride), isTime); s.change = 1; break;
    case 'on_offset_override': s.onOffsetOverride = valid(s, t, timeArg(t, s.onOffsetOverride), Number.isFinite); s.change = 1; break;
    case 'off_offset_override': s.offOffsetOverride = valid(s, t, timeArg(t, s.offOffsetOverride), Number.isFinite); s.change = 1; break;

    case 'weekdays_override':
      // "weekdays_override " (trailing space) means no day at all;
      // "weekdays_override" goes back to the configured days.
      if (t.length > 1) { s.change = 1; setWeekdays(s, t.slice(1)); }
      else resetWeekdays(s);
      break;

    case 'timer': countdown(s, t, 1); break;
    case 'timeoff': countdown(s, t, 0); break;

    default: break;
  }
}

// { command: "schedule", on: "6:50", off: "7:10", days: ["mon","wed","fri"] }
// A missing key leaves that setting alone; null clears the override.
// Everything is checked first: either the whole command applies, or nothing does.
function applySchedule(s, p) {
  const next = {};
  for (const [key, field] of [['on', 'onOverride'], ['off', 'offOverride']]) {
    if (!(key in p)) continue;
    const v = p[key];
    if (v === null || v === '') { next[field] = -1; continue; }
    const words = String(v).trim().toLowerCase().split(/\s+/);
    const minutes = words.length <= 2 ? timeArg(['', ...words], NaN) : NaN;
    if (!Number.isFinite(minutes) || minutes < 0) {
      const value = shown(v);
      throw commandError('schedule: invalid "' + key + '" time: ' + value, 'scheduleTime', { key, value });
    }
    next[field] = minutes;
  }
  let days;
  if ('days' in p && p.days !== null) {
    days = (Array.isArray(p.days) ? p.days : String(p.days).split(/[\s,]+/))
      .map(d => String(d).trim().toLowerCase()).filter(d => d !== '');
    const bad = days.filter(d => !DAY_KEYS.includes(d));
    if (bad.length) throw commandError('schedule: invalid day: ' + shown(bad.join(', ')), 'scheduleDay', { days: shown(bad.join(', ')) });
  }
  Object.assign(s, next);
  if (days) setWeekdays(s, days);
  else if ('days' in p) resetWeekdays(s);
  s.change = 1;
}

// Applies a command to the timer state. No evaluation and no output here.
function applyCommand(s, payload) {
  if (!s.legacy && isSchedule(payload)) { applySchedule(s, payload); return; }
  const t = tokens(payload);
  if (t !== null) applyText(s, t);
}

module.exports = { applyCommand, isDeferrable, DAY_KEYS };
