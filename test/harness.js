// Test bench: a fake clock, fake timers and a minimal RED.
// Runs both the original bigtimer and the new node without Node-RED and without waiting.
'use strict';
process.env.TZ = process.env.TZ || 'Europe/Rome';
const EE = require('events');
const path = require('path');

// The original bigtimer was written for suncalc 1: require('suncalc') from the files
// in test/legacy gets suncalc 2 behind the small adapter in suncalc-as-v1.js.
const Module = require('module');
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === 'suncalc' && parent && /[\\/]test[\\/]legacy[\\/]/.test(parent.filename || '')) request = path.join(__dirname, 'suncalc-as-v1.js');
  return resolveFilename.call(this, request, parent, ...rest);
};

// suncalc 2 takes long over the moon times, and the nodes under comparison ask for
// them at every simulated minute with the same arguments: a question already
// answered is not worked out again. Arguments of a different type (45 and "45")
// count as different questions, so that a difference there cannot go unnoticed.
const SunCalc = require('suncalc');
for (const name of ['getTimes', 'getMoonTimes']) {
  const compute = SunCalc[name], answers = new Map();
  SunCalc[name] = function (date, ...rest) {
    const key = date.getTime() + rest.map(v => '|' + typeof v + ' ' + v).join('');
    if (!answers.has(key)) {
      if (answers.size >= 20000) answers.clear();
      answers.set(key, compute(date, ...rest));
    }
    return answers.get(key);
  };
}

const RealDate = Date;
let T = 0;                 // now, in ms
let nextId = 1;
let timers = new Map();    // id -> { due, every, fn, args }

class FakeDate extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(T); }
  static now() { return T; }
}

function addTimer(fn, ms, every, args) {
  const id = nextId++;
  ms = Math.max(1, Number(ms) || 0);
  timers.set(id, { due: T + ms, every: every ? ms : 0, fn, args });
  return id;
}

global.Date = FakeDate;
global.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, false, args);
global.setInterval = (fn, ms, ...args) => addTimer(fn, ms, true, args);
global.clearTimeout = global.clearInterval = id => { timers.delete(id); };

// Moves the clock to `t`, running the timers that are due, in order.
function advanceTo(t) {
  for (;;) {
    let id = 0, tm = null;
    for (const [i, x] of timers) if (x.due <= t && (!tm || x.due < tm.due)) { id = i; tm = x; }
    if (!tm) break;
    T = tm.due;
    if (tm.every) tm.due += tm.every; else timers.delete(id);
    tm.fn(...tm.args);
  }
  T = t;
}

function reset(t) { T = +t; timers = new Map(); nextId = 1; }
function now() { return T; }

// Repeatable random generator, to be assigned to Math.random.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// RED._ on the English message catalog, with the __name__ placeholders of Node-RED.
const catalog = require('../locales/en-US/bigtimer-alt.json');
function translate(key, values) {
  const text = key.split('.').reduce((at, part) => (at == null ? at : at[part]), catalog);
  if (typeof text !== 'string') return key;
  return text.replace(/__(\w+?)__/g, (all, name) => (values && name in values ? values[name] : all));
}

const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (!cache.has(file)) {
    let Ctor = null;
    require(file)({
      nodes: { createNode() {}, registerType(t, f) { Ctor = f; } },
      _: translate,
      httpAdmin: { get() {}, post() {} }, settings: {}, log: {}
    });
    Ctor.prototype = Object.assign(Object.create(EE.prototype), {
      send(m) { this.trace.push({ t: T, send: structuredClone(m) }); },
      status(s) { this.trace.push({ t: T, status: structuredClone(s) }); },
      log() {},
      error(e) { this.trace.push({ t: T, error: String(e && e.message || e) }); },
      warn(e) { this.trace.push({ t: T, warn: String(e && e.message || e) }); }
    });
    cache.set(file, Ctor);
  }
  return cache.get(file);
}

// Creates a node. node.trace collects sends and statuses with the fake time.
function create(file, cfg) {
  const Ctor = load(file);
  const node = Object.create(Ctor.prototype);
  EE.call(node);
  node.trace = [];
  Ctor.call(node, structuredClone(cfg));
  return node;
}

// Plays a scenario: events = [{ at: ms from the start, payload }], sorted by time.
function play(file, cfg, start, durationMs, events, seed) {
  const realRandom = Math.random;
  Math.random = rng(seed === undefined ? 1 : seed);
  try {
    reset(start);
    const node = create(file, cfg);
    for (const ev of events) {
      advanceTo(+start + ev.at);
      node.emit('input', { payload: structuredClone(ev.payload) });
    }
    advanceTo(+start + durationMs);
    node.emit('close');
    return node.trace;
  } finally {
    Math.random = realRandom;
  }
}

module.exports = { RealDate, advanceTo, reset, now, rng, load, create, play };
