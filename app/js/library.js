// The side library: effects with live thumbnails, ready-made movement, and the project's media.
import {
  S,
  bus,
  comp,
  selLayers,
  hasAudio,
  newFx,
  newLayer,
  newComp,
  addLayer,
  commit,
  asset,
  usesComp,
  visual,
  setVal,
  removeLayers,
} from './model.js';
import { h, bytes, timecode, $, $$, copy, clamp } from './util.js';
import { btn, icon, menu, toast } from './widgets.js';
import { FX, CATS } from './effects.js';
import { GROUPS, applyPreset } from './presets.js';
import { media } from './media.js';
import { importFiles, store, keepPlugins } from './files.js';
import { takeDocs, clips, missing, findMissing } from './imports.js';
import { test, uninstall, plugins } from './isf.js';
import { restartAudio, player } from './play.js';
import { view } from './viewer.js';
import { mineGroup } from './mine.js';
import { isSubs, addSubs } from './subs.js';
import { cinemaChips, cinemaList, openCinema } from './cinema.js';
import { T, finds, words } from './text.js';

words({
  search: 'Search…',
  tabFx: 'Effects',
  tabMo: 'Motion',
  tabCi: 'Cinema',
  tabMe: 'Media',
  all: 'All',
  noFind: 'Nothing found',
  importB: 'Import files',
  importH:
    'Video, images, sound, subtitles, 3D models, fonts, LUTs, plugins, and After Effects, Photoshop or Lottie projects. Files stay on your device.',
  comps: 'Scenes',
  assetsH: 'Files',
  newC: 'New scene',
  addTo: 'Add to scene',
  openC: 'Open',
  replace: 'Replace file…',
  remove: 'Remove from project',
  missing: 'Missing file: replace it',
  plugB: 'Add plugins',
  plugH: 'ISF effects (.fs, with their .vs if they have one). Hundreds are free at isf.video.',
  plugX: 'Remove plugin',
  plugUse: 'This project still uses it',
  plugOk: 'Plugins added: ',
  plugBad: 'This plugin does not run here: ',
  selFirst: 'Select a layer first',
  needSound: 'Select a layer with sound first',
  onAdj: 'No layer selected, so the effect went on an adjustment layer',
  textOnly: 'This one is for text layers',
  notFit: 'This one does not fit the layer type',
  badFiles: 'Could not open: ',
  loops: 'A scene cannot contain itself',
});
let el,
  R,
  acts,
  tab = 'fx',
  cat = 'all',
  q = '',
  body;
