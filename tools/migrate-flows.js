#!/usr/bin/env node
'use strict';
// Switches the type of bigtimer nodes to bigtimer-alt (or back, with --back) in a
// COPY of a flows file. Every other field is left as it is.
//
//   node tools/migrate-flows.js flows.json                    -> flows.bigtimer-alt.json
//   node tools/migrate-flows.js flows.json -o new.json
//   node tools/migrate-flows.js flows.json --only "Garden lights,Pump"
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
  console.error('Usage: node tools/migrate-flows.js <flows.json> [-o <file>] [--only "name or id,..."] [--back]');
  process.exit(2);
}

const from = back ? 'bigtimer-alt' : 'bigtimer';
const to = back ? 'bigtimer' : 'bigtimer-alt';
const target = path.resolve(out || input.replace(/(\.json)?$/i, '.' + to + '.json'));
if (target === path.resolve(input)) {
  console.error('The output file is the input file: choose another name with -o.');
  process.exit(2);
}

const text = fs.readFileSync(input, 'utf8');
const flows = JSON.parse(text);
if (!Array.isArray(flows)) {
  console.error('This does not look like a Node-RED flows file: a list of nodes is expected.');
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
  console.log(`  ${node.name || '(no name)'}  [${node.id}]  tab "${tabs.get(node.z) || node.z || '?'}"`);
  if (!(node.outpayload2 > '')) console.log('      warning: empty OFF message, output 1 never sends the switch-off');
}

if (!changed) {
  console.log(`No "${from}" node to convert${skipped ? ` (${skipped} left out by --only)` : ''}. No file written.`);
  process.exit(0);
}

// Same layout as the input file.
const indent = /^\[\r?\n( +|\t)/.exec(text);
let result = JSON.stringify(flows, null, indent ? indent[1] : undefined);
if (text.includes('\r\n')) result = result.replace(/\n/g, '\r\n');
if (/\n$/.test(text)) result += text.includes('\r\n') ? '\r\n' : '\n';
fs.writeFileSync(target, result);
console.log(`${changed} node${changed === 1 ? '' : 's'} from "${from}" to "${to}"${skipped ? `, ${skipped} left as before` : ''}.`);
console.log('Written:', target);
