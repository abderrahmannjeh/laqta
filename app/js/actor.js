// Ready-made characters: a small skeleton that walks, runs, talks and dances, drawn with plain curves. Feet that touch the ground stay where they are.
import { ev, probe, layer as byId } from './model.js';
import { clamp, lerp, css, hash, noise1, strSeed, D2R } from './util.js';
import { n, c as col, b as flag, e } from './fxkit.js';

const PI = Math.PI,
  TAU = PI * 2,
  sin = Math.sin,
  cos = Math.cos,
  ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  bump = (x, a, m, b) => ss(a, m, x) * (1 - ss(m, b, x));
const deg = (a) => a * D2R,
  spin = ([x, y], a) => {
    const c = cos(a),
      s = sin(a);
    return [x * c - y * s, x * s + y * c];
  },
  add = (a, b) => [a[0] + b[0], a[1] + b[1]],
  dir = (a, l) => [sin(deg(a)) * l, cos(deg(a)) * l];

/* ---------- what can be chosen ---------- */
export const ACTIONS = [
  ['stand', 'Stand'],
  ['walk', 'Walk'],
  ['run', 'Run'],
  ['wave', 'Wave hello'],
  ['talk', 'Talk'],
  ['present', 'Present'],
  ['point', 'Point ahead'],
  ['cheer', 'Cheer'],
  ['dance', 'Dance'],
  ['jump', 'Jump'],
  ['clap', 'Clap'],
  ['think', 'Think'],
  ['phone', 'On the phone'],
  ['heart', 'Hand on heart'],
  ['sad', 'Sad'],
  ['angry', 'Angry'],
  ['sit', 'Sit'],
  ['box', 'Boxing'],
  ['fly', 'Fly'],
];
export const MOODS = ['Automatic', 'Neutral', 'Happy', 'Sad', 'Angry', 'Surprised'];
export const ACT = [
  e(
    'act',
    'Action',
    ACTIONS.map((a) => a[1]),
  ),
  n('speed', 'Speed', 100, { min: 0, max: 500, unit: '%' }),
  flag('go', 'Moves forward', true),
  flag('left', 'Faces left'),
  n('size', 'Height', 600, { min: 20, max: 8000, unit: 'px' }),
  e('mood', 'Mood', MOODS),
  flag('talk', 'Talks'),
  { k: 'look', l: 'Looks toward', t: 'v2', d: [0, 0], unit: '%' },
  flag('shade', 'Shadow on the ground', true),
  col('skin', 'Skin', [0.91, 0.7, 0.54, 1]),
  col('hair', 'Hair', [0.18, 0.12, 0.1, 1]),
  col('top', 'Upper clothes', [0.2, 0.45, 0.85, 1]),
  col('bot', 'Lower clothes', [0.17, 0.2, 0.3, 1]),
  col('shoe', 'Shoes', [0.95, 0.95, 0.96, 1]),
  col('acc', 'Accent', [0.88, 0.22, 0.2, 1]),
];
export const PARTS = {
  body: ['Body', { man: 'Man', woman: 'Woman', child: 'Child', robot: 'Robot' }],
  hair: [
    'Hair',
    {
      short: 'Short',
      side: 'Side parting',
      curly: 'Curly',
      spiky: 'Spiky',
      afro: 'Afro',
      long: 'Long',
      bun: 'Bun',
      tail: 'Ponytail',
      none: 'None',
    },
  ],
  hat: [
    'Head',
    { none: 'Nothing', hijab: 'Hijab', chechia: 'Chechia', cap: 'Cap', helmet: 'Hard hat', crown: 'Crown' },
  ],
  eyes: ['Glasses', { none: 'None', glasses: 'Glasses', sun: 'Sunglasses' }],
  beard: ['Beard', { none: 'None', stache: 'Moustache', full: 'Full beard' }],
  wear: [
    'Clothes',
    {
      tee: 'T-shirt',
      shirt: 'Shirt',
      suit: 'Suit',
      hoodie: 'Hoodie',
      dress: 'Dress',
      robe: 'Long dress',
      coat: 'Coat',
      jebba: 'Jebba',
      vest: 'Safety vest',
    },
  ],
  legs: ['Legs', { long: 'Trousers', shorts: 'Shorts', bare: 'Bare' }],
  cape: ['Cape', { none: 'None', yes: 'Cape' }],
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).concat(1),
  who = (id, name, ac, cols, size = 1) => [
    id,
    name,
    { hair: 'short', hat: 'none', eyes: 'none', beard: 'none', wear: 'tee', legs: 'long', cape: 'none', ...ac },
    Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, rgb(v)])),
    size,
  ];
export const CAST = [
  who(
    'sami',
    'Sami',
    { body: 'man', hair: 'side' },
    { skin: '#e8b48a', hair: '#2b1d17', top: '#2f6fdb', bot: '#2a3350', shoe: '#f3f3f5', acc: '#e0352f' },
  ),
  who(
    'leila',
    'Leila',
    { body: 'woman', hair: 'long', wear: 'dress', legs: 'bare' },
    { skin: '#f0c3a0', hair: '#5a2f1c', top: '#e4573d', bot: '#e4573d', shoe: '#3a2a4a', acc: '#ffd166' },
  ),
  who(
    'omar',
    'Omar',
    { body: 'man', hat: 'chechia', beard: 'full', wear: 'jebba' },
    { skin: '#d59a6c', hair: '#33241d', top: '#f2ead9', bot: '#f7f3ea', shoe: '#8a5a34', acc: '#b3202a' },
  ),
  who(
    'amina',
    'Amina',
    { body: 'woman', hat: 'hijab', wear: 'robe' },
    { skin: '#eabb93', hair: '#3a2a22', top: '#2d6a6a', bot: '#24504f', shoe: '#e9dcc7', acc: '#f0b7a4' },
  ),
  who(
    'karim',
    'Businessman',
    { body: 'man', hair: 'short', eyes: 'glasses', wear: 'suit' },
    { skin: '#c98d62', hair: '#17120f', top: '#2b3350', bot: '#2b3350', shoe: '#17151c', acc: '#c8322d' },
  ),
  who(
    'nour',
    'Businesswoman',
    { body: 'woman', hair: 'bun', wear: 'suit' },
    { skin: '#f2c9a8', hair: '#1f1512', top: '#7c4d8f', bot: '#33283f', shoe: '#33283f', acc: '#f5c451' },
  ),
  who(
    'doctor',
    'Doctor',
    { body: 'woman', hair: 'tail', eyes: 'glasses', wear: 'coat' },
    { skin: '#a86c45', hair: '#17110f', top: '#f7f9fb', bot: '#3c6f8f', shoe: '#ffffff', acc: '#4aa3b5' },
  ),
  who(
    'builder',
    'Builder',
    { body: 'man', hat: 'helmet', beard: 'stache', wear: 'vest' },
    { skin: '#dba274', hair: '#4a2e1d', top: '#3f4a5c', bot: '#3a4d7a', shoe: '#6b4a2c', acc: '#ffb21e' },
  ),
  who(
    'boy',
    'Boy',
    { body: 'child', hair: 'curly', legs: 'shorts' },
    { skin: '#d9a273', hair: '#2a1b14', top: '#f0a81c', bot: '#35588f', shoe: '#e04a3a', acc: '#35588f' },
    0.7,
  ),
  who(
    'girl',
    'Girl',
    { body: 'child', hair: 'tail', wear: 'dress', legs: 'bare' },
    { skin: '#f3cba8', hair: '#8a4a24', top: '#e8679c', bot: '#e8679c', shoe: '#f7f3ea', acc: '#ffe08a' },
    0.68,
  ),
  who(
    'grandpa',
    'Grandfather',
    { body: 'man', hair: 'short', beard: 'stache', eyes: 'glasses', wear: 'shirt' },
    { skin: '#e9bd9b', hair: '#e6e4e0', top: '#8b9a6b', bot: '#6b5a48', shoe: '#4a3a2e', acc: '#5b3a2a' },
  ),
  who(
    'singer',
    'Star',
    { body: 'woman', hair: 'afro', eyes: 'sun', wear: 'hoodie' },
    { skin: '#8a5636', hair: '#1c1412', top: '#ffcf3f', bot: '#1f2233', shoe: '#ef4a7b', acc: '#ef4a7b' },
  ),
  who(
    'hero',
    'Superhero',
    { body: 'man', hair: 'spiky', cape: 'yes', wear: 'shirt' },
    { skin: '#e3ad84', hair: '#1a1512', top: '#2347b8', bot: '#1b3590', shoe: '#c9262b', acc: '#c9262b' },
  ),
  who(
    'king',
    'King',
    { body: 'man', hat: 'crown', beard: 'full', hair: 'long', cape: 'yes', wear: 'jebba' },
    { skin: '#d9a57c', hair: '#6b4a34', top: '#5a2d82', bot: '#3d1f5a', shoe: '#3a2416', acc: '#d9b23c' },
  ),
  who(
    'robot',
    'Robot',
    { body: 'robot', hair: 'none' },
    { skin: '#cfd8e3', hair: '#4a5568', top: '#e8edf3', bot: '#8fa0b5', shoe: '#4a5568', acc: '#19c3e6' },
  ),
];

/* ---------- proportions, in units of about a hundredth of the height ---------- */
const BUILD = {
  man: {
    l1: 21.5,
    l2: 21,
    ank: 3.2,
    hip: 46.2,
    T: 28,
    sh: 9.8,
    hw: 5,
    neck: 3,
    w: 8.6,
    h: 10.7,
    a1: 15.4,
    a2: 14.2,
    hand: 3,
    th: 5.3,
    kn: 4,
    an: 2.9,
    ua: 3.7,
    el: 3,
    wr: 2.3,
    waist: 0.92,
    base: 8,
  },
  woman: {
    l1: 21.8,
    l2: 21.4,
    ank: 3.1,
    hip: 46.8,
    T: 27,
    sh: 7.9,
    hw: 5,
    neck: 3.4,
    w: 8.4,
    h: 10.5,
    a1: 14.6,
    a2: 13.6,
    hand: 2.6,
    th: 5,
    kn: 3.6,
    an: 2.4,
    ua: 3,
    el: 2.5,
    wr: 1.9,
    waist: 0.74,
    base: 8,
  },
  child: {
    l1: 13.6,
    l2: 13.2,
    ank: 3,
    hip: 30.3,
    T: 21,
    sh: 7.2,
    hw: 4.2,
    neck: 1.6,
    w: 11.4,
    h: 12.2,
    a1: 10.6,
    a2: 9.8,
    hand: 2.7,
    th: 4.3,
    kn: 3.5,
    an: 2.8,
    ua: 3,
    el: 2.6,
    wr: 2.1,
    waist: 0.98,
    base: 7,
  },
  robot: {
    l1: 20,
    l2: 19,
    ank: 3.6,
    hip: 43.1,
    T: 27,
    sh: 11,
    hw: 5.4,
    neck: 4,
    w: 10.4,
    h: 9,
    a1: 14.6,
    a2: 14,
    hand: 3.2,
    th: 3.2,
    kn: 3.2,
    an: 3.4,
    ua: 2.8,
    el: 2.8,
    wr: 3,
    waist: 1,
    base: 8.6,
  },
};

