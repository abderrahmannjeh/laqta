// Everything that follows the picture: a point, a flat surface, a mask, the shake of the camera, and the camera itself in space.
import { S, bus, comp, newLayer, newFx, addLayer, commit, toComp, getVal, rawSize, zoom0 } from './model.js';
import { bounds } from './render.js';
import { m4, clamp, uid, invH, plane, applyH, D2R, copy } from './util.js';
import { toast } from './widgets.js';
import { pickPoint } from './viewer.js';
import { feed, working, framesOf, sized, compute } from './feed.js';
import { mat3, gray, pyramid, corners, follow, followSafe, robust, planeRef, planeAlign, samp } from './cv.js';
import { pathSegs } from './raster.js';
import { T, tr, words } from './text.js';

words({
  trackPick: 'Click a clear point in the video to follow',
  tracking: 'Tracking…',
  trackDone: 'Tracking finished. Parent any layer to the “Track” null.',
  trackLost: 'The point was lost here; everything before it is kept',
  trackN: 'Track',
  stabT: 'Stabilizing',
  stabDone: 'Shake removed. Adjust the smoothness in the effect.',
  camT: 'Solving the camera',
  camFollow: 'Following points',
  camSolve: 'Working out the camera',
  camFail: 'The camera could not be solved. Clips with visible movement and detail work best.',
  camDone: 'Camera solved. Pick points in the picture to place text or objects.',
  camTurn: 'The camera only turns in this clip, so depth is unknown. A turning camera was created.',
  camName: 'Tracked camera',
  planeT: 'Following the surface',
  planeLost: 'The surface was lost at this frame; everything before it is kept',
  planeDone: 'Surface tracked. Choose the layer to attach in the effect.',
  maskT: 'Tracking the mask',
  maskDone: 'Mask tracked',
  few: 'There is too little detail to follow here',
  needVideo: 'Choose a video layer',
  pinned: 'Layer attached to the surface',
});
const lin = () => ({ o: [1 / 3, 1 / 3], i: [2 / 3, 2 / 3] }),
  key = (t, v) => ({ id: uid(), t: +t.toFixed(5), v, ...lin() }),
  r2 = (x) => Math.round(x * 100) / 100;