export function mountLibrary(root, renderer, ui) {
  el = root;
  R = renderer;
  acts = ui;
  render();
  for (const k of ['commit', 'project', 'saved2']) bus.on(k, () => tab === 'media' && list());
  bus.on('busy', (n) => el.classList.toggle('busy', n > 0));
  bus.on('mine', () => tab === 'motion' && list());
}
export function openTab(t, part) {
  tab = t;
  if (part) openCinema(part);
  render();
}
export function render() {
  const tabs = h(
    'div.seg.tabs',
    { role: 'tablist' },
    [
      ['fx', 'tabFx'],
      ['motion', 'tabMo'],
      ['cine', 'tabCi'],
      ['media', 'tabMe'],
    ].map(([k, l]) =>
      h(
        'button',
        {
          type: 'button',
          role: 'tab',
          id: 'tab-' + k,
          'aria-selected': String(tab === k),
          'aria-pressed': String(tab === k),
          onclick: () => openTab(k),
        },
        T(l),
      ),
    ),
  );
  body = h('div.lbody');
  const top = [tabs];
  if (tab !== 'media') {
    const i = h('input.q', {
      type: 'search',
      placeholder: T('search'),
      value: q,
      id: 'lib-q',
      'aria-label': T('search'),
    });
    i.addEventListener('input', () => {
      q = i.value;
      list();
    });
    i.addEventListener('keydown', (e) => e.stopPropagation());
    top.push(i);
  }
  if (tab === 'cine') top.push(cinemaChips());
  if (tab === 'fx')
    top.push(
      h(
        'div.chips',
        null,
        [['all', T('all')], ...Object.entries(CATS).map(([k, v]) => [k, v])].map(([k, l]) =>
          h(
            'button.chip',
            {
              type: 'button',
              'aria-pressed': String(cat === k),
              onclick: (e) => {
                cat = k;
                $$('.chip', el).forEach((c) => c.setAttribute('aria-pressed', c === e.currentTarget));
                list();
              },
            },
            l,
          ),
        ),
      ),
    );
  el.replaceChildren(h('div.ltop', null, top), body);
  list();
}
const match = (n) => finds(n, q);
function list() {
  if (tab === 'media') return mediaList();
  if (tab === 'motion') return motionList();
  if (tab === 'cine') return cinemaList(body, R, q);
  const its = Object.values(FX).filter((F) => (cat === 'all' || F.c === cat) && match(F.n));
  body.replaceChildren(
    cat === 'plug'
      ? h(
          'button.drop',
          { type: 'button', id: 'b-plug', onclick: () => acts.pickFiles() },
          icon('import', 22),
          h('b', null, T('plugB')),
          h('small', null, T('plugH')),
        )
      : '',
    its.length
      ? h(
          'div.cards',
          null,
          its.map((F) => {
            const cv = h('canvas', { width: 160, height: 90 });
            need(F.id, cv);
            return h(
              'button.card',
              {
                type: 'button',
                'data-fx': F.id,
                title: F.n,
                onclick: () => applyFx(F.id),
                oncontextmenu: F.plugin
                  ? (ev) => {
                      ev.preventDefault();
                      menu({ x: ev.clientX, y: ev.clientY }, [
                        {
                          l: T('plugX'),
                          i: 'trash',
                          f: () => {
                            if (
                              Object.values(S.P.comps).some((C) =>
                                C.layers.some((L) => L.fx.some((f) => f.type === F.id)),
                              )
                            )
                              return toast(T('plugUse'));
                            uninstall(F.id);
                            keepPlugins();
                            list();
                          },
                        },
                      ]);
                    }
                  : null,
              },
              cv,
              h('span', null, F.n),
            );
          }),
        )
      : cat === 'plug'
        ? ''
        : h('p.hint', null, T('noFind')),
  );
}

/* ---------- applying ---------- */
export function applyFx(id) {
  const C = comp(),
    F = FX[id];
  if (F.audio || F.none) {
    const to = selLayers().filter((l) => F.none || hasAudio(l));
    if (!to.length) return toast(T(F.audio ? 'needSound' : 'selFirst'));
    let q;
    for (const L of to) {
      q = newFx(id, L, C);
      L.fx.push(q);
    }
    S.fx = q.id;
    commit();
    restartAudio();
    bus.emit('applied');
    return;
  }
  let ls = selLayers().filter(visual);
  if (!ls.length) {
    const gen = [
        'ramp',
        'four',
        'fractal',
        'spectrum',
        'particles',
        'flare',
        'grid',
        'bolt',
        'beam',
        'cell',
        'circle',
        'rwaves',
        'wform',
        'stars',
        'colorama',
      ].includes(id),
      dark = ['flare', 'bolt', 'beam', 'rwaves', 'wform', 'stars'].includes(id),
      L = newLayer(
        gen ? 'solid' : 'adjust',
        C,
        gen
          ? {
              w: C.w,
              h: C.h,
              color: dark ? [0, 0, 0, 1] : [1, 1, 1, 1],
              name: F.n,
              blend: dark || id === 'particles' ? 'screen' : 'normal',
            }
          : { name: F.n },
      );
    addLayer(L, C, 0);
    ls = [L];
    if (!gen) toast(T('onAdj'));
  }
  if (F.plugin) (S.P.plug ||= {})[id] = plugins.get(id);
  let last;
  for (const L of ls) {
    last = newFx(id, L, C);
    L.fx.push(last);
  }
  S.fx = last.id;
  commit();
  bus.emit('applied');
}
export function applyMotion(g, id) {
  const ls = selLayers(),
    it = GROUPS.find((x) => x.id === g).items.find((x) => x.id === id);
  if (!ls.length) return toast(T('selFirst'));
  let n = 0;
  for (const L of ls) {
    if (L.type === 'audio' || (it.ok && !it.ok(L))) continue;
    if (g !== 'loop' && g !== 'text' && L.type === 'camera') continue;
    applyPreset(L, g, id);
    S.open.set(L.id, 'u');
    n++;
  }
  if (!n) return toast(T(g === 'text' ? 'textOnly' : 'notFit'));
  commit();
  bus.emit('applied');
}
function motionList() {
  const g = GROUPS.map((G) => ({ ...G, items: G.items.filter((i) => match(i.n)) })).filter((G) => G.items.length);
  body.replaceChildren(
    mineGroup(match),
    ...(g.length
      ? g.map((G) =>
          h(
            'div.mgroup',
            null,
            h('h3', null, G.n),
            h(
              'div.mlist',
              null,
              G.items.map((i) =>
                h(
                  'button.mo',
                  { type: 'button', 'data-m': G.id + ':' + i.id, onclick: () => applyMotion(G.id, i.id) },
                  h('i.mv', { 'data-g': G.id, 'data-i': i.id }, h('b')),
                  h('span', null, i.n),
                ),
              ),
            ),
          ),
        )
      : [h('p.hint', null, T('noFind'))]),
  );
}

