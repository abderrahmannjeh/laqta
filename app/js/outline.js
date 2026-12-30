// From pixels to outlines: marching squares on the alpha channel, line simplification, and fitting smooth bezier paths.
import { clamp } from './util.js';

/* Closed loops around everything with alpha >= level. Points are pixel positions; the solid side is on the right of the direction of travel. */
export function contours(a, W, H, level = 127.5) {
  const w = W + 1,
    next = new Int32Array(2 * w * (H + 1)).fill(-1),
    at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : a[y * W + x]),
    h = (x, y) => 2 * ((y + 1) * w + x + 1),
    v = (x, y) => h(x, y) + 1,
    starts = [];
  for (let y = -1; y < H; y++) {
    let p = 0,
      q = 0; // left column of the cell
    for (let x = -1; x < W; x++) {
      const b = at(x + 1, y) >= level ? 1 : 0,
        c = at(x + 1, y + 1) >= level ? 1 : 0,
        k = (p << 3) | (b << 2) | (c << 1) | q;
      p = b;
      q = c;
      if (!k || k === 15) continue;
      const T = h(x, y),
        B = h(x, y + 1),
        L = v(x, y),
        R = v(x + 1, y),
        go = (s, e) => {
          next[s] = e;
          starts.push(s);
        };
      switch (k) {
        case 8:
          go(T, L);
          break;
        case 4:
          go(R, T);
          break;
        case 2:
          go(B, R);
          break;
        case 1:
          go(L, B);
          break;
        case 12:
          go(R, L);
          break;
        case 6:
          go(B, T);
          break;
        case 3:
          go(L, R);
          break;
        case 9:
          go(T, B);
          break;
        case 14:
          go(B, L);
          break;
        case 13:
          go(R, B);
          break;
        case 11:
          go(T, R);
          break;
        case 7:
          go(L, T);
          break;
        case 10:
          go(T, L);
          go(B, R);
          break;
        case 5:
          go(R, T);
          go(L, B);
          break;
      }
    }
  }
  const pos = (e) => {
    const o = e >> 1,
      y = Math.floor(o / w) - 1,
      x = (o % w) - 1,
      p = at(x, y);
    if (e & 1) {
      const q = at(x, y + 1),
        t = (level - p) / (q - p || 1);
      return [x + 0.5, y + 0.5 + clamp(t)];
    }
    const q = at(x + 1, y),
      t = (level - p) / (q - p || 1);
    return [x + 0.5 + clamp(t), y + 0.5];
  };
  const out = [];
  for (const s of starts) {
    if (next[s] < 0) continue;
    const loop = [];
    let e = s;
    while (next[e] >= 0) {
      loop.push(pos(e));
      const n = next[e];
      next[e] = -1;
      e = n;
    }
    if (loop.length > 2) out.push(loop);
  }
  return out;
}
/* The horizontal edge right of column x and the left edge of the next cell share a slot, so ids stay unique inside (W+1) x (H+1) x 2. */

