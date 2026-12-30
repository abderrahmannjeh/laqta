// The contents of a shape layer: evaluates the tree of paths, operations and paints at one moment and draws it.
//   Every path is a list of { s: cubic segments, c: closed }. A paint keeps references to the paths above it, so an operation further down still reshapes what it draws.
import { ev, VEC } from './model.js';
import { pathSegs, trim, trace, segBox } from './raster.js';
import { clamp, lerp, mod, D2R, css, hash, noise1 } from './util.js';

/* ---------- small affine matrices [a b c d e f] ---------- */
const I = [1, 0, 0, 1, 0, 0],
  mul = (m, n) => [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ],
  pt = (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]],
  T = (x, y) => [1, 0, 0, 1, x, y],
  Sc = (x, y) => [x, 0, 0, y, 0, 0],
  Ro = (a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [c, s, -s, c, 0, 0];
  };
const inv = (m) => {
  const d = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(d) < 1e-12) return null;
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
};
const skewM = (k, ax) => {
  if (!k) return I;
  const a = ax * D2R;
  return mul(Ro(a), mul([1, 0, Math.tan(-clamp(k, -89, 89) * D2R), 1, 0, 0], Ro(-a)));
};
export const groupM = (v) =>
  mul(
    T(...v.pos),
    mul(
      Ro(v.rot * D2R),
      mul(skewM(v.skew, v.skax), mul(Sc(v.scale[0] / 100, v.scale[1] / 100), T(-v.anchor[0], -v.anchor[1]))),
    ),
  );
const xf = (m, P) => (m === I ? P : { ...P, s: P.s.map((g) => g.map((p) => pt(m, p))) });

/* ---------- basic paths, drawn clockwise from the top like other motion tools ---------- */
const K = 0.5522847498,
  V = (v, i = [0, 0], o = [0, 0]) => ({ v, i, o }),
  build = (a, c = true) => ({
    c,
    s: pathSegs({ c, v: a.map((q) => q.v), i: a.map((q) => q.i), o: a.map((q) => q.o) }),
  });
const turn = (P, on) => (on ? { c: P.c, s: P.s.map((g) => [g[3], g[2], g[1], g[0]]).reverse() } : P);
function rect(v) {
  const [x, y] = v.pos,
    w = v.size[0] / 2,
    h = v.size[1] / 2,
    r = Math.min(v.round, Math.abs(w), Math.abs(h)),
    k = r * K;
  let a;
  if (r <= 0) a = [V([x + w, y - h]), V([x + w, y + h]), V([x - w, y + h]), V([x - w, y - h])];
  else
    a = [
      V([x + w, y - h + r], [0, -k]),
      V([x + w, y + h - r], [0, 0], [0, k]),
      V([x + w - r, y + h], [k, 0]),
      V([x - w + r, y + h], [0, 0], [-k, 0]),
      V([x - w, y + h - r], [0, k]),
      V([x - w, y - h + r], [0, 0], [0, -k]),
      V([x - w + r, y - h], [-k, 0]),
      V([x + w - r, y - h], [0, 0], [k, 0]),
    ];
  return turn(build(a), v.dir);
}
function ellipse(v) {
  const [x, y] = v.pos,
    w = v.size[0] / 2,
    h = v.size[1] / 2,
    a = w * K,
    b = h * K;
  return turn(
    build([
      V([x, y - h], [-a, 0], [a, 0]),
      V([x + w, y], [0, -b], [0, b]),
      V([x, y + h], [a, 0], [-a, 0]),
      V([x - w, y], [0, b], [0, -b]),
    ]),
    v.dir,
  );
}
function star(v) {
  const poly = !!v.kind,
    n = Math.max(3, Math.floor(v.pts)),
    N = poly ? n : n * 2,
    a = [];
  for (let i = 0; i < N; i++) {
    const inr = !poly && i % 2,
      r = inr ? v.ir : v.or,
      q = (inr ? v.is : v.os) / 100,
      t = -Math.PI / 2 + v.rot * D2R + (i / N) * 2 * Math.PI,
      x = Math.cos(t) * r,
      y = Math.sin(t) * r,
      L = ((2 * Math.PI * r) / (N * 2)) * q * (poly ? 0.5 : 1),
      tx = -Math.sin(t) * L,
      ty = Math.cos(t) * L;
    a.push(V([v.pos[0] + x, v.pos[1] + y], [-tx, -ty], [tx, ty]));
  }
  return turn(build(a), v.dir);
}

