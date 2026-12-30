// Seeing movement: image pyramids, corner points, Lucas-Kanade tracking, robust plane and similarity fits, dense flow. No DOM in here.

export const mat3 = {
  mul: (a, b) => {
    const o = new Array(9);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6];
    return o;
  },
  inv(m) {
    const [a, b, c, d, e, f, g, h, i] = m,
      A = e * i - f * h,
      B = f * g - d * i,
      C = d * h - e * g,
      t = a * A + b * B + c * C;
    return Math.abs(t) < 1e-18
      ? null
      : [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(
          (x) => x / t,
        );
  },
  id: () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
  T: (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]],
  ap: (m, x, y) => {
    const w = m[6] * x + m[7] * y + m[8];
    return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
  },
};
let seed = 1;
export const reseed = (s) => {
  seed = s >>> 0 || 1;
};
export const rnd = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 4294967296;
};

/* ---------- pictures ---------- */
export function gray(px, W, H) {
  const g = new Float32Array(W * H);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = px[j] * 0.299 + px[j + 1] * 0.587 + px[j + 2] * 0.114;
  return g;
}
export function pyramid(g, W, H, n = 4) {
  const out = [{ g, W, H }];
  for (let l = 1; l < n; l++) {
    const a = out[l - 1],
      w = a.W >> 1,
      h = a.H >> 1;
    if (w < 24 || h < 24) break;
    const t = new Float32Array(w * a.H),
      o = new Float32Array(w * h),
      c = (v, m) => (v < 0 ? 0 : v > m ? m : v);
    for (let y = 0; y < a.H; y++)
      for (let x = 0; x < w; x++) {
        const i = x * 2,
          r = y * a.W,
          m = a.W - 1;
        t[y * w + x] =
          (a.g[r + c(i - 1, m)] + a.g[r + c(i + 2, m)]) * 0.125 + (a.g[r + i] + a.g[r + c(i + 1, m)]) * 0.375;
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * 2,
          m = a.H - 1;
        o[y * w + x] =
          (t[c(i - 1, m) * w + x] + t[c(i + 2, m) * w + x]) * 0.125 + (t[i * w + x] + t[c(i + 1, m) * w + x]) * 0.375;
      }
    out.push({ g: o, W: w, H: h });
  }
  return out;
}
export const samp = (I, x, y) => {
  const { g, W, H } = I;
  if (x < 0) x = 0;
  else if (x > W - 1.001) x = W - 1.001;
  if (y < 0) y = 0;
  else if (y > H - 1.001) y = H - 1.001;
  const i = x | 0,
    j = y | 0,
    u = x - i,
    v = y - j,
    p = j * W + i;
  return (g[p] * (1 - u) + g[p + 1] * u) * (1 - v) + (g[p + W] * (1 - u) + g[p + W + 1] * u) * v;
};

