// The Cinema tab: looks, film styles, transitions, camera moves, elements and titles, each shown with a small picture drawn by the real engine.
import {
  S,
  bus,
  comp,
  selLayers,
  newLayer,
  newFx,
  addLayer,
  commit,
  visual,
  newProject,
  removeLayers,
  hasAudio,
  newKey,
  ev,
  zoom0,
} from './model.js';
import { h, uid, copy, $$, EASES } from './util.js';
import { icon, toast } from './widgets.js';
import { LOOKS, LOGS } from './looks.js';
import { KINDS, CARDS } from './trans.js';
import { applyTrans } from './cuts.js';
import { STYLES, MOVES, ELEMENTS, TITLES, moveCamera } from './ready.js';
import { ACTIONS, CAST, ACT, pace } from './actor.js';
import { SETS, SHEET, paintSet } from './sets.js';
import { media } from './media.js';
import { player, wav } from './play.js';
import { view } from './viewer.js';
import { SOUNDS, makeSound } from './sfx.js';
import { T, words } from './text.js';

words({
  ciLook: 'Looks',
  ciStyle: 'Film styles',
  ciCut: 'Transitions',
  ciCam: 'Camera',
  ciEl: 'Elements',
  ciTitle: 'Titles',
  ciWho: 'Characters',
  ciSet: 'Places',
  ciSnd: 'Sounds',
  chLook: 'Colours the selected clip, or the whole scene when nothing is selected.',
  chStyle: 'A complete film treatment for the selected clip, or for the whole scene.',
  chCut: 'Goes between the clips you select, or on the cut nearest to the playhead.',
  chCam: 'Moves the selected clip or camera. With nothing selected, the whole picture moves.',
  chEl: 'Added at the playhead as ordinary layers, so every setting can be changed.',
  chTitle: 'Added at the playhead. Double-click the words in the picture to change them.',
  chWho:
    'Choose a character, then what it does from the playhead on. While a character is selected, choosing another one changes its look.',
  pickWho: 'Choose a character first',
  whoC: 'Characters',
  whoA: 'What it does from here',
  whoM: 'Coming and going',
  chSet:
    'A painted background with real depth: add a camera move and the distance shows. Characters take their place on the ground.',
  trailT: ['THIS WINTER', 'ONE CITY', 'ONE SECRET', 'ONE NIGHT'],
  chSnd:
    'Made on this device and free to use anywhere. The play button lets you listen, a click adds the sound at the playhead.',
  listen: 'Listen',
  needMusic: 'Add music to the scene first, and the picture will move with it',
  logH: 'Camera footage in log',
  logNo: 'Select the clip that was filmed in log first',
});
const PW = 160,
  PH = 90,
  W = 1920,
  H = 1080;
let R = null,
  host = null,
  cur = 'look',
  q = '';
export const CHIPS = [
  ['look', 'ciLook'],
  ['style', 'ciStyle'],
  ['cut', 'ciCut'],
  ['cam', 'ciCam'],
  ['el', 'ciEl'],
  ['title', 'ciTitle'],
  ['who', 'ciWho'],
  ['set', 'ciSet'],
  ['snd', 'ciSnd'],
];

/* ---------- sample pictures ---------- */
const canvas = (w, hh) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = hh;
  return c;
};
function day() {
  const c = canvas(480, 270),
    x = c.getContext('2d');
  x.scale(3, 3);
  let g = x.createLinearGradient(0, 0, 0, 58);
  g.addColorStop(0, '#3f8fdc');
  g.addColorStop(1, '#fbe3c2');
  x.fillStyle = g;
  x.fillRect(0, 0, 160, 90);
  x.fillStyle = '#ffe08a';
  x.beginPath();
  x.arc(112, 32, 11, 0, 7);
  x.fill();
  x.fillStyle = 'rgba(255,255,255,.75)';
  for (const [a, b, r] of [
    [74, 20, 5],
    [80, 18, 7],
    [88, 20, 5],
    [132, 14, 4],
    [138, 12, 6],
    [145, 14, 4],
  ]) {
    x.beginPath();
    x.ellipse(a, b, r * 1.5, r * 0.7, 0, 0, 7);
    x.fill();
  }
  g = x.createLinearGradient(0, 55, 0, 90);
  g.addColorStop(0, '#2f86b3');
  g.addColorStop(1, '#155a83');
  x.fillStyle = g;
  x.fillRect(0, 55, 160, 35);
  x.fillStyle = 'rgba(255,228,160,.8)';
  for (let i = 0; i < 9; i++) x.fillRect(112 - 13 + i * 0.8 + (i % 2) * 3, 57 + i * 3.4, 22 - i * 1.7, 1.1);
  x.fillStyle = '#23607e';
  x.beginPath();
  x.moveTo(96, 55.5);
  x.quadraticCurveTo(126, 45, 160, 53);
  x.lineTo(160, 55.5);
  x.fill();
  x.fillStyle = '#f7f2e8';
  x.fillRect(12, 36, 46, 54);
  x.beginPath();
  x.arc(35, 36, 15, Math.PI, 0);
  x.fill();
  x.fillStyle = '#d9cfbc';
  x.fillRect(44, 36, 14, 54);
  x.beginPath();
  x.arc(35, 36, 15, -1.1, 0);
  x.lineTo(42, 36);
  x.fill();
  x.fillStyle = '#1d4fb4';
  x.fillRect(24, 60, 13, 30);
  x.beginPath();
  x.arc(30.5, 60, 6.5, Math.PI, 0);
  x.fill();
  x.fillStyle = '#e9c46a';
  x.fillRect(33.5, 74, 1.6, 1.6);
  x.fillStyle = '#1d4fb4';
  x.fillRect(16, 46, 5, 8);
  x.fillRect(48, 48, 5, 8);
  x.fillStyle = '#efe7d8';
  x.fillRect(58, 62, 30, 28);
  x.fillStyle = '#cfc4b0';
  x.fillRect(80, 62, 8, 28);
  x.fillStyle = '#1d4fb4';
  x.fillRect(64, 70, 7, 9);
  x.fillStyle = '#d8365f';
  for (const [a, b, r] of [
    [60, 62, 4],
    [65, 60, 4.5],
    [70, 62, 3.5],
    [59, 68, 3],
    [57, 73, 2.6],
  ]) {
    x.beginPath();
    x.arc(a, b, r, 0, 7);
    x.fill();
  }
  x.fillStyle = '#3e7a3d';
  for (const [a, b, r] of [
    [62, 65, 2],
    [68, 64, 2],
    [58, 77, 1.6],
  ]) {
    x.beginPath();
    x.arc(a, b, r, 0, 7);
    x.fill();
  }
  x.fillStyle = '#fff';
  x.beginPath();
  x.moveTo(128, 62);
  x.lineTo(128, 48);
  x.lineTo(137, 62);
  x.fill();
  x.fillStyle = '#b9402f';
  x.beginPath();
  x.moveTo(121, 63.5);
  x.lineTo(140, 63.5);
  x.lineTo(136, 67.5);
  x.lineTo(125, 67.5);
  x.fill();
  return c;
}
function night() {
  const c = canvas(480, 270),
    x = c.getContext('2d');
  x.scale(3, 3);
  let g = x.createLinearGradient(0, 0, 0, 66);
  g.addColorStop(0, '#141a45');
  g.addColorStop(0.6, '#6b3a78');
  g.addColorStop(1, '#ee8a5a');
  x.fillStyle = g;
  x.fillRect(0, 0, 160, 90);
  x.fillStyle = '#fff';
  for (let i = 0; i < 46; i++) {
    x.globalAlpha = 0.35 + 0.65 * (((i * 37) % 100) / 100);
    x.fillRect((i * 53) % 160, (i * 29) % 42, i % 5 ? 0.6 : 1.1, i % 5 ? 0.6 : 1.1);
  }
  x.globalAlpha = 1;
  x.fillStyle = '#fdf3d0';
  x.beginPath();
  x.arc(38, 22, 8.5, 0, 7);
  x.fill();
  x.fillStyle = '#2a2558';
  x.beginPath();
  x.arc(42, 19.6, 7.4, 0, 7);
  x.fill();
  const dune = (col, pts) => {
    x.fillStyle = col;
    x.beginPath();
    x.moveTo(0, 90);
    x.lineTo(...pts[0]);
    for (let i = 1; i < pts.length; i += 2) x.quadraticCurveTo(...pts[i], ...pts[i + 1]);
    x.lineTo(160, 90);
    x.fill();
  };
  dune('#8a4a55', [
    [0, 62],
    [40, 48],
    [84, 60],
    [120, 68],
    [160, 54],
  ]);
  dune('#5d2f4c', [
    [0, 70],
    [30, 74],
    [70, 66],
    [110, 56],
    [160, 72],
  ]);
  dune('#371d3c', [
    [0, 78],
    [50, 66],
    [100, 80],
    [130, 86],
    [160, 78],
  ]);
  x.fillStyle = '#1d0f24';
  const palm = (a, b, s) => {
    x.lineWidth = 1.5 * s;
    x.strokeStyle = '#1d0f24';
    x.beginPath();
    x.moveTo(a, b);
    x.quadraticCurveTo(a + 2 * s, b - 12 * s, a - 1 * s, b - 24 * s);
    x.stroke();
    x.lineWidth = 1.3 * s;
    for (const [d, e] of [
      [-11, 3],
      [-9, -4],
      [-3, -7],
      [4, -7],
      [10, -3],
      [11, 4],
    ]) {
      x.beginPath();
      x.moveTo(a - s, b - 24 * s);
      x.quadraticCurveTo(a - s + d * 0.6 * s, b - 24 * s + (e - 5) * s * 0.7, a - s + d * s, b - 24 * s + e * s);
      x.stroke();
    }
  };
  palm(126, 74, 1.15);
  palm(138, 76, 0.8);
  x.beginPath();
  x.moveTo(74, 71);
  x.lineTo(84, 59);
  x.lineTo(95, 71);
  x.fill();
  x.fillStyle = '#ffb35c';
  x.beginPath();
  x.moveTo(82, 71);
  x.lineTo(84.4, 63.5);
  x.lineTo(87, 71);
  x.fill();
  return c;
}
const ASSET = { '~day': day, '~night': night };
const pic = (id) => {
    if (!media.store.has(id)) media.store.set(id, { bmp: ASSET[id]() });
    return id;
  },
  assets = {
    '~day': { id: '~day', w: 480, h: 270, kind: 'image' },
    '~night': { id: '~night', w: 480, h: 270, kind: 'image' },
  };

