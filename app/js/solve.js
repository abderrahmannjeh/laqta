// Camera solving: from the paths of many points on the picture to the camera's own path, its lens and the points' places in space.
import { mat3, eigSym, solveN, robust, rnd, reseed } from './cv.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((x) => x / l);
  };
const mv = (m, v) => [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ],
  T = mat3.T,
  mul = mat3.mul;
export function expR(w) {
  const a = Math.hypot(...w);
  if (a < 1e-12) return mat3.id();
  const [x, y, z] = w.map((v) => v / a),
    c = Math.cos(a),
    s = Math.sin(a),
    k = 1 - c;
  return [
    c + x * x * k,
    x * y * k - z * s,
    x * z * k + y * s,
    y * x * k + z * s,
    c + y * y * k,
    y * z * k - x * s,
    z * x * k - y * s,
    z * y * k + x * s,
    c + z * z * k,
  ];
}
export function logR(R) {
  const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2)),
    a = Math.acos(c);
  if (a < 1e-9) return [0, 0, 0];
  const s = a / (2 * Math.sin(a) || 1e-9);
  return [(R[7] - R[5]) * s, (R[2] - R[6]) * s, (R[3] - R[1]) * s];
}
const ortho = (R) => {
  const a = norm(R.slice(0, 3)),
    b0 = R.slice(3, 6),
    d = dot(a, b0),
    b = norm(b0.map((x, i) => x - d * a[i]));
  return [...a, ...b, ...cross(a, b)];
};
function svd3(M) {
  const e = eigSym([0, 1, 2].map((i) => [0, 1, 2].map((j) => M[i] * M[j] + M[3 + i] * M[3 + j] + M[6 + i] * M[6 + j]))),
    v = [e.vec[2], e.vec[1], e.vec[0]],
    s = [e.val[2], e.val[1], e.val[0]].map((x) => Math.sqrt(Math.max(x, 0)));
  if (dot(cross(v[0], v[1]), v[2]) < 0) v[2] = v[2].map((x) => -x);
  const u0 = norm(mv(M, v[0]));
  let u1 = mv(M, v[1]);
  const d = dot(u0, u1);
  u1 = norm(u1.map((x, i) => x - d * u0[i]));
  return { U: [u0, u1, cross(u0, u1)], S: s, V: v };
}

/* Fundamental matrix from eight or more pairs (normalised coordinates near 1). */
function eight(A, B, idx) {
  const M = Array.from({ length: 9 }, () => new Float64Array(9));
  for (const i of idx) {
    const [x, y] = A[i],
      [u, v] = B[i],
      r = [u * x, u * y, u, v * x, v * y, v, x, y, 1];
    for (let a = 0; a < 9; a++) for (let b = a; b < 9; b++) M[a][b] += r[a] * r[b];
  }
  for (let a = 0; a < 9; a++) for (let b = 0; b < a; b++) M[a][b] = M[b][a];
  return eigSym(M).vec[0];
}
const samp2 = (E, a, b) => {
  const l = [E[0] * a[0] + E[1] * a[1] + E[2], E[3] * a[0] + E[4] * a[1] + E[5], E[6] * a[0] + E[7] * a[1] + E[8]],
    m = [E[0] * b[0] + E[3] * b[1] + E[6], E[1] * b[0] + E[4] * b[1] + E[7]],
    e = b[0] * l[0] + b[1] * l[1] + l[2];
  return (e * e) / (l[0] * l[0] + l[1] * l[1] + m[0] * m[0] + m[1] * m[1] || 1e-12);
};
function essential(A, B, thr, iter = 400) {
  const n = A.length;
  if (n < 12) return null;
  let best = [];
  const force = (E) => {
    const { U, V } = svd3(E);
    return [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => U[0][r] * V[0][c] + U[1][r] * V[1][c]));
  };
  for (let k = 0; k < iter; k++) {
    const s = new Set();
    while (s.size < 8) s.add((rnd() * n) | 0);
    const E = force(eight(A, B, [...s])),
      r = [];
    for (let i = 0; i < n; i++) if (samp2(E, A[i], B[i]) < thr * thr) r.push(i);
    if (r.length > best.length) {
      best = r;
      if (r.length > n * 0.95) break;
    }
  }
  if (best.length < 12) return null;
  let E = null;
  for (let k = 0; k < 3; k++) {
    E = force(eight(A, B, best));
    const r = [];
    for (let i = 0; i < n; i++) if (samp2(E, A[i], B[i]) < thr * thr) r.push(i);
    if (r.length < 12) break;
    best = r;
  }
  return { E, inl: best };
}
/* Point from its directions in several views: cams [{R, t}], rays [[x, y]] (already divided by the focal length). */
function triangulate(cams, rays) {
  const M = Array.from({ length: 4 }, () => new Float64Array(4));
  cams.forEach((c, i) => {
    const [x, y] = rays[i],
      P = [
        [...c.R.slice(0, 3), c.t[0]],
        [...c.R.slice(3, 6), c.t[1]],
        [...c.R.slice(6, 9), c.t[2]],
      ];
    for (const r of [P[2].map((v, k) => v * x - P[0][k]), P[2].map((v, k) => v * y - P[1][k])]) {
      const l = Math.hypot(...r) || 1;
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) M[a][b] += (r[a] * r[b]) / l / l;
    }
  });
  const v = eigSym(M).vec[0];
  if (Math.abs(v[3]) < 1e-9) return null;
  return [v[0] / v[3], v[1] / v[3], v[2] / v[3]];
}
const toCam = (c, X) => {
    const p = mv(c.R, X);
    return [p[0] + c.t[0], p[1] + c.t[1], p[2] + c.t[2]];
  },
  centreOf = (c) => mv(T(c.R), c.t).map((x) => -x);

