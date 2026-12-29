'use strict';
// Timer logic without Node-RED and without a clock: step(state, now, payload)
// returns what to send and what to show. The caller owns timers and I/O.
//
// Behaviour follows the original bigtimer 2.8.6 closely, loose comparisons
// included, because saved flows hold numbers, strings and missing fields alike.
// With state.legacy the result is identical to the original; without it two
// defects are fixed (search for "legacy" below) and sun times are worked out once a day.

const { applyCommand, isDeferrable, DAY_KEYS } = require('./commands');
const { createSun, createLegacySun } = require('./sun');

const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const RELATIVE_END = { 10001: 1, 10002: 2, 10005: 5, 10010: 10, 10015: 15, 10030: 30, 10060: 60, 10090: 90, 10120: 120 };

function createState(cfg, opts) {
  opts = opts || {};
  const days = {};
  for (const k of DAY_KEYS) days[k] = cfg[k];
  return {
    cfg,                       // node configuration as saved in flows.json, never modified
    legacy: !!opts.legacy,     // true: reproduce the original node exactly
    random: opts.random || null,
    sun: opts.legacy ? createLegacySun() : createSun(),
    days,                      // weekdays in effect: configured or from weekdays_override
    onOverride: -1, offOverride: -1,
    onOffsetOverride: -1, offOffsetOverride: -1,
    lonOverride: -1, latOverride: -1,
    weekdaysOverride: -1,
    lon: cfg.lon, lat: cfg.lat,
    stopped: 0,
    awayMinutes: 0, awayDisp: 0, awayMod: 'mins',
    timeout: 0,
    startDone: 0,
    temporaryManual: 0, permanentManual: 0,
    actualStartOffset: 0, actualEndOffset: 0,
    actualStartOffset2: 0, actualEndOffset2: 0,
    manualState: 0, autoState: 0, lastState: -1, actualState: 0,
    change: 0,                 // a command asked for the state to be sent again
    precision: 0,              // "timer" countdown
    oneMinute: 60000,          // tick period: one second while a "timer" in seconds runs
    rearm: false               // the caller must restart its interval with oneMinute
  };
}

function pad(n, width) {
  n = n + '';
  return n.length >= width ? n : new Array(width - n.length + 1).join('0') + n;
}

function randomInt(s, low, high) {
  const r = s.random ? s.random() : Math.random();
  const m = Math.floor(r * (Math.abs(high) - low) + low);
  return high <= 0 ? -m : m;
}

// A zero offset is drawn again: fixed value, or random between 0 and the value.
function drawOffset(s, current, configured, randomOne) {
  if (current == 0) {
    current = s.cfg.random ? randomInt(s, 0, configured) : configured;
    if (randomOne) current = randomInt(s, 0, configured);
  }
  return current;
}

const minutesOf = d => d.getHours() * 60 + d.getMinutes();

function sunCode(v, sun) {
  switch (Number(v)) {
    case 5000: return sun.dawn;
    case 5001: return sun.dusk;
    case 5002: return sun.solarNoon;
    case 5003: return sun.sunrise;
    case 5004: return sun.sunset;
    case 5005: return sun.night;
    case 5006: return sun.nightEnd;
    case 5007: return sun.moonrise;
    case 5008: return sun.moonset;
    default: return v;
  }
}

// End codes 10001..10120 mean "N minutes after the start".
function relativeEnd(end, start) {
  return Object.hasOwn(RELATIVE_END, end) ? (start + RELATIVE_END[end]) % 1440 : end;
}

// weekday 1-7 (Sunday = 1), n = week of the month 1-5, anything else = last week.
function dayInMonth(date, weekday, n) {
  if (n > 0) return Math.ceil(date.getDate() / 7) == n && date.getDay() == weekday - 1;
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return Math.ceil(last.getDate() / 7) == Math.ceil(date.getDate() / 7) && date.getDay() == weekday - 1;
}