/* ---------- one point ---------- */
export function trackLayer(L, R) {
  toast(T('trackPick'));
  pickPoint((p) => point(L, p, R));
}
async function point(L, p, R) {
  const C = comp(),
    H = invH(plane(toComp(L, C, S.time)));
  if (!H) return;
  const b = bounds(L, C),
    q0 = applyH(H, ...p),
    w = b[2] - b[0],
    h = b[3] - b[1];
  if (q0[0] < b[0] || q0[1] < b[1] || q0[0] > b[2] || q0[1] > b[3]) return toast(T('trackPick'));
  const [W, HH] = sized(w, h, 960),
    k = W / w,
    times = framesOf(L, C, S.time),
    win = working(T('tracking'));
  let pos = [(q0[0] - b[0]) * k, (q0[1] - b[1]) * k],
    vel = [0, 0],
    prev = null,
    first = null,
    tpl = null,
    lost = false;
  const keys = [],
    PR = 11,
    SR = 24;
  const patch = (I, u, v) => {
      const o = new Float32Array((2 * PR + 1) ** 2);
      let n = 0,
        m = 0;
      for (let j = -PR; j <= PR; j++) for (let i = -PR; i <= PR; i++) m += o[n++] = samp(I, u + i, v + j);
      m /= n;
      let s = 0;
      for (let i = 0; i < n; i++) {
        o[i] -= m;
        s += o[i] * o[i];
      }
      s = Math.sqrt(s) || 1;
      for (let i = 0; i < n; i++) o[i] /= s;
      return o;
    },
    ncc = (a, c) => {
      let s = 0;
      for (let i = 0; i < a.length; i++) s += a[i] * c[i];
      return s;
    };
  try {
    await feed(R, C, L, times, W, HH, (px, i, t) => {
      if (win.stopped) return false;
      const P = pyramid(gray(px, W, HH), W, HH, 4);
      if (!prev) {
        first = P;
        tpl = patch(P[0], ...pos);
      } else {
        let at = followSafe(prev, P, pos[0], pos[1], vel[0], vel[1], 10, 1),
          s = at ? ncc(patch(P[0], at[0], at[1]), tpl) : -1;
        if (s < 0.82) {
          const c = [pos[0] + vel[0], pos[1] + vel[1]];
          let bs = s,
            ba = at;
          for (let j = -SR; j <= SR; j += 3)
            for (let u = -SR; u <= SR; u += 3) {
              const v = ncc(patch(P[0], c[0] + u, c[1] + j), tpl);
              if (v > bs) {
                bs = v;
                ba = [c[0] + u, c[1] + j];
              }
            }
          at = ba;
          s = bs;
        }
        if (at) {
          const d = follow(
            first,
            P,
            (q0[0] - b[0]) * k,
            (q0[1] - b[1]) * k,
            at[0] - (q0[0] - b[0]) * k,
            at[1] - (q0[1] - b[1]) * k,
            10,
          );
          if (d && Math.hypot(d[0] - at[0], d[1] - at[1]) < 2 && ncc(patch(P[0], d[0], d[1]), tpl) >= s - 0.01) at = d;
        } // compare with the first frame too, so small errors do not add up
        if (!at || s < 0.5) {
          lost = true;
          return false;
        }
        vel = [(at[0] - pos[0]) * 0.85, (at[1] - pos[1]) * 0.85];
        pos = [at[0], at[1]];
        if (s > 0.9) tpl = patch(P[0], ...pos).map((x, q) => x * 0.15 + tpl[q] * 0.85);
      }
      prev = P;
      const c0 = m4.p(toComp(L, C, t), pos[0] / k + b[0], pos[1] / k + b[1]);
      keys.push(key(t, [r2(c0[0] / c0[3]), r2(c0[1] / c0[3]), 0]));
      win.set((i + 1) / times.length, `${i + 1} / ${times.length}`);
      if (i % 4 === 0)
        win.show(px, W, HH, (x) => {
          x.strokeStyle = '#ff5a4d';
          x.lineWidth = 2;
          x.strokeRect(pos[0] - 14, pos[1] - 14, 28, 28);
        });
    });
  } finally {
    win.close();
  }
  if (keys.length < 2) return;
  const n = newLayer('null', C, { name: T('trackN') });
  n.ip = times[0];
  n.op = L.op;
  n.p.position = { v: keys[0].v, k: keys };
  addLayer(n, C, C.layers.indexOf(L));
  commit();
  toast(T(lost ? 'trackLost' : 'trackDone'));
}

/* ---------- many points, for the stabilizer and the camera ---------- */
async function points(R, C, L, times, W, H, win, o = {}) {
  let prev = null,
    live = [];
  const tracks = [],
    max = o.max || 320,
    gap = o.gap || Math.round(W / 34);
  const n = await feed(R, C, L, times, W, H, (px, i) => {
    if (win.stopped) return false;
    const P = pyramid(gray(px, W, H), W, H, 4);
    if (prev) {
      const next = [];
      for (const t of live) {
        const m = t.p.length,
          x = t.p[m - 2],
          y = t.p[m - 1],
          vx = m > 2 ? x - t.p[m - 4] : 0,
          vy = m > 2 ? y - t.p[m - 3] : 0,
          q = followSafe(prev, P, x, y, vx, vy, 8, 0.7);
        if (q) {
          t.p.push(q[0], q[1]);
          next.push(t);
        }
      }
      live = next;
    }
    if (!prev || (live.length < max * 0.8 && i % 3 === 0) || live.length < max * 0.4)
      for (const c of corners(
        P[0],
        max - live.length,
        gap,
        null,
        live.map((t) => t.p.slice(-2)),
      )) {
        const t = { f: i, p: [c[0], c[1]] };
        tracks.push(t);
        live.push(t);
      }
    prev = P;
    win.set(((i + 1) / times.length) * (o.part || 1), `${T('camFollow')} · ${i + 1} / ${times.length}`);
    if (i % 4 === 0)
      win.show(px, W, H, (x) => {
        x.fillStyle = '#ffd34d';
        for (const t of live) x.fillRect(t.p[t.p.length - 2] - 1.5, t.p[t.p.length - 1] - 1.5, 3, 3);
      });
  });
  return { tracks, n };
}

