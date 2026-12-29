#!/usr/bin/env node
'use strict';
// Cambia il tipo dei nodi bigtimer in bigtimer-alt (o viceversa con --back) in una
// COPIA del file dei flussi. Tutti gli altri campi restano come sono.
//
//   node tools/migrate-flows.js flows.json                    -> flows.bigtimer-alt.json
//   node tools/migrate-flows.js flows.json -o nuovo.json
//   node tools/migrate-flows.js flows.json --only "Luci giardino,Pompa"
//   node tools/migrate-flows.js flows.json --back             -> flows.bigtimer.json

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const out = flag('-o');
const only = flag('--only');
const back = args.includes('--back');
const input = args.find(a => !a.startsWith('-'));

if (!input) {
  console.error('Uso: node tools/migrate-flows.js <flows.json> [-o <file>] [--only "nome o id,..."] [--back]');
  process.exit(2);
}

const from = back ? 'bigtimer-alt' : 'bigtimer';
const to = back ? 'bigtimer' : 'bigtimer-alt';
const target = path.resolve(out || input.replace(/(\.json)?$/i, '.' + to + '.json'));
if (target === path.resolve(input)) {
  console.error('Il file di uscita coincide con quello di ingresso: scegli un altro nome con -o.');
  process.exit(2);
}

const text = fs.readFileSync(input, 'utf8');
const flows = JSON.parse(text);
if (!Array.isArray(flows)) {
  console.error('Non sembra un file di flussi di Node-RED: mi aspetto un elenco di nodi.');
  process.exit(2);
}

const wanted = only ? only.split(',').map(s => s.trim()).filter(Boolean) : null;
const tabs = new Map(flows.filter(n => n.type === 'tab').map(n => [n.id, n.label]));
let changed = 0, skipped = 0;
for (const node of flows) {
  if (node.type !== from) continue;
  if (wanted && !wanted.includes(node.name) && !wanted.includes(node.id)) { skipped++; continue; }
  node.type = to;
  changed++;
  console.log(`  ${node.name || '(senza nome)'}  [${node.id}]  scheda "${tabs.get(node.z) || node.z || '?'}"`);
  if (!(node.outpayload2 > '')) console.log('      attenzione: messaggio OFF vuoto, l\'uscita 1 non manda mai lo spegnimento');
}

if (!changed) {
  console.log(`Nessun nodo "${from}" da convertire${skipped ? ` (${skipped} esclusi da --only)` : ''}. Nessun file scritto.`);
  process.exit(0);
}

// Stessa impaginazione del file di partenza.
const indent = /^\[\r?\n( +|\t)/.exec(text);
let result = JSON.stringify(flows, null, indent ? indent[1] : undefined);
if (text.includes('\r\n')) result = result.replace(/\n/g, '\r\n');
if (/\n$/.test(text)) result += text.includes('\r\n') ? '\r\n' : '\n';
fs.writeFileSync(target, result);
console.log(`${changed} nodi da "${from}" a "${to}"${skipped ? `, ${skipped} lasciati com'erano` : ''}.`);
console.log('Scritto:', target);