/* Points that can be followed: strong change in two directions, spread over the picture. ok(x, y) may refuse places. */
export function corners(I, max = 400, gap = 10, ok = null, have = []) {
  const { g, W, H } = I,
    xx = new Float32Array(W * H),
    xy = new Float32Array(W * H),
    yy = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x,
        dx = (g[i + 1] - g[i - 1]) * 0.5,
        dy = (g[i + W] - g[i - W]) * 0.5;
      xx[i] = dx * dx;
      xy[i] = dx * dy;
      yy[i] = dy * dy;
    }
  const box = (a) => {
    const t = new Float32Array(W * H),
      r = 3;
    for (let y = 0; y < H; y++) {
      let s = 0;
      for (let x = 0; x < W + r; x++) {
        if (x < W) s += a[y * W + x];
        if (x > 2 * r) s -= a[y * W + x - 2 * r - 1];
        if (x >= r) t[y * W + x - r] = s;
      }
    }
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let y = 0; y < H + r; y++) {
        if (y < H) s += t[y * W + x];
        if (y > 2 * r) s -= t[(y - 2 * r - 1) * W + x];
        if (y >= r) a[(y - r) * W + x] = s;
      }
    }
  };
  box(xx);
  box(xy);
  box(yy);
  const R = new Float32Array(W * H);
  let top = 0;
  const m = 8;
  for (let y = m; y < H - m; y++)
    for (let x = m; x < W - m; x++) {
      const i = y * W + x,
        d = (xx[i] - yy[i]) / 2,
        e = (xx[i] + yy[i]) / 2 - Math.sqrt(d * d + xy[i] * xy[i]);
      R[i] = e;
      if (e > top) top = e;
    }
  const c = [];
  for (let y = m; y < H - m; y++)
    for (let x = m; x < W - m; x++) {
      const i = y * W + x,
        v = R[i];
      if (
        v < Math.max(top * 0.002, 40) ||
        v < R[i - 1] ||
        v < R[i + 1] ||
        v < R[i - W] ||
        v < R[i + W] ||
        v < R[i - W - 1] ||
        v < R[i + W + 1] ||
        v < R[i - W + 1] ||
        v < R[i + W - 1]
      )
        continue;
      if (ok && !ok(x, y)) continue;
      c.push([x, y, v]);
    }
  c.sort((a, b) => b[2] - a[2]);
  const cell = gap,
    cw = Math.ceil(W / cell) + 1,
    G = new Map(),
    near = (x, y) => {
      const a = (x / cell) | 0,
        b = (y / cell) | 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++)
          for (const p of G.get((b + j) * cw + a + i) || [])
            if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < gap * gap) return true;
      return false;
    },
    put = (x, y) => {
      const k = ((y / cell) | 0) * cw + ((x / cell) | 0);
      (G.get(k) || G.set(k, []).get(k)).push([x, y]);
    };
  for (const p of have) put(p[0], p[1]);
  const out = [];
  for (const [x, y, v] of c) {
    if (out.length >= max) break;
    if (near(x, y)) continue;
    put(x, y);
    out.push([x, y, v]);
  }
  return out;
}
/* Follow one point from pyramid A to B. Returns [x, y, error] or null. */
export function follow(A, B, x, y, gx = 0, gy = 0, r = 8) {
  let dx = 0,
    dy = 0;
  const n = Math.min(A.length, B.length),
    N = (2 * r + 1) ** 2,
    T = new Float32Array(N),
    X = new Float32Array(N),
    Y = new Float32Array(N);
  dx = gx / 2 ** (n - 1);
  dy = gy / 2 ** (n - 1);
  let err = 0;
  for (let l = n - 1; l >= 0; l--) {
    const a = A[l],
      b = B[l],
      k = 2 ** -l,
      u = (x + 0.5) * k - 0.5,
      v = (y + 0.5) * k - 0.5;
    let xx = 0,
      xy = 0,
      yy = 0,
      i = 0;
    for (let j = -r; j <= r; j++)
      for (let q = -r; q <= r; q++, i++) {
        const px = u + q,
          py = v + j;
        T[i] = samp(a, px, py);
        const gx0 = (samp(a, px + 1, py) - samp(a, px - 1, py)) * 0.5,
          gy0 = (samp(a, px, py + 1) - samp(a, px, py - 1)) * 0.5;
        X[i] = gx0;
        Y[i] = gy0;
        xx += gx0 * gx0;
        xy += gx0 * gy0;
        yy += gy0 * gy0;
      }
    const D = xx * yy - xy * xy,
      me = (xx + yy - Math.sqrt((xx - yy) ** 2 + 4 * xy * xy)) / 2 / N;
    if (D < 1e-6 || me < 0.05) {
      if (!l) return null;
      dx *= 2;
      dy *= 2;
      continue;
    }
    for (let it = 0; it < 14; it++) {
      let bx = 0,
        by = 0,
        s = 0;
      i = 0;
      let mean = 0;
      for (let j = -r; j <= r; j++) for (let q = -r; q <= r; q++, i++) mean += samp(b, u + dx + q, v + dy + j) - T[i];
      mean /= N;
      i = 0;
      for (let j = -r; j <= r; j++)
        for (let q = -r; q <= r; q++, i++) {
          const e = samp(b, u + dx + q, v + dy + j) - T[i] - mean;
          bx += e * X[i];
          by += e * Y[i];
          s += Math.abs(e);
        }
      const ux = (yy * bx - xy * by) / D,
        uy = (xx * by - xy * bx) / D;
      dx -= ux;
      dy -= uy;
      err = s / N;
      if (ux * ux + uy * uy < 1e-5) break;
      if (Math.abs(dx) > b.W || Math.abs(dy) > b.H) return null;
    }
    if (l) {
      dx *= 2;
      dy *= 2;
    }
  }
  const p = x + dx,
    q = y + dy;
  return p < 1 || q < 1 || p > A[0].W - 2 || q > A[0].H - 2 ? null : [p, q, err];
}
/* The same, checked by following the result back to where it came from. */
export function followSafe(A, B, x, y, gx, gy, r, tol = 0.6) {
  const p = follow(A, B, x, y, gx, gy, r);
  if (!p || p[2] > 24) return null;
  const q = follow(B, A, p[0], p[1], x - p[0], y - p[1], r);
  return q && Math.hypot(q[0] - x, q[1] - y) < tol ? p : null;
}

