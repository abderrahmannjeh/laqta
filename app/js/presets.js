// Ready-made movement: entrances, exits, loops and text animations, plus the opening project and the starting templates.
import {
  separate,
  S,
  comp,
  find,
  getVal,
  newLayer,
  newFx,
  newAnim,
  newMask,
  newProject,
  rawSize,
  probe,
} from './model.js';
import { uid, copy, EASES } from './util.js';
import { FX } from './effects.js';
import { T, tr, words } from './text.js';

export const K = (t, v, e = 'ease') => ({ id: uid(), t, v, o: [...EASES[e][0]], i: [...EASES[e][1]] });
/* Put keys on a property at composition times, keeping keys outside that span. */
function keys(L, path, list) {
  const P = find(L, path).p,
    a = list[0].t,
    b = list[list.length - 1].t,
    f = 1e-3;
  for (const k of list) k.t -= L.st;
  P.k = [...(P.k || []).filter((k) => k.t < a - L.st - f || k.t > b - L.st + f), ...list].sort((p, q) => p.t - q.t);
}
const fxOn = (L, type, o) => {
  const f = newFx(type, L, comp(), o);
  L.fx.push(f);
  return f;
};
const now = (L, k, t) => copy(getVal(L, k, t));

const IN = {
  fade: [
    'Fade',
    (L, a, b, s) => {
      const v = now(L, 'opacity', s);
      keys(L, 'opacity', [K(a, 0), K(b, v)]);
    },
  ],
  up: ['Rise', (L, a, b, s) => slide(L, a, b, s, 0, 1)],
  down: ['Drop', (L, a, b, s) => slide(L, a, b, s, 0, -1)],
  fromR: ['From right', (L, a, b, s) => slide(L, a, b, s, 1, 0)],
  fromL: ['From left', (L, a, b, s) => slide(L, a, b, s, -1, 0)],
  pop: [
    'Pop',
    (L, a, b, s) => {
      const v = now(L, 'scale', s);
      keys(L, 'scale', [
        K(
          a,
          v.map((x, i) => (i < 2 ? 0 : x)),
          'back',
        ),
        K(b, v, 'back'),
      ]);
    },
  ],
  zoom: [
    'Zoom',
    (L, a, b, s) => {
      const v = now(L, 'scale', s);
      keys(L, 'scale', [
        K(
          a,
          v.map((x, i) => (i < 2 ? x * 1.6 : x)),
          'strong',
        ),
        K(b, v, 'strong'),
      ]);
      IN.fade[1](L, a, a + (b - a) * 0.6, s);
    },
  ],
  spin: [
    'Spin',
    (L, a, b, s) => {
      const v = now(L, 'rotation', s);
      keys(L, 'rotation', [K(a, v - 200, 'strong'), K(b, v, 'strong')]);
      IN.pop[1](L, a, b, s);
    },
  ],
  flip: [
    '3D flip',
    (L, a, b, s) => {
      L.d3 = true;
      const v = now(L, 'ry', s);
      keys(L, 'ry', [K(a, v - 95, 'back'), K(b, v, 'back')]);
      IN.fade[1](L, a, a + (b - a) * 0.3, s);
    },
  ],
  blur: [
    'From blur',
    (L, a, b, s) => {
      const f = fxOn(L, 'blur', { r: 0 });
      keys(L, `fx:${f.id}:r`, [K(a, 90), K(b, 0)]);
      IN.fade[1](L, a, b, s);
    },
  ],
  wipe: [
    'Wipe',
    (L, a, b) => {
      const f = fxOn(L, 'wipe', { done: 0, angle: 180, fea: 60 });
      keys(L, `fx:${f.id}:done`, [K(a, 100, 'strong'), K(b, 0, 'strong')]);
    },
  ],
  iris: [
    'Iris',
    (L, a, b) => {
      const f = fxOn(L, 'iris', { done: 0 });
      keys(L, `fx:${f.id}:done`, [K(a, 100, 'strong'), K(b, 0, 'strong')]);
    },
  ],
  burn: [
    'Burn',
    (L, a, b) => {
      const f = fxOn(L, 'dissolve', { done: 0, glow: 90, size: 90 });
      keys(L, `fx:${f.id}:done`, [K(a, 100, 'linear'), K(b, 0, 'linear')]);
    },
  ],
  glitch: [
    'Glitch',
    (L, a, b, s) => {
      const f = fxOn(L, 'glitch', { amount: 0, split: 30 });
      keys(L, `fx:${f.id}:amount`, [K(a, 100, 'linear'), K(b, 0, 'linear')]);
      IN.fade[1](L, a, a + 0.1, s);
    },
  ],
  bounce: [
    'Bounce',
    (L, a, b, s) => {
      const C = comp(),
        v = now(L, 'position', s),
        d = C.h * 0.6;
      keys(
        L,
        'position',
        FALL.map(([u, w], i) =>
          X(
            a + (b - a) * u,
            v.map((x, j) => (j === 1 ? x - d * w : x)),
            i % 2 ? [0.12, 0.24] : [0.5, 0],
            i % 2 ? [0.88, 0.76] : [0.5, 1],
          ),
        ),
      );
      IN.fade[1](L, a, a + (b - a) * 0.12, s);
    },
    0,
    1.3,
  ],
  elastic: [
    'Elastic',
    (L, a, b, s) => {
      const v = now(L, 'scale', s);
      swing(
        L,
        'scale',
        a,
        b,
        v.map((x, i) => (i < 2 ? 0 : x)),
        v,
      );
    },
    0,
    1.2,
  ],
  springR: [
    'Spring from right',
    (L, a, b, s) => {
      const v = now(L, 'position', s);
      swing(
        L,
        'position',
        a,
        b,
        v.map((x, i) => (i ? x : x + comp().w * 0.5)),
        v,
      );
      IN.fade[1](L, a, a + (b - a) * 0.15, s);
    },
    0,
    1.2,
  ],
  springU: [
    'Spring up',
    (L, a, b, s) => {
      const v = now(L, 'position', s);
      swing(
        L,
        'position',
        a,
        b,
        v.map((x, i) => (i === 1 ? x + comp().h * 0.5 : x)),
        v,
      );
      IN.fade[1](L, a, a + (b - a) * 0.15, s);
    },
    0,
    1.2,
  ],
  squash: [
    'Drop and squash',
    (L, a, b, s) => {
      const C = comp(),
        v = now(L, 'position', s),
        z = now(L, 'scale', s),
        foot = ((boxOf(L)[3] - now(L, 'anchor', s)[1]) * z[1]) / 100,
        st = [
          [0, 88, 114, 1],
          [0.42, 92, 110, 0],
          [0.54, 130, 66, 0],
          [0.7, 90, 112, 0],
          [0.85, 105, 96, 0],
          [1, 100, 100, 0],
        ],
        T = (u) => a + (b - a) * u;
      keys(
        L,
        'scale',
        st.map(([u, p, q]) =>
          K(
            T(u),
            z.map((x, i) => (i ? (i > 1 ? x : (x * q) / 100) : (x * p) / 100)),
          ),
        ),
      );
      keys(
        L,
        'position',
        st.map(([u, , q, h], i) =>
          X(
            T(u),
            v.map((x, j) => (j === 1 ? x - h * C.h * 0.62 + foot * (1 - q / 100) : x)),
            i ? [1 / 3, 0] : [0.5, 0],
            i === 1 ? [0.9, 0.8] : [2 / 3, 1],
          ),
        ),
      );
      IN.fade[1](L, a, a + (b - a) * 0.08, s);
    },
    0,
    1.1,
  ],
  slam: [
    'Slam',
    (L, a, b, s) => {
      const v = now(L, 'scale', s),
        p = now(L, 'position', s),
        t = a + (b - a) * 0.36,
        m = Math.min(comp().w, comp().h) * 0.016;
      keys(L, 'scale', [
        K(
          a,
          v.map((x, i) => (i < 2 ? x * 3.6 : x)),
          'easeIn',
        ),
        X(t, v, [1 / 3, 1 / 3], [0.95, 0.9]),
      ]);
      keys(
        L,
        'position',
        [
          [0, 0, 0],
          [0.1, 1, -0.7],
          [0.22, -0.8, 0.8],
          [0.36, 0.55, 0.4],
          [0.52, -0.35, -0.3],
          [0.75, 0.15, 0.12],
          [1, 0, 0],
        ].map(([u, x, y]) =>
          K(
            t + (b - t) * u,
            p.map((q, i) => q + (i ? (i > 1 ? 0 : y) : x) * m),
            'linear',
          ),
        ),
      );
      IN.fade[1](L, a, a + (b - a) * 0.15, s);
      L.mb = true;
    },
    0,
    0.9,
  ],
  whip: [
    'Whip in',
    (L, a, b, s) => {
      const v = now(L, 'position', s),
        f = fxOn(L, 'dblur', { angle: 0, len: 0 });
      keys(L, 'position', [
        K(
          a,
          v.map((x, i) => (i ? x : x + comp().w * 0.95)),
          'snap',
        ),
        K(b, v, 'snap'),
      ]);
      keys(L, `fx:${f.id}:len`, [K(a, comp().w * 0.3, 'snap'), K(b, 0, 'snap')]);
    },
  ],
  roll: [
    'Roll in',
    (L, a, b, s) => {
      const v = now(L, 'position', s),
        r = now(L, 'rotation', s);
      keys(L, 'position', [
        K(
          a,
          v.map((x, i) => (i ? x : x - comp().w * 0.55)),
          'easeOut',
        ),
        K(b, v, 'easeOut'),
      ]);
      keys(L, 'rotation', [K(a, r - 420, 'easeOut'), K(b, r, 'easeOut')]);
      IN.fade[1](L, a, a + (b - a) * 0.25, s);
    },
    0,
    1,
  ],
  unfold: [
    'Unfold',
    (L, a, b, s) => {
      const v = now(L, 'scale', s);
      swing(
        L,
        'scale',
        a,
        b,
        v.map((x, i) => (i === 1 ? 0 : x)),
        v,
      );
    },
    0,
    1,
  ],
  hinge: [
    'Swing in',
    (L, a, b, s) => {
      L.d3 = true;
      const v = now(L, 'rx', s);
      swing(L, 'rx', a, b, v - 95, v);
      IN.fade[1](L, a, a + (b - a) * 0.12, s);
    },
    0,
    1.4,
  ],
  zblur: [
    'Zoom blur',
    (L, a, b, s) => {
      const v = now(L, 'scale', s),
        f = fxOn(L, 'rblur', { kind: 0, amount: 0 });
      keys(L, 'scale', [
        K(
          a,
          v.map((x, i) => (i < 2 ? x * 2.6 : x)),
          'snap',
        ),
        K(b, v, 'snap'),
      ]);
      keys(L, `fx:${f.id}:amount`, [K(a, 80, 'snap'), K(b, 0, 'snap')]);
      IN.fade[1](L, a, a + (b - a) * 0.4, s);
    },
  ],
  flick: [
    'Flicker',
    (L, a, b, s) => {
      const v = now(L, 'opacity', s);
      keys(
        L,
        'opacity',
        [
          [0, 0],
          [0.08, 90],
          [0.16, 5],
          [0.3, 70],
          [0.36, 10],
          [0.5, 100],
          [0.58, 30],
          [0.66, 100],
          [0.8, 55],
          [0.86, 100],
          [1, 100],
        ].map(([u, k]) => ({ ...K(a + (b - a) * u, (v * k) / 100, 'linear'), h: 1 })),
      );
    },
    0,
    1,
  ],
  pixels: [
    'Pixels',
    (L, a, b, s) => {
      const f = fxOn(L, 'mosaic', { size: 1 });
      keys(L, `fx:${f.id}:size`, [K(a, Math.min(comp().w, comp().h) * 0.14, 'easeOut'), K(b, 1, 'easeOut')]);
      IN.fade[1](L, a, a + (b - a) * 0.3, s);
    },
  ],
  melt: [
    'Melt together',
    (L, a, b, s) => {
      const m = Math.min(comp().w, comp().h),
        f = fxOn(L, 'turb', { amt: 0, size: m * 0.12, oct: 3 });
      keys(L, `fx:${f.id}:amt`, [K(a, m * 0.55), K(b, 0)]);
      keys(L, `fx:${f.id}:evo`, [K(a, -200, 'linear'), K(b, 0, 'linear')]);
      IN.fade[1](L, a, a + (b - a) * 0.6, s);
    },
    0,
    1.2,
  ],
  shine: [
    'Shine',
    (L, a, b, s) => {
      const [x0, y0, x1, y1] = boxOf(L),
        w = x1 - x0,
        f = fxOn(L, 'sweep', {
          wid: Math.max(30, w * 0.14),
          bri: 170,
          angle: 20,
          center: [x0 - w * 0.4, (y0 + y1) / 2],
        });
      keys(L, `fx:${f.id}:center`, [K(a, [x0 - w * 0.4, (y0 + y1) / 2]), K(b, [x1 + w * 0.4, (y0 + y1) / 2])]);
      IN.fade[1](L, a, a + (b - a) * 0.35, s);
    },
    0,
    1.3,
  ],
  draw: [
    'Draw on',
    (L, a, b) => {
      L.sh.stroke = true;
      keys(L, 'trimE', [K(a, 0, 'strong'), K(b, 100, 'strong')]);
    },
    (L) => L.type === 'shape',
  ],
};
const X = (t, v, o = [1 / 3, 1 / 3], i = [2 / 3, 2 / 3]) => ({ id: uid(), t, v, o: [...o], i: [...i] });
const FALL = [
    [0, 1],
    [0.36, 0],
    [0.54, 0.26],
    [0.71, 0],
    [0.81, 0.07],
    [0.9, 0],
    [0.95, 0.015],
    [1, 0],
  ],
  TURNS = [
    [0, 0],
    [0.2, 1.2],
    [0.4, 0.9],
    [0.6, 1.045],
    [0.8, 0.982],
    [1, 1],
  ]; // heights of a falling ball; turning points of a spring