// Is the schedule allowed to run on this calendar day?
function dayAllowed(s, date) {
  const cfg = s.cfg;
  const day = date.getDate(), month = date.getMonth() + 1;
  let ok = !!s.days[DAY_KEYS[date.getDay()]] && !!cfg[MONTH_KEYS[date.getMonth()]];
  for (let i = 1; i <= 12; i++) if (cfg['day' + i] == day && cfg['month' + i] == month) ok = true;
  for (let i = 1; i <= 5; i++) if (dayInMonth(date, cfg['d' + i], cfg['w' + i])) ok = true;
  for (let i = 1; i <= 12; i++) if (cfg['xday' + i] == day && cfg['xmonth' + i] == month) ok = false;
  for (let i = 1; i <= 6; i++) if (dayInMonth(date, cfg['xd' + i], cfg['xw' + i])) ok = false;
  if (ok && cfg.odd && (day & 1)) ok = false;
  if (ok && cfg.even && !(day & 1)) ok = false;
  return ok;
}

function inWindow(start, end, minute) {
  if (start <= end) return minute >= start && minute < end;
  return minute >= start || minute < end;
}

// A window that crosses midnight belongs to the day it starts on: after
// midnight it runs only if it was allowed to start the day before.
function inAnchoredWindow(start, end, minute, okToday, okYesterday) {
  if (start > end) return (okToday && minute >= start) || (okYesterday && minute < end);
  return okToday && inWindow(start, end, minute);
}

function untilMinute(target, minute) {
  return minute <= target ? target - minute : target + (1440 - minute);
}

