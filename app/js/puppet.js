// The puppet: a mesh laid over a layer and bent by pins, keeping every part as rigid as it can (as-rigid-as-possible deformation).
import { D2R, clamp } from './util.js';
import { distance } from './mesh.js';
import { contours, simplify, area } from './outline.js';

/* The outline a mesh is built from: loops in layer units, taken from the picture once, when the first pin is placed. */
export function outlineOf(al, w, h, s, ox, oy) {
  return contours(al, w, h, 40)
    .filter((l) => Math.abs(area(l)) > 6)
    .map((l) => simplify(l, 0.8).map((p) => [+(p[0] / s + ox).toFixed(1), +(p[1] / s + oy).toFixed(1)]));
}

const memo = new Map();
export function meshFor(loops, tri, grow) {
  const key = JSON.stringify([loops, tri, grow]);
  let M = memo.get(key);
  if (M) return M;
  if (memo.size > 12) memo.delete(memo.keys().next().value);
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    A = 0;
  for (const l of loops) {
    A += area(l);
    for (const p of l) {
      x0 = Math.min(x0, p[0]);
      y0 = Math.min(y0, p[1]);
      x1 = Math.max(x1, p[0]);
      y1 = Math.max(y1, p[1]);
    }
  }
  if (x1 < x0) return null;
  const h = Math.max(Math.sqrt((Math.max(Math.abs(A), 100) * 2.31) / Math.max(tri, 8)), 3),
    m = h * 1.6 + grow;
  x0 -= m;
  y0 -= m;
  x1 += m;
  y1 += m;
  const k = Math.min(1, 600 / Math.max(x1 - x0, y1 - y0)),
    W = Math.ceil((x1 - x0) * k),
    H = Math.ceil((y1 - y0) * k),
    cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.fillStyle = '#fff';
  c.beginPath();
  for (const l of loops) {
    l.forEach((p, i) => (i ? c.lineTo((p[0] - x0) * k, (p[1] - y0) * k) : c.moveTo((p[0] - x0) * k, (p[1] - y0) * k)));
    c.closePath();
  }
  c.fill('evenodd');
  const d = c.getImageData(0, 0, W, H).data,
    out = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] > 100 ? 0 : 255;
  const D = distance(out, W, H, 128, 1e12),
    far = (x, y) => D[clamp(Math.round((y - y0) * k), 0, H - 1) * W + clamp(Math.round((x - x0) * k), 0, W - 1)] / k;
  const rows = Math.ceil((y1 - y0) / (h * 0.866)) + 1,
    cols = Math.ceil((x1 - x0) / h) + 2,
    id = new Int32Array(rows * cols).fill(-1),
    v = [],
    T = [],
    at = (r, q) => [x0 + (q - (r & 1 ? 0 : 0.5)) * h, y0 + r * h * 0.866],
    use = (r, q) => {
      const i = r * cols + q;
      if (id[i] < 0) {
        id[i] = v.length / 2;
        v.push(...at(r, q));
      }
      return id[i];
    },
    lim = grow + h * 0.12;
  for (let r = 0; r < rows - 1; r++)
    for (let q = 0; q < cols - 1; q++)
      for (const t of r & 1
        ? [
            [
              [r, q],
              [r, q + 1],
              [r + 1, q + 1],
            ],
            [
              [r, q],
              [r + 1, q + 1],
              [r + 1, q],
            ],
          ]
        : [
            [
              [r, q],
              [r, q + 1],
              [r + 1, q],
            ],
            [
              [r, q + 1],
              [r + 1, q + 1],
              [r + 1, q],
            ],
          ]) {
        const p = t.map((u) => at(...u)),
          mid = [(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3];
        let hit = far(...mid) <= lim;
        for (let i = 0; i < 3 && !hit; i++) {
          const a = p[i],
            b = p[(i + 1) % 3];
          hit = far(a[0], a[1]) <= lim || far((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) <= lim;
        }
        if (hit) T.push(...t.map((u) => use(...u)));
      }
  const n = v.length / 2,
    nb = Array.from({ length: n }, () => new Set());
  for (let i = 0; i < T.length; i += 3)
    for (let a = 0; a < 3; a++) {
      nb[T[i + a]].add(T[i + ((a + 1) % 3)]);
      nb[T[i + a]].add(T[i + ((a + 2) % 3)]);
    }
  const part = new Int32Array(n).fill(-1);
  let P = 0;
  for (let i = 0; i < n; i++) {
    if (part[i] >= 0) continue;
    const st = [i];
    part[i] = P;
    while (st.length)
      for (const j of nb[st.pop()])
        if (part[j] < 0) {
          part[j] = P;
          st.push(j);
        }
    P++;
  }
  const ptr = new Int32Array(n + 1),
    adj = [];
  nb.forEach((s, i) => {
    adj.push(...s);
    ptr[i + 1] = adj.length;
  });
  M = { v: new Float32Array(v), T: new Uint16Array(T), n, h, ptr, adj: new Int32Array(adj), part, parts: P, key };
  memo.set(key, M);
  return M;
}
/* The triangle a pin sits in, with its weights; outside the mesh, the nearest vertex. */
function seat(M, p) {
  const { v, T } = M;
  for (let i = 0; i < T.length; i += 3) {
    const a = T[i] * 2,
      b = T[i + 1] * 2,
      c = T[i + 2] * 2,
      d = (v[b + 1] - v[c + 1]) * (v[a] - v[c]) + (v[c] - v[b]) * (v[a + 1] - v[c + 1]),
      u = ((v[b + 1] - v[c + 1]) * (p[0] - v[c]) + (v[c] - v[b]) * (p[1] - v[c + 1])) / d,
      w = ((v[c + 1] - v[a + 1]) * (p[0] - v[c]) + (v[a] - v[c]) * (p[1] - v[c + 1])) / d;
    if (u >= -1e-4 && w >= -1e-4 && u + w <= 1.0001) return { i: [a / 2, b / 2, c / 2], w: [u, w, 1 - u - w] };
  }
  let k = 0,
    m = 1e18;
  for (let i = 0; i < M.n; i++) {
    const d = (v[i * 2] - p[0]) ** 2 + (v[i * 2 + 1] - p[1]) ** 2;
    if (d < m) {
      m = d;
      k = i;
    }
  }
  return { i: [k], w: [1] };
}
/* Where every vertex goes for the given pins: [{ kind, rest, pos, rot, scl, amt, ext }]. A pure function of its inputs, so any frame can be drawn on its own. */
const done = new Map();
export function solve(M, pins) {
  const k = M.key + JSON.stringify(pins);
  let r = done.get(k);
  if (r) return r;
  r = bend(M, pins);
  if (done.size > 40) done.delete(done.keys().next().value);
  done.set(k, r);
  return r;
}
function bend(M, pins) {
  const { v, n, ptr, adj, part } = M,
    out = new Float32Array(v),
    hold = pins.filter((q) => q.kind === 'pos' || q.kind === 'adv'),
    starch = pins.filter((q) => q.kind === 'starch' && q.amt > 0);
  if (!hold.length) return out;
  const cons = [],
    add = (i, w, t, k) => cons.push({ i, w, t, k }),
    free = new Uint8Array(M.parts);
  for (const q of hold) {
    const s = seat(M, q.rest);
    free[part[s.i[0]]] = 1;
    add(s.i, s.w, q.pos, 1000);
    if (q.kind === 'adv') {
      const a = q.rot * D2R,
        z = q.scl / 100,
        c = Math.cos(a) * z,
        d = Math.sin(a) * z;
      for (let i = 0; i < n; i++) {
        const x = v[i * 2] - q.rest[0],
          y = v[i * 2 + 1] - q.rest[1];
        if (x * x + y * y < M.h * M.h * 2.6 && part[i] === part[s.i[0]])
          add([i], [1], [q.pos[0] + c * x - d * y, q.pos[1] + d * x + c * y], 60);
      }
    }
  }
  if (
    hold.every((q) => Math.hypot(q.pos[0] - q.rest[0], q.pos[1] - q.rest[1]) < 1e-3 && !q.rot && (q.scl ?? 100) === 100)
  )
    return out;
  const W = new Float32Array(adj.length).fill(1);
  if (starch.length)
    for (let i = 0; i < n; i++)
      for (let k = ptr[i]; k < ptr[i + 1]; k++) {
        const x = (v[i * 2] + v[adj[k] * 2]) / 2,
          y = (v[i * 2 + 1] + v[adj[k] * 2 + 1]) / 2;
        for (const q of starch) {
          const d = Math.hypot(x - q.rest[0], y - q.rest[1]) / q.ext;
          if (d < 1) W[k] += q.amt * 0.6 * (1 - d * d) ** 2;
        }
      }
  // First guess: every point follows the pins rigidly, nearest pins most.
  for (let i = 0; i < n; i++) {
    if (!free[part[i]]) continue;
    let ws = 0,
      px = 0,
      py = 0,
      qx = 0,
      qy = 0;
    const w = hold.map((q) => {
      const k = 1 / ((v[i * 2] - q.rest[0]) ** 2 + (v[i * 2 + 1] - q.rest[1]) ** 2 + 1e-3);
      ws += k;
      px += k * q.rest[0];
      py += k * q.rest[1];
      qx += k * q.pos[0];
      qy += k * q.pos[1];
      return k;
    });
    px /= ws;
    py /= ws;
    qx /= ws;
    qy /= ws;
    let a = 0,
      b = 0;
    hold.forEach((q, j) => {
      const x = q.rest[0] - px,
        y = q.rest[1] - py,
        X = q.pos[0] - qx,
        Y = q.pos[1] - qy;
      a += w[j] * (x * X + y * Y);
      b += w[j] * (x * Y - y * X);
    });
    const l = Math.hypot(a, b);
    a = l > 1e-9 ? a / l : 1;
    b = l > 1e-9 ? b / l : 0;
    const x = v[i * 2] - px,
      y = v[i * 2 + 1] - py;
    out[i * 2] = a * x - b * y + qx;
    out[i * 2 + 1] = b * x + a * y + qy;
  }
  const co = new Float32Array(n),
    si = new Float32Array(n),
    bx = new Float64Array(n),
    by = new Float64Array(n),
    diag = new Float64Array(n),
    mul = (x, r) => {
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = ptr[i]; k < ptr[i + 1]; k++) s += W[k] * 2 * (x[i] - x[adj[k]]);
        r[i] = s;
      }
      for (const c of cons) {
        let s = 0;
        for (let j = 0; j < c.i.length; j++) s += c.w[j] * x[c.i[j]];
        s *= c.k;
        for (let j = 0; j < c.i.length; j++) r[c.i[j]] += c.w[j] * s;
      }
    };
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = ptr[i]; k < ptr[i + 1]; k++) s += W[k] * 2;
    diag[i] = s;
  }
  for (const c of cons) c.i.forEach((i, j) => (diag[i] += c.k * c.w[j] ** 2));
  const X = new Float64Array(n),
    Y = new Float64Array(n),
    r = new Float64Array(n),
    p = new Float64Array(n),
    q = new Float64Array(n),
    z = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    X[i] = out[i * 2];
    Y[i] = out[i * 2 + 1];
  }
  const cg = (x, b) => {
    mul(x, q);
    let rz = 0;
    for (let i = 0; i < n; i++) {
      r[i] = b[i] - q[i];
      z[i] = r[i] / diag[i];
      p[i] = z[i];
      rz += r[i] * z[i];
    }
    for (let it = 0; it < 60 && rz > 1e-5 * n; it++) {
      mul(p, q);
      let pq = 0;
      for (let i = 0; i < n; i++) pq += p[i] * q[i];
      const a = rz / (pq || 1);
      let nz = 0;
      for (let i = 0; i < n; i++) {
        x[i] += a * p[i];
        r[i] -= a * q[i];
        z[i] = r[i] / diag[i];
        nz += r[i] * z[i];
      }
      const g = nz / rz;
      rz = nz;
      for (let i = 0; i < n; i++) p[i] = z[i] + g * p[i];
    }
  };
  for (let it = 0; it < 24; it++) {
    for (let i = 0; i < n; i++) {
      let a = 0,
        b = 0;
      for (let k = ptr[i]; k < ptr[i + 1]; k++) {
        const j = adj[k],
          x = v[i * 2] - v[j * 2],
          y = v[i * 2 + 1] - v[j * 2 + 1],
          u = X[i] - X[j],
          w = Y[i] - Y[j];
        a += W[k] * (x * u + y * w);
        b += W[k] * (x * w - y * u);
      }
      const l = Math.hypot(a, b) || 1;
      co[i] = a / l;
      si[i] = b / l;
    }
    bx.fill(0);
    by.fill(0);
    for (let i = 0; i < n; i++)
      for (let k = ptr[i]; k < ptr[i + 1]; k++) {
        const j = adj[k],
          x = v[i * 2] - v[j * 2],
          y = v[i * 2 + 1] - v[j * 2 + 1],
          c = co[i] + co[j],
          s = si[i] + si[j];
        bx[i] += W[k] * (c * x - s * y);
        by[i] += W[k] * (s * x + c * y);
      }
    for (const c of cons)
      c.i.forEach((i, j) => {
        bx[i] += c.k * c.w[j] * c.t[0];
        by[i] += c.k * c.w[j] * c.t[1];
      });
    let mv = 0;
    const ox = X[n >> 1],
      oy = Y[n >> 1];
    cg(X, bx);
    cg(Y, by);
    mv = Math.abs(X[n >> 1] - ox) + Math.abs(Y[n >> 1] - oy);
    if (it > 5 && mv < 0.01) break;
  }
  for (let i = 0; i < n; i++)
    if (free[part[i]]) {
      out[i * 2] = X[i];
      out[i * 2 + 1] = Y[i];
    }
  return out;
}
/* Triangles sorted so that parts under an "in front" pin are painted last. */
export function order(M, pins) {
  const o = pins.filter((q) => q.kind === 'over' && q.amt);
  if (!o.length) return M.T;
  const { v, T, n } = M,
    d = new Float32Array(n);
  for (let i = 0; i < n; i++)
    for (const q of o) {
      const k = Math.hypot(v[i * 2] - q.rest[0], v[i * 2 + 1] - q.rest[1]) / q.ext;
      if (k < 1) d[i] += q.amt * (1 - k * k);
    }
  const id = Array.from({ length: T.length / 3 }, (_, i) => i),
    z = id.map((i) => d[T[i * 3]] + d[T[i * 3 + 1]] + d[T[i * 3 + 2]]);
  id.sort((a, b) => z[a] - z[b] || a - b);
  const out = new Uint16Array(T.length);
  id.forEach((t, i) => {
    for (let k = 0; k < 3; k++) out[i * 3 + k] = T[t * 3 + k];
  });
  return out;
}