/* ---------- actions: a pose for every moment ---------- */
const foot = (p, S, d, lift, run) => {
  p = ((p % 1) + 1) % 1;
  if (p < d) {
    const u = p / d,
      up = ss(0.62, 1, u);
    return [
      S * (0.5 - u),
      sin(deg(up * 34)) * 6,
      run ? lerp(8, -34, up) + (u < 0.12 ? 0 : 0) : lerp(20 * (1 - ss(0, 0.16, u)), -34, up),
    ];
  }
  const u = (p - d) / (1 - d);
  return [
    S * (-0.5 + ss(run ? 0.1 : 0, 1, u)) - (run ? S * 0.3 * sin(PI * u) * (1 - u) : 0),
    lift * sin(PI * u ** (run ? 0.75 : 0.85)) + (1 - ss(0, 0.3, u)) * 3.3,
    lerp(run ? -62 : -46, run ? 10 : 20, ss(0.12, 0.95, u)),
  ];
};
/* An arm is two angles, or `on(elbow, hand)`: two points measured from the middle of the shoulders, for hands that touch the body. Both end up as places relative to the shoulder joint. */
const on = (ex, ey, hx, hy) => ({ ex, ey, hx, hy }),
  wide = (B, a) => (B.w > 10 ? a.map((x) => x * 0.84) : a);
const sway = (B, f) => B.sh * (1 - 0.7 * Math.abs(f)),
  armPts = (B, q, a, near) => {
    if (Array.isArray(a)) {
      const e1 = dir(a[0], B.a1);
      return [...e1, ...add(e1, dir(a[1], B.a2))];
    }
    const l = deg(q.lean),
      s = spin([near ? -sway(B, q.f) : sway(B, q.f), 1.5], l),
      p = (x, y) => {
        const r = spin([x, y], l);
        return [r[0] - s[0], r[1] - s[1]];
      };
    return [...p(a.ex, a.ey), ...p(a.hx, a.hy)];
  };
const POSE = (B) => ({
  y: 0,
  x: 0,
  hip: B.hip - 0.12,
  lean: 0,
  rot: 0,
  f: 0.35,
  head: 0,
  nod: 0,
  an: [-9, -5],
  af: [10, 14],
  hn: 0,
  hf: 0,
  fn: [-5.6, 0, 0],
  ff: [6.2, 0, 0],
  open: 0,
  smile: 0.45,
  brow: 0,
  bt: 0,
  far: 0,
  prop: 0,
});
const V = {
  walk: (B) => (0.7 * (B.l1 + B.l2)) / (0.6 * 1.05),
  run: (B) => (0.98 * (B.l1 + B.l2)) / (0.35 * 0.62),
  fly: (B) => 190,
}; // forward speed that goes with the feet, units per second
const DO = {
  stand: (B, t, q) => {
    const b = sin(t * 1.9);
    q.hip += b * 0.18;
    q.lean = sin(t * 0.6) * 0.7;
    q.head = sin(t * 0.75 + 1) * 1.8;
    q.an = [-9 + b * 0.9, -4 + b];
    q.af = [10 - b * 0.9, 15 - b];
  },
  walk: (B, t, q) => {
    const p = t / 1.05,
      S = 0.7 * (B.l1 + B.l2),
      a = cos(TAU * p),
      l = B.l1 + B.l2;
    q.fn = foot(p, S, 0.6, l * 0.13);
    q.ff = foot(p + 0.5, S, 0.6, l * 0.13);
    q.hip = B.hip - l * (0.04 + cos(TAU * 2 * p) * 0.026);
    q.lean = 3;
    q.f = 0.9;
    q.an = [-27 * a, -27 * a + 17 - 9 * a];
    q.af = [27 * a, 27 * a + 17 + 9 * a];
    q.head = sin(TAU * 2 * p) * 0.9 - 1.5;
  },
  run: (B, t, q) => {
    const p = t / 0.62,
      l = B.l1 + B.l2,
      S = 0.98 * l,
      a = cos(TAU * p + 0.35);
    q.fn = foot(p, S, 0.35, l * 0.44, 1);
    q.ff = foot(p + 0.5, S, 0.35, l * 0.44, 1);
    q.hip = B.hip - l * 0.07;
    q.y = Math.max(0, cos(TAU * 2 * (p - 0.425))) * l * 0.07;
    q.fn[1] += p % 1 < 0.35 ? 0 : q.y;
    q.ff[1] += (p + 0.5) % 1 < 0.35 ? 0 : q.y;
    q.lean = 14;
    q.f = 1;
    q.an = [-46 * a - 6, -46 * a + 82];
    q.af = [46 * a - 6, 46 * a + 82];
    q.hn = q.hf = 2;
    q.head = -6;
    q.open = 0.25;
    q.brow = 0.1;
  },
  wave: (B, t, q) => {
    DO.stand(B, t, q);
    const w = sin(t * TAU * 1.9);
    q.an = B.w > 10 ? [-112 + w * 4, -146 + w * 21] : [-142 + w * 4, -168 + w * 21];
    q.hn = 1;
    q.f = 0.1;
    q.head = -4 + w * 1.2;
    q.lean = 1;
    q.smile = 1;
    q.open = 0.3;
    q.brow = 0.5;
  },
  talk: (B, t, q) => {
    DO.stand(B, t, q);
    const g = (s, f) => noise1(t * f, s);
    q.an = [-12 + g(1, 1.1) * 14, 74 + g(2, 1.3) * 40];
    q.af = [16 + g(3, 1) * 18, 96 + g(4, 1.2) * 44];
    q.hn = q.hf = 1;
    q.head = g(5, 1) * 6;
    q.nod = g(6, 1.4) * 0.8;
    q.brow = 0.25 + g(7, 0.9) * 0.5;
    q.lean = g(8, 0.5) * 3;
    q.f = 0.3;
    q.say = 1;
  },
  present: (B, t, q) => {
    DO.stand(B, t, q);
    const b = sin(t * 2.2);
    q.af = [62 + b * 3, 104 + b * 4];
    q.hf = 1;
    q.an = [-16, 32];
    q.f = 0.4;
    q.smile = 0.8;
    q.brow = 0.3;
    q.lean = -2;
    q.head = 3 + b;
    q.say = 0.8;
  },
  point: (B, t, q) => {
    DO.stand(B, t, q);
    const b = sin(t * 2.6);
    q.af = [80 + b * 2, 86 + b * 2];
    q.hf = 3;
    q.an = [-14, -2];
    q.f = 0.75;
    q.lean = 3;
    q.head = -2;
    q.brow = 0.4;
    q.smile = 0.5;
  },
  cheer: (B, t, q) => {
    const p = t * 2.1,
      j = Math.abs(sin(PI * p)),
      w = sin(TAU * p);
    q.y = j * 6.5;
    q.hip = B.hip - 2.6 * (1 - ss(0, 0.45, j));
    q.fn = [-6.4, q.y * 0.92, -26 * ss(0, 0.5, j)];
    q.ff = [6.8, q.y * 0.92, -26 * ss(0, 0.5, j)];
    q.an = wide(B, [-154 + w * 9, -170 + w * 14]);
    q.af = wide(B, [154 + w * 9, 170 + w * 14]);
    q.hn = q.hf = 2;
    q.f = 0.15;
    q.smile = 1;
    q.open = 0.85;
    q.brow = 0.8;
    q.head = w * 3;
  },
  dance: (B, t, q) => {
    const p = t * 2,
      w = sin(PI * p),
      h = Math.abs(cos(PI * p)),
      bar = p / 8,
      k = Math.floor(bar),
      u = ss(0.94, 1, bar - k);
    q.x = w * 3.4;
    q.hip = B.hip - 1 - h * 3.2;
    q.lean = -w * 5;
    q.head = w * 7;
    q.f = 0.1;
    q.fn = [-7.6, Math.max(0, -w) * 3, -Math.max(0, -w) * 24];
    q.ff = [7.6, Math.max(0, w) * 3, -Math.max(0, w) * 24];
    q.smile = 1;
    q.brow = 0.4;
    q.open = 0.2;
    q.hn = q.hf = 1;
    const A = [
        [
          [-128 + w * 34, -158 + w * 26],
          [128 + w * 34, 158 + w * 26],
        ],
        [
          [-38 - w * 24, 62 - w * 46],
          [38 - w * 24, -62 - w * 46],
        ],
        w > 0
          ? [
              [-150 * w, -152 * w],
              [32, -24],
            ]
          : [
              [-32, 24],
              [-150 * w, -152 * w],
            ],
      ],
      a = A[k % 3],
      b = A[(k + 1) % 3];
    q.an = a[0].map((x, i) => lerp(x, b[0][i], u));
    q.af = a[1].map((x, i) => lerp(x, b[1][i], u));
    q.far = 1;
  },
  jump: (B, t, q) => {
    const u = (t / 1.25) % 1,
      a = clamp((u - 0.27) / 0.45),
      y = u > 0.27 && u < 0.72 ? 4 * a * (1 - a) : 0,
      dn = bump(u, 0.02, 0.17, 0.29) * 11 + bump(u, 0.71, 0.79, 0.97) * 9;
    q.y = y * 27;
    q.hip = B.hip - dn * (B.l1 / 21);
    const tuck = y * 6;
    q.fn = [-5.6, q.y + tuck, -38 * ss(0, 0.25, y)];
    q.ff = [6.2, q.y + tuck * 0.5, -38 * ss(0, 0.25, y)];
    const up = ss(0.2, 0.36, u) * (1 - ss(0.62, 0.84, u)),
      bk = bump(u, 0.02, 0.17, 0.3);
    q.an = [lerp(-12, -156, up) - bk * 34, lerp(-6, -166, up) - bk * 40];
    q.af = [lerp(12, 156, up) - bk * 34, lerp(14, 166, up) - bk * 34];
    q.lean = dn * 1.1;
    q.f = 0.4;
    q.smile = 0.9;
    q.open = up * 0.7;
    q.brow = up * 0.8;
  },
  clap: (B, t, q) => {
    DO.stand(B, t, q);
    const o = Math.abs(sin(t * PI * 2.7)) ** 1.6 * 6.4,
      y = B.T * 0.4;
    q.an = on(-B.sh - 2.4 - o * 0.3, B.T * 0.52, 0.6 - o * 0.9, y);
    q.af = on(B.sh + 2.6 + o * 0.3, B.T * 0.5, 3 + o * 0.9, y - o * 0.2);
    q.hn = q.hf = 4;
    q.far = 1;
    q.f = 0.2;
    q.smile = 1;
    q.open = 0.25;
    q.brow = 0.4;
    q.head = sin(t * 2.7) * 2;
  },
  think: (B, t, q) => {
    DO.stand(B, t, q);
    q.f = 0.4;
    q.af = on(B.sh * 0.5 + 3.4, B.T * 0.54, q.f * 4 + 1.6, -B.neck + 0.6);
    q.far = 1;
    q.hf = 2;
    q.an = on(-B.sh - 1.6, B.T * 0.55, 5.4, B.T * 0.6);
    q.hn = 4;
    q.look = [0.8, -0.9];
    q.head = 4 + sin(t * 0.9) * 1.4;
    q.smile = -0.1;
    q.brow = 0.55;
    q.bt = 0.35;
    const k = t % 2.4;
    q.ff = [6.2, 0, k < 1.2 ? Math.abs(sin(k * PI * 2.5)) * 14 : 0];
  },
  phone: (B, t, q) => {
    DO.stand(B, t, q);
    q.f = 0.3;
    q.af = on(B.sh + 5.4, B.T * 0.4, B.w + 2.6, -B.neck - B.h * 0.66);
    q.far = 1;
    q.hf = 2;
    q.prop = 1;
    q.an = [-12 + noise1(t * 0.9, 3) * 10, 40 + noise1(t * 1.2, 4) * 34];
    q.hn = 1;
    q.head = 5 + noise1(t * 0.8, 5) * 3;
    q.say = 0.8;
    q.brow = 0.2 + noise1(t, 6) * 0.4;
  },
  heart: (B, t, q) => {
    DO.stand(B, t, q);
    const b = bump(t % 3.4, 0.5, 1.1, 2);
    q.f = 0.15;
    q.an = on(-B.sh - 3.4, B.T * 0.5, 1.4, B.T * 0.3);
    q.hn = 4;
    q.lean = b * 9;
    q.head = b * 9;
    q.nod = b * 1.6;
    q.smile = 0.85;
    q.lid = b * 0.9;
  },
  sad: (B, t, q) => {
    DO.stand(B, t, q);
    const b = sin(t * 1.2);
    q.hip -= 0.8;
    q.lean = 5;
    q.head = 13 + b;
    q.nod = 2.4;
    q.an = [2 + b, 6 + b];
    q.af = [8 - b, 12];
    q.smile = -0.9;
    q.bt = 0.9;
    q.lid = 0.3;
    q.f = 0.55;
    q.look = [0.2, 0.9];
  },
  angry: (B, t, q) => {
    DO.stand(B, t, q);
    const k = t % 1.5;
    q.f = 0.25;
    q.an = on(-B.sh - 9.4, B.T * 0.46, -B.hw - 3.6, B.T * 0.9);
    q.af = on(B.sh + 8.6, B.T * 0.46, B.hw + 3.6, B.T * 0.9);
    q.far = 1;
    q.hn = q.hf = 2;
    q.fn = [-6.6, 0, 0];
    q.ff = [6.8, 0, k < 0.9 ? Math.abs(sin(k * PI * 3.4)) * 17 : 0];
    q.head = sin(t * 9) * 0.7 + 2;
    q.smile = -0.8;
    q.bt = -1;
    q.brow = -0.4;
  },
  sit: (B, t, q) => {
    const b = sin(t * 1.7);
    q.hip = B.l2 + B.ank + 1.4;
    q.x = -B.l1 * 0.45;
    q.f = 0.8;
    q.fn = [B.l1 * 0.5, 0, 0];
    q.ff = [B.l1 * 0.5 + 5, 0, 0];
    q.lean = 1 + b * 0.5;
    q.an = [20 + b, 62 + b];
    q.af = [26, 66];
    q.head = sin(t * 0.7) * 2.4;
    q.far = 0;
    q.seat = 1;
    q.hn = q.hf = 4;
  },
  box: (B, t, q) => {
    const p = t * 2.2,
      k = Math.floor(p),
      u = p - k,
      j = bump(u, 0.05, 0.3, 0.75),
      side = hash(k, 3) > 0.42,
      b = sin(TAU * p);
    q.f = 0.85;
    q.hip = B.hip - 3.4 - b * 0.7;
    q.x = j * 2.5 + b * 0.5;
    q.lean = 5 + j * 5;
    q.fn = [-9.5, 0, -8];
    q.ff = [8.5, 0, 0];
    const g = [
        [12, 142],
        [30, 136],
      ],
      h = [80, 87];
    q.an = g[0].map((x, i) => lerp(x + b * 2, h[i], side ? j : 0));
    q.af = g[1].map((x, i) => lerp(x - b * 2, h[i], side ? 0 : j));
    q.hn = q.hf = 2;
    q.far = 1;
    q.bt = -0.8;
    q.smile = -0.35;
    q.open = j * 0.35;
    q.head = 4;
  },
  fly: (B, t, q) => {
    const b = sin(t * 2.1);
    q.rot = 76 + b * 2.5;
    q.y = B.hip * 0.45 + b * 2;
    q.hip = B.hip;
    q.f = 1;
    q.lean = -6;
    q.head = -46;
    q.af = [172, 176];
    q.hf = 2;
    q.an = [-14 + b * 3, -8];
    q.hn = 2;
    q.fn = [-3 + b, q.y + 1.4, -58];
    q.ff = [3 - b, q.y + 6, -58];
    q.smile = 0.6;
    q.brow = -0.1;
    q.bt = -0.3;
    q.air = 1;
  },
};
const MOOD = [
  null,
  { smile: 0.1, brow: 0, bt: 0 },
  { smile: 1, brow: 0.35, bt: 0 },
  { smile: -0.9, brow: 0.1, bt: 0.9 },
  { smile: -0.75, brow: -0.4, bt: -1 },
  { smile: 0, brow: 1, bt: 0, open: 0.55, wide: 1 },
];

