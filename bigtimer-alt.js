'use strict';
// Node-RED side of bigtimer-alt: timers, input, outputs and status.
// The timer logic lives in lib/core.js.

const { createState, step, applyCommand, isDeferrable } = require('./lib/core');

// Schedule commands (on_override, off_override, weekdays_override...) usually
// arrive in a burst. They are applied at once but evaluated together, this long
// after the last one, so a half-updated schedule never reaches the outputs.
const SETTLE_MS = 100;
const SETTLE_MAX_MS = 1000;

module.exports = function (RED) {
  function BigTimerAltNode(n) {
    RED.nodes.createNode(this, n);
    const node = this;

    // n.legacy is not in the editor: tests set it to compare with the original node.
    const legacy = n.legacy === true;
    const state = createState(n, { legacy });

    // Errors of the core that have an entry in the message catalog are shown
    // in the language of the runtime.
    function localise(err) {
      if (err && err.key) err.message = RED._('bigtimer-alt.errors.' + err.key, err.values);
      return err;
    }

    let settle = null;       // timer of a pending burst
    let settleSince = 0;

    function evaluate(payload, send) {
      const result = step(state, new Date(), payload);  // throws on an invalid "schedule" command
      if (settle) { clearTimeout(settle); settle = null; }
      if (state.rearm) {
        state.rearm = false;
        clearInterval(tick);
        tick = setInterval(onTick, state.oneMinute);
      }
      node.status(result.status);
      if (result.msgs) (send || node.send.bind(node))(result.msgs);
    }

    // Evaluations started by a timer: an exception here would otherwise stop Node-RED.
    function evaluateFromTimer() {
      try { evaluate(undefined); } catch (err) { node.error(localise(err)); }
    }

    function onTick() {
      if (settle) return;    // the pending burst evaluates in a moment
      evaluateFromTimer();
    }

    node.on('input', function (msg, send, done) {
      try {
        if (!legacy && isDeferrable(msg.payload)) {
          applyCommand(state, msg.payload);
          const now = Date.now();
          if (settle) clearTimeout(settle); else settleSince = now;
          const wait = Math.max(1, Math.min(SETTLE_MS, settleSince + SETTLE_MAX_MS - now));
          settle = setTimeout(function () { settle = null; evaluateFromTimer(); }, wait);
        } else {
          evaluate(msg.payload, send);
        }
        if (done) done();
      } catch (err) {
        localise(err);
        if (done) done(err); else node.error(err, msg);
      }
    });

    const tock = setTimeout(onTick, 2000);  // first evaluation, once the flow has settled
    let tick = setInterval(onTick, state.oneMinute);

    node.on('close', function () {
      clearTimeout(tock);
      clearInterval(tick);
      if (settle) clearTimeout(settle);
    });
  }

  RED.nodes.registerType('bigtimer-alt', BigTimerAltNode);
};