const swing = (L, path, a, b, from, to) =>
  keys(
    L,
    path,
    TURNS.map(([u, w]) =>
      K(
        a + (b - a) * u,
        Array.isArray(to) ? to.map((x, i) => from[i] + (x - from[i]) * w) : from + (to - from) * w,
        u ? 'ease' : 'easeOut',
      ),
    ),
  );
const boxOf = (L) => {
  const [w, h] = rawSize(L, comp());
  return w ? [0, 0, w, h] : probe.size?.(L, comp()) || [-100, -50, 100, 50];
};
function slide(L, a, b, s, dx, dy) {
  const C = comp(),
    v = now(L, 'position', s),
    d = Math.min(C.w, C.h) * 0.16;
  keys(L, 'position', [
    K(
      a,
      v.map((x, i) => x + (i === 0 ? dx : i === 1 ? dy : 0) * d),
      'snap',
    ),
    K(b, v, 'snap'),
  ]);
  IN.fade[1](L, a, a + (b - a) * 0.6, s);
}

const TX = {
  type: ['Typewriter', { by: 'char', shape: 'square', p: { opacity: 0 } }, 'start', 0, 100, 1.4, 'linear'],
  rise: ['Letters rise', { by: 'char', shape: 'up', p: { opacity: 0, pos: [0, 90] } }, 'offset', -100, 100, 1.5],
  words: [
    'Word by word',
    { by: 'word', shape: 'up', p: { opacity: 0, pos: [0, 50], blur: 14 } },
    'offset',
    -100,
    100,
    1.6,
  ],
  popc: ['Letters pop', { by: 'char', shape: 'up', p: { scale: [0, 0], rot: -25 } }, 'offset', -100, 100, 1.4],
  fall: [
    'Tumble',
    { by: 'char', shape: 'up', rand: true, p: { opacity: 0, pos: [0, -220], rot: 70 } },
    'offset',
    -100,
    100,
    1.6,
  ],
  mist: [
    'Out of the mist',
    { by: 'char', shape: 'up', rand: true, p: { opacity: 0, blur: 40, scale: [160, 160] } },
    'offset',
    -100,
    100,
    1.6,
  ],
  lines: ['Line by line', { by: 'line', shape: 'up', p: { opacity: 0, pos: [160, 0] } }, 'offset', -100, 100, 1.4],
  spring: [
    'Springy letters',
    { by: 'char', shape: 'up', p: { opacity: 0, pos: [0, 130], scale: [50, 50], spring: 100 } },
    'offset',
    -100,
    100,
    2.4,
  ],
  hop: [
    'Drop and bounce',
    { by: 'char', shape: 'up', p: { opacity: 0, pos: [0, -240], spring: 75 } },
    'offset',
    -100,
    100,
    2.2,
  ],
  track: ['Tracking in', { by: 'line', shape: 'up', p: { opacity: 0, track: 70, blur: 10 } }, 'offset', -100, 100, 2.4],
  decode: ['Decode', { by: 'char', shape: 'up', p: { opacity: 40, code: 100 } }, 'offset', -100, 100, 1.8, 'linear'],
  stomp: [
    'Stomping words',
    { by: 'word', shape: 'up', p: { opacity: 0, scale: [420, 420], blur: 12 } },
    'offset',
    -100,
    100,
    1.5,
    'linear',
  ],
  swirl: [
    'Whirl',
    { by: 'char', shape: 'up', rand: true, p: { opacity: 0, rot: 420, scale: [0, 0], pos: [-160, 90] } },
    'offset',
    -100,
    100,
    2,
  ],
  focus: [
    'Focus by words',
    { by: 'word', shape: 'up', rand: true, p: { opacity: 0, blur: 34 } },
    'offset',
    -100,
    100,
    1.9,
  ],
  neonf: [
    'Flickering letters',
    { by: 'char', shape: 'up', rand: true, p: { opacity: 0 }, x: { opacity: 'random() > 0.5 ? 100 : 6' } },
    'offset',
    -100,
    100,
    1.6,
    'linear',
  ],
  wide: ['Stretch in', { by: 'char', shape: 'up', p: { opacity: 0, scale: [320, 20] } }, 'offset', -100, 100, 1.5],
  sing: [
    'Karaoke',
    { by: 'word', shape: 'square', p: { fill: [1, 0.82, 0.15, 1], start: 0, end: 0 } },
    'end',
    0,
    100,
    1e3,
    'linear',
  ],
  jump: [
    'Jumping letters',
    { by: 'char', shape: 'round', p: { pos: [0, -64], start: 0, end: 22 } },
    'offset',
    -24,
    104,
    1.5,
    'linear',
    true,
  ],
  alive: ['Restless letters', { by: 'char', wig: true, p: { pos: [5, 9], rot: 5, wf: 3, wc: 15 } }],
  wave: [
    'Endless wave',
    { by: 'char', shape: 'tri', p: { pos: [0, -36], start: 0, end: 40 } },
    'offset',
    -50,
    110,
    1.8,
    'linear',
    true,
  ],
  shine: [
    'Colour sweep',
    { by: 'char', shape: 'tri', p: { fill: [1, 0.33, 0.28, 1], scale: [115, 115], start: 0, end: 40 } },
    'offset',
    -50,
    110,
    1.6,
    'linear',
    true,
  ],
};
const LOOP = {
  float: ['Float', 'position', 'value + [0, Math.sin(time * 2) * 16]'],
  pulse: ['Pulse', 'scale', 'value * (1 + Math.sin(time * 4) * 0.05)'],
  swing: ['Swing', 'rotation', 'value + Math.sin(time * 2.4) * 7'],
  spinL: ['Keep spinning', 'rotation', 'value + time * 60'],
  heart: [
    'Heartbeat',
    'scale',
    'const t = time % 1.1; value * (1 + 0.16 * Math.exp(-Math.pow((t - 0.12) * 13, 2)) + 0.1 * Math.exp(-Math.pow((t - 0.36) * 13, 2)))',
  ],
  breathe: ['Breathe', 'scale', 'value * (1 + Math.sin(time * 1.4) * 0.035)'],
  jelly: ['Jelly', 'scale', '[value[0] * (1 + Math.sin(time * 7) * 0.08), value[1] * (1 - Math.sin(time * 7) * 0.08)]'],
  sway: ['Sway in the wind', 'rotation', 'value + Math.sin(time * 1.3) * 4 + Math.sin(time * 2.9 + 1) * 1.6'],
  pend: ['Pendulum', 'rotation', 'value + Math.sin(time * 3) * 26'],
  circle: ['Circle', 'position', 'value + [Math.cos(time * 2) * 60, Math.sin(time * 2) * 60]'],
  eight: ['Figure of eight', 'position', 'value + [Math.sin(time * 1.6) * 90, Math.sin(time * 3.2) * 40]'],
  drift: ['Slow drift', 'position', 'value + [(time - inPoint) * 14, 0]'],
  boat: [
    'On the waves',
    (L) => {
      L.p.position.x = 'value + [0, Math.sin(time * 1.7) * 12]';
      L.p.rotation.x = 'value + Math.sin(time * 1.7 + 1.2) * 3.5';
    },
  ],
  hopL: [
    'Hop along',
    (L) => {
      L.p.position.x = 'value - [0, Math.abs(Math.sin(time * 5)) * 34]';
      L.p.rotation.x = 'value + Math.sin(time * 5) * 6';
    },
  ],
  turn3: [
    'Keep turning in 3D',
    (L) => {
      L.d3 = true;
      L.p.ry.x = 'value + time * 90';
    },
  ],
  rainbow: [
    'Rainbow',
    (L) => {
      fxOn(L, 'hs', {}).p.hue.x = 'time * 90';
    },
  ],
  glowp: [
    'Pulsing glow',
    (L) => {
      fxOn(L, 'glow', { thr: 10, r: Math.min(comp().w, comp().h) * 0.035, amt: 110 }).p.amt.x =
        'value * (1 + Math.sin(time * 4) * 0.6)';
    },
  ],
  flickL: [
    'Flickering light',
    'opacity',
    'random() > 0.93 ? value * 0.35 : value * (0.86 + 0.14 * Math.sin(time * 37))',
  ],
  jit: ['Jitter', 'position', 'wiggle(4, 14)'],
  blink: ['Blink', 'opacity', 'time % 1 < 0.5 ? value : value * 0.2'],
  beat: ['To the beat', 'scale', 'value * (1 + audioLevel() * 0.45)'],
};
export const GROUPS = [
  { id: 'in', n: 'Entrance', items: Object.entries(IN).map(([id, v]) => ({ id, n: v[0], ok: v[2] })) },
  {
    id: 'out',
    n: 'Exit',
    items: Object.entries(IN)
      .filter(([k]) => k !== 'glitch')
      .map(([id, v]) => ({ id, n: v[0], ok: v[2] })),
  },
  {
    id: 'text',
    n: 'Text',
    items: Object.entries(TX).map(([id, v]) => ({ id, n: v[0], ok: (L) => L.type === 'text' })),
  },
  { id: 'loop', n: 'Continuous', items: Object.entries(LOOP).map(([id, v]) => ({ id, n: v[0] })) },
];
/* Entrances start at the layer's first frame, exits end at its last one. */
export function applyPreset(L, group, id) {
  if (L.sep) separate(L, false);
  const C = comp(),
    len = Math.min(IN[id]?.[3] || 0.8, (L.op - L.ip) / 2);
  if (group === 'loop') {
    const [, path, x] = LOOP[id];
    if (typeof path === 'function') path(L);
    else find(L, path).p.x = x;
    return;
  }
  if (group === 'text') {
    const [n, { x: xs, ...o }, key, v0, v1, d, e = 'linear', cyc] = TX[id],
      a = newAnim({ ...copy(o), name: n });
    L.anim.push(a);
    for (const [k, x] of Object.entries(xs || {})) a.p[k].x = x;
    if (!key) return;
    const t = L.ip - L.st,
      D = Math.min(d, L.op - L.ip);
    a.p[key] = { v: v1, k: [K(t, v0, e === 'linear' ? 'linear' : e), K(t + D, v1, e === 'linear' ? 'linear' : e)] };
    if (cyc) a.p[key].x = "loopOut('cycle')";
    return;
  }
  if (group === 'in') return IN[id][1](L, L.ip, L.ip + len, L.ip + len + 1e-3);
  // An exit is the entrance played backwards.
  const before = snap(L),
    b = L.op,
    a = b - len;
  IN[id][1](L, a, b, a);
  const seen = new Set(before.flat());
  for (const g of allProps(L))
    if (g.k) {
      const nw = g.k.filter((k) => !seen.has(k.id));
      if (nw.length < 2) continue;
      for (const k of nw) {
        k.t = a + b - 2 * L.st - k.t;
        [k.o, k.i] = [
          [1 - k.i[0], 1 - k.i[1]],
          [1 - k.o[0], 1 - k.o[1]],
        ];
      }
      g.k.sort((p, q) => p.t - q.t);
    }
}
const allProps = (L) => [
    ...Object.values(L.p),
    ...L.fx.flatMap((f) => Object.values(f.p)),
    ...L.masks.flatMap((m) => Object.values(m.p)),
  ],
  snap = (L) => allProps(L).map((p) => (p.k || []).map((k) => k.id));

