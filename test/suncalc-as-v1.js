'use strict';
// What the original bigtimer gets from require('suncalc') in the tests: suncalc 2
// with the answers of suncalc 1 for an event that does not happen (an invalid
// date for the sun, a missing property for the moon) where suncalc 2 gives null.
const SunCalc = require('suncalc');

module.exports = {
  getTimes(date, lat, lon) {
    const times = { ...SunCalc.getTimes(date, lat, lon) };
    for (const key of Object.keys(times)) if (times[key] === null) times[key] = new Date(NaN);
    return times;
  },
  getMoonTimes(date, lat, lon) {
    const moon = { ...SunCalc.getMoonTimes(date, lat, lon) };
    for (const key of ['rise', 'set']) if (moon[key] == null) delete moon[key];
    return moon;
  }
};