/* The picture under the playhead, so that looks are tried on the person's own images. */
let now = null,
  nowN = 0;
function grab() {
  const C = comp(),
    t = S.time,
    old = now;
  now = null;
  if (
    C &&
    !R.G.gl.isContextLost() &&
    C.layers.some((l) => visual(l) && l.type !== 'adjust' && l.on && t >= l.ip && t < l.op)
  ) {
    const off = C.layers.filter(
        (l) => l.on && l.type === 'adjust' && (l.made?.k === 'style' || l.fx.some((f) => f.type === 'look')),
      ),
      k = Math.max(320 / C.w, 180 / C.h),
      w = Math.max(2, Math.round(C.w * k)),
      hh = Math.max(2, Math.round(C.h * k));
    let px;
    off.forEach((l) => {
      l.on = false;
    });
    const G = R.G;
    G.late = 0;
    G.soft = true;
    try {
      const r = R.comp(C, t, w, hh, { bg: true, path: '' });
      if (G.late) {
        G.put(r);
        setTimeout(again, 400);
      } else px = read(r, w, hh);
    } catch {
      px = null;
    } finally {
      G.soft = false;
      off.forEach((l) => {
        l.on = true;
      });
    }
    if (px) {
      let s = 0;
      for (let i = 0; i < px.length; i += 164) s += px[i] + px[i + 1] + px[i + 2];
      if (s / ((px.length / 164) * 765) > 0.035) {
        const c = canvas(w, hh),
          id = '~now' + ++nowN;
        c.getContext('2d').putImageData(new ImageData(px, w, hh), 0, 0);
        media.store.set(id, { bmp: c });
        now = { id, w, h: hh, kind: 'image' };
      }
    }
  }
  if (old) {
    const s = media.store.get(old.id);
    if (s?.tex) R.G.gl.deleteTexture(s.tex);
    media.store.delete(old.id);
  }
  for (const id of [...made.keys()])
    if (id.startsWith('look:') || id.startsWith('style:')) {
      made.delete(id);
      still.delete(id);
    }
}
function read(r, w, hh) {
  const G = R.G,
    gl = G.gl,
    px = new Uint8ClampedArray(w * hh * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb);
  gl.readPixels(0, 0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer));
  G.put(r);
  return px;
}

/* ---------- the items ---------- */
const photo = (C, id, o = {}) => {
    const A = S.P.assets[id],
      L = newLayer('image', C, { src: id, ...o }),
      k = Math.max(C.w / A.w, C.h / A.h) * 100 * (o.big || 1);
    L.p.scale.v = [k, k, 100];
    return L;
  },
  onto = (C) => photo(C, now ? now.id : pic('~day'));
const time = (C, l) => {
  for (const L of l) {
    const a = L.at || 0;
    L.ip = L.st = a;
    L.op = Math.min(C.dur, a + (L.len ?? C.dur - a));
  }
  return l;
};
const dark = (C) =>
  newLayer('solid', C, {
    w: C.w,
    h: C.h,
    color: [1, 1, 1, 1],
    fx: [
      newFx('ramp', null, C, {
        p0: [C.w * 0.5, 0],
        c0: [0.13, 0.15, 0.21, 1],
        p1: [C.w * 0.5, C.h],
        c1: [0.035, 0.04, 0.06, 1],
      }),
    ],
  });
