// Assistants: sound to keyframes, recording a movement by hand, thinning and shaking keyframes, chaining layers, finding the cuts in a clip.
import {
  S,
  bus,
  comp,
  commit,
  newLayer,
  addLayer,
  newFx,
  selLayers,
  selKeys,
  getVal,
  reid,
  hasAudio,
  raw,
} from './model.js';
import { media } from './media.js';
import { feed, working, framesOf } from './feed.js';
import { player, seek, toggle } from './play.js';
import { extra } from './viewer.js';
import { findBeats, duck } from './beat.js';
import { dialog, field, num, choice, toast } from './widgets.js';
import { uid, copy, clamp, h, hash } from './util.js';
import { T, words } from './text.js';

words({
  assist: 'Assistants',
  aAudio: 'Sound to keyframes',
  aAudioN: 'Audio amplitude',
  aBoth: 'Both channels',
  aLeft: 'Left channel',
  aRight: 'Right channel',
  aNoS: 'There is no sound in this layer',
  aMade: 'Keyframes made: read them from any expression',
  aRec: 'Record a movement',
  aRecH: 'Hold and drag in the viewer: the movement is recorded while time runs',
  aSeq: 'Chain the layers…',
  aSeqO: 'Overlap',
  aSeqF: 'Cross-fade',
  aSeqN: 'Select two or more layers first',
  aCut: 'Find the cuts…',
  aCutS: 'Split the layer',
  aCutM: 'Put markers',
  aCut0: 'No cut found',
  aCutN: 'cuts found',
  go: 'Apply',
  secs: 'seconds',
  kThin: 'Smooth out…',
  kTol: 'Tolerance',
  kWig: 'Shake…',
  kFreq: 'Times per second',
  kMag: 'Strength',
  kExp: 'Exponential scale',
  kTwo: 'Select at least two keyframes of one property',
  kLeft: 'keyframes left',
});
const EZ = { o: [1 / 3, 1 / 3], i: [2 / 3, 2 / 3] },
  key = (t, v) => ({ id: uid(), t, v, o: [...EZ.o], i: [...EZ.i] }),
  arr = (v) => (Array.isArray(v) ? v : [v]),
  dist = (a, b) => Math.hypot(...a.map((x, i) => x - (b[i] ?? x)));
const ask = (title, rows, f) => dialog(title, h('div.frow', null, rows), [{ l: T('go'), pri: 1, id: 'as-go', f }]);