/* ---------- time: each action starts at its own beginning, and forward steps add up ---------- */
const val = (L, C, k, t) => ev(L.p[k], t, L, C, k),
  moves = (P) => P.x || P.k?.length > 1;
function paced(L, C, a, b) {
  const P = L.p.speed;
  if (!moves(P)) return ((b - a) * val(L, C, 'speed', a)) / 100;
  const N = Math.max(1, Math.ceil((b - a) * 30)),
    d = (b - a) / N;
  let s = 0;
  for (let i = 0; i < N; i++) s += (val(L, C, 'speed', a + (i + 0.5) * d) * d) / 100;
  return s;
}
function story(L, C, t) {
  const t0 = Math.min(L.ip - L.st, t),
    at = new Set([t0]);
  for (const k of ['act', 'go', 'left']) for (const q of L.p[k].k || []) if (q.t > t0 && q.t <= t) at.add(q.t);
  const T = [...at].sort((a, b) => a - b),
    B = BUILD[L.ac.body] || BUILD.man;
  let x = 0,
    cur = null;
  const segs = [];
  T.forEach((a, i) => {
    const b = i + 1 < T.length ? T[i + 1] : t,
      act = ACTIONS[val(L, C, 'act', a + 1e-4)]?.[0] || 'stand',
      s = paced(L, C, a, b);
    if (!cur || cur.act !== act) segs.push((cur = { act, a, s: 0 }));
    cur.s += s;
    if (V[act] && val(L, C, 'go', a + 1e-4)) x += V[act](B) * s * (val(L, C, 'left', a + 1e-4) ? -1 : 1);
  });
  const now = segs[segs.length - 1],
    was = segs[segs.length - 2];
  return {
    act: now.act,
    s: now.s,
    x,
    was: was && t - now.a < 0.3 ? { act: was.act, s: was.s + paced(L, C, now.a, t), w: ss(0, 0.3, t - now.a) } : null,
  };
}
const blend = (a, b, w) => {
  const o = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const p = a[k] ?? (Array.isArray(b[k]) ? b[k].map(() => 0) : 0),
      q = b[k] ?? (Array.isArray(p) ? p.map(() => 0) : 0);
    o[k] = ['far', 'prop', 'seat', 'hn', 'hf', 'air'].includes(k)
      ? w < 0.5
        ? p
        : q
      : Array.isArray(p)
        ? p.map((x, i) => lerp(x, q[i], w))
        : lerp(p, q, w);
  }
  return o;
};
const poseOf = (B, act, s) => {
  const q = POSE(B);
  DO[act](B, s, q);
  q.an = armPts(B, q, q.an, 1);
  q.af = armPts(B, q, q.af, 0);
  return q;
};

export function actorScene(L, C, lt) {
  const B = BUILD[L.ac.body] || BUILD.man,
    st = story(L, C, lt),
    v = {};
  for (const d of ACT) v[d.k] = val(L, C, d.k, lt);
  const H = B.hip + B.T + B.neck + B.h * 2,
    k = v.size / H,
    id = strSeed(L.id);
  let P = poseOf(B, st.act, st.s);
  if (st.was) P = blend(poseOf(B, st.was.act, st.was.s), P, st.was.w);
  if (v.mood) Object.assign(P, { ...MOOD[v.mood], open: Math.max(P.open, MOOD[v.mood].open || 0) });
  const lk = P.look || [0, 0];
  P.look = [clamp(lk[0] + v.look[0] / 100, -1.2, 1.2), clamp(lk[1] + v.look[1] / 100, -1.2, 1.2)];
  const V0 = L.voice && byId(L.voice, C),
    say = V0 ? 1 : v.talk ? 1 : P.say || 0;
  if (say) {
    const T = lt + L.st,
      lev = V0
        ? ss(0.05, 0.55, probe.audio(V0, T) || 0)
        : ss(-0.25, 0.75, noise1(T * 9.2, id) + noise1(T * 3.1, id + 5) * 0.55 - 0.1);
    P.open = Math.max(P.open * 0.4, lev * say);
    P.wideM = noise1(T * 6, id + 9);
  }
  const bl = lt + hash(id, 1) * 3,
    every = 3.1,
    u = bl % every,
    dbl = hash(Math.floor(bl / every), id) > 0.7;
  P.lid = Math.max(P.lid || 0, bump(u, 0, 0.06, 0.15), dbl ? bump(u, 0.22, 0.28, 0.37) : 0);
  P.t = Math.round(lt * 1e3) / 1e3;
  const lf = v.left ? -1 : 1,
    x = st.x * k,
    w = v.size * 0.3,
    up = (P.y + (P.air ? 0 : 0)) * k,
    box = [x - w, -v.size * 1.02 - up, x + w, v.size * 0.02],
    r = v.size * 0.68,
    ink = [x - r - (P.air ? r * 0.35 : 0), -v.size * 1.34 - up, x + r + (P.air ? r * 0.35 : 0), v.size * 0.12];
  return { B, P, v, ac: L.ac, k, x, lf, box, ink, key: [P, v, L.ac, st.x], T: [1] };
}

/* Pixels per second a character covers in an action at normal speed. */
export const pace = (L, act, size) => {
  const B = BUILD[L.ac.body] || BUILD.man;
  return ((V[act]?.(B) || 0) * size) / (B.hip + B.T + B.neck + B.h * 2);
};

