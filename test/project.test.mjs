// The project itself, without a window: layers, keyframes, expressions, history, effects and ready-made material.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../app/js/model.js';
import { FX, CATS } from '../app/js/effects.js';
import { GROUPS, SIZES, TEMPLATES, K, applyPreset, demo } from '../app/js/presets.js';
import { STYLES, TITLES, ELEMENTS, MOVES, moveCamera } from '../app/js/ready.js';
import { SHAPES } from '../app/js/shapes.js';
import { KINDS } from '../app/js/trans.js';

const read = (file) => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8'),
  fresh = (o) => {
    M.setProject(M.newProject({ w: 1920, h: 1080, fps: 30, dur: 6, ...o }));
    return M.comp();
  };
/* Every number of a layer is a real number, in its values and in its keyframes. */
function sound(L, name) {
  const walk = (v, at) => {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `${name}: ${at} is ${v}`);
    else if (v && typeof v === 'object') for (const k in v) walk(v[k], `${at}.${k}`);
  };
  walk(JSON.parse(JSON.stringify(L)), L.type);
  walk(L.p, 'p');
}

test('a value moves between its keyframes, and expressions build on it', () => {
  const C = fresh(),
    L = M.addLayer(M.newLayer('solid', C, { w: 100, h: 100, color: [1, 1, 1, 1] }));
  L.p.rotation.k = [K(0, 0, 'linear'), K(2, 90, 'linear')];
  assert.equal(M.getVal(L, 'rotation', 0), 0);
  assert.ok(Math.abs(M.getVal(L, 'rotation', 1) - 45) < 1e-6);
  assert.equal(M.getVal(L, 'rotation', 5), 90);
  L.p.opacity.x = 'time * 10';
  assert.equal(M.getVal(L, 'opacity', 3), 30);
  L.p.opacity.x = 'thisComp.layer(1).transform.rotation / 2';
  assert.equal(M.getVal(L, 'opacity', 2), 45);
});

test('undo and redo go back and forth, and a project survives being written down', () => {
  const C = fresh();
  M.addLayer(M.newLayer('text', C, {}));
  M.commit();
  const one = JSON.stringify(M.S.P);
  M.addLayer(M.newLayer('shape', M.comp(), {}));
  M.commit();
  assert.equal(M.comp().layers.length, 2);
  M.undo();
  assert.equal(JSON.stringify(M.S.P), one);
  M.redo();
  assert.equal(M.comp().layers.length, 2);
  const again = JSON.parse(JSON.stringify(M.S.P));
  M.setProject(again);
  assert.equal(M.comp().layers.length, 2);
});

test('192 effects, each with a name, a category and settings that can be created', () => {
  const C = fresh(),
    L = M.addLayer(M.newLayer('solid', C, { w: 100, h: 100, color: [1, 1, 1, 1] })),
    all = Object.entries(FX).filter(([, F]) => !F.plugin);
  assert.equal(all.length, 192);
  for (const [id, F] of all) {
    assert.ok(F.n && CATS[F.c], `${id}: name or category`);
    const f = M.newFx(id, L, C, {});
    for (const d of F.p || []) assert.ok(d.k in f.p, `${id}: setting ${d.k}`);
    sound({ type: id, p: f.p }, F.n);
  }
});

test('every ready-made movement can be put on a text', () => {
  for (const G of GROUPS)
    for (const it of G.items) {
      const C = fresh(),
        L = M.addLayer(M.newLayer('text', C, {})),
        was = JSON.stringify(L);
      if (it.ok && !it.ok(L)) continue;
      applyPreset(L, G.id, it.id);
      assert.notEqual(JSON.stringify(L), was, `${G.n} / ${it.n} changes nothing`);
      sound(L, it.n);
    }
});

test('styles, titles, elements and camera moves build real layers, in a wide and in a tall frame', () => {
  for (const [w, h] of [
    [1920, 1080],
    [1080, 1920],
  ]) {
    const make = (name, f) => {
      const C = fresh({ w, h }),
        l = f(C);
      assert.ok(l.length, name);
      for (const L of l) sound(L, name);
    };
    for (const [, name, f] of STYLES) make(name, f);
    for (const G of [...TITLES, ...ELEMENTS]) for (const [, name, f] of G[1]) make(name, f);
    for (const [id] of MOVES) {
      const C = fresh({ w, h }),
        L = M.addLayer(M.newLayer('camera', C, {}));
      moveCamera(L, C, id, 0, 4);
      sound(L, id);
    }
  }
});

test('shapes, transitions, frame sizes and starting points', () => {
  const C = fresh();
  for (const s of SHAPES) sound(M.newLayer('shape', C, s.o(C)), s.n);
  for (const kind of Object.keys(KINDS)) sound(M.newLayer('trans', C, { kind }), kind);
  const sizes = Object.fromEntries(SIZES);
  assert.ok(sizes['1080x1920'], 'the size of TikTok, Reels and Shorts');
  assert.ok(sizes['2160x3840'], 'vertical 4K');
  for (const s of Object.keys(sizes)) assert.match(s, /^\d+x\d+$/);
  for (const id of ['blank', 'title', 'lower', 'audio', 'story']) {
    const N = fresh({ w: 1080, h: 1920 });
    TEMPLATES[id][1](N);
    assert.equal(N.layers.length > 0, id !== 'blank', id);
    for (const L of N.layers) sound(L, id);
  }
  assert.ok(Object.values(demo().comps)[0].layers.length > 10);
});

test('the version number is the same everywhere', () => {
  const v = JSON.parse(read('package.json')).version,
    lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version, v);
  assert.equal(lock.packages[''].version, v);
  assert.ok(read('preload.cjs').includes(`version: '${v}'`), 'preload.cjs');
  assert.ok(read('app/js/dialogs.js').includes(`'${v.replace(/\.0$/, '')}'`), 'the About window');
});