/* ---------- operations ---------- */
const at = (s, t) => {
  const q = 1 - t;
  return [0, 1].map(
    (k) => q * q * q * s[0][k] + 3 * q * q * t * s[1][k] + 3 * q * t * t * s[2][k] + t * t * t * s[3][k],
  );
};
const slice = (s, a, b) => {
  const cutTo = (s0, t) => {
    const L = (p, q) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)],
      x = L(s0[0], s0[1]),
      y = L(s0[1], s0[2]),
      z = L(s0[2], s0[3]),
      d = L(x, y),
      e = L(y, z),
      f = L(d, e);
    return [
      [s0[0], x, d, f],
      [f, e, z, s0[3]],
    ];
  };
  const r = b < 1 ? cutTo(s, b)[0] : s;
  return a > 0 ? cutTo(r, a / b)[1] : r;
};
const dirAt = (s, t) => {
  let a = at(s, Math.max(0, t - 0.001)),
    b = at(s, Math.min(1, t + 0.001)),
    d = [b[0] - a[0], b[1] - a[1]],
    l = Math.hypot(...d);
  if (l < 1e-9) {
    d = [s[3][0] - s[0][0], s[3][1] - s[0][1]];
    l = Math.hypot(...d) || 1;
  }
  return [d[0] / l, d[1] / l];
};
const straight = (g) => {
  const d = [g[3][0] - g[0][0], g[3][1] - g[0][1]],
    l = Math.hypot(...d);
  if (l < 1e-6) return true;
  const o = (p) => Math.abs((p[0] - g[0][0]) * d[1] - (p[1] - g[0][1]) * d[0]) / l;
  return o(g[1]) < l * 0.002 && o(g[2]) < l * 0.002;
};
const line = (a, b) => [
    a,
    [lerp(a[0], b[0], 1 / 3), lerp(a[1], b[1], 1 / 3)],
    [lerp(a[0], b[0], 2 / 3), lerp(a[1], b[1], 2 / 3)],
    b,
  ],
  len = (g) => {
    let L = 0,
      p = g[0];
    for (let i = 1; i <= 8; i++) {
      const q = at(g, i / 8);
      L += Math.hypot(q[0] - p[0], q[1] - p[1]);
      p = q;
    }
    return L;
  };
