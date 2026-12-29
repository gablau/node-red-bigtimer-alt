// Simulatore con orologio finto: nessun Node-RED, nessuna attesa.
// Fa girare il nodo configurato per un'irrigazione comandata da messaggi e controlla l'uscita 1.
// Uso:  node test/sim.js [percorso di un altro bigtimer.js] [--show]
'use strict';
const path = require('path');
const H = require('./harness');
const RealDate = H.RealDate;

const argv = process.argv.slice(2), show = argv.includes('--show');
const file = path.resolve(argv.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'bigtimer-alt.js'));

// Nessun orario nel nodo: inizio, fine e giorni arrivano con i comandi di override.
const cfg = { name: 'Irrigazione', outtopic: '', outpayload1: '1', outpayload2: '0', lat: '45', lon: '9',
  starttime: '0', endtime: '0', starttime2: 0, endtime2: 0, startoff: 0, endoff: 0, startoff2: 0, endoff2: 0, offs: 0,
  outtext1: 'AVVIO IRRIGAZIONE', outtext2: 'FINE IRRIGAZIONE', timeout: '1',
  suspend: false, random: false, repeat: false, atstart: false, odd: false, even: false };
for (const k of ['sun','mon','tue','wed','thu','fri','sat','jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']) cfg[k] = true;
for (let i = 1; i <= 12; i++) for (const k of ['day','month','xday','xmonth','d','w','xd','xw']) cfg[k + i] = 0;

