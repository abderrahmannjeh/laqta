// Shared helpers: maths, matrices, colour, easing, noise, ids, DOM and time formatting.
import { tr, ltr } from './text.js';

export const TAU = Math.PI * 2,
  D2R = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, u) => a + (b - a) * u;
export const mod = (a, n) => ((a % n) + n) % n;
export const round = (x, d = 2) => {
  const k = 10 ** d;
  return Math.round(x * k) / k;
};
export const copy = (o) => (o === undefined ? o : JSON.parse(JSON.stringify(o)));

let seq = 0;
export const uid = () =>
  Date.now().toString(36).slice(-5) + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36);

/* ---------- 4x4 matrices, column-major; y points down, z points into the screen ---------- */
export const m4 = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  t: (x, y, z = 0) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  s: (x, y, z = 1) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  rx(a) {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
  },
  ry(a) {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  },
  rz(a) {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  },
  p: (m, x, y, z = 0) => [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
    m[3] * x + m[7] * y + m[11] * z + m[15],
  ],
  inv(m) {
    const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
    const b00 = a00 * a11 - a01 * a10,
      b01 = a00 * a12 - a02 * a10,
      b02 = a00 * a13 - a03 * a10,
      b03 = a01 * a12 - a02 * a11,
      b04 = a01 * a13 - a03 * a11,
      b05 = a02 * a13 - a03 * a12,
      b06 = a20 * a31 - a21 * a30,
      b07 = a20 * a32 - a22 * a30,
      b08 = a20 * a33 - a23 * a30,
      b09 = a21 * a32 - a22 * a31,
      b10 = a21 * a33 - a23 * a31,
      b11 = a22 * a33 - a23 * a32;
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (Math.abs(d) < 1e-14) return null;
    d = 1 / d;
    return [
      (a11 * b11 - a12 * b10 + a13 * b09) * d,
      (a02 * b10 - a01 * b11 - a03 * b09) * d,
      (a31 * b05 - a32 * b04 + a33 * b03) * d,
      (a22 * b04 - a21 * b05 - a23 * b03) * d,
      (a12 * b08 - a10 * b11 - a13 * b07) * d,
      (a00 * b11 - a02 * b08 + a03 * b07) * d,
      (a32 * b02 - a30 * b05 - a33 * b01) * d,
      (a20 * b05 - a22 * b02 + a23 * b01) * d,
      (a10 * b10 - a11 * b08 + a13 * b06) * d,
      (a01 * b08 - a00 * b10 - a03 * b06) * d,
      (a30 * b04 - a31 * b02 + a33 * b00) * d,
      (a21 * b02 - a20 * b04 - a23 * b00) * d,
      (a11 * b07 - a10 * b09 - a12 * b06) * d,
      (a00 * b09 - a01 * b07 + a02 * b06) * d,
      (a31 * b01 - a30 * b03 - a32 * b00) * d,
      (a20 * b03 - a21 * b01 + a22 * b00) * d,
    ];
  },
};

/* The z=0 plane of a layer seen through its matrix is a homography: used for hit tests and gizmos. */
export const plane = (m) => [m[0], m[4], m[12], m[1], m[5], m[13], m[3], m[7], m[15]];
export const applyH = (h, x, y) => {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w, w];
};
export function invH(h) {
  const [a, b, c, d, e, f, g, i, j] = h,
    A = e * j - f * i,
    B = f * g - d * j,
    C = d * i - e * g,
    det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  return [A, c * i - b * j, b * f - c * e, B, a * j - c * g, c * d - a * f, C, b * g - a * i, a * e - b * d].map(
    (v) => v / det,
  );
}

/* ---------- easing ---------- */
export function bez(x1, y1, x2, y2, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1,
    bx = 3 * (x2 - x1) - cx,
    ax = 1 - cx - bx,
    cy = 3 * y1,
    by = 3 * (y2 - y1) - cy,
    ay = 1 - cy - by;
  let t = x;
  for (let i = 0; i < 6; i++) {
    const e = ((ax * t + bx) * t + cx) * t - x,
      d = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(e) < 1e-6) return ((ay * t + by) * t + cy) * t;
    if (Math.abs(d) < 1e-6) break;
    t -= e / d;
  }
  let lo = 0,
    hi = 1;
  t = x;
  for (let i = 0; i < 24; i++) {
    const e = ((ax * t + bx) * t + cx) * t;
    if (Math.abs(e - x) < 1e-6) break;
    if (e < x) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return ((ay * t + by) * t + cy) * t;
}
/* name -> [out handle, in handle] in unit space */
export const EASES = {
  linear: [
    [1 / 3, 1 / 3],
    [2 / 3, 2 / 3],
  ],
  ease: [
    [0.33, 0],
    [0.67, 1],
  ],
  easeIn: [
    [0.42, 0],
    [0.9, 0.9],
  ],
  easeOut: [
    [0.1, 0.1],
    [0.58, 1],
  ],
  strong: [
    [0.83, 0],
    [0.17, 1],
  ],
  snap: [
    [0.05, 0.85],
    [0.1, 1],
  ],
  back: [
    [0.34, 1.56],
    [0.64, 1],
  ],
  antic: [
    [0.6, -0.38],
    [0.4, 1.3],
  ],
};