/* ---------- shake ---------- */
export async function stabilize(L, R) {
  const C = comp(),
    [w, h] = rawSize(L, C),
    times = framesOf(L, C);
  if (times.length < 3 || !w) return toast(T('needVideo'));
  const [W, H] = sized(w, h, 720),
    win = working(T('stabT'));
  let r;
  try {
    r = await points(R, C, L, times, W, H, win, { max: 260 });
  } finally {
    win.close();
  }
  if (r.n < 3) return;
  const at = (t, k) => {
      const i = k - t.f;
      return i < 0 || i * 2 >= t.p.length ? null : [t.p[i * 2], t.p[i * 2 + 1]];
    },
    k = W / w,
    K = [k, 0, 0, 0, k, 0, 0, 0, 1],
    Ki = [1 / k, 0, 0, 0, 1 / k, 0, 0, 0, 1],
    m = [];
  let few = 0;
  for (let i = 0; i < r.n - 1; i++) {
    const A = [],
      B = [];
    for (const t of r.tracks) {
      const a = at(t, i),
        b = at(t, i + 1);
      if (a && b) {
        A.push(a);
        B.push(b);
      }
    }
    let M = mat3.id();
    const s = robust(A, B, 'sim', 1.2, 120);
    if (s) {
      M = s.M;
      const p = A.length > 40 && robust(A, B, 'plane', 1, 160);
      if (p && p.inl.length > s.inl.length * 1.08 && Math.abs(p.M[6]) + Math.abs(p.M[7]) < 4e-4) M = p.M;
    } else few++;
    const Q = mat3.mul(Ki, mat3.mul(M, K));
    m.push(Q.slice(0, 8).map((x) => +(x / Q[8]).toPrecision(8)));
  }
  if (few > r.n * 0.4) return toast(T('few'), 'bad');
  let f = L.fx.find((f) => f.type === 'stab');
  if (!f) {
    f = newFx('stab', L, C);
    L.fx.unshift(f);
  }
  f.mo = { id: uid(), t0: times[0] - L.st, fps: C.fps, w, h, m };
  S.fx = f.id;
  commit();
  toast(T('stabDone'));
  return f;
}

