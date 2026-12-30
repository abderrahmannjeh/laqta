// Cutting a subject out of a picture from a few strokes, and carrying the cut-out from frame to frame. No DOM in here.
import { gray, pyramid, flow } from './cv.js';

/* ---------- small helpers on W x H arrays ---------- */
/* Signed distance to the edge of a mask, in pixels: positive inside. */
export function signed(m, W, H) {
  const d = new Float32Array(W * H),
    BIG = 1e4,
    run = (on) => {
      const a = new Float32Array(W * H);
      for (let i = 0; i < a.length; i++) a[i] = (m[i] ? 1 : 0) === on ? BIG : 0;
      const q = Math.SQRT2;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          let v = a[i];
          if (!v) continue;
          if (x) v = Math.min(v, a[i - 1] + 1);
          if (y) {
            v = Math.min(v, a[i - W] + 1);
            if (x) v = Math.min(v, a[i - W - 1] + q);
            if (x < W - 1) v = Math.min(v, a[i - W + 1] + q);
          }
          a[i] = v;
        }
      for (let y = H - 1; y >= 0; y--)
        for (let x = W - 1; x >= 0; x--) {
          const i = y * W + x;
          let v = a[i];
          if (!v) continue;
          if (x < W - 1) v = Math.min(v, a[i + 1] + 1);
          if (y < H - 1) {
            v = Math.min(v, a[i + W] + 1);
            if (x) v = Math.min(v, a[i + W - 1] + q);
            if (x < W - 1) v = Math.min(v, a[i + W + 1] + q);
          }
          a[i] = v;
        }
      return a;
    },
    a = run(1),
    b = run(0);
  for (let i = 0; i < d.length; i++) d[i] = m[i] ? a[i] - 0.5 : 0.5 - b[i];
  return d;
}
/* Distance from seeds that is long across edges and short along flat areas. */
function geodesic(px, W, H, seed, gam = 0.12) {
  const d = new Float32Array(W * H).fill(1e6);
  for (let i = 0; i < d.length; i++) if (seed[i]) d[i] = 0;
  const c = (i, j, s) => {
    const a = i * 4,
      b = j * 4;
    return s + gam * (Math.abs(px[a] - px[b]) + Math.abs(px[a + 1] - px[b + 1]) + Math.abs(px[a + 2] - px[b + 2]));
  };
  for (let p = 0; p < 3; p++) {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        let v = d[i];
        if (x && d[i - 1] < v) v = Math.min(v, d[i - 1] + c(i, i - 1, 0.3));
        if (y) {
          if (d[i - W] < v) v = Math.min(v, d[i - W] + c(i, i - W, 0.3));
          if (x && d[i - W - 1] < v) v = Math.min(v, d[i - W - 1] + c(i, i - W - 1, 0.42));
          if (x < W - 1 && d[i - W + 1] < v) v = Math.min(v, d[i - W + 1] + c(i, i - W + 1, 0.42));
        }
        d[i] = v;
      }
    for (let y = H - 1; y >= 0; y--)
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        let v = d[i];
        if (x < W - 1 && d[i + 1] < v) v = Math.min(v, d[i + 1] + c(i, i + 1, 0.3));
        if (y < H - 1) {
          if (d[i + W] < v) v = Math.min(v, d[i + W] + c(i, i + W, 0.3));
          if (x && d[i + W - 1] < v) v = Math.min(v, d[i + W - 1] + c(i, i + W - 1, 0.42));
          if (x < W - 1 && d[i + W + 1] < v) v = Math.min(v, d[i + W + 1] + c(i, i + W + 1, 0.42));
        }
        d[i] = v;
      }
  }
  return d;
}

