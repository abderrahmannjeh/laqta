// Finds the cut a transition belongs to and puts the transition on it.
import { S, comp, layer, selLayers, visual, newLayer, addLayer, commit, bus } from './model.js';
import { KINDS } from './trans.js';
import { snapT, clamp, copy } from './util.js';
import { toast } from './widgets.js';
import { T, words } from './text.js';

words({
  cutNo: 'Put two clips one after the other, or select a layer, then choose a transition',
  cutN: 'transitions placed',
});
const clip = (l) => visual(l) && l.type !== 'adjust',
  FAST = new Set([
    'whip',
    'zoomi',
    'zoomo',
    'spin',
    'push',
    'slide',
    'reveal',
    'rgbz',
    'impact',
    'flash',
    'glitch',
    'roll',
    'stripes',
  ]);
/* The clip before b, and the clip after a: the one whose edge is nearest. */
const before = (C, b, r = 0.75) =>
  C.layers
    .filter((l) => clip(l) && l !== b && l.ip < b.ip - 1e-4 && l.op > b.ip - r && l.op < b.op + 1e-4)
    .sort((p, q) => Math.abs(p.op - b.ip) - Math.abs(q.op - b.ip))[0] || null;
const after = (C, a, r = 0.75) =>
  C.layers
    .filter((l) => clip(l) && l !== a && l.ip > a.ip + 1e-4 && l.ip < a.op + r && l.op > a.op - 1e-4)
    .sort((p, q) => Math.abs(p.ip - a.op) - Math.abs(q.ip - a.op))[0] || null;
export const cuts = (C) => {
  const out = [];
  for (const b of C.layers)
    if (clip(b) && b.ip > 0.02) {
      const a = before(C, b, 0.25);
      if (a && a.op - b.ip < 4) out.push([a, b]);
    }
  return out.sort((p, q) => p[1].ip - q[1].ip);
};
export function place(C, kind, [a, b], o, ease) {
  const old = C.layers.find((l) => l.type === 'trans' && l.a === (a?.id || null) && l.b === (b?.id || null));
  if (old) {
    setKind(old, kind, o, ease);
    return old;
  }
  const f = (t) => clamp(snapT(t, C.fps), 0, C.dur),
    len = Math.min(a ? a.op - a.ip : 1e9, b ? b.op - b.ip : 1e9),
    d = Math.max(4 / C.fps, Math.min(FAST.has(kind) ? 0.7 : 1, len * 0.6));
  let t0, t1;
  if (a && b) {
    const ov = a.op - b.ip;
    if (ov > 0.19) {
      t0 = b.ip;
      t1 = Math.min(a.op, b.ip + 4);
    } else {
      t0 = f(b.ip - d / 2);
      t1 = f(t0 + d);
    }
  } else if (b) {
    t0 = f(b.ip);
    t1 = f(b.ip + d);
  } else {
    t1 = f(a.op);
    t0 = f(a.op - d);
  }
  const L = newLayer('trans', C, {
    kind,
    ease,
    a: a?.id || null,
    b: b?.id || null,
    ip: t0,
    st: t0,
    op: t1,
    p: copy(o || {}),
  });
  L.at = b ? b.ip : a.op;
  addLayer(L, C, Math.min(...[a, b].filter(Boolean).map((l) => C.layers.indexOf(l))));
  return L;
}
export function setKind(L, kind, o, ease) {
  const K = KINDS[kind];
  L.kind = kind;
  L.ease = ease || K.e;
  for (const [k, v] of Object.entries({ ...K.o, ...o })) if (L.p[k]) L.p[k] = { v: copy(v) };
  L.name = '';
}
/* One click in the library: on the selected transition, between the selected clips, at the nearer end of one clip, or on the cut nearest to the playhead. */
export function applyTrans(kind, o, ease) {
  const C = comp(),
    sel = selLayers(),
    tr = sel.filter((l) => l.type === 'trans'),
    cl = sel.filter(clip).sort((p, q) => p.ip - q.ip);
  let got = [];
  if (tr.length) {
    for (const l of tr) setKind(l, kind, o, ease);
    got = tr;
  } else if (cl.length > 1)
    for (let i = 0; i + 1 < cl.length; i++) got.push(place(C, kind, [cl[i], cl[i + 1]], o, ease));
  else if (cl.length === 1) {
    const L = cl[0],
      start = Math.abs(S.time - L.ip) <= Math.abs(S.time - L.op);
    got.push(place(C, kind, start ? [before(C, L), L] : [L, after(C, L)], o, ease));
  } else {
    const near = cuts(C).sort((p, q) => Math.abs(p[1].ip - S.time) - Math.abs(q[1].ip - S.time))[0];
    if (!near) return toast(T('cutNo'));
    got.push(place(C, kind, near, o, ease));
  }
  S.sel = got.map((l) => l.id);
  commit();
  bus.emit('select');
  return got;
}
export function everyCut(L) {
  const C = comp(),
    o = Object.fromEntries(
      Object.entries(L.p)
        .filter(([k, P]) => k !== 'done' && !P.k)
        .map(([k, P]) => [k, P.v]),
    ),
    id = L.id,
    l = cuts(C);
  for (const c of l) if (c[0].id !== L.a || c[1].id !== L.b) place(C, L.kind, c, o, L.ease);
  S.sel = layer(id, C) ? [id] : [];
  commit();
  toast(`${l.length} ${T('cutN')}`);
}