const G = ['dom','lun','mar','mer','gio','ven','sab'], p2 = n => String(n).padStart(2, '0');
const stamp = t => { const d = new RealDate(t); return `${G[d.getDay()]}${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };

// ev = { minutiDallInizio: [comandi] }. Ritorna i messaggi dell'uscita 1, in ordine.
// Il nodo usa i suoi timer (primo controllo dopo 2 s, poi uno al minuto), mossi dall'orologio finto.
function run(conf, start, minutes, ev) {
  const events = [];
  for (const m of Object.keys(ev).map(Number).sort((a, b) => a - b)) for (const payload of ev[m]) events.push({ at: m * 60000, payload });
  return H.play(file, { ...cfg, ...conf }, start, minutes * 60000, events)
    .filter(e => e.send && e.send[0]).map(e => `${stamp(e.t)}=${e.send[0].payload}`);
}
const changes = a => a.filter((x, i) => !i || x.split('=')[1] !== a[i - 1].split('=')[1]);   // come il nodo rbe

// I tre comandi che un flusso manda per impostare inizio, durata e giorni
const tempo = (h, m, dur, days) => [`on_override ${h}:${m}`, `off_override ${h}:${m + dur}`, `weekdays_override ${days}`];
const LUN = new RealDate(2026, 5, 1, 0, 0, 5), DAY = 1440, ALL = 'mon tue wed thu fri sat sun';
const boot = ['auto', ...tempo(6, 50, 20, ALL)];

let ko = 0;
function check(name, got, exp) {
  const ok = JSON.stringify(got) === JSON.stringify(exp); if (!ok) ko++;
  console.log((ok ? 'OK   ' : 'KO   ') + name); if (!ok || show) console.log('       ottenuto:', got.join('  ') || '(nulla)'); if (!ok) console.log('       atteso:  ', exp.join('  '));
}
module.exports = { run, changes, tempo };
const S = (conf, start, min, ev) => changes(run(conf, start, min, ev));
const list = s => s ? s.split('  ') : [];
const at = (d, h) => new RealDate(2026, 5, d, h, 0, 5);   // 1 giugno 2026 = lunedì

if (require.main === module) {
  console.log('File:', file, '\n\n# Comportamento conservato (uguale al bigtimer originale)');
  check('solo i giorni scelti', S({}, LUN, 7*DAY, { 5: ['auto', ...tempo(6, 50, 20, 'mon wed fri')] }),
    list('lun1 00:05=0  lun1 06:50=1  lun1 07:10=0  mer3 06:50=1  mer3 07:10=0  ven5 06:50=1  ven5 07:10=0'));
  check('spazio finale dopo i giorni', S({}, LUN, 7*DAY, { 5: ['auto', ...tempo(6, 50, 20, 'sat sun ')] }),
    list('lun1 00:05=0  sab6 06:50=1  sab6 07:10=0  dom7 06:50=1  dom7 07:10=0'));
  check('nessun giorno scelto ("weekdays_override "): non parte mai', S({}, LUN, 3*DAY, { 5: ['auto', ...tempo(6, 50, 20, '')] }), list('lun1 00:05=0'));
  check('"weekdays_override" senza spazio: giorni configurati', S({}, LUN, 2*DAY, { 5: ['auto', ...tempo(6, 50, 20, 'fri')], 10: ['weekdays_override'] }),
    list('lun1 00:05=0  lun1 06:50=1  lun1 07:10=0  mar2 06:50=1  mar2 07:10=0'));
  check('minuti oltre 59 (off_override 6:70)', S({}, LUN, DAY, { 5: ['auto', 'on_override 6:50', 'off_override 6:70'] }), list('lun1 00:05=0  lun1 06:50=1  lun1 07:10=0'));
  check('manual blocca il programma, auto lo riprende', S({}, LUN, 2*DAY, { 5: boot, 300: ['manual'], 1500: ['auto'] }), list('lun1 00:05=0  mar2 06:50=1  mar2 07:10=0'));
  check('manual durante la fascia: resta acceso (scelta confermata)', S({}, LUN, DAY, { 5: boot, 420: ['manual'] }), list('lun1 00:05=0  lun1 06:50=1'));
  check('stop spegne subito', S({}, LUN, DAY, { 5: boot, 420: ['stop'] }), list('lun1 00:05=0  lun1 06:50=1  lun1 07:00=0'));
  check('quiet spegne a fine fascia', S({}, LUN, DAY, { 5: boot, 420: ['quiet'] }), list('lun1 00:05=0  lun1 06:50=1  lun1 07:10=0'));
  check('avvio dentro la fascia: accende', S({}, at(1, 7), 15, { 0: boot }), list('lun1 07:00=0  lun1 07:00=1  lun1 07:10=0'));
  check('fine ora legale', S({}, new RealDate(2026, 9, 24, 0, 0, 5), 2*DAY, { 5: boot }), list('sab24 00:05=0  sab24 06:50=1  sab24 07:10=0  dom25 06:50=1  dom25 07:10=0'));
  check('a cavallo di mezzanotte, tutti i giorni', S({}, at(1, 23), DAY - 60, { 5: ['auto', ...tempo(23, 50, 20, ALL)] }).slice(-2), list('lun1 23:50=1  mar2 00:10=0'));
  check('messaggio OFF vuoto: nessun OFF', S({ outpayload2: '' }, LUN, DAY, { 5: boot }), list('lun1 06:50=1'));

  console.log('\n# Difetti corretti (il bigtimer originale qui si comporta diversamente)');
  check('avvio dopo l\'inizio: nessun ON fantasma', run({}, at(1, 10), 5, { 0: boot }), list('lun1 10:00=0  lun1 10:00=0'));
  check('cambio orario 6:50 -> 7:30 alle 8:00: nessun ON fantasma', run({}, at(1, 8), 5, { 0: boot, 2: tempo(7, 30, 20, ALL) }), list('lun1 08:00=0  lun1 08:00=0  lun1 08:02=0'));
  check('cambio orario dentro la nuova fascia: un solo ON', run({}, at(1, 8), 5, { 0: boot, 2: tempo(7, 50, 20, ALL) }).slice(-1), list('lun1 08:02=1'));
  check('sync delle 01:00: solo OFF, uno per "auto" e uno per i tre override', run({}, at(2, 0), 90, { 0: boot, 60: boot }).slice(-2), list('mar2 01:00=0  mar2 01:00=0'));
  check('a cavallo di mezzanotte, giorno dopo escluso: OFF a fine fascia', S({}, at(1, 23), 2*DAY, { 5: ['auto', ...tempo(23, 50, 20, 'mon')] }).slice(-2), list('lun1 23:50=1  mar2 00:10=0'));
  check('la coda dopo mezzanotte non parte se il giorno prima era escluso', S({}, at(1, 12), 3*DAY, { 5: ['auto', ...tempo(23, 50, 20, 'tue')] }),
    list('lun1 12:05=0  mar2 23:50=1  mer3 00:10=0'));
  check('giorno tolto durante la fascia: OFF subito', S({}, LUN, DAY, { 5: boot, 420: ['weekdays_override tue'] }), list('lun1 00:05=0  lun1 06:50=1  lun1 07:00=0'));

  console.log('\n# Comando unico "schedule"');
  const sched = (on, off, days) => ({ command: 'schedule', on, off, days });
  check('imposta orari e giorni insieme', S({}, LUN, 7*DAY, { 5: ['auto', sched('6:50', '7:10', ['mon', 'wed'])] }),
    list('lun1 00:05=0  lun1 06:50=1  lun1 07:10=0  mer3 06:50=1  mer3 07:10=0'));
  check('dopo l\'inizio: un solo messaggio, OFF', run({}, at(1, 10), 5, { 0: ['auto', sched('6:50', '6:70', 'mon tue')] }), list('lun1 10:00=0  lun1 10:00=0'));
  check('null toglie gli override, chiave assente non cambia nulla', S({}, LUN, 2*DAY, { 5: ['auto', sched('6:50', '7:10', ['fri'])], 10: [{ command: 'schedule', days: null }], 800: [{ command: 'schedule', on: null, off: null }] }),
    list('lun1 00:05=0  lun1 06:50=1  lun1 07:10=0'));
  check('valore non valido: comando rifiutato per intero', S({}, LUN, DAY, { 5: boot, 10: [sched('25:xx', '9:00', ['mon'])] }), list('lun1 00:05=0  lun1 06:50=1  lun1 07:10=0'));

  console.log(ko ? `\n${ko} differenze` : '\nTutto come atteso'); process.exitCode = ko ? 1 : 0;
}