/* ---------- templates ---------- */
export const SIZES = [
  ['1920x1080', 'Landscape 16:9'],
  ['1080x1920', 'TikTok, Reels, Shorts'],
  ['2160x3840', 'Vertical 4K'],
  ['1080x1080', 'Square 1:1'],
  ['1080x1350', 'Portrait 4:5'],
  ['2048x858', 'Cinema 2.39:1'],
  ['3840x2160', '4K landscape'],
  ['4096x1716', '4K cinema'],
];
const C0 = {
  cobalt: [0.09, 0.29, 0.69, 1],
  deep: [0.05, 0.15, 0.4, 1],
  sky: [0.55, 0.77, 0.93, 1],
  lime: [0.97, 0.95, 0.9, 1],
  red: [0.86, 0.2, 0.16, 1],
  sun: [0.99, 0.78, 0.3, 1],
  ink: [0.06, 0.07, 0.12, 1],
  sand: [0.93, 0.8, 0.62, 1],
  sea: [0.08, 0.42, 0.62, 1],
};
const arch = (w, hh, cx, base) => {
  const r = w / 2,
    k = 0.5523 * r,
    y = base - hh + r;
  return {
    c: true,
    v: [
      [cx - r, base],
      [cx - r, y],
      [cx, y - r],
      [cx + r, y],
      [cx + r, base],
    ],
    i: [
      [0, 0],
      [0, 0],
      [-k, 0],
      [0, -k],
      [0, 0],
    ],
    o: [
      [0, 0],
      [0, -k],
      [k, 0],
      [0, 0],
      [0, 0],
    ],
  };
};