/* ---------- a flat surface ---------- */
/* Follow a region from the current frame. Gives a matrix per frame, from the first frame to that one, in layer units. */
async function region(R, C, L, poly, kind, title) {
  const b = bounds(L, C),
    w = b[2] - b[0],
    h = b[3] - b[1],
    [W, H] = sized(w, h, 800),
    k = W / w,
    times = framesOf(L, C, S.time),
    win = working(title),
    out = [],
    Q = poly.map((p) => [(p[0] - b[0]) * k, (p[1] - b[1]) * k]),
    K = [k, 0, -b[0] * k, 0, k, -b[1] * k, 0, 0, 1],
    Ki = mat3.inv(K);
  let ref = null,
    base = mat3.id(),
    Hc = mat3.id(),
    prev = null,
    lost = false,
    step = mat3.id();
  try {
    await feed(R, C, L, times, W, H, (px, i, t) => {
      if (win.stopped) return false;
      const P = pyramid(gray(px, W, H), W, H, 5);
      if (!ref) {
        ref = planeRef(P, Q);
        if (ref.lv[0].n < 80) return false;
      } else {
        const now = Q.map((p) => mat3.ap(Hc, ...p)),
          pts = corners(prev[0], 90, 7, (x, y) => inside(now, x, y)),
          A = [],
          B = [];
        for (const c of pts) {
          const g = mat3.ap(step, c[0], c[1]),
            q = followSafe(prev, P, c[0], c[1], g[0] - c[0], g[1] - c[1], 8, 1);
          if (q) {
            A.push([c[0], c[1]]);
            B.push([q[0], q[1]]);
          }
        }
        const fit = A.length >= 6 ? robust(A, B, A.length > 14 && kind === 'plane' ? 'plane' : 'sim', 1.5, 200) : null,
          G = fit ? mat3.mul(fit.M, Hc) : mat3.mul(step, Hc);
        const rel = mat3.mul(G, mat3.inv(base));
        let a = planeAlign(ref, P, rel, kind);
        if (!a || a.score < 0.72 || drift(Q, mat3.mul(a.H, base), G) > W * 0.06) {
          const r2 = planeRef(prev, now);
          if (r2.lv[0].n > 80) {
            const b2 = Hc,
              a2 = planeAlign(r2, P, mat3.mul(G, mat3.inv(b2)), kind);
            if (a2 && a2.score > 0.6) {
              ref = r2;
              base = b2;
              a = a2;
            } else a = fit && fit.inl.length > 8 ? { H: rel, score: 0.6 } : null;
          }
        }
        if (!a || a.score < 0.45) {
          lost = true;
          return false;
        }
        const N = mat3.mul(a.H, base).map((x, _, m) => x / m[8]);
        step = mat3.mul(N, mat3.inv(Hc)).map((x, _, m) => x / m[8]);
        Hc = N;
      }
      prev = P;
      out.push({ t, H: mat3.mul(Ki, mat3.mul(Hc, K)).map((x, _, m) => x / m[8]) });
      win.set((i + 1) / times.length, `${i + 1} / ${times.length}`);
      if (i % 3 === 0)
        win.show(px, W, H, (x) => {
          x.strokeStyle = '#ff5a4d';
          x.lineWidth = 2;
          x.beginPath();
          Q.forEach((p, j) => {
            const q = mat3.ap(Hc, ...p);
            j ? x.lineTo(...q) : x.moveTo(...q);
          });
          x.closePath();
          x.stroke();
        });
    });
  } finally {
    win.close();
  }
  return { out, lost };
}
const inside = (q, x, y) => {
    let c = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++)
      if (q[i][1] > y !== q[j][1] > y && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0])
        c = !c;
    return c;
  },
  drift = (Q, A, B) =>
    Math.max(
      ...Q.map((p) => {
        const a = mat3.ap(A, ...p),
          b = mat3.ap(B, ...p);
        return Math.hypot(a[0] - b[0], a[1] - b[1]);
      }),
    );
