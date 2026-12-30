// Working with music: finding the beats, laying clips on them, and lowering the music while someone speaks.
import { S, comp, commit, hasAudio, visual, bus, setVal, getVal, srcDur, nameOf } from './model.js';
import { media } from './media.js';
import { h, clamp, uid } from './util.js';
import { dialog, field, num, choice, toast } from './widgets.js';
import { T, words } from './text.js';

words({
  bBeat: 'Find the beats…',
  bNone: 'No clear beat found in this sound',
  bFound: 'beats, about',
  bPer: 'per minute',
  bUse: 'Use',
  bE1: 'Every beat',
  bE2: 'Every second beat',
  bE4: 'Every fourth beat',
  bE8: 'Every eighth beat',
  bMark: 'Put markers',
  bLay: 'Lay the clips on the beat',
  bLaid: 'clips laid on the beat',
  bNoC: 'Add some videos or pictures first',
  bDuck: 'Lower it under the voices…',
  bBy: 'Lower by',
  bNoV: 'There is no other sound in this scene',
  bQuiet: 'No voice found in the other sounds',
  bDone: 'The music now steps back whenever a voice is heard',
  bGo: 'Apply',
});
const HOP = 100; // steps per second

/* Loudness of three bands of a sound, 100 times a second, kept with the sound. */
function bands(q) {
  if (q.bands?.buf === q.buf) return q.bands;
  const b = q.buf,
    sr = b.sampleRate,
    A = b.getChannelData(0),
    B = b.numberOfChannels > 1 ? b.getChannelData(1) : A,
    n = b.length,
    w = sr / HOP,
    N = Math.ceil(n / w),
    out = [0, 1, 2].map(() => new Float32Array(N)),
    k1 = 1 - Math.exp((-6.2832 * 170) / sr),
    k2 = 1 - Math.exp((-6.2832 * 2400) / sr);
  let l1 = 0,
    l2 = 0,
    m1 = 0,
    m2 = 0;
  for (let i = 0; i < n; i++) {
    const x = (A[i] + B[i]) * 0.5;
    l1 += (x - l1) * k1;
    l2 += (l1 - l2) * k1;
    m1 += (x - m1) * k2;
    m2 += (m1 - m2) * k2;
    const j = Math.floor(i / w),
      hi = x - m2,
      mid = m2 - l2;
    out[0][j] += l2 * l2;
    out[1][j] += mid * mid;
    out[2][j] += hi * hi;
  }
  for (const o of out) for (let i = 0; i < N; i++) o[i] /= w;
  out.buf = b;
  return (q.bands = out);
}
/* Beats of a layer, in seconds of the scene: moments where the sound jumps up, joined by the steadiest pulse (Ellis, 2007). */
export function beatsOf(L, C) {
  const t0 = L.ip,
    t1 = Math.min(L.op, C.dur),
    N = Math.floor((t1 - t0) * HOP),
    e = new Float32Array(N);
  let last = null;
  if (N < 150) return null;
  for (let i = 0; i < N; i++) {
    const r = media.sound(L, C, t0 + i / HOP);
    if (!r) {
      last = null;
      continue;
    }
    const b = bands(r.q),
      j = Math.floor(r.s * HOP),
      v = b.map((o) => Math.log(1 + 2e4 * (o[j] || 0)));
    if (last)
      e[i] = Math.max(0, v[0] - last[0]) * 1.4 + Math.max(0, v[1] - last[1]) + Math.max(0, v[2] - last[2]) * 0.8;
    last = v;
  }
  const f = new Float32Array(N),
    W = 20;
  let run = 0;
  for (let i = 0; i < Math.min(W, N); i++) run += e[i];
  for (let i = 0; i < N; i++) {
    if (i + W < N) run += e[i + W];
    if (i - W - 1 >= 0) run -= e[i - W - 1];
    f[i] = Math.max(0, (e[i - 1] || 0) * 0.25 + e[i] * 0.5 + (e[i + 1] || 0) * 0.25 - (run / (2 * W + 1)) * 0.9);
  }
  let sd = 0;
  for (const x of f) sd += x * x;
  sd = Math.sqrt(sd / N);
  if (!(sd > 1e-3)) return null;
  for (let i = 0; i < N; i++) f[i] /= sd;
  let best = 0,
    per = 0;
  const ac = new Float32Array(125);
  for (let k = 28; k < 125; k++) {
    let s = 0;
    for (let i = k; i < N; i++) s += f[i] * f[i - k];
    ac[k] = (s / (N - k)) * Math.exp(-0.5 * (Math.log2(k / 50) / 0.85) ** 2);
    if (k > 29 && ac[k - 1] > ac[k - 2] && ac[k - 1] >= ac[k] && ac[k - 1] > best) {
      best = ac[k - 1];
      per = k - 1;
    }
  }
  if (!per || best < 0.06) return null;
  {
    const a = ac[per - 1],
      b = ac[per],
      c = ac[per + 1],
      d = a - 2 * b + c;
    if (d) per += clamp((a - c) / (2 * d), -0.5, 0.5);
  }
  const sc = new Float32Array(N),
    from = new Int32Array(N).fill(-1),
    lo = Math.round(per / 2),
    hi = Math.round(per * 2),
    pen = [];
  for (let k = lo; k <= hi; k++) pen[k] = -100 * Math.log(k / per) ** 2;
  for (let i = 0; i < N; i++) {
    let m = -1e9,
      a = -1;
    for (let k = lo; k <= hi && k <= i; k++) {
      const v = sc[i - k] + pen[k];
      if (v > m) {
        m = v;
        a = i - k;
      }
    }
    if (a < 0 || m < 0) {
      sc[i] = f[i];
    } else {
      sc[i] = f[i] + m;
      from[i] = a;
    }
  }
  let i = N - 1;
  for (let k = N - 1; k >= Math.max(0, N - Math.round(per * 1.2)); k--) if (sc[k] > sc[i]) i = k;
  const out = [];
  while (i >= 0) {
    out.unshift(i);
    i = from[i];
  }
  const strong = out.map((k) => Math.max(f[k], f[k - 1] || 0, f[k + 1] || 0)),
    mean = strong.reduce((a, b) => a + b, 0) / strong.length;
  while (out.length > 4 && strong[0] < mean * 0.2) {
    out.shift();
    strong.shift();
  }
  while (out.length > 4 && strong[strong.length - 1] < mean * 0.2) {
    out.pop();
    strong.pop();
  }
  const T0 = out.map((k) => t0 + k / HOP),
    P = per / HOP;
  while (T0[0] - P > t0 - 0.06 && media.level(L, Math.max(t0, T0[0] - P) + 0.02) > 0.02)
    T0.unshift(Math.max(t0, T0[0] - P));
  return { bpm: 60 / P, t: T0 };
}
export function findBeats(L) {
  const C = comp(),
    B = beatsOf(L, C);
  if (!B || B.t.length < 4) return toast(T('bNone'));
  const st = { n: B.bpm > 84 ? 4 : 2 },
    pick = () => B.t.filter((t, i) => i % st.n === 0),
    snap = (t) => Math.round(t * C.fps) / C.fps;
  dialog(
    T('bBeat').replace('…', ''),
    [
      h('p', null, `${B.t.length} ${T('bFound')} ${Math.round(B.bpm)} ${T('bPer')}`),
      h(
        'div.frow',
        null,
        field(
          T('bUse'),
          choice({
            get: () => st.n,
            set: (v) => {
              st.n = +v;
            },
            options: [
              [1, T('bE1')],
              [2, T('bE2')],
              [4, T('bE4')],
              [8, T('bE8')],
            ],
            id: 'bt-n',
          }),
        ),
      ),
    ],
    [
      {
        l: T('bMark'),
        id: 'bt-m',
        f: () => {
          C.markers = C.markers.filter((m) => m.l !== '♪');
          for (const t of pick())
            if (!C.markers.some((m) => Math.abs(m.t - t) < 0.01)) C.markers.push({ t: snap(t), l: '♪' });
          C.markers.sort((p, q) => p.t - q.t);
          commit();
        },
      },
      {
        l: T('bLay'),
        pri: 1,
        id: 'bt-l',
        f: () => {
          const sel = S.sel
              .map((i) => C.layers.find((l) => l.id === i))
              .filter((l) => l && l !== L && visual(l) && l.type !== 'adjust' && !l.lock),
            all = (
              sel.length > 1
                ? sel
                : C.layers.filter(
                    (l) => ['video', 'image', 'comp'].includes(l.type) && l !== L && !l.lock && !l.made?.b,
                  )
            )
              .map((l, i) => [l, sel.length > 1 ? 0 : -C.layers.indexOf(l)])
              .sort((a, b) => (sel.length > 1 ? 0 : a[0].ip - b[0].ip || a[1] - b[1]))
              .map((q) => q[0]);
          if (!all.length) return toast(T('bNoC'));
          const at = [
            L.ip,
            ...pick()
              .filter((t) => t > L.ip + 0.2)
              .map(snap),
          ];
          if (at.length > 2 && at[1] - at[0] < 0.6 * (at[2] - at[1])) at.splice(1, 1);
          let n = 0;
          all.forEach((l, i) => {
            if (i >= at.length) return;
            const a = at[i],
              b = at[i + 1] ?? Math.min(L.op, C.dur),
              d = a - l.ip;
            l.st += d;
            l.ip = a;
            l.op = l.type === 'image' ? b : Math.min(b, l.speed === 100 && !l.rev && !l.remap ? l.st + srcDur(l) : b);
            n++;
          });
          commit();
          toast(`${n} ${T('bLaid')}`);
        },
      },
    ],
  );
}
/* Step back while another sound is speaking. */
export function duck(L) {
  const C = comp(),
    others = C.layers.filter((l) => l !== L && l.on && hasAudio(l));
  if (!others.length) return toast(T('bNoV'));
  const st = { d: 14 };
  dialog(
    T('bDuck').replace('…', ''),
    h(
      'div.frow',
      null,
      field(
        `${T('bBy')} (dB)`,
        num({
          get: () => st.d,
          set: (v) => {
            st.d = v;
          },
          min: 1,
          max: 60,
          step: 1,
          id: 'dk-d',
        }),
      ),
    ),
    [
      {
        l: T('bGo'),
        pri: 1,
        id: 'dk-go',
        f: () => {
          const a = L.ip,
            b = Math.min(L.op, C.dur),
            dt = 0.05,
            on = [];
          for (let t = a; t < b; t += dt) on.push(others.some((l) => media.level(l, t) > 0.07));
          const runs = [];
          let s = -1,
            quiet = 0;
          on.forEach((v, i) => {
            if (v) {
              if (s < 0) s = i;
              quiet = 0;
            } else if (s >= 0 && ++quiet > 13) {
              runs.push([s, i - quiet + 1]);
              s = -1;
            }
          });
          if (s >= 0) runs.push([s, on.length - quiet]);
          const use = runs.filter((r) => r[1] - r[0] > 2);
          if (!use.length) return toast(T('bQuiet'));
          const P = L.p.level,
            base = typeof getVal(L, 'level', a) === 'number' ? getVal(L, 'level', a) : 100,
            low = Math.round(base * 10 ** (-st.d / 20)),
            K = (t, v) => ({ id: uid(), t: t - L.st, v, o: [0.33, 0], i: [0.67, 1] }),
            k = [];
          for (const [i, j] of use) {
            const t0 = Math.max(a, a + i * dt - 0.3),
              t1 = Math.min(b, a + j * dt + 0.7);
            k.push(K(t0, base), K(Math.min(t0 + 0.3, t1), low), K(Math.max(t0 + 0.3, t1 - 0.6), low), K(t1, base));
          }
          k.sort((p, q) => p.t - q.t);
          P.k = k.filter((q, i) => !i || q.t > k[i - 1].t + 1e-3);
          delete P.x;
          S.open.set(L.id, 'u');
          commit();
          toast(T('bDone'));
        },
      },
    ],
  );
}