/* ---------- thumbnails: the real effect on a small painted scene ---------- */
const TUNE = {
  grade: { temp: 45, con: 35, sat: 35 },
  bc: { bri: 12, con: 45 },
  expo: { stops: 0.9 },
  levels: { ib: 60, iw: 190 },
  hs: { hue: 140 },
  curves: {
    curve: {
      m: [
        [0, 0.1],
        [0.3, 0.12],
        [0.7, 0.92],
        [1, 1],
      ],
      r: [
        [0, 0],
        [1, 1],
      ],
      g: [
        [0, 0],
        [1, 1],
      ],
      b: [
        [0, 0.15],
        [1, 0.9],
      ],
    },
  },
  wheels: { sc: [0.2, 0.4, 0.95, 1], hc: [0.95, 0.6, 0.2, 1], amount: 100 },
  corner: { p0: [16, 8], p1: [150, 0], p2: [4, 84], p3: [140, 78] },
  bulge: { r: 48 },
  twirl: { r: 62 },
  wave: { hgt: 6, wid: 40 },
  turb: { amt: 26, size: 34 },
  ripple: { amp: 4, wid: 18, r: 100 },
  tile: { tw: 50, th: 50 },
  shake: { amt: 6, ang: 4 },
  fractal: { size: 46 },
  grid: { size: 15, wid: 1 },
  flare: { size: 80 },
  particles: { rate: 40, pre: 3, life: 2, vel: 40, s0: 9, s1: 2, keep: true, spread: 110 },
  rays: { thr: 55, bri: 200 },
  glow: { r: 16, thr: 55, amt: 140 },
  blur: { r: 7 },
  dblur: { len: 22 },
  bokeh: { r: 5 },
  sharpen: { amt: 300, r: 1 },
  shadow: { dist: 5, r: 5, op: 80 },
  stroke: { wid: 3 },
  long: { len: 60 },
  mosaic: { size: 7 },
  halftone: { size: 4 },
  grain: { amount: 45, size: 1 },
  vignette: { amount: 80, size: 40 },
  rgbs: { amt: 3 },
  glitch: { amount: 90, size: 14, split: 5 },
  crt: { size: 3, amount: 70 },
  rough: { amt: 5, size: 6 },
  toon: { r: 2 },
  disp: {},
  blinds: { wid: 18 },
  dissolve: { size: 24, glow: 80 },
  wipe: { fea: 10 },
  iris: { done: 45 },
  chroma: { col: [0.3, 0.62, 0.92, 1], tol: 60 },
  luma: { thr: 45 },
  leave: { col: [0.85, 0.2, 0.16, 1] },
  lens: { amount: 60 },
  kaleido: { zoom: 90 },
  spectrum: {},
  ripple2: {},
  bilat: { r: 6, thr: 30 },
  chblur: { rr: 14, bb: 2 },
  compblur: { r: 12, map: '~m' },
  mixer: { rr: 0, rg: 100, gg: 0, gb: 100, bb: 0, br: 100 },
  balance: { sb: 80, hr: 60, hb: -60 },
  vib: { vb: 100 },
  gpg: { rm: 1.6, bm: 0.6 },
  photof: { dens: 75 },
  shhi: { sh: 100, r: 8 },
  selcol: { which: 4, cc: -100, mm: 100, yy: 60 },
  toCol: { c0: [0.85, 0.2, 0.16, 1], c1: [0.2, 0.75, 0.35, 1], hu0: 15 },
  colorama: { cyc: 1.4 },
  ckey: { col: [0.3, 0.62, 0.92, 1], tol: 22, soft: 6 },
  dmatte: { map: '~m' },
  spill: { col: [0.2, 0.4, 0.95, 1] },
  shiftch: { tr: 2, tg: 3, tb: 1 },
  setmatte: { map: '~m' },
  blendl: { map: '~m', mode: 3, amount: 100 },
  minimax: { r: 3 },
  choke: { amt: 3 },
  unmult: {},
  solidc: { col: [0.95, 0.8, 0.3, 1] },
  warp: { kind: 6, bendA: 45 },
  bezwarp: { a1: [50, 26], a2: [110, -18], d1: [50, 108], d2: [110, 66] },
  offset: { ox: 60 },
  magnify: { center: [60, 48], size: 26, edge: 3, mag: 220 },
  xform: { rota: 14, sx: 76, sy: 76, skew: 14 },
  pagec: { r: 9, done: 40, angle: -30 },
  split: { amt: 34 },
  griddle: { size: 18, rota: 25 },
  ball: { size: 36, only: false },
  bolt: { p0: [20, 8], p1: [135, 84], wid: 2, gl: 10, tur: 70 },
  beam: { p0: [16, 70], p1: [146, 22], len: 70, tm: 80, w0: 2, w1: 8 },
  cell: { size: 22 },
  circle: { r: 26, edge: 5 },
  rwaves: { exps: 34, w0: 3, w1: 1, freq: 2.4, life: 2.6 },
  sweep: { wid: 22, bri: 130, center: [80, 45] },
  wform: {},
  strokep: {},
  sphere: { r: 40, roty: 30, rotx: 14 },
  cylin: { rotx: 22, r: 60 },
  radsh: { src: [60, 10], dist: 30, r: 5 },
  spotl: { p0: [40, -10], p1: [90, 60], cone: 40 },
  bevelE: { wid: 10 },
  shatter: { num: 12, t0: 0.9, force: 90, grav: 120, wavev: 400 },
  rain: { size: 1, len: 14, dens: 90, op: 90 },
  snow: { size: 4, dens: 90 },
  stars: { size: 3 },
  balls: { size: 8 },
  oil: { r: 4 },
  emboss: { rel: 1.2, con: 300 },
  scatter: { amt: 7 },
  strobe: { mode: 2, dut: 100 },
  texz: { map: '~m', con: 300 },
  glass: { r: 4, hgt: 90, disp: 12 },
  hex: { size: 8, gapx: 1 },
  noise: { amount: 50 },
  median: { r: 5 },
  ishadow: { dist: 4, r: 7, op: 90 },
  oglow: { r: 14, op: 100 },
  iglow: { r: 12, op: 100 },
  bevel: { r: 6, dep: 160 },
  satin: { dist: 8, r: 8, op: 70 },
  colov: { mode: 4 },
  blockd: { bw0: 9, bh0: 9 },
  cardw: { nx: 8, ny: 5, done: 50 },
  jaws: { hgt: 14, wid: 18, done: 35 },
  gridw: { size: 18, done: 40 },
  linesw: { size: 11, done: 45 },
  lightw: { done: 40 },
  rscale: { done: 30 },
  twist: { done: 40 },
  blockl: { size: 30, done: 60 },
  gradw: { map: '~m' },
  roto: {},
  stab: {},
  puppet: {},
  paint: {},
};
const done = new Map(),
  seen = new Set();