export function startPlane(L) {
  const C = comp();
  let f = L.fx.find((f) => f.type === 'planar');
  if (!f) {
    f = newFx('planar', L, C);
    L.fx.push(f);
  }
  S.fx = f.id;
  S.tool = 'select';
  commit();
  return f;
}
export async function trackPlane(L, f, R) {
  const C = comp(),
    ks = ['p0', 'p1', 'p3', 'p2'],
    q = ks.map((k) => getVal(L, `fx:${f.id}:${k}`)),
    { out, lost } = await region(R, C, L, q, 'plane', T('planeT'));
  if (out.length < 2) return toast(T('few'), 'bad');
  ks.forEach((k, i) => {
    const old = (f.p[k].k || []).filter((x) => x.t < out[0].t - L.st - 1e-4);
    f.p[k] = { v: q[i], k: [...old, ...out.map((o) => key(o.t - L.st, mat3.ap(o.H, ...q[i]).map(r2)))] };
  });
  commit();
  toast(T(lost ? 'planeLost' : 'planeDone'));
}
/* Lay another layer over the tracked surface with a corner pin. */
export function attach(L, f, N) {
  const C = comp(),
    b = bounds(N, C),
    cx = (b[0] + b[2]) / 2,
    cy = (b[1] + b[3]) / 2;
  N.d3 = false;
  N.parent = null;
  Object.assign(N.p, {
    anchor: { v: [cx, cy, 0] },
    position: { v: [C.w / 2, C.h / 2, 0] },
    scale: { v: [100, 100, 100] },
    rotation: { v: 0 },
  });
  let c = N.fx.find((x) => x.type === 'corner');
  if (!c) {
    c = newFx('corner', N, C);
    N.fx.push(c);
  }
  const ks = ['p0', 'p1', 'p2', 'p3'],
    times = f.p.p0.k ? f.p.p0.k.map((k) => k.t + L.st) : [S.time];
  for (const k of ks) {
    const at = (t) => {
      const p = getVal(L, `fx:${f.id}:${k}`, t),
        q = applyH(plane(toComp(L, C, t)), ...p);
      return [r2(q[0] - C.w / 2 + cx), r2(q[1] - C.h / 2 + cy)];
    };
    c.p[k] = times.length > 1 ? { v: at(times[0]), k: times.map((t) => key(t - N.st, at(t))) } : { v: at(times[0]) };
  }
  N.ip = Math.max(N.ip, times[0]);
  if (C.layers.indexOf(N) > C.layers.indexOf(L)) {
    C.layers.splice(C.layers.indexOf(N), 1);
    C.layers.splice(C.layers.indexOf(L), 0, N);
  }
  S.sel = [N.id];
  commit();
  toast(T('pinned'));
}
/* Move a mask along with what lies inside it. */
export async function trackMask(L, m, R) {
  const C = comp(),
    path = copy(getVal(L, `mask:${m.id}:path`)),
    poly = pathSegs({ ...path, c: true }).flatMap((s) =>
      [0, 0.25, 0.5, 0.75].map((t) => {
        const u = 1 - t;
        return [0, 1].map(
          (k) => u ** 3 * s[0][k] + 3 * u * u * t * s[1][k] + 3 * u * t * t * s[2][k] + t ** 3 * s[3][k],
        );
      }),
    ),
    { out, lost } = await region(R, C, L, poly, 'plane', T('maskT'));
  if (out.length < 2) return toast(T('few'), 'bad');
  const old = (m.p.path.k || []).filter((x) => x.t < out[0].t - L.st - 1e-4);
  m.p.path = { v: path, k: [...old, ...out.map((o) => key(o.t - L.st, warp(path, o.H)))] };
  commit();
  toast(T(lost ? 'planeLost' : 'maskDone'));
}
const warp = (P, H) => {
  const v = P.v.map((p) => mat3.ap(H, ...p)),
    f = (k) =>
      P[k].map((d, i) => {
        const q = mat3.ap(H, P.v[i][0] + d[0], P.v[i][1] + d[1]);
        return [r2(q[0] - v[i][0]), r2(q[1] - v[i][1])];
      });
  return { c: P.c, v: v.map((p) => p.map(r2)), i: f('i'), o: f('o') };
};