const VS = `#version 300 es
in vec2 a; in vec2 tex2; out vec2 uv; uniform vec2 O,R; uniform float S; void main(){ uv=(tex2-O)*S/R; vec2 p=(a-O)*S/R; gl_Position=vec4(p*2.-1.,0.,1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D A; void main(){ vec2 e=step(vec2(0),uv)*step(uv,vec2(1)); o=texture(A,uv)*e.x*e.y; }`;
export function drawPuppet(G, F, M, V, T) {
  const gl = G.gl,
    r = G.rt(F.w, F.h, true),
    P = G.prog(VS, FS),
    b = (G.pup ||= { o: gl.createVertexArray(), p: gl.createBuffer(), u: gl.createBuffer(), i: gl.createBuffer() });
  gl.bindVertexArray(b.o);
  for (const [k, buf, d] of [
    [0, b.p, V],
    [2, b.u, M.v],
  ]) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(k);
    gl.vertexAttribPointer(k, 2, gl.FLOAT, false, 0, 0);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.i);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, T, gl.DYNAMIC_DRAW);
  G.target(r);
  gl.useProgram(P.p);
  G.blend('over');
  G.uniforms(P, { A: F.tex, O: [F.x, F.y], R: [F.w, F.h], S: F.s });
  gl.drawElements(gl.TRIANGLES, T.length, gl.UNSIGNED_SHORT, 0);
  gl.bindVertexArray(G.vao);
  return { ...F, tex: r.tex, rt: r };
}