/* A handful of colour clusters with their spread. */
function colours(px, idx, K = 6) {
  const n = idx.length;
  if (!n) return null;
  const st = Math.max(1, Math.floor(n / 4000)),
    S = [];
  for (let i = 0; i < n; i += st) {
    const o = idx[i] * 4;
    S.push([px[o], px[o + 1], px[o + 2]]);
  }
  let C = [S[S.length >> 1]];
  while (C.length < Math.min(K, S.length)) {
    let b = null,
      m = -1;
    for (const s of S) {
      let d = 1e9;
      for (const c of C) d = Math.min(d, (s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2 + (s[2] - c[2]) ** 2);
      if (d > m) {
        m = d;
        b = s;
      }
    }
    if (m < 30) break;
    C.push(b);
  }
  let G = null;
  for (let it = 0; it < 8; it++) {
    G = C.map(() => ({ n: 0, m: [0, 0, 0], v: [0, 0, 0] }));
    for (const s of S) {
      let k = 0,
        m = 1e9;
      C.forEach((c, i) => {
        const d = (s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2 + (s[2] - c[2]) ** 2;
        if (d < m) {
          m = d;
          k = i;
        }
      });
      const g = G[k];
      g.n++;
      for (let j = 0; j < 3; j++) {
        g.m[j] += s[j];
        g.v[j] += s[j] * s[j];
      }
    }
    C = G.map((g, i) => (g.n ? g.m.map((x) => x / g.n) : C[i]));
  }
  return G.filter((g) => g.n > S.length * 0.004).map((g) => {
    const m = g.m.map((x) => x / g.n),
      v = g.v.map((x, j) => Math.max(x / g.n - m[j] * m[j], 0) + 60);
    return { m, iv: v.map((x) => 1 / x), k: g.n / S.length / Math.sqrt(v[0] * v[1] * v[2]) };
  });
}
const like = (G, r, g, b) => {
  let s = 1e-12;
  for (const q of G)
    s +=
      q.k * Math.exp(-0.5 * ((r - q.m[0]) ** 2 * q.iv[0] + (g - q.m[1]) ** 2 * q.iv[1] + (b - q.m[2]) ** 2 * q.iv[2]));
  return s;
};

/* The smoothest cut that agrees with `r` (positive = background), bending to picture edges. fix: 1 stays in, 2 stays out, 3 not part of the problem. */
function cut(r, g, W, H, u0, fix, iters = 160, len = 1) {
  const n = W * H,
    u = Float32Array.from(u0),
    ub = Float32Array.from(u0),
    px = new Float32Array(n),
    py = new Float32Array(n),
    t = 0.35,
    s = 0.35,
    act = [];
  for (let i = 0; i < n; i++) if (fix[i] !== 3) act.push(i);
  for (let k = 0; k < iters; k++) {
    for (const i of act) {
      const x = i % W,
        a = x < W - 1 ? ub[i + 1] - ub[i] : 0,
        b = i + W < n ? ub[i + W] - ub[i] : 0;
      let p = px[i] + s * a,
        q = py[i] + s * b;
      const l = Math.hypot(p, q),
        m = g[i] * len;
      if (l > m) {
        p *= m / l;
        q *= m / l;
      }
      px[i] = p;
      py[i] = q;
    }
    let ch = 0;
    for (const i of act) {
      const x = i % W,
        d = px[i] - (x ? px[i - 1] : 0) + py[i] - (i >= W ? py[i - W] : 0);
      let v = u[i] + t * (d - r[i]);
      v = fix[i] === 1 ? 1 : fix[i] === 2 ? 0 : v < 0 ? 0 : v > 1 ? 1 : v;
      const c = v - u[i];
      ch += Math.abs(c);
      ub[i] = v + c;
      u[i] = v;
    }
    if (k > 30 && ch < act.length * 2e-5) break;
  }
  return u;
}
const edgeMap = (px, W, H) => {
  const g = new Float32Array(W * H);
  let s = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        a = i * 4,
        b = (x < W - 1 ? i + 1 : i) * 4,
        c = (y < H - 1 ? i + W : i) * 4;
      let d = 0;
      for (let k = 0; k < 3; k++) d += (px[a + k] - px[b + k]) ** 2 + (px[a + k] - px[c + k]) ** 2;
      g[i] = d;
      s += d;
    }
  const be = 1 / ((s / g.length) * 1.6 + 40);
  for (let i = 0; i < g.length; i++) g[i] = 0.06 + 0.94 * Math.exp(-g[i] * be);
  return g;
};
/* Keep only the pieces that contain a seed, and fill pin holes. */
function pieces(m, W, H, seed, minHole = 0) {
  const n = W * H,
    lab = new Int32Array(n).fill(-1),
    st = [];
  let L = 0;
  const info = [];
  for (let i = 0; i < n; i++) {
    if (lab[i] >= 0) continue;
    const v = m[i] ? 1 : 0;
    let c = 0,
      s = 0,
      edge = false;
    lab[i] = L;
    st.push(i);
    while (st.length) {
      const p = st.pop(),
        x = p % W;
      c++;
      if (seed && seed[p]) s++;
      if (!x || x === W - 1 || p < W || p >= n - W) edge = true;
      if (x && lab[p - 1] < 0 && (m[p - 1] ? 1 : 0) === v) {
        lab[p - 1] = L;
        st.push(p - 1);
      }
      if (x < W - 1 && lab[p + 1] < 0 && (m[p + 1] ? 1 : 0) === v) {
        lab[p + 1] = L;
        st.push(p + 1);
      }
      if (p >= W && lab[p - W] < 0 && (m[p - W] ? 1 : 0) === v) {
        lab[p - W] = L;
        st.push(p - W);
      }
      if (p < n - W && lab[p + W] < 0 && (m[p + W] ? 1 : 0) === v) {
        lab[p + W] = L;
        st.push(p + W);
      }
    }
    info.push({ v, c, s, edge });
    L++;
  }
  const o = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const q = info[lab[i]];
    o[i] = q.v ? (!seed || q.s > 0 ? 1 : 0) : !q.edge && q.c < minHole ? 1 : 0;
  }
  return o;
}