/* ---------- drawing ---------- */
const tan = (c) => [clamp(c[0] * 0.88), clamp(c[1] * 0.78), clamp(c[2] * 0.74), c[3]],
  mul = (c, m) => [clamp(c[0] * m), clamp(c[1] * m), clamp(c[2] * m), c[3]],
  lite = (c, u) => [lerp(c[0], 1, u), lerp(c[1], 1, u), lerp(c[2], 1, u), c[3]],
  dim = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
function limb(c, a, b, ra, rb, fill) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    d = Math.hypot(dx, dy);
  c.fillStyle = fill;
  c.beginPath();
  if (d <= Math.abs(ra - rb) + 1e-3) c.arc(...(ra > rb ? a : b), Math.max(ra, rb), 0, TAU);
  else {
    const t = Math.atan2(dy, dx),
      p = Math.acos((ra - rb) / d);
    c.arc(a[0], a[1], ra, t + p, t - p + TAU);
    c.arc(b[0], b[1], rb, t - p, t + p);
    c.closePath();
  }
  c.fill();
}
const at = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
const shape = (c, fill, f) => {
    c.beginPath();
    f(c);
    c.fillStyle = fill;
    c.fill();
  },
  ink = (c, s, w, f) => {
    c.beginPath();
    f(c);
    c.strokeStyle = s;
    c.lineWidth = w;
    c.lineCap = c.lineJoin = 'round';
    c.stroke();
  };
function leg(H, A, B, bend) {
  const dx = A[0] - H[0],
    dy = A[1] - H[1],
    d0 = Math.hypot(dx, dy),
    m = B.l1 + B.l2 - 0.02,
    s = Math.max(1, d0 / m),
    l1 = B.l1 * s,
    l2 = B.l2 * s,
    d = Math.max(d0, Math.abs(l1 - l2) + 0.01),
    k = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)),
    t = Math.atan2(dx, dy) + k * bend;
  return [H[0] + sin(t) * l1, H[1] + cos(t) * l1];
}

/* Where every joint is. y grows downwards and the ground is at 0. */
function joints(B, P) {
  const f = P.f,
    far = [P.ff, P.fn].map((q, i) => [q[0], -q[1] - B.ank, q[2]]),
    lim = (B.l1 + B.l2) * 0.998;
  let hip = P.hip + P.y;
  const hw = B.hw * (1 - 0.72 * Math.abs(f)),
    hs = [hw, -hw];
  if (!P.air)
    far.forEach((a, i) => {
      const dx = Math.abs(a[0] - P.x - hs[i]);
      if (dx < lim) hip = Math.min(hip, Math.sqrt(lim * lim - dx * dx) - a[1] + 0.6);
    });
  const R = [P.x, -hip],
    lean = deg(P.lean),
    S = add(R, spin([0, -B.T], lean)),
    sw = sway(B, f),
    sh = [sw, -sw].map((x) => add(S, spin([x, 1.5], lean))),
    H = hs.map((x) => [R[0] + x, R[1] + 0.6]),
    side = f > 0.3 ? [1, 1] : [1, -1],
    K = far.map((a, i) => leg(H[i], a, B, side[i]));
  const arm = (o, [a, b, x, y]) => [o, add(o, [a, b]), add(o, [x, y]), Math.atan2(x - a, y - b) / D2R],
    hd = lean * 0.35 + deg(P.head),
    N = add(S, spin([f * 0.6, -0.6], lean)),
    HC = add(N, spin([f * 1.3, -B.neck - B.h], hd));
  return { R, lean, S, N, HC, hd, H, K, A: far, af: arm(sh[0], P.af), an: arm(sh[1], P.an), f };
}

export function drawActor(c, Q, s, ox, oy) {
  const { B, P, v, ac, k, x, lf } = Q;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  c.setTransform(s * k * lf, 0, 0, s * k, (x - ox) * s, -oy * s);
  c.globalAlpha = 1;
  if ('filter' in c) c.filter = 'none';
  const J = joints(B, P);
  if (v.shade) {
    const h = clamp(1 - P.y / 60, 0.25, 1),
      g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(0,0,0,${0.34 * h})`);
    g.addColorStop(0.6, `rgba(0,0,0,${0.2 * h})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.save();
    c.translate((J.A[0][0] + J.A[1][0]) / 2 + 1.5, 0.2);
    c.scale((13 + Math.abs(J.A[0][0] - J.A[1][0]) * 0.45) * h, 2.7);
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 1, 0, TAU);
    c.fill();
    c.restore();
  }
  if (P.rot) {
    const o = [J.R[0], J.R[1]];
    c.translate(...o);
    c.rotate(deg(P.rot));
    c.translate(-o[0], -o[1]);
  }
  (ac.body === 'robot' ? robot : person)(c, B, P, v, ac, J);
}