let running = false,
  scene = null;
const eye = new IntersectionObserver(
  (l) => {
    for (const e of l) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
    if (seen.size && !running) {
      running = true;
      setTimeout(work, 60);
    }
  },
  { rootMargin: '120px' },
);
function need(id, cv) {
  cv.dataset.t = id;
  const d = done.get(id);
  if (d) cv.getContext('2d').putImageData(d, 0, 0);
  else eye.observe(cv);
}
function work() {
  if (!S.P || R.G.gl.isContextLost() || view.hold || player.playing) return setTimeout(work, 300);
  const t0 = performance.now();
  let later = false;
  for (const cv of [...seen]) {
    if (!cv.isConnected) {
      seen.delete(cv);
      eye.unobserve(cv);
      continue;
    }
    if (performance.now() - t0 > 14) {
      later = true;
      break;
    }
    const id = cv.dataset.t;
    let d = done.get(id);
    if (!d)
      try {
        d = thumb(id, true);
        if (!d) {
          later = true;
          continue;
        }
        done.set(id, d);
      } catch (e) {
        console.warn(id, e);
        d = null;
      }
    seen.delete(cv);
    eye.unobserve(cv);
    if (d) cv.getContext('2d').putImageData(d, 0, 0);
  }
  if (later) setTimeout(work, 24);
  else running = false;
}
export const thumbOf = (id, r) => {
  if (r) R = r;
  return thumb(id);
};
/* With `soft`, nothing comes back while the graphics driver is still preparing the effect. */
function thumb(id, soft) {
  scene ||= paintScene();
  const C = {
      id: '~',
      w: 160,
      h: 90,
      fps: 30,
      dur: 5,
      bg: [0.17, 0.17, 0.18, 1],
      layers: [],
      markers: [],
      mb: { angle: 180, n: 8 },
    },
    sticker = [
      'stroke',
      'shadow',
      'long',
      'rough',
      'glow',
      'rays',
      'ishadow',
      'oglow',
      'iglow',
      'bevel',
      'satin',
      'gradov',
      'radsh',
      'minimax',
      'choke',
      'sweep',
      'invA',
      'solidc',
    ].includes(id),
    src = sticker ? '~sticker' : '~scene';
  if (!media.store.has('~scene')) {
    media.store.set('~scene', { bmp: scene.a });
    media.store.set('~sticker', { bmp: scene.b });
    media.store.set('~grad', { bmp: scene.c });
  }
  const keepA = S.P.assets;
  S.P.assets = {
    ...keepA,
    '~scene': { id: '~scene', w: 160, h: 90 },
    '~sticker': { id: '~sticker', w: 160, h: 90 },
    '~grad': { id: '~grad', w: 160, h: 90 },
  };
  try {
    const L = newLayer('image', C, { src }),
      f = newFx(id, L, C, copy(FX[id].tune || TUNE[id] || {}));
    if (id !== 'posterT' && id !== 'echo') L.fx = [f];
    else if (id === 'echo') {
      L.fx = [f];
      L.p.position.k = [
        { id: 'a', t: 0, v: [60, 45, 0], o: [0.3, 0.3], i: [0.6, 0.6] },
        { id: 'b', t: 2, v: [160, 45, 0], o: [0.3, 0.3], i: [0.6, 0.6] },
      ];
      L.p.scale.v = [50, 50, 100];
      f.p.delay.v = 0.12;
      f.p.num.v = 5;
    }
    C.layers = [L];
    const M = newLayer('image', C, { src: '~grad' });
    M.id = '~m';
    M.on = false;
    C.layers.push(M);
    if (id === 'spectrum') return bars();
    if (FX[id].audio || FX[id].none || FX[id].c === 'tool') return glyph(id);
    const G = R.G,
      gl = G.gl,
      deep = G.deep;
    G.deep = false;
    G.late = 0;
    G.soft = !!soft;
    let r;
    try {
      r = R.comp(C, 1.3, 160, 90, { bg: true, path: '~' });
    } finally {
      G.deep = deep;
      G.soft = false;
    }
    if (G.late) {
      G.put(r);
      return null;
    }
    const px = new Uint8ClampedArray(160 * 90 * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb);
    gl.readPixels(0, 0, 160, 90, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer));
    G.put(r);
    return new ImageData(px, 160, 90);
  } finally {
    S.P.assets = keepA;
  }
}
/* Tools, sound effects and expression controls have no picture of their own, so they get a sign. */
function glyph(id) {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 90;
  const x = c.getContext('2d'),
    F = FX[id];
  x.fillStyle = F.audio ? '#22303a' : F.none ? '#33303a' : '#2f3329';
  x.fillRect(0, 0, 160, 90);
  x.strokeStyle = x.fillStyle = F.audio ? '#6fc3e8' : F.none ? '#c3a4ea' : '#ffd166';
  x.lineWidth = 3;
  x.lineCap = x.lineJoin = 'round';
  if (F.audio) {
    let s = 7;
    for (const q of id) s = (s * 31 + q.charCodeAt(0)) >>> 0;
    x.beginPath();
    for (let i = 0; i <= 120; i++) {
      const u = i / 120,
        y = Math.sin(u * 6.28 * (2 + (s % 5))) * Math.cos(u * 6.28 * (1 + (s % 3)) + s) * 24 * Math.sin(u * 3.14);
      i ? x.lineTo(20 + i, 45 + y) : x.moveTo(20, 45);
    }
    x.stroke();
  } else {
    const p = new Path2D(
      {
        puppet: 'M10 3a4 4 0 100 8 4 4 0 000-8zM10 11v6',
        paint:
          'M16.5 3.5L9 11M7.2 11.2a2.6 2.6 0 012.4 2.8c-.2 2-2.6 2.8-6 2.6 1.2-.7 1-1.6 1.2-3a2.5 2.5 0 012.4-2.4z',
        roto: 'M10 4.2a2.3 2.3 0 100 4.6 2.3 2.3 0 000-4.6zM5 16.5c0-3.5 2-5.5 5-5.5s5 2 5 5.5M2.8 6V2.8H6M14 2.8h3.2V6',
        stab: 'M3 4h14v9.5H3zM7.5 17h5M10 13.5V17M6 9c1.5-3 2.5 3 4 0s2.5 3 4 0',
        camtrack: 'M2.8 6h9.4v8H2.8zM12.2 9.2l5-2.7v7l-5-2.7',
        planar: 'M4 6l11-2 2 11-12 1z',
        xSlider: 'M3 10h14M8 7.5v5',
        xAngle: 'M10 3a7 7 0 100 14 7 7 0 000-14zM10 10l4-5',
        xCheck: 'M4 4h12v12H4zM6.5 10l2.5 3 5-6',
        xColor: 'M10 3c3 4 5 6 5 9a5 5 0 01-10 0c0-3 2-5 5-9z',
        xPoint: 'M10 3v14M3 10h14',
        xPoint3: 'M10 3v8l-6 5M10 11l7 3',
        xLayer: 'M10 3l7 4-7 4-7-4zM3 11l7 4 7-4',
        xMenu: 'M3 6h14v8H3zM12 9l1.5 2L15 9',
      }[id] || 'M4 10h12',
    );
    x.setTransform(2.6, 0, 0, 2.6, 54, 19);
    x.lineWidth = 1.2;
    x.stroke(p);
  }
  return x.getImageData(0, 0, 160, 90);
}
function bars() {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 90;
  const x = c.getContext('2d');
  x.fillStyle = '#2b2b2e';
  x.fillRect(0, 0, 160, 90);
  for (let i = 0; i < 22; i++) {
    const v = 10 + 56 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.43));
    x.fillStyle = `rgb(${96 + i * 7},${158 - i * 3},${255 - i * 8})`;
    x.fillRect(12 + i * 6.3, 80 - v, 4.4, v);
  }
  return x.getImageData(0, 0, 160, 90);
}
function paintScene() {
  const mk = () => {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 90;
      return c;
    },
    a = mk(),
    x = a.getContext('2d');
  let g = x.createLinearGradient(0, 0, 0, 62);
  g.addColorStop(0, '#4d9ee8');
  g.addColorStop(1, '#fbe3c2');
  x.fillStyle = g;
  x.fillRect(0, 0, 160, 90);
  x.fillStyle = '#ffd166';
  x.beginPath();
  x.arc(112, 34, 14, 0, 7);
  x.fill();
  x.fillStyle = '#1f6f9c';
  x.fillRect(0, 56, 160, 34);
  x.fillStyle = 'rgba(255,225,160,.75)';
  for (const [p, y, w] of [
    [100, 60, 24],
    [104, 66, 17],
    [108, 72, 9],
  ])
    x.fillRect(p, y, w, 2.4);
  x.fillStyle = '#f4efe4';
  x.fillRect(16, 34, 44, 56);
  x.beginPath();
  x.arc(38, 34, 15, Math.PI, 0);
  x.fill();
  x.fillStyle = '#d8d0bf';
  x.fillRect(46, 34, 14, 56);
  x.fillStyle = '#1d4fb4';
  x.fillRect(28, 58, 15, 32);
  x.beginPath();
  x.arc(35.5, 58, 7.5, Math.PI, 0);
  x.fill();
  x.fillStyle = '#d9342b';
  x.fillRect(66, 70, 26, 20);
  x.fillStyle = '#f2784b';
  x.fillRect(66, 66, 26, 6);
  const b = mk(),
    y = b.getContext('2d');
  y.fillStyle = '#ffd166';
  y.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? 19 : 30,
      t = (i / 16) * Math.PI * 2 - Math.PI / 2;
    y.lineTo(80 + Math.cos(t) * r, 45 + Math.sin(t) * r);
  }
  y.fill();
  y.fillStyle = '#d9342b';
  y.beginPath();
  y.arc(80, 45, 10, 0, 7);
  y.fill();
  const d = mk(),
    z = d.getContext('2d');
  g = z.createRadialGradient(80, 45, 4, 80, 45, 85);
  g.addColorStop(0, '#fff');
  g.addColorStop(1, '#000');
  z.fillStyle = g;
  z.fillRect(0, 0, 160, 90);
  return { a, b, c: d };
}

