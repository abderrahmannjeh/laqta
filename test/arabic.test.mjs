// The Arabic list: real texts of the program on the left, Arabic on the right, and little left in English.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import AR from '../app/js/ar.js';
import { FX, CATS } from '../app/js/effects.js';
import { GROUPS } from '../app/js/presets.js';
import { STYLES, TITLES, ELEMENTS, MOVES } from '../app/js/ready.js';

const dir = new URL('../app/js/', import.meta.url),
  code = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.js') && f !== 'ar.js')
    .map((f) => fs.readFileSync(new URL(f, dir), 'utf8')),
  all = code.join('\n');
/* The texts that the panels register with words({ key: 'Text' }). */
const words = {};
for (const s of code)
  for (let i = s.indexOf('\nwords({'); i >= 0; i = s.indexOf('\nwords({', i + 1)) {
    const end = s.indexOf('});', i);
    Object.assign(words, Function(`return (${s.slice(i + 7, end + 1)})`)());
  }
const made = new Set(Object.values(FX).flatMap((F) => (F.p || []).map((d) => d.l)));

test('every line belongs to a text of the program', () => {
  const lost = Object.keys(AR).filter((k) =>
    k[0] === '#' ? !(k.slice(1) in words) : !made.has(k) && !all.includes(k) && !all.includes(k.replaceAll("'", "\\'")),
  );
  assert.deepEqual(lost, []);
});

test('every translation is in Arabic and keeps the signs that mean something', () => {
  for (const [k, v] of Object.entries(AR)) {
    assert.match(v, /[\u0621-\u064a]/, k);
    assert.equal(v.includes('%n'), k.includes('%n'), k);
    if (k.endsWith('…')) assert.ok(v.endsWith('…'), k);
    if (/: $/.test(k)) assert.match(v, /: $/, k);
    const key = /\((Ctrl|[A-Z0-9]\))[^)]*\)?$/.exec(k)?.[0];
    if (key) assert.ok(v.includes(key.replace(/^\(|\)$/g, '')), `${k}: the shortcut`);
  }
});

test('the interface is translated: panels, effects, movements, styles, titles', () => {
  const texts = new Set([
    ...Object.values(words).filter((s) => typeof s === 'string' && /[a-z]{2}/.test(s)),
    ...Object.values(CATS),
    ...Object.values(FX)
      .filter((F) => !F.plugin)
      .map((F) => F.n),
    ...GROUPS.flatMap((G) => [G.n, ...G.items.map((i) => i.n)]),
    ...STYLES.map((s) => s[1]),
    ...MOVES.map((m) => m[1]),
    ...[...TITLES, ...ELEMENTS].flatMap((G) => [G[0], ...G[1].map((x) => x[1])]),
  ]);
  const keyed = new Set(
      Object.keys(AR)
        .filter((k) => k[0] === '#')
        .map((k) => words[k.slice(1)]),
    ),
    left = [...texts].filter((s) => !(s in AR) && !keyed.has(s));
  assert.ok(texts.size > 900, `${texts.size} texts`);
  assert.ok(left.length < texts.size * 0.02, `${left.length} texts are still in English:\n${left.join('\n')}`);
});