/* Keep only the points a straight-line reading cannot do without (Ramer, Douglas, Peucker over time). */
export function thin(ks, tol) {
  const keep = new Set([0, ks.length - 1]),
    st = [[0, ks.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(),
      A = ks[a],
      B = ks[b],
      va = arr(A.v),
      vb = arr(B.v);
    let m = 0,
      at = -1;
    for (let i = a + 1; i < b; i++) {
      const u = (ks[i].t - A.t) / (B.t - A.t || 1),
        d = dist(
          va.map((x, j) => x + (vb[j] - x) * u),
          arr(ks[i].v),
        );
      if (d > m) {
        m = d;
        at = i;
      }
    }
    if (m > tol && at > 0) {
      keep.add(at);
      st.push([a, at], [at, b]);
    }
  }
  return ks.filter((_, i) => keep.has(i));
}
/* Speed flows through every key: handles follow the slope between its neighbours. */
export function flow(ks, spatial) {
  const n = ks.length;
  for (const k of ks) {
    k.o = [...EZ.o];
    k.i = [...EZ.i];
    delete k.to;
    delete k.ti;
    delete k.h;
  }
  if (n < 3) return ks;
  const V = ks.map((k) => arr(k.v)),
    sl = ks.map((k, i) => {
      const a = Math.max(0, i - 1),
        b = Math.min(n - 1, i + 1);
      return i && i < n - 1 ? V[b].map((x, j) => (x - V[a][j]) / (ks[b].t - ks[a].t || 1)) : V[i].map(() => 0);
    });
  for (let i = 0; i < n - 1; i++) {
    const dt = ks[i + 1].t - ks[i].t,
      a = V[i],
      b = V[i + 1];
    if (spatial) {
      if (i) ks[i].to = sl[i].map((x) => (x * dt) / 3);
      if (i + 1 < n - 1) ks[i + 1].ti = sl[i + 1].map((x) => (-x * dt) / 3);
      const D = dist(a, b) || 1,
        s0 = i ? Math.hypot(...sl[i]) : D / dt,
        s1 = i + 1 < n - 1 ? Math.hypot(...sl[i + 1]) : D / dt;
      ks[i].o = [1 / 3, clamp((s0 * dt) / 3 / D, 0, 1)];
      ks[i + 1].i = [2 / 3, clamp(1 - (s1 * dt) / 3 / D, 0, 1)];
      continue;
    }
    let d = 0;
    a.forEach((x, j) => {
      if (Math.abs(b[j] - x) > Math.abs(b[d] - a[d])) d = j;
    });
    const D = b[d] - a[d];
    if (Math.abs(D) < 1e-9) continue;
    ks[i].o = [1 / 3, clamp(((i ? sl[i][d] : D / dt) * dt) / 3 / D, -1, 2)];
    ks[i + 1].i = [2 / 3, clamp(1 - ((i + 1 < n - 1 ? sl[i + 1][d] : D / dt) * dt) / 3 / D, -1, 2)];
  }
  return ks;
}

/* What an expression gives, written down as keyframes; those on a straight line between others are left out. */
export function bake(L, path, P) {
  const C = comp(),
    ks = framesOf(L, C, 0, C.dur).map((t) => {
      const v = getVal(L, path, t);
      return key(t - L.st, Array.isArray(v) ? [...v] : v);
    });
  if (!ks.length || ks.some((k) => k.v === undefined || k.v === null)) return toast(T('bakeNo'), 'bad');
  let out = ks;
  if (typeof ks[0].v === 'number' || (Array.isArray(ks[0].v) && ks[0].v.every((x) => typeof x === 'number'))) {
    const A = ks.map((k) => arr(k.v)),
      span = Math.max(...A[0].map((_, i) => Math.max(...A.map((v) => v[i])) - Math.min(...A.map((v) => v[i]))));
    out = span < 1e-9 ? [ks[0]] : thin(ks, span * 5e-4);
  } else {
    out = ks.filter((k, i) => !i || JSON.stringify(k.v) !== JSON.stringify(ks[i - 1].v));
    if (typeof ks[0].v === 'string') for (const k of out) k.h = 1;
  }
  delete P.x;
  delete P.xoff;
  P.k = out;
  P.v = copy(out[0].v);
  S.open.set(L.id, 'u');
  commit();
  toast(`${out.length} ${T('bakeOk')}`);
}
words({ bakeT: 'Turn into keyframes', bakeOk: 'keyframes written', bakeNo: 'This expression gives no value here' });

/* ---------- sound to keyframes ---------- */
export function audioKeys(L) {
  const C = comp(),
    ts = framesOf(L, C),
    rows = [[], [], []],
    half = 1 / C.fps / 2;
  for (const t of ts) {
    const r = media.sound(L, C, t);
    if (!r) {
      rows.forEach((q) => q.push([t, 0]));
      continue;
    }
    const b = r.q.buf,
      sr = b.sampleRate,
      a = Math.max(0, Math.floor((r.s - half) * sr)),
      z = Math.min(b.length, Math.ceil((r.s + half) * sr)),
      amp = (c) => {
        const d = b.getChannelData(c);
        let s = 0;
        for (let i = a; i < z; i++) s += Math.abs(d[i]);
        return z > a ? (s / (z - a)) * 200 : 0;
      },
      l = amp(0),
      q = b.numberOfChannels > 1 ? amp(1) : l;
    rows[0].push([t, (l + q) / 2]);
    rows[1].push([t, l]);
    rows[2].push([t, q]);
  }
  if (!rows[0].some((q) => q[1] > 0.01)) return toast(T('aNoS'), 'bad');
  const N = newLayer('null', C, { name: T('aAudioN') });
  N.ip = L.ip;
  N.op = L.op;
  N.st = 0;
  ['aBoth', 'aLeft', 'aRight'].forEach((k, i) => {
    const f = newFx('xSlider', N, C);
    f.name = T(k);
    f.p.val.k = thin(
      rows[i].map(([t, v]) => key(t, Math.round(v * 100) / 100)),
      0.35,
    );
    f.p.val.v = f.p.val.k[0].v;
    N.fx.push(f);
  });
  addLayer(N, C, 0);
  S.sel = [N.id];
  S.open.set(N.id, 'u');
  commit();
  bus.emit('select');
  toast(T('aMade'));
  return N;
}

/* ---------- a movement recorded by hand ---------- */
export function record(L) {
  S.sel = [L.id];
  S.tool = 'sketch';
  bus.emit('tool');
  bus.emit('select');
  toast(T('aRecH'));
}
extra.sketch = {
  down(C, e, p) {
    const L = selLayers()[0];
    S.tool = 'select';
    bus.emit('tool');
    if (!L?.p.position || L.lock) return null;
    if (L.sep) {
      toast(T('aRecH'));
      return null;
    }
    const v0 = [...getVal(L, 'position')],
      W = extra.toParent(C, L),
      t0 = S.time,
      out = [[t0 - L.st, v0]];
    let last = p;
    const was = player.loop;
    player.loop = false;
    if (!player.playing) toggle();
    const z = extra.scale();
    let live = true;
    const tick = () => {
      if (!live) return;
      const t = S.time;
      if (t - L.st > out[out.length - 1][0] + 1e-4) {
        const d = W((last[0] - p[0]) / z, (last[1] - p[1]) / z);
        out.push([t - L.st, v0.map((v, i) => Math.round((v + (d[i] || 0)) * 10) / 10)]);
      }
      requestAnimationFrame(tick);
    };
    tick();
    return {
      move(_, n) {
        last = n;
      },
      end() {
        live = false;
        if (player.playing) toggle();
        player.loop = was;
        if (out.length > 3) {
          const P = L.p.position,
            a = out[0][0],
            b = out[out.length - 1][0],
            soft = out.map(([t], i) => {
              if (!i || i === out.length - 1) return out[i];
              let w = 0;
              const v = v0.map(() => 0);
              for (const [q, x] of out) {
                const g = Math.exp(-(((q - t) / 0.06) ** 2));
                if (g > 0.01) {
                  w += g;
                  x.forEach((y, j) => {
                    v[j] += y * g;
                  });
                }
              }
              return [t, v.map((x) => Math.round((x / w) * 10) / 10)];
            }),
            ks = flow(
              thin(
                soft.map(([t, v]) => key(t, v)),
                7 / z,
              ),
              true,
            );
          P.k = [...(P.k || []).filter((k) => k.t < a - 1e-4 || k.t > b + 1e-4), ...ks].sort((q, r) => q.t - r.t);
          S.open.set(L.id, 'u');
          commit();
          toast(`${ks.length} ${T('kLeft').split(' ')[0]}`);
          seek(t0);
        }
      },
    };
  },
};

/* ---------- selected keyframes ---------- */
const runs = () => {
  const m = new Map();
  for (const q of selKeys()) {
    if (!m.has(q.P)) m.set(q.P, { ...q, ks: [] });
    m.get(q.P).ks.push(q.k);
  }
  return [...m.values()].filter((r) => r.ks.length > 1).map((r) => ({ ...r, ks: r.ks.sort((a, b) => a.t - b.t) }));
};
const put = (r, ks) => {
    const a = r.ks[0].t,
      b = r.ks[r.ks.length - 1].t;
    r.P.k = [...r.P.k.filter((k) => k.t < a - 1e-6 || k.t > b + 1e-6), ...ks].sort((p, q) => p.t - q.t);
  },
  plainV = (r) => {
    const v = r.ks[0].v;
    return typeof v === 'number' || (Array.isArray(v) && v.every((x) => typeof x === 'number'));
  };
export function smoother() {
  const R = runs().filter(plainV);
  if (!R.length) return toast(T('kTwo'), 'bad');
  const span = Math.max(
      ...R.map((r) => {
        const A = r.ks.map((k) => arr(k.v));
        return Math.max(...A[0].map((_, i) => Math.max(...A.map((v) => v[i])) - Math.min(...A.map((v) => v[i]))));
      }),
      0.01,
    ),
    st = { tol: Math.round(span * 2) / 100 || 0.1 };
  ask(
    T('kThin').replace('…', ''),
    [field(T('kTol'), num({ get: () => st.tol, set: (v) => (st.tol = v), min: 0, max: 1e5, step: 0.1, id: 'as-tol' }))],
    () => {
      let n = 0;
      for (const r of R) {
        const ks = flow(thin(r.ks, st.tol), !!r.d.spatial);
        n += ks.length;
        put(r, ks);
      }
      S.keys.clear();
      commit();
      toast(`${n} ${T('kLeft')}`);
    },
  );
}
export function wiggler() {
  const R = runs().filter(plainV);
  if (!R.length) return toast(T('kTwo'), 'bad');
  const st = { f: 5, m: R[0].d.k === 'scale' || R[0].d.k === 'opacity' ? 10 : R[0].d.spatial ? 40 : 10 };
  ask(
    T('kWig').replace('…', ''),
    [
      field(T('kFreq'), num({ get: () => st.f, set: (v) => (st.f = v), min: 0.2, max: 60, step: 0.5, id: 'as-f' })),
      field(T('kMag'), num({ get: () => st.m, set: (v) => (st.m = v), min: 0, max: 1e5, step: 1, id: 'as-m' })),
    ],
    () => {
      for (const r of R) {
        const a = r.ks[0].t,
          b = r.ks[r.ks.length - 1].t,
          n = Math.max(2, Math.round((b - a) * st.f)),
          sd = Math.random() * 1e4,
          ks = [copy(r.ks[0])];
        for (let i = 1; i < n; i++) {
          const t = a + ((b - a) * i) / n,
            v = raw(r.P, t),
            w = arr(v).map((x, j) =>
              j > 1 && r.d.spatial && !r.L.d3
                ? x
                : Math.round((x + (hash(i * 7 + j * 131, sd) * 2 - 1) * st.m) * 100) / 100,
            );
          ks.push(key(t, Array.isArray(v) ? w : w[0]));
        }
        ks.push(copy(r.ks[r.ks.length - 1]));
        put(r, flow(ks, !!r.d.spatial));
      }
      S.keys.clear();
      commit();
    },
  );
}
export function expScale() {
  const R = runs().filter((r) => r.d.k === 'scale');
  if (!R.length) return toast(T('kTwo'), 'bad');
  const C = comp();
  for (const r of R) {
    const out = [];
    for (let i = 0; i < r.ks.length - 1; i++) {
      const a = r.ks[i],
        b = r.ks[i + 1],
        n = Math.max(1, Math.round((b.t - a.t) * C.fps)),
        z = a.v.map((x, j) => Math.max(0.1, Math.abs(x)) * Math.sign(x || b.v[j] || 1));
      for (let k = 0; k < n; k++) {
        const u = k / n;
        out.push(
          key(
            a.t + (b.t - a.t) * u,
            z.map((x, j) => {
              const y = Math.max(0.1, Math.abs(b.v[j])) * Math.sign(b.v[j] || x);
              return x * y > 0 ? x * (y / x) ** u : x + (y - x) * u;
            }),
          ),
        );
      }
    }
    out.push(copy(r.ks[r.ks.length - 1]));
    put(r, out);
  }
  S.keys.clear();
  commit();
}

/* ---------- layers one after the other ---------- */
export function sequence() {
  const C = comp(),
    ls = S.sel.map((i) => C.layers.find((l) => l.id === i)).filter((l) => l && !l.lock);
  if (ls.length < 2) return toast(T('aSeqN'), 'bad');
  const st = { o: 0, f: 1 };
  ask(
    T('aSeq').replace('…', ''),
    [
      field(
        `${T('aSeqO')} (${T('secs')})`,
        num({ get: () => st.o, set: (v) => (st.o = v), min: 0, max: 60, step: 0.1, id: 'as-o' }),
      ),
      field(
        T('aSeqF'),
        choice({
          get: () => st.f,
          set: (v) => (st.f = v),
          options: [
            [1, T('yes')],
            [0, T('no')],
          ],
          id: 'as-x',
        }),
      ),
    ],
    () => {
      let t = ls[0].op;
      for (let i = 1; i < ls.length; i++) {
        const L = ls[i],
          d = t - st.o - L.ip;
        L.st += d;
        L.ip += d;
        L.op += d;
        if (st.o > 0 && +st.f && L.p.opacity) {
          const P = L.p.opacity,
            a = L.ip - L.st,
            v = getVal(L, 'opacity', L.ip + st.o);
          P.k = [
            key(a, 0),
            key(a + st.o, typeof v === 'number' ? v : 100),
            ...(P.k || []).filter((k) => k.t > a + st.o + 1e-4),
          ];
          const low = C.layers.indexOf(L) > C.layers.indexOf(ls[i - 1]);
          if (low) {
            C.layers.splice(C.layers.indexOf(L), 1);
            C.layers.splice(C.layers.indexOf(ls[i - 1]), 0, L);
          }
        }
        t = L.op;
      }
      if (t > C.dur) C.dur = Math.ceil(t * C.fps) / C.fps;
      commit();
    },
  );
}
words({ yes: 'Yes', no: 'No' });

/* ---------- the cuts in a clip ---------- */
export async function findCuts(L, R) {
  const C = comp(),
    ts = framesOf(L, C),
    W = 64,
    H = 36,
    D = [0],
    b = working(T('aCut').replace('…', ''));
  let prev = null,
    pim = null;
  const hist = (px) => {
    const o = new Float32Array(80);
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i],
        g = px[i + 1],
        q = px[i + 2];
      o[((r >> 6) << 4) | ((g >> 6) << 2) | (q >> 6)]++;
      o[64 + (((r * 3 + g * 6 + q) / 10) >> 4)]++;
    }
    return o.map((x) => x / (W * H));
  };
  await feed(R, C, L, ts, W, H, (px, i) => {
    if (b.stopped) return false;
    const q = hist(px);
    if (prev) {
      let s = 0,
        m = 0;
      for (let k = 0; k < 80; k++) s += Math.abs(q[k] - prev[k]);
      for (let k = 0; k < px.length; k += 16)
        m += Math.abs(px[k] - pim[k]) + Math.abs(px[k + 1] - pim[k + 1]) + Math.abs(px[k + 2] - pim[k + 2]);
      D.push(s / 4 + m / ((px.length / 16) * 3 * 255));
    }
    prev = q;
    pim = px.slice();
    b.set((i + 1) / ts.length);
    if (i % 6 === 0) b.show(px, W, H);
    return true;
  });
  const stop = b.stopped;
  b.close();
  if (stop) return;
  const cuts = [];
  for (let i = 1; i < D.length; i++) {
    const near = D.slice(Math.max(1, i - 6), i + 7)
        .filter((_, k, a) => a[k] !== D[i])
        .sort((p, q) => p - q),
      med = near[near.length >> 1] || 0;
    if (D[i] > 0.22 && D[i] > med * 3.2 + 0.06 && D[i] === Math.max(...D.slice(Math.max(1, i - 3), i + 4)))
      cuts.push(ts[i]);
  }
  if (!cuts.length) return toast(T('aCut0'));
  dialog(
    `${cuts.length} ${T('aCutN')}`,
    h(
      'p',
      null,
      cuts
        .slice(0, 30)
        .map((t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`)
        .join(' · '),
    ),
    [
      {
        l: T('aCutM'),
        id: 'ct-m',
        f: () => {
          for (const t of cuts) if (!C.markers.some((m) => Math.abs(m.t - t) < 0.01)) C.markers.push({ t, l: '' });
          C.markers.sort((p, q) => p.t - q.t);
          commit();
        },
      },
      {
        l: T('aCutS'),
        pri: 1,
        id: 'ct-s',
        f: () => {
          let at = C.layers.indexOf(L),
            cur = L;
          for (const t of cuts) {
            const N = reid(copy(cur));
            N.ip = t;
            cur.op = t;
            C.layers.splice(at, 0, N);
            cur = N;
          }
          commit();
        },
      },
    ],
  );
}

export const assistMenu = (L, R) =>
  [
    hasAudio(L) && { l: T('bBeat'), i: 'sound', f: () => findBeats(L) },
    L.p.level && hasAudio(L) && { l: T('bDuck'), i: 'audio', f: () => duck(L) },
    hasAudio(L) && { l: T('aAudio'), i: 'audio', f: () => audioKeys(L) },
    L.p.position && !L.sep && { l: T('aRec'), i: 'target', f: () => record(L) },
    { l: T('aSeq'), i: 'comp', dis: S.sel.length < 2, f: sequence },
    (L.type === 'video' || L.type === 'comp') && {
      l: T('aCut'),
      i: 'split',
      f: () =>
        findCuts(L, R).catch((e) => {
          console.error(e);
          toast(e.message, 'bad');
        }),
    },
  ].filter(Boolean);
export const keyAssist = () =>
  [
    { l: T('kThin'), i: 'ease', f: smoother },
    { l: T('kWig'), i: 'kf', f: wiggler },
    selKeys().some((q) => q.d.k === 'scale') && { l: T('kExp'), i: 'kf', f: expScale },
  ].filter(Boolean);