/* ---------- media ---------- */
export async function bring(files, place = true) {
  files = [...files];
  const sub = files.filter(isSubs);
  if (sub.length) {
    files = files.filter((f) => !isSubs(f));
    if (place) for (const f of sub) await addSubs(f);
  }
  if (place) files = await clips(await takeDocs(files));
  if (!files.length) return [];
  const { out, bad, plugs } = await importFiles(files);
  if (bad.length) toast(T('badFiles') + bad.slice(0, 5).join(', ') + (bad.length > 5 ? '…' : ''), 'bad');
  if (plugs.length) {
    const no = plugs.filter((id) => test(R.G, id));
    if (no.length) {
      toast(
        T('plugBad') +
          no
            .slice(0, 5)
            .map((id) => FX[id].n)
            .join(', '),
        'bad',
      );
      no.forEach(uninstall);
    }
    keepPlugins();
    if (plugs.length > no.length) {
      cat = 'plug';
      tab = 'fx';
      q = '';
      render();
      if (!no.length) toast(T('plugOk') + plugs.length);
    }
  }
  if (place) for (const A of out) addAsset(A);
  if (out.length) {
    commit();
    bus.emit('media');
  }
  tab === 'media' && list();
  return out;
}
export function addAsset(A) {
  const C = comp(),
    t = clamp(S.time, 0, C.dur);
  if (A.kind === 'lut') {
    const ls = selLayers().filter(visual);
    let L = ls[0];
    if (!L) {
      L = newLayer('adjust', C, { name: A.name });
      addLayer(L, C, 0);
    }
    L.fx.push(newFx('lut', L, C, { file: A.id }));
    return L;
  }
  if (A.kind === 'font') {
    for (const l of selLayers())
      if (l.tx) {
        l.tx.font = A.family;
        l.tx.weight = 400;
      }
    return null;
  }
  if (!C.layers.length && ['video', 'audio', 'seq'].includes(A.kind) && A.dur) {
    C.dur = Math.max(1, Math.round(A.dur * C.fps) / C.fps);
    C.wa = null;
  }
  const st = A.kind === 'image' ? 0 : t >= C.dur - 0.1 ? 0 : t,
    L = newLayer(A.kind === 'seq' ? 'video' : A.kind, C, {
      src: A.id,
      name: '',
      st,
      ip: st,
      op: A.kind === 'image' || A.kind === 'model' ? C.dur : Math.min(C.dur, st + A.dur),
    });
  if (A.kind === 'model') {
    L.st = L.ip = t < C.dur - 0.1 ? t : 0;
    return addLayer(L, C);
  }
  if (A.kind === 'image') {
    L.ip = t < C.dur - 0.1 ? t : 0;
    L.st = L.ip;
  }
  if (A.w && (A.w > C.w || A.h > C.h || A.kind === 'video' || A.kind === 'seq')) {
    const k = Math.min(C.w / A.w, C.h / A.h) * 100;
    L.p.scale.v = [k, k, 100];
  }
  return addLayer(L, C, A.kind === 'audio' ? C.layers.length : undefined);
}
export function addComp(id) {
  if (usesComp(id, S.P.cur)) return toast(T('loops'));
  const K = S.P.comps[id],
    C = comp();
  addLayer(newLayer('comp', C, { src: id, st: S.time, ip: S.time, op: Math.min(C.dur, S.time + K.dur) }));
  commit();
}
function mediaList() {
  const As = Object.values(S.P.assets).filter((A) => A.kind !== 'matte'),
    Cs = Object.values(S.P.comps),
    info = (A) =>
      [
        A.w && `${A.w}×${A.h}`,
        A.dur && timecode(A.dur, 30).slice(0, -3),
        A.fps && `${Math.round(A.fps * 100) / 100} fps`,
        bytes(A.size || 0),
      ]
        .filter(Boolean)
        .join(' · ');
  body.replaceChildren(
    h(
      'button.drop',
      { type: 'button', id: 'b-import', onclick: () => acts.pickFiles() },
      icon('import', 22),
      h('b', null, T('importB')),
      h('small', null, T('importH')),
    ),
    h(
      'button.sec.wide.af',
      { type: 'button', id: 'b-auto', onclick: () => acts.autoFilm() },
      icon('film', 16),
      T('afM').replace('…', ''),
    ),
    missing().length > 1
      ? h(
          'button.sec.wide',
          { type: 'button', id: 'b-find', onclick: findMissing },
          icon('folder', 16),
          `${T('findM')} (${missing().length})`,
        )
      : '',
    As.length ? h('h3', null, T('assetsH')) : '',
    h(
      'div.mitems',
      null,
      As.map((A) => {
        const g = media.get(A.id),
          bad = g.bad || !g.blob;
        return h(
          'div.mi' + (bad ? '.bad' : ''),
          {
            oncontextmenu: (e) => {
              e.preventDefault();
              more(e, A);
            },
          },
          h(
            'button.mt',
            {
              type: 'button',
              title: T('addTo'),
              onclick: () => {
                if (bad) return acts.replaceAsset(A);
                addAsset(A);
                commit();
              },
            },
            g.thumb ? h('img', { src: g.thumb, alt: '' }) : icon(A.kind === 'seq' ? 'video' : A.kind, 20),
          ),
          h(
            'div.mn',
            null,
            h('b', { dir: 'auto' }, A.name),
            h('small', { dir: bad ? 'auto' : 'ltr' }, bad ? T('missing') : info(A)),
          ),
          btn('more', T('tabMe'), (e) => more(e, A), { size: 16 }),
        );
      }),
    ),
    h(
      'div.hrow',
      null,
      h('h3', null, T('comps')),
      btn('plus', T('newC'), () => acts.newScene(), { size: 16 }),
    ),
    h(
      'div.mitems',
      null,
      Cs.map((C) =>
        h(
          'div.mi' + (C.id === S.P.cur ? '.on' : ''),
          {
            oncontextmenu: (e) => {
              e.preventDefault();
              compMore(e, C);
            },
          },
          h(
            'button.mt',
            { type: 'button', title: T('openC'), onclick: () => bus.emit('opencomp', C.id) },
            icon('comp', 20),
          ),
          h(
            'div.mn',
            null,
            h('b', { dir: 'auto' }, C.name),
            h('small', { dir: 'ltr' }, `${C.w}×${C.h} · ${timecode(C.dur, C.fps).slice(0, -3)} · ${C.fps} fps`),
          ),
          btn('more', T('comps'), (e) => compMore(e, C), { size: 16 }),
        ),
      ),
    ),
  );
}
const more = (e, A) =>
  menu({ x: e.clientX, y: e.clientY }, [
    {
      l: T('addTo'),
      i: 'plus',
      f: () => {
        addAsset(A);
        commit();
      },
    },
    { l: T('replace'), i: 'import', f: () => acts.replaceAsset(A) },
    {
      l: T('remove'),
      i: 'trash',
      f: () => {
        for (const C of Object.values(S.P.comps))
          removeLayers(
            C.layers.filter((l) => l.src === A.id).map((l) => l.id),
            C,
          );
        delete S.P.assets[A.id];
        commit();
      },
    },
  ]);
const compMore = (e, C) =>
  menu({ x: e.clientX, y: e.clientY }, [
    { l: T('openC'), i: 'comp', f: () => bus.emit('opencomp', C.id) },
    { l: T('addTo'), i: 'plus', dis: usesComp(C.id, S.P.cur), f: () => addComp(C.id) },
    {
      l: T('remove'),
      i: 'trash',
      dis: Object.keys(S.P.comps).length < 2,
      f: () => {
        for (const K of Object.values(S.P.comps))
          removeLayers(
            K.layers.filter((l) => l.src === C.id).map((l) => l.id),
            K,
          );
        delete S.P.comps[C.id];
        const n = Object.keys(S.P.comps)[0];
        if (S.P.main === C.id) S.P.main = n;
        if (S.P.cur === C.id) {
          S.P.cur = n;
          S.sel = [];
        }
        commit();
      },
    },
  ]);