function round(P, r) {
  if (r <= 0) return P;
  const n = P.s.length,
    out = [],
    corner = (i) => {
      const a = P.s[i],
        b = P.s[(i + 1) % n];
      if (!P.c && i === n - 1) return false;
      const u = dirAt(a, 1),
        w = dirAt(b, 0);
      return Math.abs(u[0] * w[1] - u[1] * w[0]) > 0.01 || u[0] * w[0] + u[1] * w[1] < 0;
    },
    C = P.s.map((_, i) => corner(i)),
    Ln = P.s.map(len);
  P.s.forEach((g, i) => {
    const d0 = C[(i + n - 1) % n] && (P.c || i) ? Math.min(r / Ln[i], 0.5) : 0,
      d1 = C[i] ? Math.min(r / Ln[i], 0.5) : 0,
      m = slice(g, d0, 1 - d1);
    if (d0 + d1 < 0.9999) out.push(m);
    if (C[i]) {
      const b = P.s[(i + 1) % n],
        q = slice(b, Math.min(r / Ln[(i + 1) % n], 0.5), 1)[0],
        p = m[3],
        v = g[3];
      out.push([p, [lerp(p[0], v[0], K), lerp(p[1], v[1], K)], [lerp(q[0], v[0], K), lerp(q[1], v[1], K)], q]);
    }
  });
  return { ...P, s: out };
}
function pucker(P, a) {
  if (!a || !P.s.length) return P;
  const c = [0, 0],
    n = P.s.length;
  for (const g of P.s) {
    c[0] += g[0][0] / n;
    c[1] += g[0][1] / n;
  }
  const k = a / 100,
    m = (p, u) => [lerp(p[0], c[0], u), lerp(p[1], c[1], u)];
  return { ...P, s: P.s.map((g) => [m(g[0], k), m(g[1], -k), m(g[2], -k), m(g[3], k)]) };
}
/* Rebuild a path through moved points, with corners or smooth. */
function through(p, c, smooth) {
  const n = p.length;
  if (n < 2) return { c, s: [] };
  const s = [],
    N = c ? n : n - 1,
    tan = (i) => {
      const a = p[c ? (i + n - 1) % n : Math.max(i - 1, 0)],
        b = p[c ? (i + 1) % n : Math.min(i + 1, n - 1)];
      return [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6];
    };
  for (let i = 0; i < N; i++) {
    const a = p[i],
      b = p[(i + 1) % n];
    if (smooth) {
      const u = tan(i),
        w = tan((i + 1) % n);
      s.push([a, [a[0] + u[0], a[1] + u[1]], [b[0] - w[0], b[1] - w[1]], b]);
    } else s.push(line(a, b));
  }
  return { c, s };
}
function zigzag(P, v) {
  const R = Math.max(0, Math.floor(v.rid)) + 1,
    p = [];
  let k = 0;
  P.s.forEach((g, i) => {
    for (let j = 0; j < R; j++) {
      const t = j / R,
        q = at(g, t);
      let d = dirAt(g, t);
      if (!j) {
        const o = P.s[(i + P.s.length - 1) % P.s.length];
        if (P.c || i) {
          const e = dirAt(o, 1),
            l = Math.hypot(d[0] + e[0], d[1] + e[1]);
          if (l > 0.01) d = [(d[0] + e[0]) / l, (d[1] + e[1]) / l];
        }
      }
      const z = (k++ % 2 ? 1 : -1) * v.size;
      p.push([q[0] + d[1] * z, q[1] - d[0] * z]);
    }
  });
  if (!P.c) {
    const g = P.s[P.s.length - 1],
      q = g[3],
      d = dirAt(g, 1),
      z = (k % 2 ? 1 : -1) * v.size;
    p.push([q[0] + d[1] * z, q[1] - d[0] * z]);
  }
  return { ...P, ...through(p, P.c, v.pt) };
}
function wiggle(P, v, t, salt) {
  const L = P.s.reduce((a, g) => a + len(g), 0),
    n = Math.max(P.s.length, Math.min(600, Math.round((v.det * L) / 400 + P.s.length))),
    p = [],
    seed = v.seed * 131 + salt * 17,
    T0 = t * v.freq + v.ph / 360,
    co = v.cor / 100;
  P.s.forEach((g, i) => {
    const k = Math.max(1, Math.round((n * len(g)) / (L || 1)));
    for (let j = 0; j < k; j++) {
      const q = at(g, j / k),
        id = i * 1000 + j,
        w = (a) =>
          (noise1(T0 + 50, seed + a) * co + noise1(T0 + 50 + hash(id, seed + a) * 100, seed + id * 7 + a) * (1 - co)) *
          v.size *
          1.6;
      p.push([q[0] + w(1), q[1] + w(2)]);
    }
  });
  if (!P.c) p.push([...P.s[P.s.length - 1][3]]);
  return { ...P, ...through(p, P.c, v.pt) };
}
function twist(P, v) {
  if (!v.ang) return P;
  const b = segBox([P]),
    c = v.center,
    R = Math.max(
      1,
      ...[
        [b[0], b[1]],
        [b[2], b[1]],
        [b[0], b[3]],
        [b[2], b[3]],
      ].map((q) => Math.hypot(q[0] - c[0], q[1] - c[1])),
    ),
    f = (q) => {
      const d = [q[0] - c[0], q[1] - c[1]],
        a = v.ang * D2R * (1 - Math.hypot(...d) / R),
        k = Math.cos(a),
        s = Math.sin(a);
      return [c[0] + d[0] * k - d[1] * s, c[1] + d[0] * s + d[1] * k];
    };
  const s = [];
  for (const g of P.s)
    for (let i = 0; i < 6; i++) {
      const q = slice(g, i / 6, (i + 1) / 6),
        o = q.map(f),
        e = 1e-3;
      s.push([
        o[0],
        [o[0][0] + (f(at(q, e))[0] - o[0][0]) / e / 3, o[0][1] + (f(at(q, e))[1] - o[0][1]) / e / 3],
        [o[3][0] - (o[3][0] - f(at(q, 1 - e))[0]) / e / 3, o[3][1] - (o[3][1] - f(at(q, 1 - e))[1]) / e / 3],
        o[3],
      ]);
    }
  return { ...P, s };
}
const area = (P) => {
  let a = 0;
  for (const g of P.s)
    for (let i = 0; i < 6; i++) {
      const p = at(g, i / 6),
        q = at(g, (i + 1) / 6);
      a += p[0] * q[1] - q[0] * p[1];
    }
  return a / 2;
};
/* Parallel curve: every piece is moved along its normal, gaps on the outside get a joint, overlaps on the inside are cut where they cross. */
function offset(P, v) {
  if (!v.amt || !P.s.length) return P;
  const d = v.amt * (P.c && area(P) < 0 ? -1 : 1),
    M = [];
  for (const g of P.s) {
    if (len(g) < 1e-6) continue;
    const N = straight(g) ? 1 : 4;
    for (let i = 0; i < N; i++) {
      const q = slice(g, i / N, (i + 1) / N),
        a = dirAt(q, 0),
        b = dirAt(q, 1),
        A = [q[0][0] + a[1] * d, q[0][1] - a[0] * d],
        B = [q[3][0] + b[1] * d, q[3][1] - b[0] * d];
      if (N === 1) {
        M.push({ g: line(A, B), a, b, o: q[3] });
        continue;
      }
      const l0 = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]) || 1,
        k = Math.hypot(B[0] - A[0], B[1] - A[1]) / l0,
        h = (p, z, r) => [r[0] + (p[0] - z[0]) * k, r[1] + (p[1] - z[1]) * k];
      M.push({ g: [A, h(q[1], q[0], A), h(q[2], q[3], B), B], a, b, o: q[3] });
    }
  }
  const s = [],
    n = M.length;
  for (let i = 0; i < n; i++) {
    s.push(M[i].g);
    if (!P.c && i === n - 1) break;
    const x = M[i],
      y = M[(i + 1) % n],
      p = x.g[3],
      q = y.g[0];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-4) continue;
    const cr = x.b[0] * y.a[1] - x.b[1] * y.a[0],
      out = cr * d > 0,
      t = Math.abs(cr) > 1e-6 ? ((q[0] - p[0]) * y.a[1] - (q[1] - p[1]) * y.a[0]) / cr : null;
    if (!out) {
      if (t !== null && straight(x.g) && straight(y.g) && -t < len(x.g)) {
        const z = [p[0] + x.b[0] * t, p[1] + x.b[1] * t];
        s[s.length - 1] = line(x.g[0], z);
        y.g = line(z, y.g[3]);
        if (i === n - 1) s[0] = y.g;
      } else s.push(line(p, q));
      continue;
    }
    if (v.join === 1) {
      const a0 = Math.atan2(p[1] - x.o[1], p[0] - x.o[0]);
      let da = Math.atan2(q[1] - x.o[1], q[0] - x.o[0]) - a0;
      da = mod(da + Math.PI, 2 * Math.PI) - Math.PI;
      const R = Math.abs(d),
        m = Math.max(1, Math.ceil(Math.abs(da) / 1.6)),
        kk = (4 / 3) * Math.tan(da / m / 4) * R;
      for (let j = 0; j < m; j++) {
        const u = a0 + (da * j) / m,
          w = a0 + (da * (j + 1)) / m,
          A = [x.o[0] + Math.cos(u) * R, x.o[1] + Math.sin(u) * R],
          B = [x.o[0] + Math.cos(w) * R, x.o[1] + Math.sin(w) * R];
        s.push([
          A,
          [A[0] - Math.sin(u) * kk, A[1] + Math.cos(u) * kk],
          [B[0] + Math.sin(w) * kk, B[1] - Math.cos(w) * kk],
          B,
        ]);
      }
    } else if (
      v.join === 0 &&
      t !== null &&
      Math.hypot(p[0] + x.b[0] * t - x.o[0], p[1] + x.b[1] * t - x.o[1]) <= Math.abs(d) * v.ml
    ) {
      const z = [p[0] + x.b[0] * t, p[1] + x.b[1] * t];
      s.push(line(p, z), line(z, q));
    } else s.push(line(p, q));
  }
  return { ...P, s };
}