/* A small street with a depth to it, for the camera moves. */
function street(C) {
  const out = [],
    sky = newLayer('solid', C, {
      w: C.w,
      h: C.h,
      color: [1, 1, 1, 1],
      fx: [
        newFx('ramp', null, C, {
          p0: [C.w * 0.5, 0],
          c0: [0.24, 0.54, 0.87, 1],
          p1: [C.w * 0.5, C.h * 0.62],
          c1: [0.98, 0.89, 0.76, 1],
        }),
      ],
    }),
    box = (x, w, hh, d, z, col) =>
      newLayer('shape', C, {
        d3: true,
        sh: { kind: 'rect' },
        p: { size: [w, hh], position: [C.w / 2 + x, 800 - hh / 2, z], fill: col, exD: d },
      });
  const floor = newLayer('solid', C, {
    w: 9000,
    h: 9000,
    d3: true,
    color: [0.8, 0.69, 0.52, 1],
    p: { position: [C.w / 2, 802, 1500], rx: 90 },
  });
  out.push(
    box(-330, 170, 330, 1, -206, [0.12, 0.32, 0.72, 1]),
    box(-330, 460, 640, 380, -200, [0.97, 0.95, 0.9, 1]),
    box(420, 150, 250, 1, 94, [0.85, 0.23, 0.17, 1]),
    box(420, 420, 460, 340, 100, [0.96, 0.85, 0.66, 1]),
    box(-900, 420, 760, 420, 700, [0.86, 0.55, 0.4, 1]),
    box(980, 520, 900, 420, 900, [0.95, 0.93, 0.88, 1]),
    box(60, 380, 560, 300, 1500, [0.55, 0.72, 0.78, 1]),
    box(-1700, 700, 640, 400, 1900, [0.92, 0.82, 0.66, 1]),
    box(1900, 700, 700, 400, 2100, [0.8, 0.5, 0.38, 1]),
  );
  return [...out, floor, sky];
}
const LIT = new Set([
  'fire',
  'wall',
  'blast',
  'embers',
  'sparks',
  'dust',
  'flies',
  'fworks',
  'ring',
  'bokeh',
  'waves',
  'bubbles',
  'confetti',
]);
const MID = {
  blast: 0.42,
  wave: 0.42,
  storm: 1.95,
  crawl: 2.6,
  credits: 2.2,
  kinetic: 1.35,
  comic: 1,
  lnews: 2,
  leader: 1.3,
  epic: 1.9,
};
let groups = null;
function items() {
  if (groups) return groups;
  const one = (id, n, make, use, o = {}) => ({ id, n, make, use, dur: 5, at: MID[id.split(':')[1]] || 2.2, ...o });
  return (groups = {
    look: [
      [
        '',
        LOOKS.map(([n], i) =>
          one(
            'look:' + i,
            n,
            (C) => [newLayer('adjust', C, { fx: [newFx('look', null, C, { kind: i })] }), onto(C)],
            () => useLook(i),
            { dur: 0 },
          ),
        ),
      ],
      [
        T('logH'),
        LOGS.map((q, i) =>
          one(
            'look:log' + i,
            Array.isArray(q) ? q[0] : q.n || String(q),
            (C) => [newLayer('adjust', C, { fx: [newFx('logc', null, C, { kind: i })] }), onto(C)],
            () => useLog(i),
            { dur: 0 },
          ),
        ),
      ],
    ],
    style: [
      [
        '',
        STYLES.map(([id, n, f]) =>
          one(
            'style:' + id,
            n,
            (C) => [...time(C, f(C)), onto(C)],
            () => useStyle(id),
            { at: 1.6 },
          ),
        ),
      ],
    ],
    cut: CARDS.map(([g, l]) => [
      g,
      l.map(([k, n, o, e], i) =>
        one(
          `cut:${g}:${i}`,
          n || KINDS[k].n,
          (C) => {
            const a = photo(C, pic('~day'), { op: 1.5 }),
              b = photo(C, pic('~night'), { ip: 1.5, st: 1.5 }),
              t = newLayer('trans', C, { kind: k, ease: e, a: a.id, b: b.id, ip: 0.5, st: 0.5, op: 1.6, p: o || {} });
            a.op = 1.05;
            b.ip = b.st = 1.05;
            return [t, b, a];
          },
          () => applyTrans(k, o, e),
          { dur: 2.1, at: { through: 0.74, flash: 0.86, filmb: 0.82, tvoff: 0.8 }[k] || 1 },
        ),
      ),
    ]),
    cam: [
      [
        '',
        MOVES.map(([id, n, d]) =>
          one(
            'cam:' + id,
            n,
            (C) => {
              const c = newLayer('camera', C),
                l = street(C);
              moveCamera(c, C, id, 0, d.now || d.end || 3);
              if (id === 'beat') c.p.zoom.x = 'value * (1 + Math.pow(Math.abs(Math.cos(time * 6.2832)), 8) * 0.14)';
              return [c, ...l];
            },
            () => useMove(id),
            { dur: (d) => 3.4, at: { focus: 0.5, defocus: 1.1, crash: 0.4, turn: 1.1 }[id] ?? 2.2 },
          ),
        ),
      ],
    ],
    el: ELEMENTS.map(([g, l]) => [
      g,
      l.map(([id, n, f]) =>
        one(
          'el:' + id,
          n,
          (C) => {
            const a = time(C, f(C));
            return a.some((l) => l.back) ? a : [...a, LIT.has(id) ? dark(C) : photo(C, pic('~day'))];
          },
          () => insert('el', f),
        ),
      ),
    ]),
    set: [
      [
        '',
        SETS.map(([id, n]) => ({
          id: 'set:' + id,
          n,
          dur: 0,
          use: () =>
            usePlace(id).catch((e) => {
              console.error(e);
              toast(e.message, 'bad');
            }),
          draw: () => {
            const c = canvas(PW, PH),
              x = c.getContext('2d');
            for (const s of paintSet(id))
              x.drawImage(s, (SHEET.w - 1920) / 2, SHEET.ground - 864, 1920, 1080, 0, 0, PW, PH);
            return x.getImageData(0, 0, PW, PH);
          },
        })),
      ],
    ],
    title: TITLES.map(([g, l]) => [
      g,
      l.map(([id, n, f]) =>
        one(
          'title:' + id,
          n,
          (C) => [...time(C, f(C)), g === 'Lower thirds' ? photo(C, pic('~night')) : dark(C)],
          () => insert('title', f),
        ),
      ),
    ]),
    who: [
      [
        T('whoC'),
        CAST.map((q) =>
          one(
            'who:' + q[0],
            q[1],
            (C) => [cast(C, q, { act: 3, size: 940 * q[4], position: [960, 1030, 0] }), stage0(C)],
            () => usePerson(q),
            { at: 1.25, dur: 4.2 },
          ),
        ),
      ],
      [
        T('whoA'),
        ACTIONS.map(([id, n], i) =>
          one(
            'act:' + id,
            n,
            (C) => [
              cast(C, null, {
                act: i,
                size: id === 'jump' ? 640 : id === 'cheer' ? 720 : 860,
                position: [id === 'fly' ? 1000 : 960, id === 'fly' ? 1020 : 1020, 0],
                go: false,
              }),
              stage0(C),
            ],
            () => useAct(i),
            { at: { walk: 0.52, run: 0.27, jump: 0.5, box: 0.62, dance: 0.6 }[id] ?? 1.3, dur: 4.2 },
          ),
        ),
      ],
      [
        T('whoM'),
        [
          ['walk', 'in', 'Walk in'],
          ['walk', 'out', 'Walk out'],
          ['run', 'in', 'Run in'],
          ['run', 'out', 'Run out'],
          ['walk', 'by', 'Walk past'],
          ['fly', 'by', 'Fly past'],
        ]
          .map(([a, w, n]) =>
            one(
              `go:${a}${w}`,
              n,
              (C) => {
                const L = cast(C, null, { size: 700, position: [960, 960, 0] });
                L.op = 4;
                comeAndGo(L, C, a, w);
                return [L, stage0(C)];
              },
              () => useWay(a, w),
              { at: w === 'by' ? 1.4 : w === 'in' ? 1 : 3, dur: 4 },
            ),
          )
          .concat(
            one(
              'go:follow',
              'Camera follows',
              (C) => {
                const L = cast(C, null, { size: 520, act: 1, position: [960, 838, 0], go: true });
                L.d3 = true;
                L.name = 'A';
                const c = newLayer('camera', C);
                follow(c, L, C, 'A');
                return [c, L, ...street(C)];
              },
              useFollow,
              { at: 2, dur: 4 },
            ),
          ),
      ],
    ],
  });
}