/* ---------- linear algebra ---------- */
export function solveN(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (Math.abs(A[p][i]) < 1e-13) return null;
    [A[i], A[p]] = [A[p], A[i]];
    [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      if (!f) continue;
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * b[c];
    b[i] = s / A[i][i];
  }
  return b;
}
/* Eigenvalues and vectors of a symmetric matrix (Jacobi), smallest first. */
export function eigSym(M) {
  const n = M.length,
    a = M.map((r) => Float64Array.from(r)),
    v = M.map((_, i) => {
      const r = new Float64Array(n);
      r[i] = 1;
      return r;
    });
  for (let s = 0; s < 60; s++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]),
          t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)),
          c = 1 / Math.sqrt(t * t + 1),
          d = t * c;
        for (let k = 0; k < n; k++) {
          const x = a[k][p],
            y = a[k][q];
          a[k][p] = c * x - d * y;
          a[k][q] = d * x + c * y;
        }
        for (let k = 0; k < n; k++) {
          const x = a[p][k],
            y = a[q][k];
          a[p][k] = c * x - d * y;
          a[q][k] = d * x + c * y;
        }
        for (let k = 0; k < n; k++) {
          const x = v[k][p],
            y = v[k][q];
          v[k][p] = c * x - d * y;
          v[k][q] = d * x + c * y;
        }
      }
  }
  const o = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[i][i] - a[j][j]);
  return { val: o.map((i) => a[i][i]), vec: o.map((i) => v.map((r) => r[i])) };
}

