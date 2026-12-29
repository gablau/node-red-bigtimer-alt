// Banco di prova: orologio finto, timer finti e un RED minimo.
// Fa girare sia il vecchio bigtimer sia il nuovo senza Node-RED e senza attese.
'use strict';
process.env.TZ = process.env.TZ || 'Europe/Rome';
const EE = require('events');
const path = require('path');

// Il bigtimer originale gira con la sua libreria: require('suncalc') dai file in
// test/legacy porta a suncalc 1, installata come "suncalc-v1".
const Module = require('module');
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === 'suncalc' && parent && /[\\/]test[\\/]legacy[\\/]/.test(parent.filename || '')) request = 'suncalc-v1';
  return resolveFilename.call(this, request, parent, ...rest);
};

const RealDate = Date;
let T = 0;                 // adesso, in ms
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

// Porta l'orologio a `t`, eseguendo in ordine i timer scaduti.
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

// Generatore casuale ripetibile, da assegnare a Math.random.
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

const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (!cache.has(file)) {
    let Ctor = null;
    require(file)({
      nodes: { createNode() {}, registerType(t, f) { Ctor = f; } },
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

// Crea un nodo. node.trace raccoglie send e status con l'istante finto.
function create(file, cfg) {
  const Ctor = load(file);
  const node = Object.create(Ctor.prototype);
  EE.call(node);
  node.trace = [];
  Ctor.call(node, structuredClone(cfg));
  return node;
}

// Esegue uno scenario: events = [{ at: ms dall'inizio, payload }], in ordine di tempo.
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