/* ---------- drawing them ---------- */
const made = new Map(),
  still = new Map(),
  queue = [];
let busy = false;
function build(it) {
  let m = made.get(it.id);
  if (m) return m;
  const keep = S.P;
  S.P = newProject({ w: W, h: H, fps: 30, dur: it.dur ? 5 : 1, bg: [0.05, 0.055, 0.07, 1] });
  Object.assign(S.P.assets, assets, now ? { [now.id]: now } : {});
  try {
    const C = comp();
    C.layers = it.make(C);
    for (const L of C.layers) if (L.tx) media.font(L.tx.font, L.tx.weight, String(L.p.text.v) + 'Abc');
    m = { P: S.P, C };
  } finally {
    S.P = keep;
  }
  made.set(it.id, m);
  return m;
}
/* Null while the graphics driver is still preparing what the picture needs: ask again soon. */
function draw(it, t) {
  const m = build(it),
    G = R.G,
    keep = S.P,
    deep = G.deep;
  S.P = m.P;
  G.deep = false;
  G.late = 0;
  G.soft = true;
  try {
    const r = R.comp(m.C, t, PW, PH, { bg: true, path: '~' + it.id });
    if (G.late) {
      G.put(r);
      return null;
    }
    return new ImageData(read(r, PW, PH), PW, PH);
  } finally {
    S.P = keep;
    G.deep = deep;
    G.soft = false;
  }
}
const put = (cv, d) => cv.getContext('2d').putImageData(d, 0, 0);
function want(it, cv) {
  const d = still.get(it.id);
  if (d) return put(cv, d);
  queue.push([it, cv]);
  if (!busy) {
    busy = true;
    window.requestIdleCallback ? requestIdleCallback(work, { timeout: 300 }) : setTimeout(work, 40);
  }
}
function work() {
  if (!S.P || R.G.gl.isContextLost()) {
    queue.length = 0;
    busy = false;
    return;
  }
  if (view.hold) return setTimeout(work, 300);
  const t0 = performance.now(),
    later = [];
  while (queue.length && performance.now() - t0 < 14) {
    const [it, cv] = queue.shift();
    if (!seen.has(cv)) continue;
    let d = still.get(it.id);
    if (!d)
      try {
        d = it.draw ? it.draw() : draw(it, it.dur ? it.at : 0.5);
        if (!d) {
          later.push([it, cv]);
          continue;
        }
        still.set(it.id, d);
      } catch (e) {
        console.warn(it.id, e);
        continue;
      }
    put(cv, d);
  }
  const n = queue.length;
  queue.push(...later);
  if (queue.length) setTimeout(work, n ? 12 : 40);
  else busy = false;
}
/* A card plays while the pointer rests on it. */
let live = null;
function play(it, cv) {
  stop();
  if (!it.dur) return;
  const len = typeof it.dur === 'function' ? it.dur() : it.dur,
    me = (live = { cv, it, t0: performance.now() });
  const step = () => {
    if (live !== me || !cv.isConnected) return;
    const a = performance.now();
    try {
      const d = draw(it, ((a - me.t0) / 1000) % len);
      if (d) put(cv, d);
    } catch {
      return stop();
    }
    const cost = performance.now() - a;
    me.id = setTimeout(() => requestAnimationFrame(step), Math.max(14, cost * 1.5));
  };
  me.id = setTimeout(step, 90);
}
function stop() {
  if (!live) return;
  clearTimeout(live.id);
  const d = still.get(live.it.id);
  if (d) put(live.cv, d);
  live = null;
}