/* ---------- plane and similarity fits ---------- */
const centre = (P) => {
  let x = 0,
    y = 0;
  for (const p of P) {
    x += p[0];
    y += p[1];
  }
  x /= P.length;
  y /= P.length;
  let d = 0;
  for (const p of P) d += Math.hypot(p[0] - x, p[1] - y);
  const s = (Math.SQRT2 * P.length) / (d || 1);
  return { T: [s, 0, -s * x, 0, s, -s * y, 0, 0, 1], P: P.map((p) => [(p[0] - x) * s, (p[1] - y) * s]) };
};
export function homography(A, B, w = null) {
  const a = centre(A),
    b = centre(B),
    M = Array.from({ length: 8 }, () => new Float64Array(8)),
    v = new Float64Array(8);
  a.P.forEach((p, i) => {
    const q = b.P[i],
      k = w ? w[i] : 1,
      R = [
        [p[0], p[1], 1, 0, 0, 0, -p[0] * q[0], -p[1] * q[0], q[0]],
        [0, 0, 0, p[0], p[1], 1, -p[0] * q[1], -p[1] * q[1], q[1]],
      ];
    for (const r of R)
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 8; j++) M[i][j] += k * r[i] * r[j];
        v[i] += k * r[i] * r[8];
      }
  });
  const h = solveN(M, v);
  return h && mat3.mul(mat3.inv(b.T), mat3.mul([...h, 1], a.T)).map((x, _, m) => x / m[8]);
}
export function similarity(A, B, w = null) {
  let ax = 0,
    ay = 0,
    bx = 0,
    by = 0,
    W = 0;
  A.forEach((p, i) => {
    const k = w ? w[i] : 1,
      q = B[i];
    ax += p[0] * k;
    ay += p[1] * k;
    bx += q[0] * k;
    by += q[1] * k;
    W += k;
  });
  ax /= W;
  ay /= W;
  bx /= W;
  by /= W;
  let c = 0,
    s = 0,
    n = 0;
  A.forEach((p, i) => {
    const k = w ? w[i] : 1,
      q = B[i],
      x = p[0] - ax,
      y = p[1] - ay,
      u = q[0] - bx,
      v = q[1] - by;
    c += k * (x * u + y * v);
    s += k * (x * v - y * u);
    n += k * (x * x + y * y);
  });
  c /= n || 1;
  s /= n || 1;
  return [c, -s, bx - c * ax + s * ay, s, c, by - s * ax - c * ay, 0, 0, 1];
}
export const shiftOnly = (A, B, w = null) => {
  let x = 0,
    y = 0,
    W = 0;
  A.forEach((p, i) => {
    const k = w ? w[i] : 1;
    x += (B[i][0] - p[0]) * k;
    y += (B[i][1] - p[1]) * k;
    W += k;
  });
  return [1, 0, x / W, 0, 1, y / W, 0, 0, 1];
};
/* Fit that ignores points moving on their own. kind: 'shift' | 'sim' | 'plane'. Returns { M, inl, err }. */
export function robust(A, B, kind = 'plane', thr = 1.5, iter = 300) {
  const n = A.length,
    need = kind === 'plane' ? 4 : kind === 'sim' ? 2 : 1,
    fit = kind === 'plane' ? homography : kind === 'sim' ? similarity : shiftOnly;
  if (n < need) return null;
  const count = (M) => {
    const r = [];
    for (let i = 0; i < n; i++) {
      const p = mat3.ap(M, A[i][0], A[i][1]);
      if ((p[0] - B[i][0]) ** 2 + (p[1] - B[i][1]) ** 2 < thr * thr) r.push(i);
    }
    return r;
  };
  let best = [];
  for (let k = 0; k < iter; k++) {
    const s = new Set();
    while (s.size < need) s.add((rnd() * n) | 0);
    const q = [...s],
      M = fit(
        q.map((i) => A[i]),
        q.map((i) => B[i]),
      );
    if (!M || !M.every(Number.isFinite)) continue;
    const r = count(M);
    if (r.length > best.length) {
      best = r;
      if (r.length > n * 0.92) break;
    }
  }
  if (best.length < need) return null;
  let M = null;
  for (let k = 0; k < 4; k++) {
    M = fit(
      best.map((i) => A[i]),
      best.map((i) => B[i]),
    );
    if (!M) return null;
    const r = count(M);
    if (r.length === best.length && k) break;
    if (r.length >= need) best = r;
  }
  let e = 0;
  for (const i of best) {
    const p = mat3.ap(M, A[i][0], A[i][1]);
    e += Math.hypot(p[0] - B[i][0], p[1] - B[i][1]);
  }
  return { M, inl: best, err: e / best.length };
}

/* ---------- a flat surface, followed as a whole ----------
   The reference picture inside the region is compared directly with each new frame; brightness and contrast may change. */