/* ---------- the camera in space ---------- */
export async function trackCamera(L, R) {
  const C = comp(),
    [w, h] = rawSize(L, C),
    times = framesOf(L, C);
  if (times.length < 8 || !w) return toast(T('needVideo'));
  const [W, H] = sized(w, h, 800),
    win = working(T('camT'));
  let r = null,
    n = 0,
    tr = [];
  try {
    const q = await points(R, C, L, times, W, H, win, { max: 340, part: 0.7 });
    n = q.n;
    tr = q.tracks.filter((t) => t.p.length >= 12);
    if (win.stopped && n < times.length) return;
    win.set(0.7, T('camSolve'));
    if (tr.length > 30)
      r = await compute('solveCamera', { tracks: tr, N: n, W, H, o: {} }, (p) => win.set(0.7 + p * 0.3));
  } finally {
    win.close();
  }
  if (!r || r.err > 4) return toast(T('camFail'), 'bad');
  const M0 = toComp(L, C, times[0]),
    sc = (Math.hypot(M0[0], M0[1]) * w) / W,
    zoom = r.f * sc,
    R0 = r.cams[0].R,
    t0 = r.cams[0].t,
    mv = (m, v) => [0, 1, 2].map((i) => m[i * 3] * v[0] + m[i * 3 + 1] * v[1] + m[i * 3 + 2] * v[2]),
    depth = r.pts
      .map((p) => mv(R0, p.X)[2] + t0[2])
      .filter((z) => z > 0)
      .sort((a, b) => a - b),
    q = r.kind === 'turn' ? zoom : zoom / (depth[depth.length >> 1] || 1),
    off = [C.w / 2, C.h / 2, -zoom],
    place = (X) => {
      const p = mv(R0, X);
      return [0, 1, 2].map((i) => r2((p[i] + t0[i]) * q + off[i]));
    };
  const cam = newLayer('camera', C, { name: T('camName') }),
    kp = [],
    kq = [],
    kr = [];
  let last = 0;
  r.cams.forEach((c, i) => {
    const Rt = mat3.T(c.R),
      e = mv(Rt, c.t).map((x) => -x),
      eye = place(e),
      A = mat3.mul(c.R, mat3.T(R0)),
      rx = A.slice(0, 3),
      f = A.slice(6, 9),
      l = Math.hypot(f[2], f[0]) || 1,
      r0 = [f[2] / l, 0, -f[0] / l],
      d0 = [f[1] * r0[2] - f[2] * r0[1], f[2] * r0[0] - f[0] * r0[2], f[0] * r0[1] - f[1] * r0[0]],
      dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let roll = Math.atan2(dt(rx, d0), dt(rx, r0)) / D2R;
    while (roll - last > 180) roll -= 360;
    while (roll - last < -180) roll += 360;
    last = roll;
    const t = times[i];
    kp.push(key(t, eye));
    kq.push(
      key(
        t,
        eye.map((x, k) => r2(x + f[k] * zoom)),
      ),
    );
    kr.push(key(t, +roll.toFixed(3)));
  });
  cam.ip = times[0];
  cam.op = L.op;
  cam.p.position = { v: kp[0].v, k: kp };
  cam.p.poi = { v: kq[0].v, k: kq };
  cam.p.rotation = { v: kr[0].v, k: kr };
  cam.p.zoom.v = r2(zoom);
  cam.p.focus.v = r2(zoom);
  let f = L.fx.find((f) => f.type === 'camtrack');
  if (!f) {
    f = newFx('camtrack', L, C);
    L.fx.push(f);
  }
  f.sol = {
    kind: r.kind,
    err: +r.err.toFixed(2),
    cam: cam.id,
    zoom: r2(zoom),
    p: r.pts.map((p) => {
      const t = tr[p.track];
      return [
        ...place(p.X),
        +(times[t.f] - L.st).toFixed(3),
        +(times[Math.min(t.f + t.p.length / 2 - 1, n - 1)] - L.st).toFixed(3),
      ];
    }),
  };
  for (const l of C.layers) if (l.type === 'camera') l.on = false;
  addLayer(cam, C);
  S.sel = [L.id];
  S.fx = f.id;
  S.pts = [];
  commit();
  toast(T(r.kind === 'turn' ? 'camTurn' : 'camDone'));
  return f;
}
/* Position and turn for something that should lie where the chosen points are. */
export function planeAtPoints(P, toward) {
  const n = P.length,
    c = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / n);
  if (n < 3) return { c, rot: [0, 0, 0] };
  const A = [0, 1, 2].map((i) => [0, 1, 2].map((j) => P.reduce((s, p) => s + (p[i] - c[i]) * (p[j] - c[j]), 0)));
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    nm = (v) => {
      const l = Math.hypot(...v) || 1;
      return v.map((x) => x / l);
    };
  let v = nm([0.3, 0.5, 0.8]);
  const I = mat3.inv(A.flat().map((x, i) => (i % 4 ? x : x + 1e-6 * (A[0][0] + A[1][1] + A[2][2]))));
  if (I)
    for (let i = 0; i < 40; i++)
      v = nm([0, 1, 2].map((r) => I[r * 3] * v[0] + I[r * 3 + 1] * v[1] + I[r * 3 + 2] * v[2]));
  let z = v;
  const see = nm(c.map((x, i) => x - toward[i]));
  if (z[0] * see[0] + z[1] * see[1] + z[2] * see[2] < 0) z = z.map((x) => -x);
  let x = Math.abs(z[0]) > 0.97 ? [0, 0, 1] : [1, 0, 0];
  const d = x[0] * z[0] + x[1] * z[1] + x[2] * z[2];
  x = nm(x.map((q, i) => q - d * z[i]));
  const y = cr(z, x),
    b = Math.asin(clamp(z[0], -1, 1));
  return { c, rot: [Math.atan2(-z[1], z[2]), b, Math.atan2(-y[0], x[0])].map((a) => +(a / D2R).toFixed(2)) };
}
export function placeAt(L, f, kind) {
  const C = comp(),
    sol = f.sol,
    ids = S.pts?.length ? S.pts : [];
  if (!sol || !ids.length) return;
  const cam = C.layers.find((l) => l.id === sol.cam),
    eye = cam ? getVal(cam, 'position') : [C.w / 2, C.h / 2, -zoom0(C)],
    { c, rot } = planeAtPoints(
      ids.map((i) => sol.p[i]),
      eye,
    ),
    far = Math.hypot(...c.map((x, i) => x - eye[i])),
    s = r2((far / sol.zoom) * 100),
    at = { position: c.map(r2), rx: rot[0], ry: rot[1], rotation: rot[2] };
  let N;
  if (kind === 'text') N = newLayer('text', C, { d3: true, p: { ...at, scale: [s, s, s], text: tr('Text') } });
  else if (kind === 'null') N = newLayer('null', C, { d3: true, name: T('trackN'), p: at });
  else if (kind === 'solid')
    N = newLayer('solid', C, {
      d3: true,
      w: 400,
      h: 400,
      color: [0.95, 0.33, 0.27, 1],
      p: { ...at, scale: [s, s, s] },
    });
  else {
    N = newLayer('solid', C, {
      d3: true,
      name: 'Shadow catcher',
      w: 3000,
      h: 3000,
      color: [1, 1, 1, 1],
      p: { ...at, scale: [s, s, s], mAcc: 2 },
    });
    if (!C.layers.some((l) => l.type === 'light')) {
      const up = kind === 'shadow' ? [c[0] - far * 0.3, c[1] - far * 0.7, c[2] - far * 0.25] : c;
      addLayer(
        newLayer('light', C, {
          li: { kind: 'point', shadows: true },
          name: 'Light',
          p: { position: up.map(r2), sdiff: r2(far * 0.03), sdark: 60 },
        }),
        C,
      );
      addLayer(newLayer('light', C, { li: { kind: 'ambient' }, name: 'Ambient light', p: { inten: 60 } }), C);
    }
  }
  if (kind !== 'shadow' && N.p.mCast && C.layers.some((l) => l.type === 'light')) N.p.mCast.v = 1;
  N.ip = L.ip;
  N.op = L.op;
  addLayer(N, C, C.layers.indexOf(L));
  S.sel = [N.id];
  commit();
  if (kind === 'text') bus.emit('edittext', N);
  return N;
}