/* ---------- reading the tree ---------- */
const read = (it, L, C, lt) => {
  const v = {};
  for (const d of VEC[it.t].p) if (it.p[d.k]) v[d.k] = ev(it.p[d.k], lt, L, C, `vec:${it.id}:${d.k}`);
  return v;
};
function values(items, L, C, lt) {
  const o = [];
  for (const it of items)
    if (it.on && VEC[it.t]) o.push({ t: it.t, id: it.id, v: read(it, L, C, lt), it: it.it && values(it.it, L, C, lt) });
  return o;
}
/* Paths are shared objects { list }, each seen from a group through a matrix. */
function walk(items, lt) {
  let paths = [],
    draws = [],
    salt = 0;
  const add = (P) => {
      if (P.s.length) paths.push({ b: { list: [P] }, m: I });
    },
    each = (f) => {
      for (const w of paths) {
        const back = w.m === I ? I : inv(w.m);
        if (!back) continue;
        w.b.list = w.b.list.map((P) => xf(back, f(xf(w.m, P), salt++)));
        if (w.b.parts) w.b.parts = w.b.parts.map((l) => l.map((P) => xf(back, f(xf(w.m, P), salt++))));
      }
    };
  for (const q of items) {
    const v = q.v;
    switch (q.t) {
      case 'gr': {
        const r = walk(q.it, lt),
          m = groupM(v);
        if (r.draws.length) draws.push({ m, op: v.op / 100, draws: r.draws });
        for (const w of r.paths) paths.push({ b: w.b, m: mul(m, w.m) });
        break;
      }
      case 'rc':
        add(rect(v));
        break;
      case 'el':
        add(ellipse(v));
        break;
      case 'sr':
        add(star(v));
        break;
      case 'sh':
        if (v.path) add({ s: pathSegs(v.path), c: v.path.c });
        break;
      case 'fl':
      case 'st':
      case 'gf':
      case 'gs':
        draws.push({ t: q.t, v, refs: [...paths] });
        break;
      case 'tm':
        if (v.mode && paths.length) {
          const A = paths.map((w) => w.b.list.map((P) => ({ P, n: P.s.reduce((a, g) => a + len(g), 0) }))),
            tot = A.flat().reduce((a, x) => a + x.n, 0) || 1;
          let s = clamp(v.s / 100),
            e = clamp(v.e / 100);
          if (s > e) [s, e] = [e, s];
          const o = mod(s + v.o / 360, 1),
            w = e - s;
          let p = 0;
          const cutAll = A.map((l) =>
            l
              .map(({ P, n }) => {
                const a = p / tot,
                  b = (p + n) / tot;
                p += n;
                if (w > 0.99999) return [P];
                const r = [];
                for (const [x, y] of o + w > 1
                  ? [
                      [o, 1],
                      [0, o + w - 1],
                    ]
                  : [[o, o + w]]) {
                  const lo = Math.max(x, a),
                    hi = Math.min(y, b);
                  if (hi - lo > 1e-6) r.push(...trim(P, ((lo - a) / (b - a)) * 100, ((hi - a) / (b - a)) * 100, 0));
                }
                return r;
              })
              .flat(),
          );
          paths.forEach((x, i) => {
            x.b.list = cutAll[i];
            delete x.b.parts;
          });
        } else
          for (const w of paths) {
            w.b.list = w.b.list.flatMap((P) => trim(P, v.s, v.e, v.o));
            delete w.b.parts;
          }
        break;
      case 'rd':
        each((P) => round(P, v.r));
        break;
      case 'pb':
        each((P) => pucker(P, v.amt));
        break;
      case 'zz':
        each((P) => (P.s.length ? zigzag(P, v) : P));
        break;
      case 'op':
        each((P) => offset(P, v));
        break;
      case 'tw':
        each((P) => twist(P, v));
        break;
      case 'wp':
        each((P, i) => (P.s.length ? wiggle(P, v, lt, i) : P));
        break;
      case 'mm':
        if (paths.length > 1) {
          const w = paths[0],
            back = w.m === I ? I : inv(w.m);
          if (back) {
            const parts = paths.map((x) => x.b.list.map((P) => xf(back, xf(x.m, P))));
            w.b.list = parts.flat();
            w.b.parts = v.mode > 1 ? parts : null;
            w.b.mode = v.mode;
            for (const x of paths.slice(1)) {
              x.b.list = [];
              x.b.parts = null;
            }
          }
        }
        break;
      case 'rp': {
        const n = Math.ceil(clamp(v.num, 0, 500) - 1e-6),
          fr = v.num - Math.floor(v.num),
          S = [];
        for (let i = 0; i < n; i++) {
          const k = i + v.off,
            sc = [Math.max(v.scale[0] / 100, 1e-4) ** k, Math.max(v.scale[1] / 100, 1e-4) ** k];
          S.push({
            m: mul(
              T(v.pos[0] * k, v.pos[1] * k),
              mul(T(...v.anchor), mul(Ro(v.rot * k * D2R), mul(Sc(...sc), T(-v.anchor[0], -v.anchor[1])))),
            ),
            op: ((n > 1 ? lerp(v.so, v.eo, i / (n - 1)) : v.so) / 100) * (i === n - 1 && fr > 1e-3 ? fr : 1),
          });
        }
        const old = draws,
          op = paths;
        draws = S.map((x) => ({ ...x, draws: old }));
        if (v.ord) draws.reverse();
        paths = S.flatMap((x) => op.map((w) => ({ b: w.b, m: mul(x.m, w.m) })));
        break;
      }
    }
  }
  return { paths, draws };
}
const memo = new Map();
export function treeScene(L, C, lt) {
  const V0 = values(L.items || [], L, C, lt),
    wild = V0.some(function f(q) {
      return q.t === 'wp' || q.it?.some(f);
    }),
    key = JSON.stringify(V0) + (wild ? lt.toFixed(4) : ''),
    old = memo.get(L.id);
  if (old && old.key === key) return old.Q;
  const { draws } = walk(V0, lt);
  let ink = [1e9, 1e9, -1e9, -1e9],
    own = [1e9, 1e9, -1e9, -1e9];
  const grow = (B, b, m, e) => {
    for (const [x, y] of [
      [b[0] - e, b[1] - e],
      [b[2] + e, b[1] - e],
      [b[0] - e, b[3] + e],
      [b[2] + e, b[3] + e],
    ]) {
      const p = pt(m, [x, y]);
      B[0] = Math.min(B[0], p[0]);
      B[1] = Math.min(B[1], p[1]);
      B[2] = Math.max(B[2], p[0]);
      B[3] = Math.max(B[3], p[1]);
    }
  };
  let n = 0;
  (function f(list, m) {
    for (const d of list) {
      if (d.draws) {
        f(d.draws, mul(m, d.m));
        continue;
      }
      for (const w of d.refs) {
        if (!w.b.list.some((P) => P.s.length)) continue;
        const M = mul(m, w.m),
          b = segBox(w.b.list);
        n++;
        grow(own, b, M, 0);
        const e = d.v.w ? (d.v.w / 2) * (d.v.join === 0 ? Math.min(d.v.ml, 6) : d.v.cap === 2 ? 1.5 : 1) : 0;
        grow(ink, b, M, e / Math.max(Math.sqrt(Math.abs(w.m[0] * w.m[3] - w.m[1] * w.m[2])), 0.01) + 1);
      }
    }
  })(draws, I);
  if (!n) ink = own = [0, 0, 0, 0];
  const Q = {
    tree: draws,
    T: n ? [1] : [],
    v: key,
    sh: 'tree',
    box: own,
    own,
    ink: n ? [ink[0] - 1, ink[1] - 1, ink[2] + 1, ink[3] + 1] : ink,
  };
  if (memo.size > 400) memo.clear();
  memo.set(L.id, { key, Q });
  return Q;
}