export const area = (P) => {
  let s = 0;
  for (let i = 0, n = P.length; i < n; i++) {
    const a = P[i],
      b = P[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};

/* Douglas-Peucker on a closed loop. */
export function simplify(P, tol = 0.35) {
  const n = P.length;
  if (n < 5) return P;
  let far = 0,
    m = 0;
  for (let i = 1; i < n; i++) {
    const d = (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2;
    if (d > m) {
      m = d;
      far = i;
    }
  }
  const keep = new Uint8Array(n + 1);
  keep[0] = keep[far] = keep[n] = 1;
  const at = (i) => P[i % n],
    st = [
      [0, far],
      [far, n],
    ];
  while (st.length) {
    const [a, b] = st.pop();
    if (b - a < 2) continue;
    const p = at(a),
      q = at(b),
      dx = q[0] - p[0],
      dy = q[1] - p[1],
      l = Math.hypot(dx, dy) || 1;
    let k = -1,
      w = tol;
    for (let i = a + 1; i < b; i++) {
      const r = at(i),
        d = l < 1e-6 ? Math.hypot(r[0] - p[0], r[1] - p[1]) : Math.abs((r[0] - p[0]) * dy - (r[1] - p[1]) * dx) / l;
      if (d > w) {
        w = d;
        k = i;
      }
    }
    if (k > 0) {
      keep[k] = 1;
      st.push([a, k], [k, b]);
    }
  }
  const o = [];
  for (let i = 0; i < n; i++) if (keep[i]) o.push(P[i]);
  return o.length > 2 ? o : P;
}

/* Fit cubic curves through a closed loop (Schneider), cutting at corners. Returns a path {c, v, i, o}. */
export function fitLoop(P, tol = 0.8, corner = 50) {
  const n = P.length,
    S = simplify(P, 0.5),
    idx = new Map(P.map((p, i) => [p, i])),
    cuts = [],
    cs = Math.cos((corner * Math.PI) / 180);
  S.forEach((p, i) => {
    const a = S[(i + S.length - 1) % S.length],
      b = S[(i + 1) % S.length],
      u = [p[0] - a[0], p[1] - a[1]],
      v = [b[0] - p[0], b[1] - p[1]],
      lu = Math.hypot(...u),
      lv = Math.hypot(...v);
    if (lu > 1.2 && lv > 1.2 && (u[0] * v[0] + u[1] * v[1]) / (lu * lv) < cs) cuts.push(idx.get(p));
  });
  if (!cuts.length) cuts.push(0, n >> 1);
  else if (cuts.length === 1) cuts.push((cuts[0] + (n >> 1)) % n);
  cuts.sort((a, b) => a - b);
  const segs = [];
  cuts.forEach((a, i) => {
    let b = cuts[(i + 1) % cuts.length];
    if (b <= a) b += n;
    const pts = [];
    for (let k = a; k <= b; k++) pts.push(P[k % n]);
    fitCubic(pts, tangent(pts, 0, 1), tangent(pts, pts.length - 1, -1), tol, segs);
  });
  const m = segs.length,
    v = segs.map((s) => s[0]),
    o = segs.map((s) => [s[1][0] - s[0][0], s[1][1] - s[0][1]]),
    i = segs.map((_, k) => {
      const s = segs[(k + m - 1) % m];
      return [s[2][0] - s[3][0], s[2][1] - s[3][1]];
    });
  return { c: true, v, i, o };
}
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l];
};
function tangent(p, k, d) {
  const a = p[k],
    b = p[clamp(k + d * Math.min(4, p.length - 1), 0, p.length - 1)];
  return unit([b[0] - a[0], b[1] - a[1]]);
}
const bz = (c, t) => {
  const s = 1 - t,
    a = s * s * s,
    b = 3 * s * s * t,
    d = 3 * s * t * t,
    e = t * t * t;
  return [a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0], a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1]];
};
function fitCubic(p, t1, t2, tol, out, depth = 0) {
  const n = p.length,
    a = p[0],
    b = p[n - 1];
  if (n === 2) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) / 3;
    out.push([a, [a[0] + t1[0] * d, a[1] + t1[1] * d], [b[0] + t2[0] * d, b[1] + t2[1] * d], b]);
    return;
  }
  let u = [0];
  for (let i = 1; i < n; i++) u.push(u[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const L = u[n - 1] || 1;
  u = u.map((x) => x / L);
  let c, worst, at;
  for (let it = 0; it < 5; it++) {
    c = solve(p, u, t1, t2);
    worst = 0;
    at = n >> 1;
    for (let i = 1; i < n - 1; i++) {
      const q = bz(c, u[i]),
        d = (q[0] - p[i][0]) ** 2 + (q[1] - p[i][1]) ** 2;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst < tol * tol) {
      out.push(c);
      return;
    }
    if (worst > tol * tol * 16) break;
    u = u.map((t, i) => {
      const s = 1 - t,
        q = bz(c, t),
        d1 = [0, 1].map(
          (k) => 3 * (s * s * (c[1][k] - c[0][k]) + 2 * s * t * (c[2][k] - c[1][k]) + t * t * (c[3][k] - c[2][k])),
        ),
        d2 = [0, 1].map((k) => 6 * (s * (c[2][k] - 2 * c[1][k] + c[0][k]) + t * (c[3][k] - 2 * c[2][k] + c[1][k]))),
        e = [q[0] - p[i][0], q[1] - p[i][1]],
        de = d1[0] ** 2 + d1[1] ** 2 + e[0] * d2[0] + e[1] * d2[1];
      return Math.abs(de) < 1e-9 ? t : clamp(t - (e[0] * d1[0] + e[1] * d1[1]) / de);
    });
  }
  if (depth > 24) {
    out.push(c);
    return;
  }
  const m = unit([
    p[Math.min(at + 2, n - 1)][0] - p[Math.max(at - 2, 0)][0],
    p[Math.min(at + 2, n - 1)][1] - p[Math.max(at - 2, 0)][1],
  ]);
  fitCubic(p.slice(0, at + 1), t1, [-m[0], -m[1]], tol, out, depth + 1);
  fitCubic(p.slice(at), m, t2, tol, out, depth + 1);
}
function solve(p, u, t1, t2) {
  const n = p.length,
    a = p[0],
    b = p[n - 1];
  let c00 = 0,
    c01 = 0,
    c11 = 0,
    x0 = 0,
    x1 = 0;
  for (let i = 0; i < n; i++) {
    const t = u[i],
      s = 1 - t,
      b0 = s * s * s,
      b1 = 3 * s * s * t,
      b2 = 3 * s * t * t,
      b3 = t * t * t,
      A = [t1[0] * b1, t1[1] * b1],
      B = [t2[0] * b2, t2[1] * b2],
      q = [p[i][0] - a[0] * (b0 + b1) - b[0] * (b2 + b3), p[i][1] - a[1] * (b0 + b1) - b[1] * (b2 + b3)];
    c00 += A[0] * A[0] + A[1] * A[1];
    c01 += A[0] * B[0] + A[1] * B[1];
    c11 += B[0] * B[0] + B[1] * B[1];
    x0 += A[0] * q[0] + A[1] * q[1];
    x1 += B[0] * q[0] + B[1] * q[1];
  }
  const det = c00 * c11 - c01 * c01,
    L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let l = Math.abs(det) > 1e-9 ? (x0 * c11 - x1 * c01) / det : 0,
    r = Math.abs(det) > 1e-9 ? (c00 * x1 - c01 * x0) / det : 0;
  if (l < L * 1e-3 || r < L * 1e-3) l = r = L / 3;
  return [a, [a[0] + t1[0] * l, a[1] + t1[1] * l], [b[0] + t2[0] * r, b[1] + t2[1] * r], b];
}
/* Alpha of a canvas as bytes. */
export function alphaOf(cv) {
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data,
    a = new Uint8Array(cv.width * cv.height);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return a;
}