// One evaluation. `now` is a Date; `payload` is the msg.payload of an incoming
// message, or undefined for a clock tick.
// Returns { msgs: [out1, out2, out3] | null, status }.
function step(s, now, payload) {
  const cfg = s.cfg;

  if (s.awayMinutes) s.awayMinutes--;
  if (s.awayMod == 'mins') { s.awayDisp = 0; if (s.awayMinutes) s.awayMinutes--; }
  else if (s.awayMod == 'hrs') { s.awayDisp++; if (s.awayDisp >= 60) { s.awayDisp = 0; if (s.awayMinutes) s.awayMinutes--; } }
  else if (s.awayMod == 'days') { s.awayDisp++; if (s.awayDisp >= 1440) { s.awayDisp = 0; if (s.awayMinutes) s.awayMinutes--; } }

  if (s.lonOverride != -1 && s.latOverride != -1) { s.lon = s.lonOverride; s.lat = s.latOverride; }
  else { s.lon = cfg.lon; s.lat = cfg.lat; }

  const stamp = now.getTime();
  now = new Date(stamp);
  now.setHours(now.getHours() + parseInt(cfg.offs, 10));
  const sun = s.sun(now, s.lat, s.lon);
  const today = minutesOf(now);

  s.actualStartOffset = drawOffset(s, s.actualStartOffset, cfg.startoff, cfg.randon1);
  s.actualEndOffset = drawOffset(s, s.actualEndOffset, cfg.endoff, cfg.randoff1);
  s.actualStartOffset2 = drawOffset(s, s.actualStartOffset2, cfg.startoff2, cfg.randon2);
  s.actualEndOffset2 = drawOffset(s, s.actualEndOffset2, cfg.endoff2, cfg.randoff2);

  if (payload !== undefined) applyCommand(s, payload);

  // ---- start and end of the two periods, in minutes from midnight
  let startTime = parseInt(cfg.starttime, 10);
  let endTime = parseInt(cfg.endtime, 10);
  let startTime2 = parseInt(cfg.starttime2, 10);
  let endTime2 = parseInt(cfg.endtime2, 10);

  let thedot = 'dot';
  if (s.onOverride != -1) { thedot = 'ring'; startTime = s.onOverride; }
  if (s.offOverride != -1) { thedot = 'ring'; endTime = s.offOverride; }
  if (s.onOffsetOverride != -1) { thedot = 'ring'; s.actualStartOffset = s.onOffsetOverride; }
  if (s.offOffsetOverride != -1) { thedot = 'ring'; s.actualEndOffset = s.offOffsetOverride; }
  let weekdaysOverrideStatus = '';
  if (s.weekdaysOverride != -1) {
    thedot = 'ring';
    let list = '[';
    for (const k of DAY_KEYS) if (s.days[k]) list += k.charAt(0).toUpperCase() + k.slice(1) + ',';
    weekdaysOverrideStatus = list.slice(0, -1) + ']';
  }

  startTime = sunCode(startTime, sun);
  endTime = relativeEnd(sunCode(endTime, sun), startTime);
  const actualStartTime = (startTime + Number(s.actualStartOffset)) % 1440;
  const actualEndTime = (endTime + Number(s.actualEndOffset)) % 1440;

  startTime2 = sunCode(startTime2, sun);
  endTime2 = relativeEnd(sunCode(endTime2, sun), startTime2);
  const actualStartTime2 = (startTime2 + Number(s.actualStartOffset2)) % 1440;
  const actualEndTime2 = (endTime2 + Number(s.actualEndOffset2)) % 1440;

  // ---- automatic state: 0 off, 1 first period, 2 second period
  const hasPeriod2 = cfg.starttime2 != cfg.endtime2;
  const okToday = dayAllowed(s, now);
  let goodDay = okToday ? 1 : 0;
  s.autoState = 0;
  if (s.legacy) {
    // Original rule: only today's calendar day counts, whichever day the window started.
    if (okToday) {
      if (inWindow(actualStartTime, actualEndTime, today)) s.autoState = 1;
      if (hasPeriod2 && inWindow(actualStartTime2, actualEndTime2, today)) s.autoState = 2;
    }
  } else {
    const yesterday = new Date(now.getTime());
    yesterday.setDate(yesterday.getDate() - 1);
    const okYesterday = dayAllowed(s, yesterday);
    if (inAnchoredWindow(actualStartTime, actualEndTime, today, okToday, okYesterday)) s.autoState = 1;
    if (hasPeriod2 && inAnchoredWindow(actualStartTime2, actualEndTime2, today, okToday, okYesterday)) s.autoState = 2;
    if (s.autoState) goodDay = 1;
  }

  if (cfg.atstart == 0 && s.startDone == 0) s.lastState = s.autoState;  // no output at start unless asked

  let turnedOff = false;
  if (s.autoState != s.lastState) {
    turnedOff = s.lastState > 0 && s.autoState == 0;
    s.lastState = s.autoState;
    s.change = 1;
    // turning on: draw a new offset for the next OFF; turning off: for the next ON
    if (s.autoState) { s.actualEndOffset = 0; s.actualEndOffset2 = 0; }
    else { s.actualStartOffset = 0; s.actualStartOffset2 = 0; }
    s.temporaryManual = 0;  // a schedule change ends a temporary override
  }

  if (s.precision) {
    if (s.oneMinute == 1000) s.precision--;
    else if (s.precision >= 60) s.precision -= 60;
    if (s.precision == 0) {
      s.oneMinute = 60000;
      s.rearm = true;
      s.temporaryManual = 0;
      s.permanentManual = 0;
      s.change = 1;
      s.stopped = 0;
      goodDay = 1;
    }
  }

  if (s.temporaryManual || s.permanentManual) {
    if (s.timeout && s.permanentManual == 0) {
      if (--s.timeout == 0) {
        s.manualState = s.autoState;
        s.temporaryManual = 0;
        s.change = 1;
      }
    }
  }

  s.actualState = (s.temporaryManual || s.permanentManual) ? s.manualState : s.autoState;
  if (!goodDay) s.temporaryManual = 0;

  // ---- status under the node
  let duration = 0;
  let manov = '';
  if (s.permanentManual == 1) manov = ' Man. override. ';
  else if (s.temporaryManual == 1) {
    if (s.precision) {
      manov = s.precision >= 60
        ? " 'Timer' " + parseInt(s.precision / 60) + ' mins left. '
        : " 'Timer' " + s.precision + ' secs left. ';
    } else manov = ' Temp. override. ';
  }
  if (cfg.suspend) manov += ' - SUSPENDED';
  if (s.weekdaysOverride == 1) manov += ' ' + weekdaysOverrideStatus;

  const out2 = {
    payload: '',
    reference: cfg.outtopic + ':' + cfg.outpayload1 + ':' + cfg.outpayload2 + ':' + today,
    topic: 'status',
    state: s.actualState ? 'ON' : 'OFF',
    time: 0,
    name: cfg.name
  };
  if (s.stopped == 0) {
    if (s.temporaryManual) out2.state += ' Override';
    else if (s.permanentManual) out2.state += ' Manual';
    else if (goodDay == 1) out2.state += ' Auto';
  } else out2.state += ' Stopped';

  const away = s.awayMinutes > 1;
  const awayText = 'Away ' + (s.awayMinutes - 1) + s.awayMod;
  const hhmm = () => pad(parseInt(duration / 60), 2) + 'hrs ' + pad(duration % 60, 2) + 'mins';
  let fill, statusText;

  if (s.permanentManual == 1 || s.temporaryManual == 1 || cfg.suspend) {
    if (s.stopped == 0) {
      fill = s.actualState ? 'green' : 'red';
      statusText = away ? awayText : (s.actualState ? 'ON' : 'OFF') + manov;
    } else {
      fill = 'black';
      statusText = away ? awayText : 'STOPPED' + manov;
    }
  } else if (goodDay == 1) {
    if (s.actualState) {
      if (s.actualState == 1) duration = untilMinute(actualEndTime, today);
      if (s.actualState == 2) duration = untilMinute(actualEndTime2, today);
      out2.time = hhmm();
      if (s.stopped == 0) {
        fill = 'green';
        statusText = away ? awayText : 'ON for ' + hhmm();
      } else {
        fill = 'black';
        statusText = away ? 'Away ' + (s.awayMinutes - 1) + 'mins' : 'STOPPED' + manov;
      }
    } else {
      if (hasPeriod2 && today > actualEndTime && today < actualEndTime2) duration = untilMinute(actualStartTime2, today);
      else duration = untilMinute(actualStartTime, today);
      out2.time = hhmm() + manov;
      if (s.stopped == 0) {
        fill = 'blue';
        statusText = away ? awayText : 'OFF for ' + hhmm() + manov;
      } else {
        fill = 'black';
        statusText = away ? awayText : 'STOPPED' + manov;
      }
    }
  } else {
    out2.time = '';
    fill = 'black';
    statusText = away ? awayText : (s.stopped == 0 ? 'No action today' : 'STOPPED') + manov;
  }
  const status = { fill, shape: thedot, text: statusText };

  // ---- messages
  const isOn = s.actualState && s.awayMinutes < 2;
  const out1 = {
    payload: isOn ? cfg.outpayload1 : cfg.outpayload2,
    topic: cfg.outtopic,
    state: (s.temporaryManual || s.permanentManual) ? (s.actualState ? 'on' : 'off') : 'auto',
    value: s.actualState,
    autoState: s.autoState,
    manualState: s.manualState,
    timeout: s.timeout,
    temporaryManual: s.temporaryManual,
    permanentManual: s.permanentManual,
    now: today,
    timer: s.precision,
    duration,
    stamp,
    extState: statusText
  };
  const out3 = { payload: isOn ? cfg.outtext1 : cfg.outtext2, topic: cfg.outtopic };

  if (s.awayMinutes) out2.state = 'AWAY';
  Object.assign(out2, {
    lon: s.lon, lat: s.lat,
    start: actualStartTime, end: actualEndTime,
    start2: actualStartTime2, end2: actualEndTime2,
    dusk: sun.dusk, dawn: sun.dawn, solarNoon: sun.solarNoon,
    sunrise: sun.sunrise, sunset: sun.sunset,
    night: sun.night, nightEnd: sun.nightEnd,
    moonrise: sun.moonrise, moonset: sun.moonset,
    now: today,
    timer: s.precision,
    duration,
    onOverride: s.onOverride, offOverride: s.offOverride,
    onOffsetOverride: s.onOffsetOverride, offOffsetOverride: s.offOffsetOverride,
    weekdaysOverride: s.weekdaysOverride,
    stamp,
    extState: statusText,
    payload: out2.state.substr(0, 2) == 'ON' ? 1 : 0
  });

  // Nothing leaves the node on a day with no schedule, unless in manual. The
  // original applied this to the final OFF too: a window that ended on an
  // excluded day (after midnight, or after the day was removed) never sent it.
  const mustSendOff = !s.legacy && turnedOff;
  let msgs = null;
  if (!cfg.suspend && (goodDay || s.permanentManual || mustSendOff)) {
    const hasPayload = out1.payload > '';  // an empty ON/OFF message means "send nothing"
    if (s.change || (cfg.atstart && s.startDone == 0)) {
      const first = s.change && hasPayload ? out1 : null;
      msgs = [first, out2, s.stopped == 0 ? out3 : null];
    } else if (hasPayload) {
      msgs = [cfg.repeat && s.stopped == 0 ? out1 : null, out2, null];
    } else if (cfg.repeat) {
      msgs = [null, out2, null];
    }
  }

  s.startDone = 1;
  s.change = 0;
  return { msgs, status };
}

module.exports = { createState, step, applyCommand, isDeferrable };