/* ---------- drawing ---------- */
function gradient(c, v) {
  const [x0, y0] = v.s,
    [x1, y1] = v.e,
    r = Math.hypot(x1 - x0, y1 - y0) || 0.01;
  let g;
  if (!v.kind) g = c.createLinearGradient(x0, y0, x1, y1);
  else {
    const a = Math.atan2(y1 - y0, x1 - x0) + v.ha * D2R,
      k = clamp(v.hl / 100, -0.99, 0.99) * r;
    g = c.createRadialGradient(x0 + Math.cos(a) * k, y0 + Math.sin(a) * k, 0, x0, y0, r);
  }
  for (const s of v.stops) g.addColorStop(clamp(s[0]), css(s.slice(1)));
  return g;
}
const tracePath = (c, refs) => {
  for (const w of refs) for (const P of w.b.list) trace(c, w.m === I ? P : xf(w.m, P));
};
export function drawTree(c, Q, s, ox, oy) {
  const base = [s, 0, 0, s, -ox * s, -oy * s];
  (function f(list, m, op) {
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      if (d.draws) {
        const o = op * d.op;
        if (o > 0.001) f(d.draws, mul(m, d.m), o);
        continue;
      }
      const v = d.v;
      c.setTransform(...m);
      c.globalAlpha = clamp((op * v.op) / 100);
      if (c.globalAlpha < 0.001) continue;
      const grad = d.t[0] === 'g',
        paint = grad ? gradient(c, v) : css(v.col),
        rule = v.rule ? 'evenodd' : 'nonzero';
      if (d.t === 'fl' || d.t === 'gf') {
        c.fillStyle = paint;
        const plain = d.refs.filter((w) => !w.b.parts),
          odd = d.refs.filter((w) => w.b.parts);
        if (plain.length) {
          c.beginPath();
          tracePath(c, plain);
          c.fill(rule);
        }
        // Subtract, intersect and exclude are done with clipping, so no curve has to be cut.
        for (const w of odd) {
          const part = (l) => {
              c.beginPath();
              for (const P of l) trace(c, xf(w.m, P));
            },
            [a, ...rest] = w.b.parts;
          if (w.b.mode === 4) {
            c.beginPath();
            for (const l of w.b.parts) for (const P of l) trace(c, xf(w.m, P));
            c.fill('evenodd');
            continue;
          }
          c.save();
          for (const l of rest) {
            if (w.b.mode === 3) {
              part(l);
              c.clip();
            } else {
              part(l);
              c.moveTo(-1e5, -1e5);
              c.lineTo(1e5, -1e5);
              c.lineTo(1e5, 1e5);
              c.lineTo(-1e5, 1e5);
              c.closePath();
              c.clip('evenodd');
            }
          }
          part(a);
          c.fill(rule);
          c.restore();
        }
      } else if (v.w > 0) {
        c.beginPath();
        tracePath(c, d.refs);
        c.strokeStyle = paint;
        c.lineWidth = v.w;
        c.lineCap = ['butt', 'round', 'square'][v.cap];
        c.lineJoin = ['miter', 'round', 'bevel'][v.join];
        c.miterLimit = Math.max(1, v.ml);
        const D =
          v.d1 > 0 || v.g1 > 0 ? [v.d1, v.g1 || v.d1, ...(v.d2 > 0 || v.g2 > 0 ? [v.d2, v.g2 || v.d2] : [])] : [];
        c.setLineDash(D);
        c.lineDashOffset = v.do;
        c.stroke();
        c.setLineDash([]);
      }
    }
  })(Q.tree, base, 1);
  c.globalAlpha = 1;
}
/* Where a path of the tree sits inside its layer, for editing it in the picture. */
export function itemM(L, C, lt, id) {
  return (function f(items, m) {
    for (const it of items || []) {
      if (it.id === id) return m;
      if (it.it) {
        const r = f(it.it, mul(m, groupM(read(it, L, C, lt))));
        if (r) return r;
      }
    }
    return null;
  })(L.items, I);
}