/* The opening project: a camera walk through a row of arches to the sea, then the title. */
words({ demoS: 'Opening' });
export function demo() {
  const P = newProject({ w: 1920, h: 1080, fps: 30, dur: 8, bg: [...C0.sky] }),
    C = Object.values(P.comps)[0];
  P.name = tr('Sample project');
  P.sample = true;
  C.name = T('demoS');
  const was = S.P;
  S.P = P;
  const N = (t, o) => newLayer(t, C, o);
  const sky = N('solid', { name: 'Sky', w: 1920, h: 1080, color: [...C0.sky], label: 9 });
  const g = newFx('ramp', sky, C, { p0: [960, 60], c0: [0.2, 0.5, 0.86, 1], p1: [960, 780], c1: [1, 0.86, 0.7, 1] });
  sky.fx.push(g);
  const sun = N('shape', {
    name: 'Sun',
    d3: true,
    label: 4,
    sh: { kind: 'ellipse' },
    p: { size: [620, 620], position: [960, 560, 2600], fill: [...C0.sun] },
  });
  sun.p.position.k = [K(0, [960, 1250, 2600]), K(3.6, [960, 430, 2600])];
  const gl = newFx('glow', sun, C, { thr: 0, r: 160, amt: 70, col: [1, 0.75, 0.5, 1] });
  sun.fx.push(gl);
  const sea = N('solid', {
    name: 'Sea',
    d3: true,
    w: 9000,
    h: 2800,
    color: [...C0.sea],
    label: 5,
    p: { anchor: [4500, 0, 0], position: [960, 700, 2500] },
  });
  const glint = N('shape', {
    name: 'Glints',
    d3: true,
    label: 4,
    blend: 'screen',
    sh: { kind: 'rect' },
    p: {
      size: [560, 14],
      round: 7,
      position: [960, 760, 2450],
      fill: [1, 0.85, 0.55, 0.85],
      copies: 9,
      repP: [0, 44],
      repS: 88,
      repO: 15,
    },
  });
  glint.p.position.x = 'value + [Math.sin(time * 1.4) * 26, 0, 0]';
  const dusk = [0.9, 0.7, 0.56, 1],
    night = [0.03, 0.12, 0.36, 1],
    clay = [0.72, 0.42, 0.3, 1],
    walls = [
      [C0.lime, 760, 1800, 2100, dusk],
      [C0.cobalt, 900, 1860, 1300, night],
      [C0.sand, 1060, 1940, 520, clay],
      [C0.lime, 1240, 2040, -260, dusk],
      [C0.cobalt, 1440, 2160, -1040, night],
    ];
  const wl = walls.map(([col, w, hh, z, low], i) => {
    const L = N('solid', {
      name: `Arch ${i + 1}`,
      d3: true,
      w: 5200,
      h: 4200,
      color: [...col],
      label: i % 2 ? 1 : 7,
      p: { position: [960, 200, z], anchor: [2600, 1500, 0] },
    });
    const m = newMask(arch(w, hh + 1200, 2600, 4200));
    m.mode = 'sub';
    L.masks.push(m);
    L.fx.push(newFx('ramp', L, C, { p0: [2600, 900], c0: [...col], p1: [2600, 2300], c1: [...low] }));
    return L;
  });
  const cam = N('camera', { name: 'Camera' });
  cam.p.position.k = [K(0, [700, 420, -3400]), K(3.4, [960, 520, 700], 'strong')];
  cam.p.poi.k = [K(0, [1100, 560, 0]), K(3.4, [960, 520, 2600], 'strong')];
  cam.p.position.x = 'wiggle(0.4, 18)';
  const star = N('shape', {
    name: 'Eight-pointed star',
    label: 0,
    st: 0,
    ip: 2.8,
    sh: { kind: 'star', fill: 'none', stroke: true },
    p: { size: [1010, 1010], points: 8, inner: 76.5, strokeC: [1, 1, 1, 1], strokeW: 7, position: [960, 470, 0] },
  });
  star.p.trimE.k = [K(2.8, 0, 'strong'), K(4.4, 100, 'strong')];
  star.p.rotation.x = 'time * 8';
  star.p.opacity.k = [K(2.8, 0), K(3.3, 85)];
  const title = N('text', {
    name: 'Title',
    label: 0,
    ip: 3,
    tx: { font: 'Lalezar', weight: 400 },
    p: { text: 'Laqta', size: 380, position: [960, 450, 0], fill: [1, 1, 1, 1] },
  });
  title.anim.push(
    newAnim({ by: 'char', shape: 'up', name: TX.rise[0], p: { pos: [0, 230], rot: -18, scale: [60, 60], opacity: 0 } }),
  );
  title.anim[0].p.offset.k = [K(3, -100, 'linear'), K(4.4, 100, 'linear')];
  title.fx.push(newFx('shadow', title, C, { col: [0.04, 0.1, 0.3, 1], op: 45, dist: 14, r: 34, angle: 90 }));
  title.mb = true;
  const sub = N('text', {
    name: 'Subtitle',
    label: 0,
    ip: 4.1,
    tx: { font: 'Montserrat', weight: 700 },
    p: {
      text: 'Bring your idea to life, frame by frame',
      size: 58,
      position: [960, 780, 0],
      fill: [1, 1, 1, 1],
      bgC: [...C0.red],
      bgPad: 34,
      bgR: 60,
    },
  });
  sub.anim.push(newAnim({ by: 'word', shape: 'up', name: TX.words[0], p: { opacity: 0, pos: [0, 46] } }));
  sub.anim[0].p.offset.k = [K(4.2, -100, 'linear'), K(5.5, 100, 'linear')];
  sub.p.scale.k = [K(4.1, [0, 0, 100], 'back'), K(4.6, [100, 100, 100], 'back')];
  const dust = N('solid', { name: 'Light dust', w: 1920, h: 1080, color: [1, 1, 1, 1], blend: 'screen', label: 4 });
  dust.fx.push(
    newFx('particles', dust, C, {
      pos: [960, 620],
      ew: 2000,
      eh: 900,
      rate: 14,
      life: 5,
      vel: 34,
      dirA: -80,
      spread: 120,
      turb: 60,
      s0: 10,
      s1: 5,
      c0: [1, 0.9, 0.7, 0.75],
      c1: [1, 0.8, 0.55, 0.5],
      pre: 5,
      rnd: 70,
    }),
  );
  const look = N('adjust', { name: 'Finishing look', label: 3 });
  look.fx.push(newFx('vignette', look, C, { amount: 26, size: 62 }), newFx('grain', look, C, { amount: 5, size: 1.6 }));
  C.layers = [look, title, sub, star, dust, cam, ...[...wl].reverse(), glint, sea, sun, sky];
  for (const l of C.layers) {
    l.ip = Math.max(0, l.ip);
    l.op = C.dur;
  }
  C.markers = [{ t: 3, l: tr('Title') }];
  S.P = was;
  return P;
}
export const TEMPLATES = {
  blank: ['Blank', () => {}],
  title: [
    'Animated title',
    (C) => {
      const m = Math.min(C.w, C.h),
        bg = mkBg(C, [0.09, 0.29, 0.69, 1], [0.05, 0.12, 0.34, 1]),
        t = newLayer('text', C, {
          tx: { font: 'Montserrat', weight: 900 },
          p: { text: tr('Your title here'), size: m * 0.13, boxW: C.w * 0.84 },
        }),
        u = newLayer('shape', C, {
          sh: { kind: 'rect' },
          p: { size: [m * 0.5, m * 0.014], round: 99, position: [C.w / 2, C.h / 2 + m * 0.17, 0], fill: [...C0.sun] },
        });
      C.layers = [t, u, bg];
      S.P.cur = C.id;
      applyPreset(t, 'text', 'rise');
      applyPreset(u, 'in', 'draw');
      u.sh.stroke = false;
      delete u.p.trimE.k;
      u.p.trimE.v = 100;
      u.p.size.k = [K(0.7, [0, m * 0.014], 'strong'), K(1.6, [m * 0.5, m * 0.014], 'strong')];
    },
  ],
  lower: [
    'Lower third',
    (C) => {
      const m = Math.min(C.w, C.h),
        x = C.w * 0.06,
        y = C.h * 0.82,
        box = newLayer('shape', C, {
          sh: { kind: 'rect' },
          p: { size: [m * 0.8, m * 0.15], anchor: [-m * 0.4, 0, 0], position: [x, y, 0], fill: [...C0.red], round: 10 },
        });
      const line = (text, weight, size, dy) =>
          newLayer('text', C, {
            tx: { font: 'Montserrat', weight, align: 'left' },
            p: { text, size, position: [x + m * 0.035, y + dy, 0] },
          }),
        a = line(tr('Full name'), 900, m * 0.052, -m * 0.028),
        b = line(tr('Role or title'), 400, m * 0.034, m * 0.036);
      C.bg = [0.2, 0.21, 0.24, 1];
      C.layers = [a, b, box];
      S.P.cur = C.id;
      box.p.scale.k = [
        K(0.2, [0, 100, 100], 'strong'),
        K(0.9, [100, 100, 100], 'strong'),
        K(C.dur - 1, [100, 100, 100], 'strong'),
        K(C.dur - 0.4, [0, 100, 100], 'strong'),
      ];
      for (const [l, d] of [
        [a, 0.6],
        [b, 0.8],
      ]) {
        l.ip = d;
        l.op = C.dur - 0.7;
        applyPreset(l, 'in', 'fromL');
        applyPreset(l, 'out', 'fade');
      }
    },
  ],
  cartoon: ['Cartoon scene', async (C) => (await import('./cinema.js')).cartoon(C)],
  trailer: ['Film trailer', async (C) => (await import('./cinema.js')).trailer(C)],
  audio: [
    'Audio visualiser',
    (C) => {
      const m = Math.min(C.w, C.h),
        bg = mkBg(C, [0.12, 0.1, 0.2, 1], [0.03, 0.04, 0.09, 1]),
        s = newLayer('solid', C, {
          name: FX.spectrum.n,
          w: Math.round(m * 0.9),
          h: Math.round(m * 0.9),
          color: [1, 1, 1, 1],
        });
      s.fx.push(
        newFx('spectrum', s, C, { kind: 3, bands: 96, hgt: 100, c0: [...C0.sun], c1: [...C0.red] }),
        newFx('glow', s, C, { thr: 10, r: 40, amt: 80 }),
      );
      const t = newLayer('text', C, {
        tx: { font: 'Lalezar', weight: 400 },
        p: { text: tr('Track name'), size: m * 0.085, boxW: m * 0.34 },
      });
      t.p.scale.x = LOOP.beat[2];
      C.layers = [t, s, bg];
    },
  ],
  story: [
    'Story',
    (C) => {
      const m = Math.min(C.w, C.h),
        bg = mkBg(C, [...C0.red], [0.98, 0.66, 0.35, 1]),
        lines = ['One idea', 'in seconds', 'Start now'].map((x, i) =>
          newLayer('text', C, {
            ip: (i * C.dur) / 3,
            op: ((i + 1) * C.dur) / 3,
            tx: { font: 'Lalezar', weight: 400 },
            p: { text: tr(x), size: m * 0.2, boxW: C.w * 0.86, position: [C.w / 2, C.h * 0.46, 0] },
          }),
        ),
        ring = newLayer('shape', C, {
          sh: { kind: 'ellipse', fill: 'none', stroke: true },
          p: {
            size: [m * 0.92, m * 0.92],
            strokeC: [1, 1, 1, 0.8],
            strokeW: m * 0.012,
            dash: m * 0.05,
            gap: m * 0.04,
            position: [C.w / 2, C.h * 0.46, 0],
          },
        });
      ring.p.rotation.x = 'time * 14';
      C.layers = [...lines, ring, bg];
      S.P.cur = C.id;
      lines.forEach((l, i) => {
        applyPreset(l, 'text', ['popc', 'rise', 'mist'][i]);
        applyPreset(l, 'out', 'up');
      });
    },
  ],
};
function mkBg(C, a, b) {
  const L = newLayer('solid', C, { name: 'Background', w: C.w, h: C.h, color: [1, 1, 1, 1], label: 9 });
  L.fx.push(newFx('ramp', L, C, { p0: [C.w * 0.2, 0], c0: a, p1: [C.w * 0.8, C.h], c1: b }));
  return L;
}