/* ---------- random and noise (deterministic, so every render of a frame is identical) ---------- */
export const hash = (a, b = 0) => {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x3c6ef372, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 13;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
export const noise1 = (x, seed = 0) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * f * (f * (f * 6 - 15) + 10);
  return lerp(hash(i, seed), hash(i + 1, seed), u) * 2 - 1;
};
export const strSeed = (s) => {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h;
};

/* ---------- colour: [r,g,b,a] with 0..1 channels ---------- */
export const hex = (c) =>
  '#' +
  c
    .slice(0, 3)
    .map((v) =>
      Math.round(clamp(v) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
export const rgb = (h) => {
  h = h.replace('#', '');
  if (h.length === 3) h = [...h].map((x) => x + x).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [
    ((n >> 16) & 255) / 255,
    ((n >> 8) & 255) / 255,
    (n & 255) / 255,
    h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1,
  ];
};
export const css = (c) =>
  `rgba(${Math.round(clamp(c[0]) * 255)},${Math.round(clamp(c[1]) * 255)},${Math.round(clamp(c[2]) * 255)},${round(c[3] ?? 1, 3)})`;

/* ---------- time ---------- */
export const frameOf = (t, fps) => Math.round(t * fps);
export const snapT = (t, fps) => Math.round(t * fps) / fps;
export function timecode(t, fps) {
  const n = Math.max(0, frameOf(t, fps)),
    F = Math.round(fps),
    p = (v, l = 2) => String(v).padStart(l, '0');
  const s = Math.floor(n / F);
  return `${p(Math.floor(s / 3600), 1)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(n % F)}`;
}
export function parseTime(str, fps) {
  const p = str.trim().split(/[:;.]/).map(Number);
  if (p.some(isNaN)) return null;
  if (p.length === 1) return p[0] / fps; // a bare number is a frame number
  const f = p.pop();
  let s = 0;
  for (const v of p) s = s * 60 + v;
  return s + f / fps;
}

/* ---------- DOM ---------- */
const SAID = new Set(['title', 'aria-label', 'placeholder', 'alt']);
export function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.'),
    e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  if (attrs)
    for (const k in attrs) {
      const v = SAID.has(k) ? tr(attrs[k]) : attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html')
        e.innerHTML = v; // only ever used with our own constant markup
      else if (k === 'style' && typeof v === 'object')
        for (const s in v) s.startsWith('--') ? e.style.setProperty(s, v[s]) : (e.style[s] = v[s]);
      else if (k in e && typeof v !== 'string') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
  /* Texts of the program appear in the chosen language; names and words typed by the person (dir="auto") are left alone. */
  const own = attrs?.dir === 'auto';
  for (const k of kids.flat(3)) if (k !== null && k !== undefined && k !== false) e.append(own ? k : ltr(tr(k)));
  return e;
}
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* Pointer drag with capture. start(e) may return false to refuse; move gets deltas from the start point. */
export function drag(el, start, move, end) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 && e.pointerType === 'mouse') return;
    const st = start(e);
    if (st === false) return;
    const x0 = e.clientX,
      y0 = e.clientY;
    let moved = false;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    const mv = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - x0,
        dy = ev.clientY - y0;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      move(ev, dx, dy, st);
    };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      end && end(ev, moved, st);
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
}

export const emitter = () => {
  const m = {};
  return {
    on(k, f) {
      (m[k] ||= []).push(f);
    },
    emit(k, a) {
      (m[k] || []).forEach((f) => f(a));
    },
  };
};
export const debounce = (f, ms) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => f(...a), ms);
  };
};
export const bytes = (n) =>
  n < 1e3
    ? n + ' B'
    : n < 1e6
      ? round(n / 1e3, 0) + ' KB'
      : n < 1e9
        ? round(n / 1e6, 1) + ' MB'
        : round(n / 1e9, 2) + ' GB';
export const isTyping = () => {
  const a = document.activeElement;
  return (
    a &&
    (a.isContentEditable ||
      a.tagName === 'TEXTAREA' ||
      a.tagName === 'SELECT' ||
      (a.tagName === 'INPUT' && !/^(range|checkbox|radio|button|color)$/.test(a.type)))
  );
};