/* ---------- putting them in the scene ---------- */
/* From the top: titles, film style, look, camera move, elements, clips. */
const under = (C, ...k) => {
  let i = 0;
  while (k.includes(C.layers[i]?.made?.k)) i++;
  return i;
};
const spanOf = (ls) => [Math.min(...ls.map((l) => l.ip)), Math.max(...ls.map((l) => l.op))];
function useLook(i) {
  const C = comp(),
    ls = selLayers().filter(visual),
    set = (L) => {
      const f = L.fx.filter((f) => f.type === 'look').pop();
      if (f) {
        f.p.kind = { v: i };
        f.on = true;
        return f;
      }
      const n = newFx('look', L, C, { kind: i });
      L.fx.push(n);
      return n;
    };
  if (ls.length) {
    let f;
    for (const L of ls) f = set(L);
    S.fx = f.id;
    commit();
    return bus.emit('select2');
  }
  let L = C.layers.find((l) => l.type === 'adjust' && l.on && l.made?.k === 'look' && S.time >= l.ip && S.time < l.op);
  if (!L) {
    L = newLayer('adjust', C, { name: T('ciLook').replace(/s$/, ''), made: { k: 'look' } });
    C.layers.splice(under(C, 'title', 'style'), 0, L);
  }
  S.fx = set(L).id;
  commit();
}
/* Flat footage straight from a cinema camera is brought to normal before anything else touches it. */
function useLog(i) {
  const C = comp();
  let ls = selLayers().filter((l) => visual(l) && l.type !== 'adjust');
  if (!ls.length) ls = C.layers.filter((l) => l.type === 'video' && S.time >= l.ip && S.time < l.op);
  if (!ls.length) return toast(T('logNo'));
  for (const L of ls) {
    const f = L.fx.find((f) => f.type === 'logc');
    if (f) {
      f.p.kind = { v: i };
      f.on = true;
    } else L.fx.unshift(newFx('logc', L, C, { kind: i }));
  }
  S.sel = ls.map((l) => l.id);
  commit();
  bus.emit('select2');
}
function useStyle(id) {
  const C = comp(),
    ls = selLayers(),
    old = C.layers.filter((l) => l.made?.k === 'style'),
    pick = ls.filter((l) => visual(l) && l.made?.k !== 'style'),
    mine = ls.find((l) => l.made?.k === 'style'),
    gone = mine ? old.filter((l) => l.made.id === mine.made.id) : pick.length ? [] : old.filter((l) => l.made.all),
    [t0, t1] = gone.length ? spanOf(gone) : pick.length ? spanOf(pick) : [0, C.dur],
    all = gone.length ? !!gone[0].made.all : !pick.length;
  const at = gone.length
    ? C.layers.indexOf(gone[0])
    : pick.length
      ? Math.min(...pick.map((l) => C.layers.indexOf(l)))
      : 0;
  removeLayers(gone.map((l) => l.id));
  const kid = uid(),
    l = STYLES.find((s) => s[0] === id)[2]({ ...C, dur: t1 - t0 });
  for (const L of l) {
    L.st = L.ip = t0;
    L.op = t1;
    L.made = { k: 'style', id: kid, all };
  }
  C.layers.splice(at, 0, ...l);
  if (mine) {
    S.sel = [l[l.length - 1].id];
    S.fx = null;
  }
  commit();
  bus.emit('select2');
}
function useMove(id) {
  const C = comp(),
    d = MOVES.find((m) => m[0] === id)[2];
  if (id === 'beat' && !C.layers.some((l) => l.on && hasAudio(l) && l.type !== 'comp')) return toast(T('needMusic'));
  let ls = selLayers().filter((l) => l.type === 'camera' || visual(l) || l.type === 'null');
  if (!ls.length) {
    let L = C.layers.find((l) => l.type === 'camera' && l.on);
    if (!L && C.layers.some((l) => l.d3)) {
      L = newLayer('camera', C);
      addLayer(L, C, 0);
    }
    if (!L) {
      L = C.layers.find((l) => l.made?.k === 'move');
      if (!L) {
        L = newLayer('adjust', C, { made: { k: 'move' } });
        C.layers.splice(under(C, 'title', 'style', 'look'), 0, L);
      }
    }
    ls = [L];
  }
  for (const L of ls) {
    if (L.made?.k === 'move') {
      L.fx = [];
      L.name = MOVES.find((m) => m[0] === id)[1];
    }
    const a = L.ip,
      b = Math.min(L.op, C.dur),
      t0 = d.end ? Math.max(a, b - d.end) : S.time > a + 0.05 && S.time < b - 0.5 ? S.time : a;
    moveCamera(L, C, id, t0, d.end ? b : d.now ? Math.min(b, t0 + d.now) : b);
    S.open.set(L.id, 'u');
  }
  S.sel = ls.map((l) => l.id);
  commit();
  bus.emit('select2');
}
/* Elements and titles go in at the playhead. Choosing another one straight away replaces the last, and keeps words already typed. */
function insert(k, f) {
  const C = comp(),
    was = selLayers()[0]?.made,
    old = was?.k === k && Math.abs(was.t - S.time) < 0.5 / C.fps ? C.layers.filter((l) => l.made?.id === was.id) : [],
    said = old
      .filter((l) => l.tx && !l.p.text.x && !l.p.text.k && l.p.text.v !== l.made.x)
      .map((l) => [l.made.n, l.p.text.v]);
  let t0 = S.time;
  if (C.dur - t0 < 1) t0 = Math.max(0, C.dur - 5);
  const K = { ...C, dur: C.dur - t0 },
    l = f(K),
    id = uid();
  let n = 0;
  for (const L of l) {
    const a = L.at || 0;
    L.st = L.ip = t0 + a;
    L.op = Math.min(C.dur, t0 + a + (L.len ?? K.dur - a));
    L.made = { k, id, t: S.time };
    if (L.tx) {
      L.made.x = L.p.text.v;
      L.made.n = n;
      const s = said.find((q) => q[0] === n);
      if (s) L.p.text.v = s[1];
      n++;
    }
  }
  const main = l.find((L) => L.lead) || l.find((L) => L.tx) || l[0],
    tie = k === 'title' && !l.some((L) => L.free);
  if (tie)
    for (const L of l)
      if (L !== main && (L.tx || L.type === 'shape')) {
        const o = main.p.position.k ? main.p.position.k[main.p.position.k.length - 1].v : main.p.position.v,
          off = (v) => {
            for (const i of [0, 1]) v[i] -= o[i];
          };
        off(L.p.position.v);
        for (const q of L.p.position.k || []) off(q.v);
        L.parent = main.id;
      }
  const back = l.filter((L) => L.back),
    top = l.filter((L) => !L.back);
  for (const L of l) for (const q of ['at', 'len', 'back', 'lead', 'free']) delete L[q];
  const free = () => (k === 'el' ? under(C, 'title', 'style', 'look', 'move') : 0);
  let at = old.length ? C.layers.indexOf(old[0]) : free();
  const wasBack = old.some((o) => o.made.b);
  removeLayers(
    old.map((o) => o.id),
    C,
  );
  if (top.length) C.layers.splice(wasBack ? free() : at, 0, ...top);
  if (back.length) {
    let i = C.layers.length;
    while (i > 0 && ((C.layers[i - 1].type === 'solid' && !C.layers[i - 1].fx.length) || C.layers[i - 1].made?.b)) i--;
    back.forEach((L) => {
      L.made.b = 1;
    });
    C.layers.splice(i, 0, ...back);
  }
  S.sel = [main.id];
  S.fx = k === 'el' && main.fx[0] ? main.fx[0].id : null;
  S.mask = null;
  commit();
  bus.emit('select2');
}

/* ---------- characters ---------- */
const stage0 = (C) =>
  newLayer('solid', C, {
    w: C.w,
    h: C.h,
    color: [1, 1, 1, 1],
    fx: [
      newFx('ramp', null, C, {
        p0: [C.w * 0.5, C.h * 0.1],
        c0: [0.62, 0.8, 0.93, 1],
        p1: [C.w * 0.5, C.h * 0.93],
        c1: [0.95, 0.97, 0.98, 1],
      }),
    ],
  });
const idx = (id) => ACTIONS.findIndex((a) => a[0] === id),
  chosen = () => selLayers().filter((l) => l.type === 'actor'),
  someone = () => {
    const a = chosen();
    if (a.length) return a;
    const C = comp(),
      l = C ? C.layers.filter((l) => l.type === 'actor') : [];
    return l.length === 1 ? l : [];
  };
/* The actions are shown by the selected character when there is one. */
function cast(C, q, p) {
  const M = q ? null : actor0 || {},
    base = CAST[0];
  return newLayer('actor', C, {
    ac: { ...(q ? q[2] : M.ac || base[2]) },
    p: { ...(q ? q[3] : M.cols || base[3]), ...p },
  });
}
let actor0 = null,
  actorSig = '';