/* Best pose for known points: robust Gauss-Newton from a starting pose. obs: [[X, x, y]] in pixels from the picture centre. */
export function poseFrom(obs, f, c0, fixT = false, iters = 25) {
  let c = { R: [...c0.R], t: [...c0.t] },
    lam = 1e-3;
  const cost = (q) => {
    let s = 0;
    for (const [X, x, y] of obs) {
      const p = toCam(q, X);
      if (p[2] < 1e-6) {
        s += 50;
        continue;
      }
      const e = Math.hypot((f * p[0]) / p[2] - x, (f * p[1]) / p[2] - y);
      s += Math.log(1 + (e * e) / 4);
    }
    return s;
  };
  let best = cost(c);
  const n = fixT ? 3 : 6;
  for (let it = 0; it < iters; it++) {
    const A = Array.from({ length: n }, () => new Float64Array(n)),
      b = new Float64Array(n);
    for (const [X, x, y] of obs) {
      const q = mv(c.R, X),
        p = [q[0] + c.t[0], q[1] + c.t[1], q[2] + c.t[2]];
      if (p[2] < 1e-6) continue;
      const iz = 1 / p[2],
        u = f * p[0] * iz,
        v = f * p[1] * iz,
        ex = u - x,
        ey = v - y,
        w = 1 / (1 + (ex * ex + ey * ey) / 4),
        a = f * iz,
        ju = [a, 0, -u * iz],
        jv = [0, a, -v * iz],
        J = (j) => {
          const k = cross(q, j);
          return fixT ? k : [...k, ...j];
        },
        Ju = J(ju),
        Jv = J(jv);
      for (let r = 0; r < n; r++) {
        b[r] -= w * (Ju[r] * ex + Jv[r] * ey);
        for (let s = 0; s < n; s++) A[r][s] += w * (Ju[r] * Ju[s] + Jv[r] * Jv[s]);
      }
    }
    const M = A.map((r, i) => {
        const o = Float64Array.from(r);
        o[i] *= 1 + lam;
        o[i] += 1e-12;
        return o;
      }),
      d = solveN(M, Float64Array.from(b));
    if (!d) break;
    const q = {
        R: ortho(mul(expR([d[0], d[1], d[2]]), c.R)),
        t: fixT ? c.t : [c.t[0] + d[3], c.t[1] + d[4], c.t[2] + d[5]],
      },
      s = cost(q);
    if (s < best) {
      const g = best - s;
      best = s;
      c = q;
      lam = Math.max(lam / 5, 1e-9);
      if (g < 1e-7 * (best + 1)) break;
    } else {
      lam *= 8;
      if (lam > 1e8) break;
    }
  }
  const es = obs.map(([X, x, y]) => {
    const p = toCam(c, X);
    return p[2] > 1e-6 ? Math.hypot((f * p[0]) / p[2] - x, (f * p[1]) / p[2] - y) : 1e3;
  });
  return { ...c, err: med(es), errs: es };
}
const med = (a) => {
  if (!a.length) return 1e9;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};