/* Turn a simple shape into contents, keeping its keyframes. */
export function asTree(L, make) {
  const p = L.p,
    sh = L.sh,
    k = sh.kind,
    items = [],
    P = (q, f) => {
      const m = (v) => f(v),
        o = { ...q, v: m(q.v) };
      if (q.k) o.k = q.k.map((x) => ({ ...x, v: m(x.v) }));
      return o;
    },
    st = (v) => ({ v });
  if (k === 'rect') items.push(make('rc', {}, { p: { size: p.size, pos: st([0, 0]), round: p.round, dir: st(0) } }));
  else if (k === 'ellipse') items.push(make('el', {}, { p: { size: p.size, pos: st([0, 0]), dir: st(0) } }));
  else if (k === 'path') items.push(make('sh', {}, { p: { path: p.path } }));
  else if (k === 'line') {
    const w = p.size.v[0] / 2;
    items.push(
      make('sh', {
        path: {
          c: false,
          v: [
            [-w, 0],
            [w, 0],
          ],
          i: [
            [0, 0],
            [0, 0],
          ],
          o: [
            [0, 0],
            [0, 0],
          ],
        },
      }),
    );
  } else {
    const q = p.size.v,
      r = q[1] / 2;
    items.push(make('sr', { kind: k === 'poly' ? 1 : 0, or: r, ir: (r * p.inner.v) / 100 }));
    items[0].p.pts = p.points;
    if (p.size.k) items[0].p.or = P(p.size, (v) => v[1] / 2);
    if (p.round.v) items.push(make('rd', { r: p.round.v }));
    if (Math.abs(q[0] - q[1]) > 0.5) {
      const g = make('gr', { scale: [(q[0] / q[1]) * 100, 100] });
      g.it = items.splice(0);
      items.push(g);
    }
  }
  if (p.trimS.v || p.trimE.v !== 100 || p.trimS.k || p.trimE.k || p.trimO.k || p.trimS.x || p.trimE.x) {
    const t = make('tm');
    t.p.s = p.trimS;
    t.p.e = p.trimE;
    t.p.o = p.trimO;
    items.push(t);
  }
  if (sh.stroke) {
    const t = make('st', {
      cap: { butt: 0, round: 1, square: 2 }[sh.cap] ?? 1,
      join: { miter: 0, round: 1, bevel: 2 }[sh.join] ?? 1,
      d1: p.dash.v,
      g1: p.dash.v ? p.gap.v : 0,
    });
    t.p.w = p.strokeW;
    t.p.col = p.strokeC;
    t.p.do = P(p.dashO, (v) => -v);
    items.push(t);
  }
  if (sh.fill !== 'none') {
    if (sh.fill === 'solid') {
      const t = make('fl');
      t.p.col = p.fill;
      items.push(t);
    } else {
      const b =
          k === 'path'
            ? segBox([{ s: pathSegs(p.path.k ? p.path.k[0].v : p.path.v) }])
            : [-p.size.v[0] / 2, -p.size.v[1] / 2, p.size.v[0] / 2, p.size.v[1] / 2],
        cx = (b[0] + b[2]) / 2,
        cy = (b[1] + b[3]) / 2,
        w = (b[2] - b[0]) / 2,
        h = (b[3] - b[1]) / 2,
        a = p.gradA.v * D2R,
        l = Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h,
        rad = sh.fill === 'radial';
      items.push(
        make('gf', {
          kind: rad ? 1 : 0,
          s: rad ? [cx, cy] : [cx - Math.cos(a) * l, cy - Math.sin(a) * l],
          e: rad ? [cx + Math.max(w, h), cy] : [cx + Math.cos(a) * l, cy + Math.sin(a) * l],
          stops: [
            [0, ...p.fill.v],
            [1, ...p.fill2.v],
          ],
        }),
      );
    }
  }
  if (p.copies.v > 1 || p.copies.k) {
    const t = make('rp', { scale: [p.repS.v, p.repS.v], ord: 0 });
    t.p.num = p.copies;
    t.p.pos = p.repP;
    t.p.rot = p.repR;
    t.p.eo = p.repO;
    items.push(t);
  }
  sh.kind = 'tree';
  L.items = items;
  return L;
}