const LONG = new Set(['shirt', 'suit', 'hoodie', 'robe', 'coat']);
function hand(c, B, a, kind, fill, back) {
  const [, el, wr, w] = a,
    r = B.hand,
    p = add(wr, dir(w, r * 0.55));
  c.lineCap = 'round';
  if (kind === 1) {
    for (const [d, l] of [
      [-24, 1.72],
      [-7, 1.95],
      [9, 1.9],
      [25, 1.6],
    ])
      limb(c, add(p, dir(w + d * 1.6, r * 0.5)), add(p, dir(w + d, r * l)), r * 0.33, r * 0.27, fill);
    limb(c, p, add(p, dir(w + (back ? -62 : 62), r * 1.35)), r * 0.36, r * 0.3, fill);
    shape(c, fill, (q) => q.arc(p[0], p[1], r * 0.86, 0, TAU));
  } else if (kind === 3) {
    limb(c, p, add(p, dir(w, r * 2.4)), r * 0.38, r * 0.3, fill);
    shape(c, fill, (q) => q.arc(p[0], p[1], r * 0.86, 0, TAU));
  } else if (kind === 4) limb(c, add(wr, dir(w, r * 0.2)), add(wr, dir(w, r * 1.75)), r * 0.74, r * 0.5, fill);
  else {
    shape(c, fill, (q) => q.arc(p[0], p[1], r * (kind === 2 ? 1 : 0.9), 0, TAU));
    if (!kind) limb(c, add(p, dir(w, r * 0.3)), add(p, dir(w + 8, r * 1.15)), r * 0.62, r * 0.44, fill);
  }
}
function shoe(c, B, A, f, near, fill) {
  const t = near ? lerp(-1, 1, ss(0, 0.45, f)) : 1,
    l = lerp(4.2, 9, Math.abs(f)) * (B.an / 2.9),
    a = B.ank;
  c.save();
  c.translate(A[0], A[1]);
  c.scale(t < 0 ? -1 : 1, 1);
  c.rotate(-deg(A[2]));
  shape(c, fill, (q) => {
    q.moveTo(-B.an - 0.7, -1.2);
    q.lineTo(-B.an - 0.9, a - 0.9);
    q.quadraticCurveTo(-B.an - 0.9, a, -B.an, a);
    q.lineTo(l - 1, a);
    q.quadraticCurveTo(l + 0.4, a, l, a - 1.4);
    q.quadraticCurveTo(l - 0.8, a - 3.6, l * 0.45, a - 4);
    q.lineTo(B.an + 0.5, -1.4);
    q.closePath();
  });
  shape(c, 'rgba(0,0,0,.22)', (q) => {
    q.moveTo(-B.an - 0.85, a - 0.9);
    q.lineTo(l + 0.05, a - 0.9);
    q.quadraticCurveTo(l + 0.1, a, l - 1, a);
    q.lineTo(-B.an, a);
    q.quadraticCurveTo(-B.an - 0.9, a, -B.an - 0.85, a - 0.9);
  });
  c.restore();
}
function person(c, B, P, v, ac, J) {
  const { f, R, S, HC, K, A, H, lean, hd } = J,
    skin = v.skin,
    top = v.top,
    C = (x, d) => css(d ? mul(x, 0.8) : x),
    wear = ac.wear,
    long = LONG.has(wear),
    wt = 1 - 0.2 * Math.abs(f),
    hij = ac.hat === 'hijab',
    T = B.T,
    W = B.sh + 1.4,
    wb = B.base * (B.hw / 5),
    dx = f * 2.4;
  if (ac.cape === 'yes') {
    const w = P.air ? 1.8 : Math.min(1, Math.abs(P.an[2]) / 24 + 0.15),
      g = (i) => sin(P.t * (P.air ? 13 : 5) - i * 1.4) * (P.air ? 2.6 : 1.1) * w * i,
      a = add(S, spin([-W * 0.5, 1], lean)),
      b = add(S, spin([W * 0.42, 1], lean)),
      bk = -(4 + 9 * w) * ss(0, 0.6, f);
    shape(c, C(v.acc, 1), (q) => {
      q.moveTo(...a);
      q.bezierCurveTo(
        a[0] - 7 + bk * 0.4 + g(0.6),
        a[1] + 16,
        a[0] - 8 + bk + g(1),
        a[1] + 32,
        a[0] - 9 + bk * 1.5 + g(1.6),
        a[1] + 52,
      );
      q.quadraticCurveTo(R[0] + bk + g(1.4), a[1] + 56, b[0] + 5 + bk * 1.1 + g(1.5), a[1] + 51);
      q.bezierCurveTo(b[0] + 5 + bk * 0.6, a[1] + 30, b[0] + 2, a[1] + 14, ...b);
    });
  }
  if (P.seat) {
    const y = R[1] + B.th * 0.8,
      w = 11;
    shape(c, '#8a5a36', (q) =>
      q.roundRect ? q.roundRect(R[0] - w, y, w * 2, 3.2, 1.4) : q.rect(R[0] - w, y, w * 2, 3.2),
    );
    for (const d of [-1, 1]) limb(c, [R[0] + d * (w - 2.4), y + 2.4], [R[0] + d * (w - 0.8), -0.8], 1, 0.8, '#6f4628');
  }
  head0(c, B, P, v, ac, J);
  const armOf = (a, kind, isFar, tool) => {
    const sk = css(isFar ? tan(skin) : skin),
      tp = C(top, isFar),
      e1 = a[1],
      wr = a[2];
    if (tool) {
      const p = add(wr, dir(a[3], B.hand * 1.3));
      c.save();
      c.translate(...p);
      c.rotate(deg(-a[3]));
      shape(c, '#20242e', (q) => (q.roundRect ? q.roundRect(-3.4, -3.2, 3.2, 8.6, 0.8) : q.rect(-3.4, -3.2, 3.2, 8.6)));
      c.restore();
    }
    if (long) {
      limb(c, a[0], e1, B.ua, B.el, tp);
      limb(c, e1, at(e1, wr, 0.93), B.el, B.wr + 0.5, tp);
      if (wear === 'suit' || wear === 'shirt')
        limb(
          c,
          at(e1, wr, 0.9),
          at(e1, wr, 0.97),
          B.wr + 0.35,
          B.wr + 0.3,
          css(isFar ? [0.78, 0.8, 0.84, 1] : [0.96, 0.97, 1, 1]),
        );
      hand(c, B, a, kind, sk, isFar);
    } else {
      limb(c, a[0], e1, B.ua * 0.84, B.el * 0.9, sk);
      limb(c, e1, wr, B.el * 0.9, B.wr, sk);
      hand(c, B, a, kind, sk, isFar);
      if (wear === 'jebba') {
        const e2 = at(e1, wr, 0.3);
        limb(c, a[0], e1, B.ua + 0.8, B.el + 1.9, tp);
        limb(c, e1, e2, B.el + 1.9, B.el + 2.5, tp);
        ink(c, css(v.acc), 0.55, (q) => {
          const n0 = dir(a[3] + 90, B.el + 2.2);
          q.moveTo(e2[0] - n0[0], e2[1] - n0[1]);
          q.lineTo(e2[0] + n0[0], e2[1] + n0[1]);
        });
      } else limb(c, a[0], at(a[0], e1, 0.58), B.ua + 0.5, B.ua + 0.5, tp);
    }
  };
  if (!P.far) armOf(J.af, P.hf, 1);
  [0, 1].forEach((i) => {
    const isFar = !i,
      L0 = ac.legs === 'bare' ? 0 : 1,
      sk = css(isFar ? tan(skin) : skin),
      bt = C(v.bot, isFar),
      a = [A[i][0], A[i][1]];
    if (L0 && ac.legs === 'long') {
      limb(c, H[i], K[i], B.th, B.kn, bt);
      limb(c, K[i], at(K[i], a, 0.96), B.kn, B.an + 0.7, bt);
    } else {
      limb(c, H[i], K[i], B.th * 0.84, B.kn * 0.86, sk);
      limb(c, K[i], a, B.kn * 0.86, B.an * 0.8, sk);
      if (L0) limb(c, H[i], at(H[i], K[i], 0.74), B.th, B.kn + 1.2, bt);
      else limb(c, at(K[i], a, 0.78), a, B.an * 0.92, B.an * 0.92, C([0.97, 0.97, 0.98, 1], isFar));
    }
    shoe(c, B, A[i], f, i, C(v.shoe, isFar));
  });
  const skirt = (h0, out, fill) => {
    const y0 = R[1] - 5.4,
      y1 = h0,
      he = Math.max(wb * wt, B.hw * (1 - 0.72 * Math.abs(f)) + B.th) + 0.9,
      kx = J.K.map((p) => p[0]),
      ax = A.map((p) => p[0]),
      low = y1 > -14,
      xs = low ? ax : kx.map((q, i) => lerp(q, ax[i], clamp((y1 - J.K[i][1]) / Math.max(1, A[i][1] - J.K[i][1])))),
      l = Math.min(...xs, R[0]) - out,
      r = Math.max(...xs, R[0]) + out,
      kl = J.K[kx[0] < kx[1] ? 0 : 1],
      kr = J.K[kx[0] < kx[1] ? 1 : 0],
      u = (y) => clamp((y - R[1]) / (y1 - R[1])),
      lk = Math.min(kl[0] - B.kn - 0.9, lerp(R[0] - he, l, u(kl[1]))),
      rk = Math.max(kr[0] + B.kn + 0.9, lerp(R[0] + he, r, u(kr[1]))),
      sw = sin(P.t * 5) * 0.5 * clamp(Math.abs(P.an[2]) / 20);
    shape(c, fill, (q) => {
      q.moveTo(R[0] - wb * wt * 0.9, y0);
      if (low) {
        q.quadraticCurveTo(R[0] - he, y0 + 1.5, R[0] - he, R[1] + 1);
        q.arcTo(lk, kl[1], l + sw, y1 - 0.6, 9);
        q.lineTo(l + sw, y1 - 0.6);
      } else q.bezierCurveTo(R[0] - he - 0.4, y0 + 3.5, l - 0.4, lerp(y0, y1, 0.6), l + sw, y1 - 0.6);
      q.quadraticCurveTo((l + r) / 2 + sw, y1 + 2.2, r + sw, y1 - 0.6);
      if (low) {
        q.arcTo(rk, kr[1], R[0] + he, R[1] + 1, 9);
        q.lineTo(R[0] + he, R[1] + 1);
        q.quadraticCurveTo(R[0] + he, y0 + 1.5, R[0] + wb * wt * 0.9, y0);
      } else q.bezierCurveTo(r + 0.4, lerp(y0, y1, 0.6), R[0] + he + 0.4, y0 + 3.5, R[0] + wb * wt * 0.9, y0);
    });
  };
  if (wear === 'dress') skirt(Math.max(K[0][1], K[1][1]) + 3, 6, C(top));
  if (wear === 'robe') skirt(-B.ank - 2.4, 7.2, C(top));
  if (wear === 'jebba') skirt(-B.ank - 6, 8, C(top));
  if (wear === 'coat') {
    skirt(Math.max(K[0][1], K[1][1]) - 1, 5, C(top));
    ink(c, css(mul(top, 0.84)), 0.6, (q) => {
      q.moveTo(R[0] + dx, R[1]);
      q.lineTo((K[0][0] + K[1][0]) / 2 + dx * 0.5, Math.max(K[0][1], K[1][1]));
    });
  }
  /* chest */
  c.save();
  c.translate(...R);
  c.rotate(lean);
  const body = (q, o = 0) => {
    const w = W * wt + o,
      b = wb * wt + o,
      m = B.waist * Math.min(w, b * 1.12);
    q.moveTo(-b, 2.6);
    q.bezierCurveTo(-b, -5, -m, -T * 0.36, -w * 0.97, -T * 0.66);
    q.bezierCurveTo(-w * 1.02, -T * 0.86, -w * 0.98, -T + 0.6, -w * 0.56, -T - 0.7);
    q.lineTo(-2.7, -T - 1.9);
    q.lineTo(2.7, -T - 1.9);
    q.lineTo(w * 0.56, -T - 0.7);
    q.bezierCurveTo(w * 0.98, -T + 0.6, w * 1.02, -T * 0.86, w * 0.97, -T * 0.66);
    q.bezierCurveTo(m, -T * 0.36, b, -5, b, 2.6);
    q.quadraticCurveTo(0, 5.4, -b, 2.6);
  };
  shape(c, C(top), body);
  c.save();
  c.beginPath();
  body(c);
  c.clip();
  c.fillStyle = 'rgba(0,0,0,.11)';
  c.beginPath();
  c.ellipse(-W * 1.05 * wt - 2.2 + f * 1.5, -T * 0.45, W * 0.62, T, 0, 0, TAU);
  c.fill();
  const line = css(mul(top, dim(top) > 0.75 ? 0.82 : 0.72)),
    ac0 = css(v.acc);
  if (wear === 'tee' || wear === 'dress' || wear === 'robe')
    shape(c, C(skin), (q) => q.ellipse(dx * 0.5, -T - 1.6, 4, wear === 'tee' ? 2.6 : 3.6, 0, 0, TAU));
  if (wear === 'dress') {
    c.fillStyle = ac0;
    c.fillRect(-20, -T * 0.27, 40, 2.3);
  }
  if (wear === 'shirt') {
    ink(c, line, 0.5, (q) => {
      q.moveTo(dx, -T);
      q.lineTo(dx, 5);
    });
    for (let i = 0; i < 5; i++) shape(c, line, (q) => q.arc(dx + 0.1, -T * 0.82 + i * T * 0.19, 0.5, 0, TAU));
    if (ac.cape === 'yes') {
      c.fillStyle = ac0;
      c.fillRect(-20, -1.6, 40, 2.5);
      shape(c, '#ffd23f', (q) => {
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 1.7 : 4,
            a = (i / 10) * TAU - PI / 2;
          q.lineTo(dx + cos(a) * r, -T * 0.62 + sin(a) * r);
        }
      });
    }
  }
  if (wear === 'suit') {
    shape(c, '#f6f7fb', (q) => {
      q.moveTo(dx * 0.6 - 3.8, -T - 2);
      q.lineTo(dx * 0.6 + 3.8, -T - 2);
      q.lineTo(dx, -T * 0.38);
    });
    shape(c, ac0, (q) => {
      q.moveTo(dx * 0.8 - 1.1, -T - 0.6);
      q.lineTo(dx * 0.8 + 1.1, -T - 0.6);
      q.lineTo(dx + 0.75, -T * 0.84);
      q.lineTo(dx + 1.5, -T * 0.5);
      q.lineTo(dx, -T * 0.4);
      q.lineTo(dx - 1.5, -T * 0.5);
      q.lineTo(dx - 0.75, -T * 0.84);
    });
    for (const d of [-1, 1])
      shape(c, css(mul(top, 1.22)), (q) => {
        q.moveTo(dx * 0.6 + d * 3.8, -T - 2);
        q.lineTo(dx * 0.7 + d * 6.6, -T * 0.76);
        q.lineTo(dx * 0.8 + d * 4.6, -T * 0.7);
        q.lineTo(dx, -T * 0.36);
      });
    ink(c, line, 0.5, (q) => {
      q.moveTo(dx, -T * 0.36);
      q.lineTo(dx, 5);
    });
    for (const y of [0.26, 0.1]) shape(c, line, (q) => q.arc(dx + 1.3, -T * y, 0.6, 0, TAU));
  }
  if (wear === 'hoodie') {
    shape(c, css(mul(top, 0.86)), (q) => {
      q.moveTo(dx - 5.6, -T * 0.02);
      q.lineTo(dx - 4.2, -T * 0.3);
      q.lineTo(dx + 4.2, -T * 0.3);
      q.lineTo(dx + 5.6, -T * 0.02);
    });
    for (const d of [-1.3, 1.3])
      ink(c, '#fff', 0.5, (q) => {
        q.moveTo(dx * 0.7 + d, -T - 0.4);
        q.lineTo(dx * 0.8 + d * 1.15, -T * 0.74);
      });
    shape(c, ac0, (q) => q.arc(dx, -T * 0.55, 2.6, 0, TAU));
  }
  if (wear === 'coat') {
    shape(c, css(v.bot), (q) => {
      q.moveTo(dx * 0.6 - 3.6, -T - 2);
      q.lineTo(dx * 0.6 + 3.6, -T - 2);
      q.lineTo(dx + 1.6, 6);
      q.lineTo(dx - 1.6, 6);
    });
    for (const d of [-1, 1]) {
      shape(c, css(mul(top, 0.9)), (q) => {
        q.moveTo(dx * 0.6 + d * 3.4, -T - 2);
        q.lineTo(dx * 0.7 + d * 6.2, -T * 0.72);
        q.lineTo(dx + d * 2.2, -T * 0.5);
      });
      ink(c, line, 0.45, (q) => q.rect(dx + d * 5.6 - 1.7, -T * 0.22, 3.4, 3.4));
    }
    shape(c, ac0, (q) => q.rect(dx + 4.2, -T * 0.62, 2.6, 1.5));
  }
  if (wear === 'jebba') {
    ink(c, ac0, 1.5, (q) => {
      q.moveTo(dx * 0.8, -T - 1);
      q.lineTo(dx, -T * 0.12);
    });
    for (let i = 0; i < 6; i++)
      ink(c, ac0, 0.5, (q) => {
        const y = -T * 0.9 + i * T * 0.14;
        q.moveTo(dx * 0.8 - 2.2, y);
        q.lineTo(dx * 0.8 + 2.2, y);
      });
    ink(c, ac0, 0.7, (q) => q.ellipse(dx * 0.5, -T - 1.8, 4.2, 2.6, 0, 0, PI));
  }
  if (wear === 'vest') {
    const y = css(v.acc);
    shape(c, y, (q) => {
      q.moveTo(-20, 8);
      q.lineTo(-20, -T - 4);
      q.lineTo(dx * 0.6 - 3.2, -T - 4);
      q.lineTo(dx - 2, -T * 0.5);
      q.lineTo(dx - 1.6, 8);
    });
    shape(c, y, (q) => {
      q.moveTo(20, 8);
      q.lineTo(20, -T - 4);
      q.lineTo(dx * 0.6 + 3.2, -T - 4);
      q.lineTo(dx + 2, -T * 0.5);
      q.lineTo(dx + 1.6, 8);
    });
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.fillRect(-20, -T * 0.4, 18 + dx, 1.7);
    c.fillRect(dx + 2, -T * 0.4, 18, 1.7);
    c.fillRect(-20, -T * 0.16, 18 + dx, 1.7);
    c.fillRect(dx + 2, -T * 0.16, 18, 1.7);
  }
  c.restore();
  c.restore();
  if (wear === 'hoodie' && !hij) {
    c.save();
    c.translate(...J.N);
    c.rotate(lean);
    shape(c, css(mul(top, 0.84)), (q) => q.ellipse(-f * 1.5, -0.4, 6.4, 2.7, 0, 0, TAU));
    c.restore();
  }
  head1(c, B, P, v, ac, J);
  if (P.far) armOf(J.af, P.hf, 0, P.prop);
  armOf(J.an, P.hn, 0);
}