/* Adjust everything together: poses, points and the lens. pts: [{ X, o: [[cam, x, y]] }]. The first camera stays where it is. */
export function bundle(cams, pts, f, o = {}) {
  const m = cams.length,
    n = 6 * m + 1,
    fixF = o.fixF,
    s2 = (o.scale || 1.5) ** 2;
  let lam = 1e-3;
  const cost = (C, P, f) => {
    let s = 0;
    P.forEach((X, i) => {
      for (const [c, x, y] of pts[i].o) {
        const p = toCam(C[c], X);
        if (p[2] < 1e-6) {
          s += 60;
          continue;
        }
        const a = (f * p[0]) / p[2] - x,
          b = (f * p[1]) / p[2] - y;
        s += Math.log(1 + (a * a + b * b) / s2);
      }
    });
    return s;
  };
  let P = pts.map((p) => p.X),
    best = cost(cams, P, f);
  for (let it = 0; it < (o.iters || 25); it++) {
    const S = Array.from({ length: n }, () => new Float64Array(n)),
      g = new Float64Array(n),
      keep = [];
    pts.forEach((pt, i) => {
      const V = new Float64Array(9),
        bp = [0, 0, 0],
        W = new Map(),
        X = P[i];
      for (const [ci, x, y] of pt.o) {
        const c = cams[ci],
          q = mv(c.R, X),
          p = [q[0] + c.t[0], q[1] + c.t[1], q[2] + c.t[2]];
        if (p[2] < 1e-6) continue;
        const iz = 1 / p[2],
          u = f * p[0] * iz,
          v = f * p[1] * iz,
          ex = u - x,
          ey = v - y,
          w = 1 / (s2 + ex * ex + ey * ey),
          a = f * iz,
          ju = [a, 0, -u * iz],
          jv = [0, a, -v * iz],
          cu = [...cross(q, ju), ...ju],
          cv = [...cross(q, jv), ...jv],
          pu = mv(T(c.R), ju),
          pv = mv(T(c.R), jv),
          fu = u / f,
          fv = v / f,
          o6 = ci * 6,
          F = n - 1;
        for (let r = 0; r < 6; r++) {
          g[o6 + r] -= w * (cu[r] * ex + cv[r] * ey);
          for (let s = 0; s < 6; s++) S[o6 + r][o6 + s] += w * (cu[r] * cu[s] + cv[r] * cv[s]);
          const k = w * (cu[r] * fu + cv[r] * fv);
          S[o6 + r][F] += k;
          S[F][o6 + r] += k;
        }
        g[F] -= w * (fu * ex + fv * ey);
        S[F][F] += w * (fu * fu + fv * fv);
        let B = W.get(ci);
        if (!B) W.set(ci, (B = new Float64Array(18)));
        for (let r = 0; r < 6; r++) for (let s = 0; s < 3; s++) B[r * 3 + s] += w * (cu[r] * pu[s] + cv[r] * pv[s]);
        let D = W.get(-1);
        if (!D) W.set(-1, (D = new Float64Array(3)));
        for (let s = 0; s < 3; s++) {
          D[s] += w * (fu * pu[s] + fv * pv[s]);
          bp[s] -= w * (pu[s] * ex + pv[s] * ey);
          for (let r = 0; r < 3; r++) V[r * 3 + s] += w * (pu[r] * pu[s] + pv[r] * pv[s]);
        }
      }
      for (let k = 0; k < 9; k += 4) V[k] = V[k] * (1 + lam) + 1e-12;
      const Vi = mat3.inv(V);
      keep.push({ Vi, bp, W });
      if (!Vi) return;
      const L = [...W.entries()].map(([c, B]) => {
        const r = c < 0 ? 1 : 6,
          Y = new Float64Array(r * 3);
        for (let a = 0; a < r; a++)
          for (let s = 0; s < 3; s++)
            Y[a * 3 + s] = B[a * 3] * Vi[s] + B[a * 3 + 1] * Vi[3 + s] + B[a * 3 + 2] * Vi[6 + s];
        return { at: c < 0 ? n - 1 : c * 6, r, B, Y };
      });
      for (const a of L) {
        for (let r = 0; r < a.r; r++)
          g[a.at + r] -= a.Y[r * 3] * bp[0] + a.Y[r * 3 + 1] * bp[1] + a.Y[r * 3 + 2] * bp[2];
        for (const b of L)
          for (let r = 0; r < a.r; r++) {
            const R = S[a.at + r];
            for (let s = 0; s < b.r; s++)
              R[b.at + s] -=
                a.Y[r * 3] * b.B[s * 3] + a.Y[r * 3 + 1] * b.B[s * 3 + 1] + a.Y[r * 3 + 2] * b.B[s * 3 + 2];
          }
      }
    });
    for (let i = 0; i < n; i++) {
      S[i][i] = S[i][i] * (1 + lam) + 1e-10;
      if (i < 6 || (fixF && i === n - 1)) {
        S[i].fill(0);
        for (let r = 0; r < n; r++) S[r][i] = 0;
        S[i][i] = 1;
        g[i] = 0;
      }
    }
    const d = chol(S, g);
    if (!d) {
      lam *= 10;
      if (lam > 1e9) break;
      continue;
    }
    const C2 = cams.map((c, i) => ({
        R: ortho(mul(expR([d[i * 6], d[i * 6 + 1], d[i * 6 + 2]]), c.R)),
        t: [c.t[0] + d[i * 6 + 3], c.t[1] + d[i * 6 + 4], c.t[2] + d[i * 6 + 5]],
      })),
      f2 = Math.max(f + d[n - 1], 1),
      P2 = P.map((X, i) => {
        const { Vi, bp, W } = keep[i];
        if (!Vi) return X;
        const r = [...bp];
        for (const [c, B] of W) {
          const at = c < 0 ? n - 1 : c * 6,
            k = c < 0 ? 1 : 6;
          for (let a = 0; a < k; a++) for (let s = 0; s < 3; s++) r[s] -= B[a * 3 + s] * d[at + a];
        }
        const e = [0, 1, 2].map((s) => Vi[s * 3] * r[0] + Vi[s * 3 + 1] * r[1] + Vi[s * 3 + 2] * r[2]);
        return [X[0] + e[0], X[1] + e[1], X[2] + e[2]];
      });
    const s = cost(C2, P2, f2);
    if (s < best) {
      const q = best - s;
      best = s;
      cams = C2;
      P = P2;
      f = f2;
      lam = Math.max(lam / 6, 1e-10);
      if (q < best * 1e-6) break;
    } else {
      lam *= 7;
      if (lam > 1e9) break;
    }
  }
  pts.forEach((p, i) => (p.X = P[i]));
  return { cams, f, cost: best };
}
function chol(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    const Ai = A[i];
    for (let j = 0; j <= i; j++) {
      const Aj = A[j];
      let s = Ai[j];
      for (let k = 0; k < j; k++) s -= Ai[k] * Aj[k];
      if (i === j) {
        if (s <= 0) return null;
        Ai[i] = Math.sqrt(s);
      } else Ai[j] = s / Aj[j];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= A[i][k] * b[k];
    b[i] = s / A[i][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let k = i + 1; k < n; k++) s -= A[k][i] * b[k];
    b[i] = s / A[i][i];
  }
  return b;
}