function lookAtActor() {
  const L = host && S.P ? someone()[0] : null,
    sig = L ? JSON.stringify([L.ac, ...ACT.filter((d) => d.t === 'c').map((d) => L.p[d.k].v)]) : '';
  if (sig === actorSig) return false;
  actorSig = sig;
  actor0 = L
    ? { ac: { ...L.ac }, cols: Object.fromEntries(ACT.filter((d) => d.t === 'c').map((d) => [d.k, copy(L.p[d.k].v)])) }
    : null;
  for (const id of [...made.keys()])
    if (/^(act|go):/.test(id)) {
      made.delete(id);
      still.delete(id);
    }
  return true;
}
function usePerson(q) {
  const C = comp(),
    on = chosen();
  if (on.length)
    for (const L of on) {
      L.ac = { ...q[2] };
      for (const [k, v] of Object.entries(q[3])) L.p[k] = { v: copy(v) };
      if (!L.name || CAST.some((c) => c[1] === L.name)) L.name = q[1];
    }
  else {
    const t = C.dur - S.time < 1 ? 0 : S.time,
      m = Math.min(C.h, C.w * 1.2),
      at = C.layers.some((l) => l.made?.k === 'set'),
      L = newLayer('actor', C, {
        name: q[1],
        ac: { ...q[2] },
        st: t,
        ip: t,
        op: C.dur,
        d3: at,
        p: {
          ...copy(q[3]),
          size: Math.round(m * (at ? 0.5 : 0.62) * q[4]),
          position: [C.w / 2, at ? footing(C) : C.h * 0.92, 0],
        },
      });
    C.layers.splice(under(C, 'title', 'style', 'look', 'move'), 0, L);
    S.sel = [L.id];
    S.fx = S.mask = null;
  }
  commit();
  bus.emit('select2');
}
/* From the playhead on the character does this; before it, it goes on doing what it did. */
function setAct(L, C, i, T) {
  const P = L.p.act,
    d = ACT[0],
    t = T - L.st;
  delete P.x;
  if (T <= L.ip + 0.04) {
    if (P.k) {
      const q = P.k.filter((k) => k.t > t + 0.04);
      P.k = [newKey(L.ip - L.st, i, d), ...q];
    } else P.v = i;
    return;
  }
  P.k ||= [newKey(L.ip - L.st, P.v, d)];
  const k = P.k.find((k) => Math.abs(k.t - t) < 0.5 / C.fps);
  if (k) k.v = i;
  else {
    P.k.push(newKey(t, i, d));
    P.k.sort((a, b) => a.t - b.t);
  }
}
function useAct(i) {
  const C = comp(),
    l = someone();
  if (!l.length) return toast(T('pickWho'));
  for (const L of l) {
    setAct(L, C, i, S.time >= L.ip && S.time < L.op ? S.time : L.ip);
    if (L.p.act.k) S.open.set(L.id, 'u');
  }
  S.sel = l.map((L) => L.id);
  commit();
  bus.emit('select2');
}
/* Walks from outside the frame to its place, from its place out of the frame, or all the way across. */
function comeAndGo(L, C, act, way) {
  const size = L.p.size.v,
    x = L.p.position.k ? ev(L.p.position, 0, L, C, 'position')[0] : L.p.position.v[0],
    left = !!L.p.left.v,
    v = pace(L, act, size),
    pad = size * (act === 'fly' ? 0.75 : 0.34),
    long = L.op - L.ip,
    a = left ? C.w + pad : -pad,
    b = left ? -pad : C.w + pad,
    go = way === 'in' ? Math.abs(x - a) : way === 'out' ? Math.abs(b - x) : Math.abs(b - a),
    max = way === 'by' ? long : Math.min(4, long * 0.7),
    sp = Math.min(3, Math.max(1, go / v / max)),
    d = go / (v * sp),
    P = L.p;
  P.go = { v: true };
  P.speed = { v: Math.round(sp * 100) };
  delete P.act.x;
  const K0 = (t, i) => newKey(t - L.st, i, ACT[0]),
    pos = P.position.v;
  delete P.position.k;
  P.position.v = [way === 'out' ? x : a, pos[1], pos[2] || 0];
  const w = idx(act);
  if (way === 'in') P.act = { v: w, k: [K0(L.ip, w), K0(L.ip + d, 0)] };
  else if (way === 'out') {
    const t = Math.max(L.ip, L.op - d - 0.1);
    P.act = { v: 0, k: [K0(L.ip, 0), K0(t, w)] };
  } else P.act = { v: w };
}
/* The camera goes along with a character, and the place is repeated sideways so that there is always something behind. */
function follow(c, L, C, name) {
  for (const k of ['position', 'poi']) {
    const P = c.p[k];
    delete P.k;
    P.x = `value + [thisComp.layer("${name.replace(/["\\]/g, '')}").travel, 0, 0]`;
  }
}
function useFollow() {
  const C = comp(),
    L = someone()[0];
  if (!L) return toast(T('pickWho'));
  L.d3 = true;
  if (!L.name) L.name = 'Character';
  if (C.layers.filter((l) => l.name === L.name).length > 1) L.name += ' ' + L.id.slice(0, 3);
  let c = C.layers.find((l) => l.type === 'camera' && l.on);
  if (!c) {
    c = newLayer('camera', C);
    C.layers.unshift(c);
  }
  follow(c, L, C, L.name);
  for (const s of C.layers.filter((l) => l.made?.k === 'set' && !l.made.far && !l.made.side)) {
    if (C.layers.some((l) => l.made?.side && l.made.of === s.id)) continue;
    const w = (SHEET.w * s.p.scale.v[0]) / 100;
    for (const d of [-1, 1]) {
      const N = copy(s);
      N.id = uid();
      N.name = s.name + (d < 0 ? ' (left)' : ' (right)');
      N.p.position.v[0] += d * (w - 2);
      N.p.scale.v[0] *= -1;
      N.made = { ...s.made, side: d, of: s.id };
      C.layers.splice(C.layers.indexOf(s) + 1, 0, N);
    }
  }
  S.sel = [c.id];
  S.open.set(c.id, 'u');
  commit();
  bus.emit('select2');
}
function useWay(a, w) {
  const C = comp(),
    l = someone();
  if (!l.length) return toast(T('pickWho'));
  for (const L of l) {
    comeAndGo(L, C, a, w);
    if (L.p.act.k) S.open.set(L.id, 'u');
  }
  S.sel = l.map((L) => L.id);
  commit();
  bus.emit('select2');
}

/* ---------- places ---------- */
const footing = (C) => C.h * 0.87,
  tall = (C) => C.h / 1080;