/* ---------- head ---------- */
const blob = (q, w, h) => {
  q.moveTo(0, -h);
  q.bezierCurveTo(w * 1.12, -h, w * 1.1, -h * 0.02, w * 0.95, h * 0.28);
  q.bezierCurveTo(w * 0.84, h * 0.8, w * 0.42, h, 0, h);
  q.bezierCurveTo(-w * 0.42, h, -w * 0.84, h * 0.8, -w * 0.95, h * 0.28);
  q.bezierCurveTo(-w * 1.1, -h * 0.02, -w * 1.12, -h, 0, -h);
};
const headAt = (c, J, f) => {
  c.save();
  c.translate(...J.HC);
  c.rotate(J.hd);
};
/* What hangs behind the body: long hair, a ponytail, the back of a hijab. */
function head0(c, B, P, v, ac, J) {
  const { w, h } = B,
    hc = css(mul(v.hair, 0.82)),
    f = J.f,
    sw = sin(P.t * 6) * clamp(Math.abs(P.an[2]) / 22) * 1.6 - f * 1.2,
    big = ac.hat === 'none' || ac.hat === 'crown';
  headAt(c, J);
  if (ac.hat === 'hijab')
    shape(c, css(mul(v.acc, 0.86)), (q) => {
      q.ellipse(-f * 1.2, 0.6, w * 1.2, h * 1.16, 0, 0, TAU);
    });
  else if (ac.hair === 'long')
    shape(c, hc, (q) => {
      q.moveTo(-w * 1.12, -h * 0.1);
      q.bezierCurveTo(-w * 1.3, h * 0.9, -w * 1.35 + sw * 0.6, h * 1.5, -w * 1.02 + sw, h * 2.05);
      q.quadraticCurveTo(0 + sw, h * 2.25, w * 0.9 + sw, h * 2);
      q.bezierCurveTo(w * 1.22 + sw * 0.5, h * 1.4, w * 1.2, h * 0.8, w * 1.08, -h * 0.1);
    });
  else if (ac.hair === 'tail')
    shape(c, hc, (q) => {
      q.moveTo(-w * 0.55, -h * 0.75);
      q.bezierCurveTo(-w * 1.9, -h * 0.9, -w * 2 + sw, h * 0.4, -w * 1.5 + sw * 2, h * 1.25);
      q.bezierCurveTo(-w * 1.2 + sw, h * 0.8, -w * 0.95, h * 0.3, -w * 0.7, -h * 0.1);
    });
  else if (ac.hair === 'afro' && big) shape(c, hc, (q) => q.ellipse(-f, -h * 0.28, w * 1.62, h * 1.34, 0, 0, TAU));
  else if (ac.hair === 'bun' && big) shape(c, hc, (q) => q.ellipse(-f * 5, -h * 1.16, w * 0.52, h * 0.42, 0, 0, TAU));
  c.restore();
}
function head1(c, B, P, v, ac, J) {
  const { w, h } = B,
    f = J.f,
    skin = v.skin,
    sk = css(skin),
    sd = css(tan(skin)),
    hc = css(v.hair),
    hd = css(mul(v.hair, dim(v.hair) > 0.6 ? 0.82 : 1.35)),
    fx = f * w * 0.36,
    hij = ac.hat === 'hijab',
    u = w / 8.6;
  if (!hij) {
    c.save();
    c.translate(...J.N);
    c.rotate(J.lean * 0.6 + J.hd * 0.4);
    shape(c, sd, (q) => {
      q.moveTo(-2.7 * u, -B.neck - 4);
      q.lineTo(-3 * u, 1);
      q.quadraticCurveTo(0, 3.6, 3 * u, 1);
      q.lineTo(2.7 * u, -B.neck - 4);
    });
    c.restore();
  }
  headAt(c, J);
  if (!hij)
    for (const d of [-1, 1]) {
      const k = d > 0 ? 1 - ss(0.25, 0.8, f) : 1;
      if (k > 0.05) {
        shape(c, d < 0 ? sk : sd, (q) =>
          q.ellipse(d * w * 0.99 + f * (d < 0 ? 1.6 : 0) * u, h * 0.12, 1.7 * u * k, 2.4 * u, 0, 0, TAU),
        );
        if (d < 0) ink(c, sd, 0.5 * u, (q) => q.arc(d * w * 0.99 + f * 1.6 * u, h * 0.12, 0.9 * u, -1.2, 1.5));
      }
    }
  shape(c, sk, (q) => blob(q, w, h));
  c.save();
  c.beginPath();
  blob(c, w, h);
  c.clip();
  c.fillStyle = 'rgba(0,0,0,.06)';
  c.beginPath();
  c.ellipse(-w * 1.1 + f * 2, h * 0.3, w * 0.7, h * 1.2, 0, 0, TAU);
  c.fill();
  c.restore();
  const nod = P.nod * u,
    ey = h * 0.06 + nod,
    my = h * 0.54 + nod * 0.8,
    ex = 3.55 * u,
    lx = P.look[0] * 0.75 * u,
    ly = P.look[1] * 0.7 * u,
    sm = P.smile,
    op = clamp(P.open),
    wide = P.wide || 0;
  c.globalAlpha = 0.2;
  for (const d of [-1, 1])
    shape(c, '#e8544a', (q) =>
      q.ellipse(fx + d * w * 0.56 * (d > 0 ? 1 - f * 0.22 : 1), h * 0.36 + nod, 1.7 * u, 1.15 * u, 0, 0, TAU),
    );
  c.globalAlpha = 1;
  if (ac.beard === 'full')
    shape(c, hc, (q) => {
      q.moveTo(-w * 0.99, h * 0.02);
      q.bezierCurveTo(-w * 0.98, h * 0.92, -w * 0.5, h * 1.22, fx * 0.4, h * 1.24);
      q.bezierCurveTo(w * 0.5, h * 1.22, w * 0.98, h * 0.92, w * 0.99, h * 0.02);
      q.bezierCurveTo(w * 0.86, h * 0.34, w * 0.62 + fx * 0.3, h * 0.3, fx + 2.6 * u, h * 0.36 + nod);
      q.quadraticCurveTo(fx, h * 0.3 + nod, fx - 2.6 * u, h * 0.36 + nod);
      q.bezierCurveTo(-w * 0.62 + fx * 0.3, h * 0.3, -w * 0.86, h * 0.34, -w * 0.99, h * 0.02);
    });
  for (const d of [-1, 1]) {
    // eyes and brows
    const x = fx + d * ex * (d > 0 ? 1 - f * 0.16 : 1),
      o = clamp(1 - P.lid) * (sm > 0.85 && !wide ? 0.86 : 1),
      rx = 1.12 * u * (1 + wide * 0.12),
      ry = 1.72 * u * (1 + wide * 0.2);
    if (wide) shape(c, '#fff', (q) => q.ellipse(x, ey, rx * 1.75, ry * 1.5, 0, 0, TAU));
    if (o < 0.16)
      ink(c, '#2a2026', 0.75 * u, (q) => {
        q.moveTo(x - rx * 1.2, ey);
        q.quadraticCurveTo(x, ey + 1.1 * u, x + rx * 1.2, ey);
      });
    else {
      shape(c, '#251d24', (q) => q.ellipse(x + lx, ey + ly, rx, ry * o, 0, 0, TAU));
      shape(c, 'rgba(255,255,255,.95)', (q) => q.arc(x + lx + 0.34 * u, ey + ly - 0.62 * u * o, 0.42 * u, 0, TAU));
      if (ac.body === 'woman')
        ink(c, '#251d24', 0.5 * u, (q) => {
          q.moveTo(x + lx + d * rx * 0.55, ey + ly - ry * o * 0.8);
          q.quadraticCurveTo(
            x + lx + d * rx * 1.1,
            ey + ly - ry * o * 0.8,
            x + lx + d * rx * 1.6,
            ey + ly - ry * o * 0.74,
          );
        });
    }
    const by = ey - 4.15 * u - P.brow * 1.2 * u,
      t = P.bt * 1.05 * u + 0.3 * u;
    ink(c, dim(v.hair) > 0.7 ? css(mul(v.hair, 0.74)) : hc, (ac.body === 'woman' ? 0.72 : 1.05) * u, (q) => {
      q.moveTo(x - d * 1.65 * u, by - t);
      q.quadraticCurveTo(x + d * 0.3 * u, by - 0.95 * u, x + d * 2 * u, by + t * 0.8 + 0.3 * u);
    });
  }
  ink(c, sd, 0.95 * u, (q) => {
    q.moveTo(fx + 0.5 * u, ey + 1.1 * u);
    q.quadraticCurveTo(fx + (1.1 + f * 1.5) * u, ey + 3.1 * u, fx + 0.2 * u, ey + 3.3 * u);
  });
  const mw = (2.35 + (sm > 0 ? sm * 0.75 : 0) + (P.wideM || 0) * 0.45) * u,
    mx = fx * 1.04; // mouth
  if (op > 0.07) {
    const oh = op * 4.3 * u,
      y0 = my - op * 0.8 * u,
      p = (q) => {
        q.moveTo(mx - mw, y0 - sm * 0.55 * u);
        q.quadraticCurveTo(mx, y0 + sm * 0.5 * u, mx + mw, y0 - sm * 0.55 * u);
        q.bezierCurveTo(mx + mw * 0.86, y0 + oh * 1.2, mx - mw * 0.86, y0 + oh * 1.2, mx - mw, y0 - sm * 0.55 * u);
      };
    shape(c, '#6e1a27', p);
    c.save();
    c.beginPath();
    p(c);
    c.clip();
    shape(c, '#e2686c', (q) => q.ellipse(mx, y0 + oh * 1.02, mw * 0.66, oh * 0.45, 0, 0, TAU));
    c.fillStyle = '#fff';
    c.fillRect(mx - mw, y0 - 2 * u, mw * 2, 2 * u + Math.min(oh * 0.26, 1 * u));
    c.restore();
  } else
    ink(
      c,
      ac.beard === 'full' ? '#7c2f33' : css([clamp(skin[0] * 0.66), clamp(skin[1] * 0.38), clamp(skin[2] * 0.38), 1]),
      0.8 * u,
      (q) => {
        q.moveTo(mx - mw, my - sm * 0.85 * u);
        q.quadraticCurveTo(mx, my + sm * 1.5 * u, mx + mw, my - sm * 0.85 * u);
      },
    );
  if (ac.beard !== 'none')
    shape(c, hc, (q) => {
      const y = my - 1.9 * u;
      q.moveTo(mx, y - 0.7 * u);
      q.bezierCurveTo(mx + 1.6 * u, y - 1.7 * u, mx + 3.6 * u, y - 0.3 * u, mx + 4.3 * u, y + 1.5 * u);
      q.quadraticCurveTo(mx + 2 * u, y + 1.4 * u, mx, y + 0.75 * u);
      q.quadraticCurveTo(mx - 2 * u, y + 1.4 * u, mx - 4.3 * u, y + 1.5 * u);
      q.bezierCurveTo(mx - 3.6 * u, y - 0.3 * u, mx - 1.6 * u, y - 1.7 * u, mx, y - 0.7 * u);
    });
  hairTop(c, w, h, f, fx, u, hc, hd, ac);
  hat(c, w, h, f, fx, u, v, ac);
  if (ac.eyes !== 'none') {
    const g = ac.eyes === 'sun',
      r = 2.95 * u;
    for (const d of [-1, 1]) {
      const x = fx + d * ex * (d > 0 ? 1 - f * 0.16 : 1) * 1.06,
        p = (q) =>
          q.roundRect
            ? q.roundRect(
                x - r * (d > 0 ? 1 - f * 0.14 : 1),
                ey - r * 0.82,
                r * 2 * (d > 0 ? 1 - f * 0.14 : 1),
                r * 1.72,
                r * 0.62,
              )
            : q.arc(x, ey, r, 0, TAU);
      if (g) {
        shape(c, '#16161d', p);
        ink(c, 'rgba(255,255,255,.3)', 0.5 * u, (q) => {
          q.moveTo(x - 1.3 * u, ey - 1.1 * u);
          q.lineTo(x - 0.2 * u, ey - 1.7 * u);
        });
      } else shape(c, 'rgba(255,255,255,.16)', p);
      ink(c, g ? '#16161d' : '#2c2a35', 0.62 * u, p);
    }
    ink(c, g ? '#16161d' : '#2c2a35', 0.62 * u, (q) => {
      q.moveTo(fx - ex * 1.06 + r * 0.9, ey - 0.5 * u);
      q.quadraticCurveTo(fx, ey - 1.2 * u, fx + ex - r * 0.82, ey - 0.5 * u);
      q.moveTo(fx - ex * 1.06 - r, ey - 0.5 * u);
      q.lineTo(-w * 0.96, ey - 0.3 * u);
    });
  }
  c.restore();
}
function hairTop(c, w, h, f, fx, u, hc, hd, ac) {
  if (ac.hat === 'hijab' || ac.hair === 'none') return;
  const covered = ac.hat !== 'none' && ac.hat !== 'crown',
    k = ac.hair,
    side = (q) => {
      for (const d of [-1, 1]) {
        q.moveTo(d * w * 1.02, -h * 0.42);
        q.lineTo(d * w * 1.05, h * 0.06);
        q.lineTo(d * w * 0.87 + (d < 0 ? f * 1.4 * u : 0), h * 0.02);
        q.lineTo(d * w * 0.8, -h * 0.42);
        q.closePath();
      }
    };
  if (covered) return shape(c, hc, side);
  if (k === 'curly') {
    shape(c, hc, (q) => {
      for (let i = 0; i < 9; i++) {
        const a = PI + 0.1 + ((PI - 0.2) * i) / 8,
          r = (2.9 + (i % 2) * 0.7) * u;
        q.moveTo(cos(a) * w * 0.98 + r, sin(a) * h * 0.9 - h * 0.06);
        q.arc(cos(a) * w * 0.98, sin(a) * h * 0.9 - h * 0.06, r, 0, TAU);
      }
      for (let i = 0; i < 5; i++) {
        const x = lerp(-w * 0.72, w * 0.72, i / 4) + fx * 0.35,
          r = 2.8 * u;
        q.moveTo(x + r, -h * 0.68);
        q.arc(x, -h * 0.68 + Math.abs(i - 2) * 0.7 * u, r, 0, TAU);
      }
    });
    return;
  }
  if (k === 'spiky') {
    shape(c, hc, (q) => {
      q.moveTo(-w * 1.03, h * 0.04);
      q.lineTo(-w * 1.2, -h * 0.52);
      q.lineTo(-w * 0.95, -h * 0.5);
      q.lineTo(-w * 1.02, -h * 1.08);
      q.lineTo(-w * 0.58, -h * 0.92);
      q.lineTo(-w * 0.34, -h * 1.42);
      q.lineTo(-w * 0.02, -h * 1.02);
      q.lineTo(w * 0.36, -h * 1.44);
      q.lineTo(w * 0.56, -h * 0.95);
      q.lineTo(w * 1.04, -h * 1.08);
      q.lineTo(w * 0.96, -h * 0.5);
      q.lineTo(w * 1.16, -h * 0.5);
      q.lineTo(w * 1.03, h * 0.02);
      q.lineTo(w * 0.88, -h * 0.34);
      q.lineTo(w * 0.5 + fx * 0.4, -h * 0.42);
      q.lineTo(w * 0.2 + fx * 0.4, -h * 0.62);
      q.lineTo(-w * 0.1 + fx * 0.4, -h * 0.4);
      q.lineTo(-w * 0.4 + fx * 0.4, -h * 0.64);
      q.lineTo(-w * 0.7, -h * 0.4);
      q.lineTo(-w * 0.88, h * 0.02);
    });
    return;
  }
  const over = (q) => {
    q.moveTo(-w * 1.04, h * 0.06);
    q.bezierCurveTo(-w * 1.3, -h * 1.5, w * 1.3, -h * 1.54, w * 1.04, h * 0.02);
  };
  if (k === 'afro') {
    shape(c, hc, (q) => {
      over(q);
      q.lineTo(w * 0.9, -h * 0.28);
      q.quadraticCurveTo(fx * 0.5, -h * 0.78, -w * 0.9, -h * 0.26);
    });
    return;
  }
  if (k === 'side') {
    shape(c, hc, (q) => {
      over(q);
      q.lineTo(w * 0.9, -h * 0.2);
      q.bezierCurveTo(w * 0.84, -h * 0.5, w * 0.5 + fx * 0.3, -h * 0.5, w * 0.1 + fx * 0.3, -h * 0.52);
      q.bezierCurveTo(-w * 0.3 + fx * 0.3, -h * 0.5, -w * 0.55, -h * 0.62, -w * 0.52, -h * 0.78);
      q.bezierCurveTo(-w * 0.74, -h * 0.5, -w * 0.84, -h * 0.3, -w * 0.88, h * 0.04);
    });
    ink(c, hd, 0.55 * u, (q) => {
      q.moveTo(-w * 0.5, -h * 0.8);
      q.bezierCurveTo(-w * 0.1, -h * 0.72, w * 0.45, -h * 0.8, w * 0.8, -h * 0.5);
    });
    return;
  }
  if (k === 'long' || k === 'bun' || k === 'tail') {
    shape(c, hc, (q) => {
      over(q);
      if (k === 'long') {
        q.lineTo(w * 1.12, h * 0.62);
        q.quadraticCurveTo(w * 0.92, h * 0.3, w * 0.88, -h * 0.1);
      } else q.lineTo(w * 0.92, -h * 0.06);
      q.bezierCurveTo(w * 0.7, -h * 0.42, w * 0.34 + fx * 0.4, -h * 0.6, w * 0.12 + fx * 0.4, -h * 0.8);
      q.bezierCurveTo(-w * 0.1 + fx * 0.3, -h * 0.5, -w * 0.66, -h * 0.4, -w * 0.86, -h * 0.04);
      if (k === 'long') q.quadraticCurveTo(-w * 0.94, h * 0.3, -w * 1.14, h * 0.7);
    });
    ink(c, hd, 0.5 * u, (q) => {
      q.moveTo(w * 0.12 + fx * 0.4, -h * 0.82);
      q.quadraticCurveTo(-w * 0.5, -h * 0.72, -w * 0.82, -h * 0.28);
    });
    if (k === 'tail') shape(c, css([0.95, 0.3, 0.4, 1]), (q) => q.arc(-w * 0.66, -h * 0.7, 1.3 * u, 0, TAU));
    return;
  }
  shape(c, hc, (q) => {
    over(q);
    q.lineTo(w * 0.92, -h * 0.22);
    q.bezierCurveTo(w * 0.82, -h * 0.48, w * 0.4 + fx * 0.4, -h * 0.52, fx * 0.5, -h * 0.54);
    q.bezierCurveTo(-w * 0.4 + fx * 0.4, -h * 0.52, -w * 0.8, -h * 0.5, -w * 0.9, h * 0.02);
  });
}
function hat(c, w, h, f, fx, u, v, ac) {
  const a = css(v.acc),
    d = css(mul(v.acc, 0.78));
  switch (ac.hat) {
    case 'hijab':
      shape(c, a, (q) => {
        q.ellipse(-f * 0.6, 0.2 * u, w * 1.17, h * 1.13, 0, 0, TAU);
        q.ellipse(fx * 0.55, h * 0.1, w * 0.87, h * 0.84, 0, TAU, 0, true);
      });
      shape(c, a, (q) => {
        q.moveTo(-w * 1.02, h * 0.42);
        q.bezierCurveTo(-w * 1.25, h * 1.2, -w * 1.3, h * 1.55, -w * 1.18, h * 1.75);
        q.bezierCurveTo(-w * 0.5, h * 2.2, w * 0.6, h * 2.2, w * 1.2, h * 1.7);
        q.bezierCurveTo(w * 1.24, h * 1.4, w * 1.2, h * 1.1, w * 0.98, h * 0.42);
        q.bezierCurveTo(w * 0.72, h * 1.16, -w * 0.66 + fx * 0.4, h * 1.2, -w * 1.02, h * 0.42);
      });
      ink(c, d, 0.55 * u, (q) => {
        q.moveTo(-w * 0.86, h * 0.72);
        q.bezierCurveTo(-w * 0.4, h * 1.35, w * 0.3, h * 1.5, w * 1.08, h * 1.42);
        q.moveTo(-w * 0.98, h * 1.02);
        q.bezierCurveTo(-w * 0.6, h * 1.6, w * 0.1, h * 1.85, w * 0.8, h * 1.86);
        q.moveTo(-w * 0.3 + fx * 0.3, -h * 0.84);
        q.quadraticCurveTo(-w * 0.92, -h * 0.55, -w * 0.96, h * 0.1);
      });
      break;
    case 'chechia':
      shape(c, a, (q) => {
        q.moveTo(-w * 0.93, -h * 0.42);
        q.bezierCurveTo(-w * 0.96, -h * 0.9, -w * 0.88, -h * 1.22, -w * 0.72, -h * 1.3);
        q.quadraticCurveTo(0, -h * 1.46, w * 0.72, -h * 1.3);
        q.bezierCurveTo(w * 0.88, -h * 1.22, w * 0.96, -h * 0.9, w * 0.93, -h * 0.42);
        q.quadraticCurveTo(0, -h * 0.64, -w * 0.93, -h * 0.42);
      });
      ink(c, d, 0.7 * u, (q) => {
        q.moveTo(-w * 0.92, -h * 0.5);
        q.quadraticCurveTo(0, -h * 0.72, w * 0.92, -h * 0.5);
      });
      ink(c, '#1a1a1f', 0.7 * u, (q) => {
        q.moveTo(0, -h * 1.38);
        q.lineTo(0.3 * u, -h * 1.52);
      });
      break;
    case 'cap':
      shape(c, a, (q) => {
        q.moveTo(-w * 1.03, -h * 0.3);
        q.bezierCurveTo(-w * 1.12, -h * 1.3, w * 1.12, -h * 1.34, w * 1.03, -h * 0.34);
        q.quadraticCurveTo(0, -h * 0.58, -w * 1.03, -h * 0.3);
      });
      shape(c, d, (q) => {
        const s = f >= 0 ? 1 : -1;
        q.moveTo(fx - w * 0.72 * (1 - Math.abs(f) * 0.6), -h * 0.43);
        q.quadraticCurveTo(
          fx + s * w * (0.3 + Math.abs(f)),
          -h * 0.7,
          fx + s * w * (0.72 + Math.abs(f) * 0.62),
          -h * 0.26,
        );
        q.quadraticCurveTo(fx + s * w * 0.3, -h * 0.34, fx - w * 0.72 * (1 - Math.abs(f) * 0.6), -h * 0.43);
      });
      shape(c, d, (q) => q.arc(0, -h * 1.08, 0.9 * u, 0, TAU));
      break;
    case 'helmet':
      shape(c, a, (q) => {
        q.moveTo(-w * 1.06, -h * 0.4);
        q.bezierCurveTo(-w * 1.14, -h * 1.5, w * 1.14, -h * 1.5, w * 1.06, -h * 0.4);
      });
      shape(c, d, (q) =>
        q.roundRect
          ? q.roundRect(-w * 1.22 + f * 1.4 * u, -h * 0.5, w * 2.48, 1.7 * u, 0.85 * u)
          : q.rect(-w * 1.22, -h * 0.5, w * 2.44, 1.7 * u),
      );
      shape(c, 'rgba(255,255,255,.35)', (q) =>
        q.roundRect
          ? q.roundRect(-1.4 * u + fx * 0.4, -h * 1.24, 2.8 * u, h * 0.74, 1.3 * u)
          : q.rect(-1.4 * u, -h * 1.24, 2.8 * u, h * 0.74),
      );
      break;
    case 'crown':
      shape(c, '#f3c53c', (q) => {
        q.moveTo(-w * 0.86, -h * 0.62);
        q.lineTo(-w * 0.98, -h * 1.42);
        q.lineTo(-w * 0.5, -h * 1.08);
        q.lineTo(0, -h * 1.62);
        q.lineTo(w * 0.5, -h * 1.08);
        q.lineTo(w * 0.98, -h * 1.42);
        q.lineTo(w * 0.86, -h * 0.62);
        q.quadraticCurveTo(0, -h * 0.84, -w * 0.86, -h * 0.62);
      });
      for (const [x, y, k] of [
        [-0.98, 1.42, '#e0352f'],
        [0, 1.62, '#2f9fe0'],
        [0.98, 1.42, '#e0352f'],
        [0, 1, '#e0352f'],
      ])
        shape(c, k, (q) => q.arc(x * w, -y * h, 1 * u, 0, TAU));
      break;
  }
}