export function planeRef(P, poly, max = 5000) {
  const lv = P.map((I, l) => {
    const k = 2 ** -l,
      q = poly.map((p) => [(p[0] + 0.5) * k - 0.5, (p[1] + 0.5) * k - 0.5]),
      x0 = Math.max(1, Math.floor(Math.min(...q.map((p) => p[0])))),
      x1 = Math.min(I.W - 2, Math.ceil(Math.max(...q.map((p) => p[0])))),
      y0 = Math.max(1, Math.floor(Math.min(...q.map((p) => p[1])))),
      y1 = Math.min(I.H - 2, Math.ceil(Math.max(...q.map((p) => p[1])))),
      pts = [],
      st = Math.max(1, Math.sqrt(((x1 - x0) * (y1 - y0)) / max));
    for (let y = y0; y <= y1; y += st)
      for (let x = x0; x <= x1; x += st) if (inPoly(q, x, y)) pts.push([Math.round(x), Math.round(y)]);
    return { pts, k };
  });
  const c = poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]),
    z = Math.max(...poly.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))) || 1,
    N = [1 / z, 0, -c[0] / z, 0, 1 / z, -c[1] / z, 0, 0, 1];
  return {
    N,
    Ni: mat3.inv(N),
    lv: lv.map((o, l) => {
      const I = P[l],
        n = o.pts.length,
        T = new Float32Array(n),
        J = new Float32Array(n * 8),
        U = new Float32Array(n * 2);
      let m = 0;
      o.pts.forEach(([x, y], i) => {
        const p = y * I.W + x,
          X = ((x + 0.5) / o.k - 0.5 - c[0]) / z,
          Y = ((y + 0.5) / o.k - 0.5 - c[1]) / z,
          gx = (I.g[p + 1] - I.g[p - 1]) * 0.5 * o.k * z,
          gy = (I.g[p + I.W] - I.g[p - I.W]) * 0.5 * o.k * z;
        T[i] = I.g[p];
        m += T[i];
        U[i * 2] = X;
        U[i * 2 + 1] = Y;
        const g = -(gx * X + gy * Y);
        J.set([gx * X, gx * Y, gx, gy * X, gy * Y, gy, g * X, g * Y], i * 8);
      });
      m /= n || 1;
      let s = 0;
      for (let i = 0; i < n; i++) s += (T[i] - m) ** 2;
      return { n, T, J, U, m, s: Math.sqrt(s / (n || 1)) || 1 };
    }),
  };
}
export function planeAlign(R, B, H0, kind = 'plane') {
  let H = mat3.mul(H0, R.Ni),
    score = 0;
  const dof = kind === 'plane' ? 8 : 6;
  for (let l = Math.min(R.lv.length, B.length) - 1; l >= 0; l--) {
    const q = R.lv[l],
      I = B[l],
      k = 2 ** -l;
    if (q.n < 60) continue;
    const V = new Float32Array(q.n);
    for (let it = 0; it < 24; it++) {
      let m = 0,
        c = 0;
      for (let i = 0; i < q.n; i++) {
        const X = q.U[i * 2],
          Y = q.U[i * 2 + 1],
          w = H[6] * X + H[7] * Y + H[8],
          x = ((H[0] * X + H[1] * Y + H[2]) / w + 0.5) * k - 0.5,
          y = ((H[3] * X + H[4] * Y + H[5]) / w + 0.5) * k - 0.5;
        if (x < 0 || y < 0 || x > I.W - 1 || y > I.H - 1) {
          V[i] = NaN;
          continue;
        }
        V[i] = samp(I, x, y);
        m += V[i];
        c++;
      }
      if (c < q.n * 0.25) return null;
      m /= c;
      let s = 0;
      for (let i = 0; i < q.n; i++) if (V[i] === V[i]) s += (V[i] - m) ** 2;
      s = Math.sqrt(s / c) || 1;
      const A = Array.from({ length: dof }, () => new Float64Array(dof)),
        b = new Float64Array(dof),
        g = q.s / s;
      let cc = 0;
      for (let i = 0; i < q.n; i++) {
        if (V[i] !== V[i]) continue;
        const e = (V[i] - m) * g - (q.T[i] - q.m),
          w = 1 / (1 + (e / (q.s * 0.8)) ** 2);
        cc += (V[i] - m) * (q.T[i] - q.m);
        for (let r = 0; r < dof; r++) {
          const jr = q.J[i * 8 + r] * w;
          b[r] += jr * e;
          for (let d = r; d < dof; d++) A[r][d] += jr * q.J[i * 8 + d];
        }
      }
      score = cc / (c * s * q.s);
      for (let r = 0; r < dof; r++) {
        for (let d = 0; d < r; d++) A[r][d] = A[d][r];
        A[r][r] *= 1.0001;
      }
      const p = solveN(A, b);
      if (!p) break;
      const D = [1 + p[0], p[1], p[2], p[3], 1 + p[4], p[5], p[6] || 0, p[7] || 0, 1],
        Di = mat3.inv(D);
      if (!Di) return null;
      H = mat3.mul(H, Di).map((x, _, a) => x / a[8]);
      if (Math.hypot(...p) < 2e-5 * (1 + l)) break;
    }
  }
  return { H: mat3.mul(H, R.N).map((x, _, a) => x / a[8]), score };
}
export function inPoly(q, x, y) {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const a = q[i],
      b = q[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/* ---------- dense movement between two pictures ----------
   Coarse to fine: small patches are searched first, trying their neighbours' answers too; the result is then smoothed, but not across edges. */
const PS = 8,
  ST = 4;
function patches(a, b, u, v) {
  const { W, H } = a,
    nx = Math.max(1, Math.floor((W - PS) / ST) + 1),
    ny = Math.max(1, Math.floor((H - PS) / ST) + 1),
    pu = new Float32Array(nx * ny),
    pv = new Float32Array(nx * ny),
    N = PS * PS,
    T = new Float32Array(N),
    X = new Float32Array(N),
    Y = new Float32Array(N),
    V = new Float32Array(N),
    su = new Float32Array(W * H),
    sv = new Float32Array(W * H),
    sw = new Float32Array(W * H);
  const cost = (x0, y0, p, q) => {
    let m = 0;
    for (let j = 0, i = 0; j < PS; j++)
      for (let k = 0; k < PS; k++, i++) m += V[i] = samp(b, x0 + k + p, y0 + j + q) - T[i];
    m /= N;
    let s = 0;
    for (let i = 0; i < N; i++) {
      V[i] -= m;
      s += V[i] * V[i];
    }
    return s;
  };
  for (let gy = 0; gy < ny; gy++)
    for (let gx = 0; gx < nx; gx++) {
      const x0 = gx * ST,
        y0 = gy * ST,
        g = gy * nx + gx;
      let xx = 1e-3,
        xy = 0,
        yy = 1e-3;
      for (let j = 0, i = 0; j < PS; j++)
        for (let k = 0; k < PS; k++, i++) {
          const o = (y0 + j) * W + x0 + k;
          T[i] = a.g[o];
          const l = x0 + k ? o - 1 : o,
            r = x0 + k < W - 1 ? o + 1 : o,
            t = y0 + j ? o - W : o,
            d = y0 + j < H - 1 ? o + W : o;
          X[i] = (a.g[r] - a.g[l]) * 0.5;
          Y[i] = (a.g[d] - a.g[t]) * 0.5;
          xx += X[i] * X[i];
          xy += X[i] * Y[i];
          yy += Y[i] * Y[i];
        }
      const c = (y0 + 4) * W + x0 + 4,
        i0 = u[c],
        j0 = v[c];
      let p = i0,
        q = j0,
        best = cost(x0, y0, p, q);
      for (const n of [gx ? g - 1 : -1, gy ? g - nx : -1])
        if (n >= 0) {
          const s = cost(x0, y0, pu[n], pv[n]);
          if (s < best * 0.9) {
            best = s;
            p = pu[n];
            q = pv[n];
          }
        }
      const D = xx * yy - xy * xy;
      if (D > 30)
        for (let it = 0; it < 10; it++) {
          const s = cost(x0, y0, p, q);
          if (s > best * 1.0001 && it) break;
          best = Math.min(best, s);
          let bx = 0,
            by = 0;
          for (let i = 0; i < N; i++) {
            bx += V[i] * X[i];
            by += V[i] * Y[i];
          }
          const dx = (yy * bx - xy * by) / D,
            dy = (xx * by - xy * bx) / D;
          if (Math.abs(dx) > PS || Math.abs(dy) > PS) break;
          p -= dx;
          q -= dy;
          if (dx * dx + dy * dy < 1e-4) break;
        }
      best = cost(x0, y0, p, q);
      pu[g] = p;
      pv[g] = q;
      for (let j = 0, i = 0; j < PS; j++)
        for (let k = 0; k < PS; k++, i++) {
          const o = (y0 + j) * W + x0 + k,
            w = 1 / Math.max(1, Math.abs(V[i])) / (1 + (best / N) * 0.02);
          su[o] += p * w;
          sv[o] += q * w;
          sw[o] += w;
        }
    }
  for (let i = 0; i < u.length; i++)
    if (sw[i]) {
      u[i] = su[i] / sw[i];
      v[i] = sv[i] / sw[i];
    }
}
export function flow(A, B, o = {}) {
  let U = null,
    V = null,
    w = 0,
    h = 0;
  const lam = o.smooth ?? 500,
    M = o.start || null;
  for (let l = Math.min(A.length, B.length) - 1; l >= (o.stop || 0); l--) {
    const a = A[l],
      b = B[l],
      W = a.W,
      H = a.H,
      n = W * H,
      u = new Float32Array(n),
      v = new Float32Array(n),
      k = 2 ** l;
    if (U)
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const fx = Math.min(Math.max(((x + 0.5) * w) / W - 0.5, 0), w - 1.001),
            fy = Math.min(Math.max(((y + 0.5) * h) / H - 0.5, 0), h - 1.001),
            i = fx | 0,
            j = fy | 0,
            s = fx - i,
            t = fy - j,
            p = j * w + i,
            m = (q) => (q[p] * (1 - s) + q[p + 1] * s) * (1 - t) + (q[p + w] * (1 - s) + q[p + w + 1] * s) * t;
          u[y * W + x] = (m(U) * W) / w;
          v[y * W + x] = (m(V) * H) / h;
        }
    else if (M)
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const X = (x + 0.5) * k - 0.5,
            Y = (y + 0.5) * k - 0.5,
            p = mat3.ap(M, X, Y);
          u[y * W + x] = (p[0] - X) / k;
          v[y * W + x] = (p[1] - Y) / k;
        }
    if (W >= PS && H >= PS) patches(a, b, u, v);
    const gx = new Float32Array(n),
      gy = new Float32Array(n),
      gt = new Float32Array(n),
      ex = new Float32Array(n),
      ey = new Float32Array(n),
      du = new Float32Array(n),
      dv = new Float32Array(n);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        ex[i] = x < W - 1 ? 1 / (1 + Math.abs(a.g[i + 1] - a.g[i]) * 0.15) : 0;
        ey[i] = y < H - 1 ? 1 / (1 + Math.abs(a.g[i + W] - a.g[i]) * 0.15) : 0;
      }
    for (let warp = 0; warp < 2; warp++) {
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = y * W + x,
            X = x + u[i],
            Y = y + v[i];
          if (X < 0 || Y < 0 || X > W - 1 || Y > H - 1) {
            gx[i] = gy[i] = gt[i] = 0;
            continue;
          }
          const x0 = x ? i - 1 : i,
            x1 = x < W - 1 ? i + 1 : i,
            y0 = y ? i - W : i,
            y1 = y < H - 1 ? i + W : i;
          gx[i] = (a.g[x1] - a.g[x0] + (samp(b, X + 1, Y) - samp(b, X - 1, Y))) * 0.25;
          gy[i] = (a.g[y1] - a.g[y0] + (samp(b, X, Y + 1) - samp(b, X, Y - 1))) * 0.25;
          gt[i] = samp(b, X, Y) - a.g[i];
        }
      du.fill(0);
      dv.fill(0);
      for (let it = 0; it < 12; it++)
        for (let c = 0; c < 2; c++)
          for (let y = 0; y < H; y++)
            for (let x = (y + c) & 1; x < W; x += 2) {
              // red-black sweeps converge about twice as fast as averaging everything at once
              const i = y * W + x;
              let s = 1e-6,
                mu = 0,
                mv = 0;
              if (x) {
                const j = i - 1,
                  e = ex[j];
                s += e;
                mu += e * (u[j] + du[j]);
                mv += e * (v[j] + dv[j]);
              }
              if (x < W - 1) {
                const j = i + 1,
                  e = ex[i];
                s += e;
                mu += e * (u[j] + du[j]);
                mv += e * (v[j] + dv[j]);
              }
              if (y) {
                const j = i - W,
                  e = ey[j];
                s += e;
                mu += e * (u[j] + du[j]);
                mv += e * (v[j] + dv[j]);
              }
              if (y < H - 1) {
                const j = i + W,
                  e = ey[i];
                s += e;
                mu += e * (u[j] + du[j]);
                mv += e * (v[j] + dv[j]);
              }
              mu = mu / s - u[i];
              mv = mv / s - v[i];
              const r = gt[i] + gx[i] * mu + gy[i] * mv,
                q = 1 / (1 + Math.abs(r) * 0.1),
                d = q * (gx[i] * gx[i] + gy[i] * gy[i]) + lam * 0.0625 * s;
              du[i] += (mu - (q * gx[i] * r) / d - du[i]) * 1.5;
              dv[i] += (mv - (q * gy[i] * r) / d - dv[i]) * 1.5;
            }
      for (let i = 0; i < n; i++) {
        u[i] += du[i];
        v[i] += dv[i];
      }
    }
    U = u;
    V = v;
    w = W;
    h = H;
  }
  return { u: U, v: V, W: w, H: h };
}