/* ---------- the whole solve ----------
   tracks: [{ f, p: [x0, y0, x1, y1, ...] }] pixels, one position per frame from frame f on. N frames of W x H.
   Returns { kind, f, cams: [{ R, t }] per frame, pts: [{ X, track }], err }. */
export function solveCamera(tracks, N, W, H, o = {}) {
  reseed(7);
  const say = o.progress || (() => {}),
    cx = W / 2,
    cy = H / 2,
    at = (t, k) => {
      const i = k - t.f;
      return i < 0 || i * 2 >= t.p.length ? null : [t.p[i * 2] - cx, t.p[i * 2 + 1] - cy];
    },
    both = (i, j) => {
      const A = [],
        B = [],
        id = [];
      tracks.forEach((t, k) => {
        const a = at(t, i),
          b = at(t, j);
        if (a && b) {
          A.push(a);
          B.push(b);
          id.push(k);
        }
      });
      return { A, B, id };
    };
  const keys = [0];
  for (let k = 1; k < N; k++) {
    const q = both(keys[keys.length - 1], k),
      m = med(q.A.map((a, i) => Math.hypot(a[0] - q.B[i][0], a[1] - q.B[i][1])));
    if (m > W * (o.step || 0.035) || q.A.length < 25) {
      if (k - keys[keys.length - 1] > 1 && q.A.length < 25) keys.push(k - 1);
      else keys.push(k);
    }
  }
  if (N - 1 - keys[keys.length - 1] > 1) keys.push(N - 1);
  while (keys.length > 45) {
    let b = 1,
      g = 1e9;
    for (let i = 1; i < keys.length - 1; i++)
      if (keys[i + 1] - keys[i - 1] < g) {
        g = keys[i + 1] - keys[i - 1];
        b = i;
      }
    keys.splice(b, 1);
  }
  // The two views to start from: many shared points, and movement a flat picture could not explain.
  const pairs = [];
  for (let a = 0; a < keys.length; a++)
    for (let b = a + 1; b < keys.length; b++) {
      const q = both(keys[a], keys[b]);
      if (q.A.length < 24) continue;
      const h = robust(q.A, q.B, 'plane', (1.5 * W) / 640, 120);
      if (!h) continue;
      const r = q.A.map((p, i) => {
          const s = mat3.ap(h.M, ...p);
          return Math.hypot(s[0] - q.B[i][0], s[1] - q.B[i][1]);
        }).sort((x, y) => x - y),
        par = (r[Math.floor(r.length * 0.75)] / W) * 640;
      pairs.push({ a, b, q, par, s: Math.min(par, 14) * Math.sqrt(Math.min(q.A.length, 160)) });
    }
  pairs.sort((x, y) => y.s - x.s);
  say(0.1);
  if (!pairs.length || pairs[0].par < 1.1) return pan(tracks, N, W, H, at, keys, say);
  const guess = [];
  {
    const use = pairs
      .slice(0, 14)
      .map((p) => {
        const e = essential(
          p.q.A.map((v) => [v[0] / W, v[1] / W]),
          p.q.B.map((v) => [v[0] / W, v[1] / W]),
          1.2 / W,
          200,
        );
        if (!e) return null;
        const s = W,
          A = p.q.A.map((v) => [v[0] / s, v[1] / s]),
          B = p.q.B.map((v) => [v[0] / s, v[1] / s]);
        return { F: eight(A, B, e.inl), n: e.inl.length };
      })
      .filter(Boolean);
    let b = 1e9,
      g = 1.2;
    for (let i = 0; i <= 70; i++) {
      const f = 0.45 * (5 / 0.45) ** (i / 70),
        c = med(
          use.map(({ F }) => {
            const E = [
                F[0] * f * f,
                F[1] * f * f,
                F[2] * f,
                F[3] * f * f,
                F[4] * f * f,
                F[5] * f,
                F[6] * f,
                F[7] * f,
                F[8],
              ],
              { S } = svd3(E);
            return (S[0] - S[1]) / (S[0] + 1e-12);
          }),
        );
      if (c < b) {
        b = c;
        g = f;
      }
    }
    guess.push(g * W);
  }
  for (const g of o.fov ? [] : [1.05, 1.9, 0.7]) if (Math.abs(Math.log((g * W) / guess[0])) > 0.22) guess.push(g * W);
  if (o.fov) guess.splice(0, 9, W / 2 / Math.tan((o.fov * Math.PI) / 360));
  let best = null;
  guess.forEach((f, i) => {
    for (const p of pairs.slice(0, i ? 1 : 3)) {
      const r = grow(f, p);
      if (r && (!best || r.score < best.score * 0.97)) best = r;
      if (best && best.err < (0.45 * W) / 640 && best.done > 0.95) break;
    }
    say(0.1 + (0.5 * (i + 1)) / guess.length);
  });
  if (!best) return null;

  function grow(f, pair) {
    const cam = new Map(),
      thr = (1.5 * W) / 640,
      e = essential(
        pair.q.A.map((v) => [v[0] / f, v[1] / f]),
        pair.q.B.map((v) => [v[0] / f, v[1] / f]),
        thr / f,
      );
    if (!e) return null;
    const { U, V } = svd3(e.E),
      col = (M, i) => M[i],
      Wm = [
        [0, -1, 0],
        [1, 0, 0],
        [0, 0, 1],
      ],
      mk = (w) => {
        const R = [0, 1, 2].flatMap((r) =>
          [0, 1, 2].map((c) => {
            let s = 0;
            for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += col(U, i)[r] * w[i][j] * col(V, j)[c];
            return s;
          }),
        );
        const d =
          R[0] * (R[4] * R[8] - R[5] * R[7]) - R[1] * (R[3] * R[8] - R[5] * R[6]) + R[2] * (R[3] * R[7] - R[4] * R[6]);
        return d < 0 ? R.map((x) => -x) : R;
      },
      C0 = { R: mat3.id(), t: [0, 0, 0] };
    let top = null;
    for (const w of [
      Wm,
      [
        [0, 1, 0],
        [-1, 0, 0],
        [0, 0, 1],
      ],
    ])
      for (const s of [1, -1]) {
        const c = { R: ortho(mk(w)), t: U[2].map((x) => x * s) };
        let n = 0;
        const X = new Map();
        for (const i of e.inl) {
          const p = triangulate(
            [C0, c],
            [pair.q.A[i], pair.q.B[i]].map((v) => [v[0] / f, v[1] / f]),
          );
          if (p && p[2] > 0 && toCam(c, p)[2] > 0) {
            n++;
            X.set(pair.q.id[i], p);
          }
        }
        if (!top || n > top.n) top = { n, c, X };
      }
    if (!top || top.n < 12) return null;
    cam.set(pair.a, C0);
    cam.set(pair.b, top.c);
    let X = top.X;
    const run = (iters, fixF) => {
      const ids = [...cam.keys()].sort((a, b) => a - b),
        ix = new Map(ids.map((k, i) => [k, i])),
        pts = [];
      for (const [k, p] of X) {
        const ob = [];
        for (const q of ids) {
          const v = at(tracks[k], keys[q]);
          if (v) ob.push([ix.get(q), v[0], v[1]]);
        }
        if (ob.length > 1) pts.push({ X: p, o: ob, k });
      }
      const list = ids.map((q) => cam.get(q));
      const r = bundle(list, pts, f, { iters, fixF, scale: thr });
      f = r.f;
      ids.forEach((q, i) => cam.set(q, r.cams[i]));
      X = new Map();
      for (const p of pts) {
        let ok = 0,
          s = 0;
        for (const [c, x, y] of p.o) {
          const v = toCam(r.cams[c], p.X);
          if (v[2] > 1e-6) {
            const e = Math.hypot((f * v[0]) / v[2] - x, (f * v[1]) / v[2] - y);
            if (e < thr * 2.5) {
              ok++;
              s += e;
            }
          }
        }
        if (ok >= Math.max(2, p.o.length * 0.6)) X.set(p.k, p.X);
      }
    };
    const more = () => {
      const ids = [...cam.keys()];
      tracks.forEach((t, k) => {
        if (X.has(k)) return;
        const cs = [],
          rs = [];
        for (const q of ids) {
          const v = at(t, keys[q]);
          if (v) {
            cs.push(cam.get(q));
            rs.push([v[0] / f, v[1] / f]);
          }
        }
        if (cs.length < 2) return;
        const p = triangulate(cs, rs);
        if (!p) return;
        let bad = 0,
          wide = 0;
        const c0 = centreOf(cs[0]),
          c1 = centreOf(cs[cs.length - 1]),
          a = norm(p.map((x, i) => x - c0[i])),
          b = norm(p.map((x, i) => x - c1[i]));
        wide = Math.acos(Math.min(1, dot(a, b)));
        cs.forEach((c, i) => {
          const v = toCam(c, p);
          if (v[2] < 1e-6 || Math.hypot(v[0] / v[2] - rs[i][0], v[1] / v[2] - rs[i][1]) * f > thr * 2) bad++;
        });
        if (wide > 0.012 && bad <= cs.length * 0.2) X.set(k, p);
      });
    };
    run(12, true);
    more();
    let since = 0;
    while (cam.size < keys.length) {
      let pick = -1,
        n = 0;
      for (let q = 0; q < keys.length; q++) {
        if (cam.has(q)) continue;
        let c = 0;
        for (const k of X.keys()) if (at(tracks[k], keys[q])) c++;
        if (cam.has(q - 1) || cam.has(q + 1)) c += 1000;
        if (c > n) {
          n = c;
          pick = q;
        }
      }
      if (pick < 0) break;
      const near = [...cam.keys()].reduce((a, b) => (Math.abs(b - pick) < Math.abs(a - pick) ? b : a)),
        ob = [];
      for (const [k, p] of X) {
        const v = at(tracks[k], keys[pick]);
        if (v) ob.push([p, v[0], v[1]]);
      }
      if (ob.length < 8) break;
      const r = poseFrom(ob, f, cam.get(near));
      if (r.err > thr * 5) break;
      cam.set(pick, { R: r.R, t: r.t });
      more();
      if (++since >= 3 || cam.size < 6) {
        run(6, cam.size < 4);
        more();
        since = 0;
      }
    }
    run(20);
    more();
    run(20);
    const es = [];
    for (const [k, p] of X)
      for (const [q, c] of cam) {
        const v = at(tracks[k], keys[q]);
        if (!v) continue;
        const w = toCam(c, p);
        es.push(Math.hypot((f * w[0]) / w[2] - v[0], (f * w[1]) / w[2] - v[1]));
      }
    const err = med(es),
      done = cam.size / keys.length;
    if (!(f > W * 0.25 && f < W * 12)) return null;
    return { f, cam, X, err, done, score: (err + 0.15) / done ** 2 / Math.min(1, X.size / 40) };
  }
  // Every frame in between, then points and frames in turns.
  let { f, X } = best;
  const cams = new Array(N).fill(null);
  for (const [q, c] of best.cam) cams[keys[q]] = c;
  const seen = (k) => {
    const r = [];
    for (const [i, p] of X) {
      const v = at(tracks[i], k);
      if (v) r.push([p, v[0], v[1]]);
    }
    return r;
  };
  const lo = Math.min(...[...best.cam.keys()].map((q) => keys[q])),
    hi = Math.max(...[...best.cam.keys()].map((q) => keys[q]));
  const fill = () => {
    let last = cams[lo];
    for (let k = lo; k <= hi; k++) {
      const ob = seen(k);
      if (ob.length >= 6) {
        const r = poseFrom(ob, f, cams[k] || last);
        if (r.err < (8 * W) / 640) cams[k] = { R: r.R, t: r.t, err: r.err };
      }
      if (cams[k]) last = cams[k];
    }
    let p = cams[lo];
    for (let k = lo - 1; k >= 0; k--) {
      const ob = seen(k);
      if (ob.length >= 6) {
        const r = poseFrom(ob, f, p);
        cams[k] = { R: r.R, t: r.t };
      } else cams[k] = p;
      p = cams[k];
    }
    p = cams[hi];
    for (let k = hi + 1; k < N; k++) {
      const ob = seen(k);
      if (ob.length >= 6) {
        const r = poseFrom(ob, f, p);
        cams[k] = { R: r.R, t: r.t };
      } else cams[k] = p;
      p = cams[k];
    }
    for (let k = lo; k <= hi; k++) if (!cams[k]) cams[k] = cams[k - 1];
  };
  fill();
  say(0.8);
  for (let pass = 0; pass < 2; pass++) {
    const nx = new Map();
    tracks.forEach((t, i) => {
      const cs = [],
        rs = [],
        n = t.p.length / 2,
        st = Math.max(1, Math.floor(n / 24));
      for (let k = t.f; k < t.f + n; k += st) {
        const v = at(t, k);
        if (v && cams[k]) {
          cs.push(cams[k]);
          rs.push([v[0] / f, v[1] / f]);
        }
      }
      if (cs.length < 3) return;
      const p = X.get(i) || triangulate(cs, rs);
      if (!p) return;
      const r = refine(p, cs, rs, f),
        a = norm(r.map((x, j) => x - centreOf(cs[0])[j])),
        b = norm(r.map((x, j) => x - centreOf(cs[cs.length - 1])[j]));
      let s = 0,
        bad = 0;
      cs.forEach((c, j) => {
        const v = toCam(c, r),
          e = v[2] > 1e-6 ? Math.hypot(v[0] / v[2] - rs[j][0], v[1] / v[2] - rs[j][1]) * f : 99;
        s += e;
        if (e > (3 * W) / 640) bad++;
      });
      if (bad <= cs.length * 0.15 && Math.acos(Math.min(1, dot(a, b))) > 0.006) nx.set(i, r);
    });
    if (nx.size > 12) X = nx;
    fill();
    say(0.85 + pass * 0.07);
  }
  const es = [];
  for (const [i, p] of X) {
    const t = tracks[i];
    for (let k = t.f; k < t.f + t.p.length / 2; k += 3) {
      const c = cams[k],
        v = at(t, k),
        w = toCam(c, p);
      if (w[2] > 1e-6) es.push(Math.hypot((f * w[0]) / w[2] - v[0], (f * w[1]) / w[2] - v[1]));
    }
  }
  say(1);
  return { kind: 'move', f, cams, pts: [...X].map(([i, p]) => ({ X: p, track: i })), err: med(es), done: best.done };
}
function refine(X, cs, rs, f) {
  for (let it = 0; it < 6; it++) {
    const A = new Float64Array(9),
      b = [0, 0, 0];
    cs.forEach((c, i) => {
      const p = toCam(c, X);
      if (p[2] < 1e-6) return;
      const iz = 1 / p[2],
        u = p[0] * iz,
        v = p[1] * iz,
        ex = (u - rs[i][0]) * f,
        ey = (v - rs[i][1]) * f,
        w = 1 / (1 + (ex * ex + ey * ey) / 4),
        Rt = T(c.R),
        a = mv(Rt, [f * iz, 0, -f * u * iz]),
        d = mv(Rt, [0, f * iz, -f * v * iz]);
      for (let r = 0; r < 3; r++) {
        b[r] -= w * (a[r] * ex + d[r] * ey);
        for (let s = 0; s < 3; s++) A[r * 3 + s] += w * (a[r] * a[s] + d[r] * d[s]);
      }
    });
    for (let k = 0; k < 9; k += 4) A[k] = A[k] * 1.0001 + 1e-12;
    const I = mat3.inv(A);
    if (!I) break;
    const e = mv(I, b);
    X = [X[0] + e[0], X[1] + e[1], X[2] + e[2]];
    if (Math.hypot(...e) < 1e-9) break;
  }
  return X;
}