/* ---------- one frame, from strokes ----------
   fg, bg: seed maps. prev: a cut-out this frame already has (kept away from the new strokes), or null. */
export function fromStrokes(px, W, H, fg, bg, prev = null) {
  const n = W * H;
  let nf = 0,
    nb = 0;
  for (let i = 0; i < n; i++) {
    if (fg[i]) nf++;
    if (bg[i]) nb++;
  }
  if (!nf && !prev) return null;
  const g = edgeMap(px, W, H),
    fix = new Uint8Array(n);
  for (let i = 0; i < n; i++) fix[i] = fg[i] ? 1 : bg[i] ? 2 : 0;
  if (prev) return patch(px, W, H, fg, bg, prev, g, fix);
  const DF = geodesic(px, W, H, fg),
    sD = [...DF].filter((_, i) => i % 7 === 0).sort((a, b) => a - b),
    far = sD[Math.floor(sD.length * 0.55)];
  let m = new Uint8Array(n),
    DB = null;
  if (nb) DB = geodesic(px, W, H, bg);
  let F = [],
    B = [];
  const nearF = sD[Math.floor(sD.length * Math.min(0.5, (nf / n) * 1.6))];
  for (let i = 0; i < n; i++) {
    if (fg[i] || (DF[i] < nearF * 0.8 && !bg[i])) F.push(i);
    if (bg[i] || (!nb && DF[i] > far) || (nb && DB[i] < DF[i] * 0.35)) B.push(i);
  }
  const rim = sD[Math.floor(sD.length * 0.8)];
  for (let i = 0; i < n; i++) if (nb ? DF[i] > rim && !fg[i] : !B.length && DF[i] > far) B.push(i);
  let u = null;
  for (let it = 0; it < 4; it++) {
    const GF = colours(px, F),
      GB = colours(px, B, 8);
    if (!GF || !GB) return null;
    const r = new Float32Array(n),
      soft = it ? 0.6 : 1;
    for (let i = 0; i < n; i++) {
      const o = i * 4,
        q = Math.log(like(GB, px[o], px[o + 1], px[o + 2]) / like(GF, px[o], px[o + 1], px[o + 2]));
      let k = Math.max(-3, Math.min(3, q)) * 0.1;
      if (DB) k += ((DF[i] - DB[i]) / (DF[i] + DB[i] + 1)) * 0.12 * soft;
      else k += (DF[i] / (far + 1) - 0.55) * 0.1 * soft;
      r[i] = Math.max(-0.4, Math.min(0.4, k));
    }
    if (!u) {
      u = new Float32Array(n);
      for (let i = 0; i < n; i++) u[i] = fg[i] || (r[i] < 0 && !bg[i]) ? 1 : 0;
    }
    u = cut(r, g, W, H, u, fix, 220, 1.1);
    for (let i = 0; i < n; i++) m[i] = u[i] > 0.5 ? 1 : 0;
    m = pieces(m, W, H, fg, n * 0.0006);
    F = [];
    B = [];
    for (let i = 0; i < n; i++) (m[i] ? F : B).push(i);
    if (F.length < 20 || B.length < 20) break;
  }
  return m;
}
/* New strokes on a frame that already has a cut-out only change what lies around them. */
function patch(px, W, H, fg, bg, prev, g, fix) {
  const n = W * H,
    any = new Uint8Array(n);
  for (let i = 0; i < n; i++) any[i] = fg[i] || bg[i] ? 1 : 0;
  const D = geodesic(px, W, H, any, 0.1),
    F = [],
    B = [],
    lim = 26;
  for (let i = 0; i < n; i++) {
    if (fg[i] || (prev[i] && !bg[i])) F.push(i);
    if (bg[i] || (!prev[i] && !fg[i])) B.push(i);
  }
  const sf = [],
    sb = [];
  for (let i = 0; i < n; i++) {
    if (fg[i]) sf.push(i);
    if (bg[i]) sb.push(i);
  }
  const GF = colours(px, F, 8),
    GB = colours(px, B, 8),
    QF = sf.length ? colours(px, sf, 4) : null,
    QB = sb.length ? colours(px, sb, 4) : null,
    S = signed(prev, W, H),
    r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4,
      a = px[o],
      b = px[o + 1],
      c = px[o + 2],
      near = Math.exp((-D[i] / lim) * 1.6),
      pr = -Math.max(-1, Math.min(1, S[i] / 5)) * 0.3;
    let q = 0;
    if (near > 0.02) {
      const lf = like(GF || [], a, b, c) + (QF ? like(QF, a, b, c) * 2 : 0),
        lb = like(GB || [], a, b, c) + (QB ? like(QB, a, b, c) * 2 : 0);
      q = Math.max(-3, Math.min(3, Math.log(lb / lf))) * 0.13;
      if (QF && !QB) q -= 0.1 * near;
      if (QB && !QF) q += 0.1 * near;
    }
    r[i] = pr * (1 - near) + q * near;
  }
  const u0 = Float32Array.from(prev, (x) => (x ? 1 : 0)),
    u = cut(r, g, W, H, u0, fix, 220, 1);
  const m = new Uint8Array(n);
  for (let i = 0; i < n; i++) m[i] = u[i] > 0.5 ? 1 : 0;
  return pieces(m, W, H, null, n * 0.0006);
}

