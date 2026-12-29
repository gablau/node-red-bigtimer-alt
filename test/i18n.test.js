'use strict';
// The message catalogs and help files in locales/: every language holds the same
// entries as English, and every key the node asks for exists.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const NODE = 'bigtimer-alt';
const languages = fs.readdirSync(path.join(root, 'locales'));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const catalog = lang => JSON.parse(read(`locales/${lang}/${NODE}.json`));

// { a: { b: 'x' } } -> { 'a.b': 'x' }
function flatten(value, prefix, out = {}) {
  for (const [key, v] of Object.entries(value)) {
    const name = prefix ? prefix + '.' + key : key;
    if (v && typeof v === 'object') flatten(v, name, out); else out[name] = v;
  }
  return out;
}

const placeholders = text => (String(text).match(/__\w+?__/g) || []).sort();
const english = flatten(catalog('en-US'));

test('English is one of the languages', () => {
  assert.ok(languages.includes('en-US'));
  assert.ok(languages.length > 1);
});

for (const lang of languages.filter(l => l !== 'en-US')) {
  test(`${lang}: same entries and placeholders as English`, () => {
    const other = flatten(catalog(lang));
    for (const key of Object.keys(english)) {
      assert.ok(key in other, `missing in ${lang}: ${key}`);
      assert.deepStrictEqual(placeholders(other[key]), placeholders(english[key]), `placeholders of ${key}`);
    }
    // A language may add forms that depend on a context: "week.1_sunday" beside "week.1".
    for (const key of Object.keys(other)) {
      assert.ok(key in english || key.replace(/_[a-z]+$/, '') in english, `unknown in ${lang}: ${key}`);
    }
  });

  test(`${lang}: the help names the same fields and commands as English`, () => {
    const terms = html => (html.match(/<code>[\s\S]*?<\/code>|<dt[\s\S]*?<\/dt>|<pre>[\s\S]*?<\/pre>/g) || [])
      .map(t => t.replace(/\s+/g, ' ')).sort();
    const en = read(`locales/en-US/${NODE}.html`), other = read(`locales/${lang}/${NODE}.html`);
    assert.match(other, new RegExp(`<script type="text/html" data-help-name="${NODE}">`));
    assert.deepStrictEqual(terms(other), terms(en));
  });
}

test('every key used by the editor and by the node is in the catalog', () => {
  const html = read(`${NODE}.html`), js = read(`${NODE}.js`);
  const used = new Set();
  // data-i18n="[placeholder]bigtimer-alt.a.b;bigtimer-alt.c.d"
  for (const [, value] of html.matchAll(/data-i18n="([^"]+)"/g)) {
    for (const key of value.split(';')) used.add(key.replace(/^\[[^\]]+\]/, ''));
  }
  // this._('bigtimer-alt.a.b'), RED._('bigtimer-alt.a.' + x), tr('a.b'), tr('a.' + x):
  // a key followed by "+" is the beginning of several keys.
  const starts = new Set();
  for (const [, key, plus] of (html + js).matchAll(/\b_\('([\w.-]+)'(\s*\+)?/g)) (plus ? starts : used).add(key);
  for (const [, key, plus] of html.matchAll(/\btr\('([\w.]+)'(\s*\+)?/g)) (plus ? starts : used).add(NODE + '.' + key);
  assert.ok(used.size > 40, 'keys found: ' + used.size);

  const known = Object.keys(english);
  for (const key of used) assert.ok(key in english, `not in the catalog: ${key}`);
  for (const start of starts) assert.ok(known.some(k => k.startsWith(start)), `not in the catalog: ${start}...`);
  // and nothing in the catalog is left unused
  for (const key of known) {
    assert.ok(used.has(key) || [...starts].some(start => key.startsWith(start)), `never used: ${key}`);
  }
});

test('the node file holds no help of its own', () => {
  assert.doesNotMatch(read(`${NODE}.html`), /data-help-name/);
});