/* A camera that only turns: no depth can be read, so the points are placed on a sphere around it. */
function pan(tracks, N, W, H, at, keys, say) {
  const run = (f) => {
    const cams = new Array(N).fill(null),
      D = new Map();
    let c = { R: mat3.id(), t: [0, 0, 0] },
      es = [];
    for (let k = 0; k < N; k++) {
      const ob = [];
      for (const [i, d] of D) {
        const v = at(tracks[i], k);
        if (v) ob.push([d.map((x) => x / d.n), v[0], v[1], i]);
      }
      if (ob.length >= 4) {
        const r = poseFrom(ob, f, c, true, 12);
        c = { R: r.R, t: [0, 0, 0] };
        es.push(r.err);
      }
      cams[k] = c;
      const Rt = T(c.R);
      tracks.forEach((t, i) => {
        const v = at(t, k);
        if (!v) return;
        const d = norm(mv(Rt, [v[0] / f, v[1] / f, 1])),
          o = D.get(i);
        if (o) {
          for (let j = 0; j < 3; j++) o[j] += d[j];
          o.n++;
        } else {
          d.n = 1;
          D.set(i, d);
        }
      });
    }
    return { cams, D, err: es.reduce((a, b) => a + b, 0) / (es.length || 1), f };
  };
  let best = null;
  for (const k of [0.6, 0.8, 1.05, 1.4, 1.9, 2.6, 3.6]) {
    const r = run(k * W);
    if (!best || r.err < best.err) best = r;
  }
  for (const s of [1.14, 1.06, 1.025])
    for (const k of [s, 1 / s])
      for (let i = 0; i < 4; i++) {
        const r = run(best.f * k);
        if (r.err < best.err) best = r;
        else break;
      }
  say(1);
  if (best.err > (6 * W) / 640) return null;
  return {
    kind: 'turn',
    f: best.f,
    cams: best.cams,
    pts: [...best.D].filter(([, d]) => d.n > 6).map(([i, d]) => ({ X: norm(d), track: i })),
    err: best.err,
    done: 1,
  };
}