/* ---------- robot ---------- */
function robot(c, B, P, v, ac, J) {
  const { f, R, S, HC, K, A, H, lean, hd } = J,
    C = (x, d) => css(d ? mul(x, 0.78) : x),
    rr = (q, x, y, w, h, r) => (q.roundRect ? q.roundRect(x, y, w, h, r) : q.rect(x, y, w, h)),
    joint = (p, r, d) => {
      shape(c, C(v.hair, d), (q) => q.arc(p[0], p[1], r, 0, TAU));
      shape(c, C(v.acc, d), (q) => q.arc(p[0], p[1], r * 0.4, 0, TAU));
    };
  const armOf = (a, kind, d) => {
    limb(c, a[0], a[1], B.ua * 0.8, B.ua * 0.8, C(v.bot, d));
    limb(c, at(a[1], a[2], 0.12), a[2], B.wr, B.wr + 0.7, C(v.top, d));
    joint(a[0], 3.3, d);
    joint(a[1], 2.5, d);
    const w = a[3],
      p = add(a[2], dir(w, 1.6));
    for (const s of kind === 2 ? [-14, 14] : kind === 3 ? [0] : [-34, 34])
      limb(c, p, add(p, dir(w + s, kind === 3 ? 6 : 4.4)), 1.15, 0.9, C(v.hair, d));
    shape(c, C(v.hair, d), (q) => q.arc(p[0], p[1], 2, 0, TAU));
  };
  if (!P.far) armOf(J.af, P.hf, 1);
  [0, 1].forEach((i) => {
    const d = !i,
      a = [A[i][0], A[i][1]];
    limb(c, H[i], K[i], B.th * 0.8, B.th * 0.8, C(v.bot, d));
    limb(c, at(K[i], a, 0.1), a, B.an, B.an + 0.6, C(v.top, d));
    joint(K[i], 2.9, d);
    shoe(c, B, A[i], f, i, C(v.shoe, d));
  });
  if (P.seat) shape(c, '#6b7688', (q) => rr(q, R[0] - 10, R[1] + 2.4, 20, -R[1] - 2.4, 2));
  c.save();
  c.translate(...R);
  c.rotate(lean);
  const T = B.T,
    w = 1 - 0.16 * Math.abs(f),
    dx = f * 2.4;
  shape(c, C(v.hair), (q) => rr(q, -5.6 * w, -3, 11.2 * w, 7, 3));
  shape(c, C(v.top), (q) => rr(q, -11.6 * w, -T - 1.4, 23.2 * w, T - 1, 6.5));
  shape(c, 'rgba(0,0,0,.08)', (q) => rr(q, -11.6 * w, -T - 1.4, 5.4 * w, T - 1, 5));
  shape(c, C(v.bot), (q) => rr(q, dx - 6, -T * 0.78, 12, T * 0.42, 2.4));
  const g = 0.55 + 0.45 * sin(P.t * 4);
  shape(c, css(lite(v.acc, 0.3 * g)), (q) => q.arc(dx, -T * 0.57, 2.8, 0, TAU));
  for (let i = 0; i < 3; i++)
    shape(c, i / 3 <= g ? css(v.acc) : 'rgba(255,255,255,.25)', (q) =>
      rr(q, dx - 4.6 + i * 3.4, -T * 0.24, 2.4, 1.6, 0.7),
    );
  c.restore();
  c.save();
  c.translate(...J.N);
  c.rotate(J.hd * 0.5);
  shape(c, C(v.hair), (q) => rr(q, -2.4, -B.neck - 2, 4.8, B.neck + 3, 1));
  c.restore();
  c.save();
  c.translate(...HC);
  c.rotate(hd);
  const W = B.w,
    h = B.h,
    fx = f * 2.2,
    lvl = clamp(P.open);
  ink(c, C(v.hair), 1, (q) => {
    q.moveTo(-f, -h);
    q.lineTo(-f + sin(P.t * 5) * 0.5, -h - 4.6);
  });
  shape(c, css(lite(v.acc, 0.25 * g)), (q) => q.arc(-f + sin(P.t * 5) * 0.5, -h - 5.4, 1.7, 0, TAU));
  for (const d of [-1, 1]) shape(c, C(v.hair), (q) => rr(q, d * W - 1.6 - f * 0.6, -2.6, 3.2, 5.4, 1.4));
  shape(c, C(v.skin), (q) => rr(q, -W, -h, W * 2, h * 2, 5.4));
  shape(c, '#17202c', (q) => rr(q, -W * 0.82 + fx, -h * 0.66, W * 1.64, h * 1.32, 3.8));
  const e0 = clamp(1 - P.lid),
    ey = -h * 0.1 + P.nod,
    col0 = css(v.acc);
  c.fillStyle = col0;
  for (const d of [-1, 1]) {
    const x = fx + d * 3.7 + P.look[0],
      y = ey + P.look[1];
    if (e0 < 0.2) shape(c, col0, (q) => rr(q, x - 1.8, y - 0.4, 3.6, 0.8, 0.4));
    else if (P.smile > 0.9 && P.lid < 0.1) ink(c, col0, 1.1, (q) => q.arc(x, y + 0.8, 1.8, PI * 1.08, PI * 1.92));
    else if (P.bt < -0.5)
      shape(c, col0, (q) => {
        q.moveTo(x - d * 1.9, y - 0.2);
        q.lineTo(x + d * 1.9, y - 1.8);
        q.lineTo(x + d * 1.9, y + 1.8);
        q.lineTo(x - d * 1.9, y + 1.8);
      });
    else shape(c, col0, (q) => rr(q, x - 1.55, y - 2 * e0, 3.1, 4 * e0, 1.5));
  }
  if (lvl > 0.07)
    for (let i = -3; i <= 3; i++) {
      const z = 0.5 + lvl * 2.6 * Math.abs(sin(P.t * 23 + i * 1.7));
      shape(c, col0, (q) => rr(q, fx + i * 1.35 - 0.45, h * 0.34 - z / 2, 0.9, z, 0.4));
    }
  else
    ink(c, col0, 0.8, (q) => {
      q.moveTo(fx - 2.7, h * 0.33 - P.smile * 0.7);
      q.quadraticCurveTo(fx, h * 0.33 + P.smile * 1.4, fx + 2.7, h * 0.33 - P.smile * 0.7);
    });
  c.restore();
  if (P.far) armOf(J.af, P.hf, 0);
  armOf(J.an, P.hn, 0);
}