async function sheets(id) {
  const n = SETS.find((s) => s[0] === id)[1],
    got = [0, 1, 2].map((i) => Object.values(S.P.assets).find((a) => a.set === id + i && media.get(a.id).bmp));
  if (got.every(Boolean)) return got;
  const out = [];
  for (const [i, cv] of paintSet(id).entries()) {
    const b = await new Promise((r) => cv.toBlob(r, 'image/png')),
      A = await media.add(new File([b], `${n} ${i + 1}.png`, { type: 'image/png' }));
    A.set = id + i;
    out.push(A);
  }
  return out;
}
/* Each sheet stands at its own distance and is enlarged to match, so nothing changes until a camera moves. */
function standing(C, id, assets, t0, t1) {
  const D = zoom0(C),
    k = tall(C),
    y0 = C.h * 0.8 - (SHEET.ground - SHEET.h / 2) * k,
    kid = uid(),
    n = SETS.find((s) => s[0] === id)[1];
  return assets
    .map((A, i) => {
      const z = [D * 1.9, D * 0.75, 3][i],
        f = ((D + z) / D) * (i ? 1 : 1.12),
        y = i ? y0 : y0 - 26 * k;
      return newLayer('image', C, {
        name: `${n}: ${['far', 'middle', 'near'][i]}`,
        src: A.id,
        d3: true,
        st: t0,
        ip: t0,
        op: t1,
        made: { k: 'set', id: kid, b: 1 },
        p: { position: [C.w / 2, C.h / 2 + ((y - C.h / 2) * (D + z)) / D, z], scale: [k * f * 100, k * f * 100, 100] },
      });
    })
    .reverse();
}
async function usePlace(id) {
  const C = comp(),
    as = await sheets(id);
  if (comp() !== C) return;
  const old = C.layers.filter((l) => l.made?.k === 'set' && S.time >= l.ip && S.time < l.op),
    any = C.layers.some((l) => l.made?.k === 'set'),
    [t0, t1] = old.length ? spanOf(old) : any ? [S.time, C.dur] : [0, C.dur];
  removeLayers(
    old.map((l) => l.id),
    C,
  );
  const l = standing(C, id, as, t0, t1);
  C.layers.push(...l);
  for (const L of C.layers)
    if (L.type === 'actor' && !L.d3 && !L.parent) {
      L.d3 = true;
      const P = L.p.position,
        d = footing(C) - P.v[1];
      if (Math.abs(d) < C.h * 0.25) {
        P.v[1] += d;
        for (const q of P.k || []) q.v[1] += d;
      }
    }
  S.sel = [];
  S.fx = S.mask = null;
  commit();
  bus.emit('media');
  bus.emit('select2');
}

/* ---------- ready-made beginnings, used by the new project window ---------- */
async function noise(C, id, t, o = {}) {
  const q = SOUNDS.flatMap((g) => g[1]).find((s) => s.id === id),
    A = await media.add(new File([wav(await makeSound(id))], q.n + '.wav', { type: 'audio/wav' }));
  A.sfx = id;
  const L = newLayer('audio', C, { name: q.n, src: A.id, st: t, ip: t, op: Math.min(C.dur, t + A.dur), ...o });
  if (L.op > L.ip) C.layers.push(L);
  return L;
}
const put0 = (C, l, t0, t1) => {
  for (const L of l) {
    const a = L.at || 0;
    L.st = L.ip = t0 + a;
    L.op = Math.min(t1, C.dur, t0 + a + (L.len ?? 1e9));
    for (const q of ['at', 'len', 'back', 'lead', 'free']) delete L[q];
  }
  return l;
};
export async function cartoon(C) {
  C.layers = standing(C, 'medina', await sheets('medina'), 0, C.dur);
  const m = Math.min(C.h, C.w * 1.2) * 0.5,
    y = footing(C),
    who = (id, x, left, o = {}) => {
      const q = CAST.find((c) => c[0] === id),
        L = newLayer('actor', C, {
          name: q[1],
          ac: { ...q[2] },
          d3: true,
          p: { ...copy(q[3]), size: Math.round(m * q[4]), position: [x, y, 0], left, ...o },
        });
      C.layers.unshift(L);
      return L;
    },
    D = C.dur;
  const leila = who('leila', C.w * 0.66, true),
    sami = who('sami', C.w * 0.36, false);
  comeAndGo(sami, C, 'walk', 'in');
  const t = sami.p.act.k[1].t,
    act = (L, l) => {
      L.p.act = { v: l[0][1], k: l.map(([a, i]) => newKey(a, i, ACT[0])) };
    };
  act(sami, [
    [0, idx('walk')],
    [t, idx('wave')],
    [Math.min(D - 1, t + 1.8), idx('talk')],
    [Math.min(D - 0.5, t + 4.4), idx('cheer')],
  ]);
  act(leila, [
    [0, idx('stand')],
    [Math.min(D - 1, t + 0.5), idx('wave')],
    [Math.min(D - 0.8, t + 2.4), idx('stand')],
    [Math.min(D - 0.4, t + 4.6), idx('clap')],
  ]);
  const say = TITLES.flatMap((g) => g[1]).find((x) => x[0] === 'bubble'),
    b = say[2]({ ...C, dur: 2.6 });
  put0(C, b, Math.min(D - 1, t + 1.8), Math.min(D, t + 4.4));
  const L = b[0];
  L.p.text.v = 'Hello! Welcome to our town.';
  L.p.position.v = [C.w * 0.38, y - m * 1.32, 0];
  L.p.position.k = undefined;
  delete L.p.position.k;
  for (const q of b.slice(1)) {
    q.p.position.v = [q.p.position.v[0] - C.w / 2, q.p.position.v[1] - C.h * 0.3, 0];
    q.parent = L.id;
  }
  C.layers.unshift(...b);
  await noise(C, 'walkS', 0, { op: Math.min(t + 0.1, D) });
  await noise(C, 'birds', 0);
  await noise(C, 'sea', 0);
}
export async function trailer(C) {
  const u = C.dur / 12,
    E = (id) => ELEMENTS.flatMap((g) => g[1]).find((e) => e[0] === id)[2],
    bg = ['stormsky', 'nightsky', 'wall', 'space'],
    out = [],
    words4 = T('trailT');
  bg.forEach((id, i) => {
    const t0 = i * 2 * u,
      t1 = t0 + 2 * u,
      l = put0(C, E(id)({ ...C, dur: 2 * u }), t0, t1);
    out.push(...l);
    const m = Math.min(C.w, C.h),
      tx = newLayer('text', C, {
        st: t0,
        ip: t0,
        op: t1,
        tx: { font: 'Cinzel', weight: 700 },
        p: { text: words4[i], size: m * 0.11, tracking: m * 0.02 },
      });
    tx.p.scale.k = [newKey(0, [92, 92, 100]), newKey(2 * u, [106, 106, 100])];
    tx.p.opacity.k = [newKey(0, 0), newKey(0.35 * u, 100), newKey(1.6 * u, 100), newKey(1.95 * u, 0)];
    out.unshift(tx);
  });
  const e = TITLES.flatMap((g) => g[1]).find((x) => x[0] === 'epic')[2]({ ...C, dur: 4 * u });
  put0(C, e, 8 * u, C.dur);
  e[0].p.text.v = 'YOUR FILM';
  const b = put0(C, E('blast')({ ...C, dur: 4 * u }), 8 * u, C.dur),
    em = put0(C, E('embers')({ ...C, dur: 4 * u }), 8 * u, C.dur),
    st = put0(C, STYLES.find((s) => s[0] === 'block')[2](C), 0, C.dur);
  C.bg = [0, 0, 0, 1];
  const words0 = out.filter((l) => l.tx),
    rest = out.filter((l) => !l.tx);
  C.layers = [...e, ...words0, ...st, ...b, ...em, ...rest];
  for (let i = 0; i < 4; i++) await noise(C, 'boom', i * 2 * u);
  await noise(C, 'riser', Math.max(0, 8 * u - 4), { op: 8 * u });
  await noise(C, 'brass', 8 * u);
  await noise(C, 'boomx', 8 * u);
}