/* ---------- from one frame to the next ----------
   The cut-out is moved with the picture, then its edge is decided again by comparing each pixel near it with the labelled colours around the same place one frame earlier. */
/* The colours of the subject and of everything else on a frame the person has approved: they keep later frames from drifting. */
export function palette(px, m) {
  const F = [],
    B = [];
  for (let i = 0; i < m.length; i++) (m[i] ? F : B).push(i);
  return F.length && B.length ? { F: colours(px, F, 10), B: colours(px, B, 14) } : null;
}
const EXP = new Float32Array(1024);
for (let i = 0; i < 1024; i++) EXP[i] = Math.exp(-i / 64);
export function step(a, b, W, H, m, o = {}) {
  const n = W * H,
    A = o.A || pyramid(gray(a, W, H), W, H, 5),
    B = o.B || pyramid(gray(b, W, H), W, H, 5),
    F = flow(B, A, { stop: 1, smooth: 700 }),
    kx = F.W / W,
    ky = F.H / H,
    fu = new Float32Array(n),
    fv = new Float32Array(n),
    w = new Float32Array(n),
    pr = Float32Array.from(m, (x) => (x ? 1 : 0));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const X = Math.min(Math.max((x + 0.5) * kx - 0.5, 0), F.W - 1.001),
        Y = Math.min(Math.max((y + 0.5) * ky - 0.5, 0), F.H - 1.001),
        i = X | 0,
        j = Y | 0,
        s = X - i,
        t = Y - j,
        p = j * F.W + i,
        q = (V) => (V[p] * (1 - s) + V[p + 1] * s) * (1 - t) + (V[p + F.W] * (1 - s) + V[p + F.W + 1] * s) * t,
        k = y * W + x;
      fu[k] = q(F.u) / kx;
      fv[k] = q(F.v) / ky;
      const u = Math.min(Math.max(x + fu[k], 0), W - 1.001),
        v = Math.min(Math.max(y + fv[k], 0), H - 1.001),
        a0 = u | 0,
        b0 = v | 0,
        c = u - a0,
        d = v - b0,
        z = b0 * W + a0;
      w[k] = (pr[z] * (1 - c) + pr[z + 1] * c) * (1 - d) + (pr[z + W] * (1 - c) + pr[z + W + 1] * c) * d;
    }
  const wm = new Uint8Array(n);
  for (let i = 0; i < n; i++) wm[i] = w[i] > 0.5 ? 1 : 0;
  const S = signed(wm, W, H),
    band = o.band || Math.max(9, Math.round(W / 44)),
    R = Math.max(8, Math.round(W / 40)),
    r = new Float32Array(n),
    fix = new Uint8Array(n),
    inv = 64 / (2 * 13 * 13 * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        d = S[i];
      if (d > band) {
        fix[i] = 1;
        continue;
      }
      if (d < -band) {
        fix[i] = 2;
        continue;
      }
      const o4 = i * 4,
        c0 = b[o4],
        c1 = b[o4 + 1],
        c2 = b[o4 + 2],
        X = Math.round(x + fu[i]),
        Y = Math.round(y + fv[i]);
      let f = 1e-3,
        g = 1e-3;
      for (let v = -R; v <= R; v += 2) {
        const yy = Y + v;
        if (yy < 0 || yy >= H) continue;
        for (let u = -R + ((v >> 1) & 1); u <= R; u += 2) {
          const xx = X + u;
          if (xx < 0 || xx >= W) continue;
          const j = yy * W + xx,
            q = j * 4,
            e = (((a[q] - c0) ** 2 + (a[q + 1] - c1) ** 2 + (a[q + 2] - c2) ** 2) * inv) | 0;
          if (e < 1024) {
            const k = EXP[e] * (1 - (u * u + v * v) / (2.4 * R * R));
            if (k > 0) m[j] ? (f += k) : (g += k);
          }
        }
      }
      let q = 0;
      if (o.pal) q = Math.max(-1, Math.min(1, Math.log(like(o.pal.B, c0, c1, c2) / like(o.pal.F, c0, c1, c2)) / 3));
      const seen = Math.min(1, (f + g) / 2.5),
        p = f / (f + g),
        col = (1 - 2 * p) * seen,
        sh = -Math.max(-1, Math.min(1, d / (band * 0.55)));
      r[i] = Math.max(
        -0.35,
        Math.min(
          0.35,
          col * 0.24 + q * 0.14 + sh * (0.1 + 0.2 * (1 - seen * Math.abs(1 - 2 * p)) + (0.12 * Math.abs(d)) / band),
        ),
      );
    }
  const g = edgeMap(b, W, H),
    u = cut(
      r,
      g,
      W,
      H,
      Float32Array.from(w),
      fix.map((v) => (v ? v : 0)),
      90,
      0.75,
    ),
    out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = u[i] > 0.5 ? 1 : 0;
  return { m: pieces(out, W, H, null, n * 0.0003), B };
}

/* ---------- compact storage: run lengths, seven bits at a time ---------- */
export function pack(m) {
  const o = [];
  let v = 0,
    c = 0;
  const put = (k) => {
    while (k > 127) {
      o.push((k & 127) | 128);
      k >>>= 7;
    }
    o.push(k);
  };
  for (let i = 0; i < m.length; i++) {
    if ((m[i] ? 1 : 0) !== v) {
      put(c);
      v ^= 1;
      c = 0;
    }
    c++;
  }
  put(c);
  return Uint8Array.from(o);
}
export function unpack(b, n) {
  const m = new Uint8Array(n);
  let v = 0,
    i = 0,
    p = 0;
  while (p < b.length && i < n) {
    let k = 0,
      s = 0,
      q;
    do {
      q = b[p++];
      k |= (q & 127) << s;
      s += 7;
    } while (q & 128);
    if (v) m.fill(255, i, Math.min(n, i + k));
    i += k;
    v ^= 1;
  }
  return m;
}
