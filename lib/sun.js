'use strict';
// Sun and moon times of the day, as minutes from local midnight.
// NaN means the event does not happen that day (polar day or night).

const minutesOf = d => (d && typeof d.getHours === 'function' ? d.getHours() * 60 + d.getMinutes() : NaN);

function pack(t, m) {
  return {
    dawn: minutesOf(t.dawn), dusk: minutesOf(t.dusk), solarNoon: minutesOf(t.solarNoon),
    sunrise: minutesOf(t.sunrise), sunset: minutesOf(t.sunset),
    night: minutesOf(t.night), nightEnd: minutesOf(t.nightEnd),
    // a moon that does not rise or set today counts as "end of day" and "start of day"
    moonrise: m.rise ? minutesOf(m.rise) : 1440,
    moonset: m.set ? minutesOf(m.set) : 0
  };
}

// suncalc 2. With the UTC offset it returns the events of the local calendar day,
// the same at any hour, so they are worked out once a day and not once a minute.
function createSun() {
  const SunCalc = require('suncalc');
  let key = null, value = null;
  return function sun(now, lat, lon) {
    const offset = -now.getTimezoneOffset();
    const k = [now.getFullYear(), now.getMonth(), now.getDate(), offset, lat, lon].join('|');
    if (k !== key) {
      const la = Number(lat), lo = Number(lon);
      value = pack(SunCalc.getTimes(now, la, lo, 0, offset), SunCalc.getMoonTimes(now, la, lo, offset));
      key = k;
    }
    return value;
  };
}

// The way the original bigtimer calls its library: on every evaluation and without
// the UTC offset, so in the first hours of the night the times are still those of
// the day before. Only for the comparison tests.
function createLegacySun() {
  const SunCalc = require('suncalc');
  return (now, lat, lon) => pack(SunCalc.getTimes(now, lat, lon), SunCalc.getMoonTimes(now, lat, lon));
}

module.exports = { createSun, createLegacySun };