/* ---------- sounds ---------- */
async function useSound(q) {
  const C = comp(),
    t = S.time;
  let A = Object.values(S.P.assets).find((a) => a.sfx === q.id && media.get(a.id).buf);
  if (!A) {
    A = await media.add(new File([wav(await makeSound(q.id))], q.n + '.wav', { type: 'audio/wav' }));
    A.sfx = q.id;
  }
  if (comp() !== C) return;
  const L = newLayer('audio', C, { src: A.id, st: t, ip: t, op: Math.min(C.dur, t + A.dur) });
  C.layers.push(L);
  S.sel = [L.id];
  S.fx = S.mask = null;
  commit();
  bus.emit('media');
  bus.emit('select2');
}
let ear = null,
  ac = null;
function hush() {
  if (!ear) return;
  try {
    ear.x.stop();
  } catch {
    /* ended */
  }
  ear.b.classList.remove('on');
  ear = null;
}
async function listen(q, b) {
  const same = ear?.b === b;
  hush();
  if (same) return;
  ac ||= new (window.AudioContext || window.webkitAudioContext)();
  ac.resume();
  const me = (ear = { b, x: { stop() {} } });
  b.classList.add('on');
  const buf = await makeSound(q.id);
  if (ear !== me) return;
  const x = ac.createBufferSource();
  x.buffer = buf;
  x.connect(ac.destination);
  x.onended = () => {
    if (ear === me) hush();
  };
  me.x = x;
  x.start();
}
let waving = false;
async function drawWaves() {
  if (waving) return;
  waving = true;
  for (;;) {
    const cv = [...seen].find((c) => c.snd && !c.done);
    if (!cv) break;
    cv.done = true;
    const b = await makeSound(cv.snd.id),
      d = b.getChannelData(0),
      x = cv.getContext('2d'),
      N = 53,
      w = d.length / N;
    x.fillStyle = '#6fc3e8';
    for (let i = 0; i < N; i++) {
      let m = 0;
      for (let k = Math.floor(i * w); k < (i + 1) * w; k += 11) m = Math.max(m, Math.abs(d[k]));
      const y = Math.max(1.5, m * 40);
      x.globalAlpha = 0.55 + m * 0.45;
      x.fillRect(i * 3 + 1, 45 - y, 2, y * 2);
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  waving = false;
}
function soundCard(q) {
  const cv = h('canvas', { width: PW, height: PH }),
    b = h(
      'button.lis',
      {
        type: 'button',
        title: T('listen'),
        'aria-label': `${T('listen')}: ${q.n}`,
        onclick: (e) => {
          e.stopPropagation();
          listen(q, b);
        },
      },
      icon('play', 13),
    );
  cv.snd = q;
  eye.observe(cv);
  return h(
    'div.sndc',
    null,
    h(
      'button.card',
      {
        type: 'button',
        'data-snd': q.id,
        title: q.n,
        onclick: () =>
          useSound(q)
            .then(() => bus.emit('applied'))
            .catch((e) => {
              console.error(e);
              toast(e.message, 'bad');
            }),
      },
      cv,
      h('span', null, q.n),
    ),
    b,
  );
}
function soundList() {
  const l = SOUNDS.map(([g, a]) => [g, a.filter((q0) => match(q0.n) || match(g))]).filter((x) => x[1].length);
  return l.map(([g, a]) => h('div.mgroup', null, h('h3', null, g), h('div.cards', null, a.map(soundCard))));
}

/* ---------- the tab ---------- */
const seen = new Set(),
  eye = new IntersectionObserver(
    (l) => {
      for (const e of l)
        if (e.isIntersecting) {
          seen.add(e.target);
          if (e.target.it) want(e.target.it, e.target);
          else drawWaves();
        } else seen.delete(e.target);
    },
    { rootMargin: '160px' },
  );
const match = (n) => n.toLowerCase().includes(q.trim().toLowerCase());
export function cinemaChips() {
  return h(
    'div.chips',
    null,
    CHIPS.map(([k, l]) =>
      h(
        'button.chip',
        {
          type: 'button',
          'data-ci': k,
          'aria-pressed': String(cur === k),
          onclick: (e) => {
            cur = k;
            $$('.chip', e.currentTarget.parentNode).forEach((c) =>
              c.setAttribute('aria-pressed', String(c === e.currentTarget)),
            );
            cinemaList(host, R, q);
            host.scrollTop = 0;
          },
        },
        T(l),
      ),
    ),
  );
}
export function openCinema(k) {
  cur = k;
}
export function cinemaList(el, renderer, query = '') {
  stop();
  hush();
  eye.disconnect();
  seen.clear();
  host = el;
  R = renderer;
  q = query;
  queue.length = 0;
  const all = items(),
    show =
      cur === 'snd' && !q.trim()
        ? []
        : q.trim()
          ? Object.entries(all).flatMap(([k, g]) => {
              const l = g.flatMap((x) => x[1]).filter((i) => match(i.n));
              return l.length ? [[T(CHIPS.find((c) => c[0] === k)[1]), l]] : [];
            })
          : all[cur];
  if (!q.trim() && (cur === 'look' || cur === 'style')) grab();
  lookAtActor();
  const card = (it) => {
    const cv = h('canvas', { width: PW, height: PH });
    cv.it = it;
    eye.observe(cv);
    const b = h(
      'button.card',
      {
        type: 'button',
        'data-it': it.id,
        title: it.n,
        onclick: () => {
          it.use();
          bus.emit('applied');
        },
      },
      cv,
      h('span', null, it.n),
    );
    b.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') play(it, cv);
    });
    b.addEventListener('pointerleave', () => {
      if (live?.cv === cv) stop();
    });
    return b;
  };
  if (cur === 'snd' && !q.trim()) return el.replaceChildren(h('p.hint.cih', null, T('chSnd')), ...soundList());
  const heard = q.trim() ? soundList() : [];
  el.replaceChildren(
    q.trim() ? '' : h('p.hint.cih', null, T('ch' + cur[0].toUpperCase() + cur.slice(1))),
    ...(show.length
      ? show.map(([n, l]) => h('div.mgroup', null, n ? h('h3', null, n) : '', h('div.cards', null, l.map(card))))
      : heard.length
        ? []
        : [h('p.hint', null, T('noFind'))]),
    ...heard,
  );
}
/* A font that has just arrived, or a new moment of the film, changes some of the pictures. */
let wait = 0;
const visible = () => host?.isConnected && !!host.querySelector('[data-it]');
bus.on('fonts', () => {
  if (!visible()) return;
  clearTimeout(wait);
  wait = setTimeout(() => {
    for (const id of [...still.keys()]) if (id.startsWith('title:')) still.delete(id);
    if (cur === 'title' || q.trim()) redraw();
  }, 250);
});
const again = () => {
  if (!visible() || q.trim() || (cur !== 'look' && cur !== 'style')) return;
  clearTimeout(wait);
  wait = setTimeout(() => {
    if (player.playing) return again();
    grab();
    redraw();
  }, 500);
};
bus.on('time', again);
bus.on('commit', again);
bus.on('project', again);
for (const k of ['select', 'select2', 'commit'])
  bus.on(k, () => {
    if (visible() && (cur === 'who' || q.trim()) && lookAtActor()) redraw();
  });
function redraw() {
  for (const cv of seen) if (cv.isConnected && cv.it) want(cv.it, cv);
}
