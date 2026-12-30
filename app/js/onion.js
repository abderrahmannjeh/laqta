// Drawing a cartoon frame by frame: each drawing lasts a few frames, and the ones before and after shine through while drawing.
import { S, bus, comp, sel1, toComp, commit } from './model.js';
import { strokeOn, living, shown } from './paint.js';
import { seek } from './play.js';
import { kit } from './tools.js';
import { copy, uid, clamp } from './util.js';
import { toast } from './widgets.js';
import { T, words } from './text.js';

words({
  durCel: 'One drawing at a time',
  celN: 'Each drawing lasts',
  celO: 'See the drawings around it',
  celP: 'Previous drawing',
  celX: 'Next drawing',
  celC: 'Start from the last drawing',
  celH: 'Draw, go to the next drawing, draw again. The drawing before shows in red, the one after in green. Two frames per drawing is the usual cartoon pace.',
  celE: 'There is no drawing before this one',
});
const paintOf = (L) => L?.fx.find((f) => f.id === S.fx && f.type === 'paint') || L?.fx.find((f) => f.type === 'paint');
/* The span, in layer time, of the drawing that holds moment t of the scene. */
export function celAt(L, C, t, step = 0) {
  const n = Math.max(1, Math.round(kit.cel)),
    i = Math.floor(Math.round((t - L.ip) * C.fps + 1e-3) / n) + step,
    a = L.ip - L.st;
  return [a + (i * n) / C.fps, a + ((i + 1) * n) / C.fps, i];
}
let pic = new Map();
function ghost(L, f, t, colour, C) {
  const list = f.strokes.filter(
    (s) => !s.live && s.k !== 'clone' && s.t0 !== undefined && s.t1 !== undefined && living(s, t),
  );
  if (!list.length) return null;
  const w = L.w || C.w,
    hh = L.h || C.h,
    k = Math.min(1, 900 / Math.max(w, hh)),
    key = [L.id, colour, k, ...list.map((s) => s.id + s.pts.length + s.size)].join();
  let cv = pic.get(key);
  if (cv) return { cv, k };
  cv = document.createElement('canvas');
  cv.width = Math.ceil(w * k);
  cv.height = Math.ceil(hh * k);
  const c = cv.getContext('2d');
  for (const s of list) {
    const [a, b] = shown(s, t);
    if (s.k === 'erase') c.globalCompositeOperation = 'destination-out';
    strokeOn(c, s, a, b, colour, k, 0, 0, 1);
    c.globalCompositeOperation = 'source-over';
  }
  if (pic.size > 8) pic = new Map();
  pic.set(key, cv);
  return { cv, k };
}
/* The drawings around this one, tinted, over the picture. */
export function onion(C, L, A) {
  if (!kit.onion || kit.dur !== 'cel' || !L || !L.w) return;
  const f = paintOf(L);
  if (!f) return;
  const M = toComp(L, C, S.time),
    w = M[15] || 1,
    pt = (x, y) => A.st([(M[0] * x + M[4] * y + M[12]) / w, (M[1] * x + M[5] * y + M[13]) / w]),
    o = pt(0, 0),
    ax = pt(100, 0),
    ay = pt(0, 100),
    c = A.c;
  for (const [d, col, al] of [
    [-2, '#ff5a4d', 0.16],
    [2, '#2fc48d', 0.14],
    [-1, '#ff5a4d', 0.42],
    [1, '#2fc48d', 0.34],
  ]) {
    const g = ghost(L, f, celAt(L, C, S.time, d)[0] + 1e-4, col, C);
    if (!g) continue;
    c.save();
    c.transform(
      (ax[0] - o[0]) / 100 / g.k,
      (ax[1] - o[1]) / 100 / g.k,
      (ay[0] - o[0]) / 100 / g.k,
      (ay[1] - o[1]) / 100 / g.k,
      o[0],
      o[1],
    );
    c.globalAlpha = al;
    c.drawImage(g.cv, 0, 0);
    c.restore();
  }
}
export function stepCel(d) {
  const C = comp(),
    L = sel1() || C.layers[0];
  if (!L) return seek(S.time + (d * kit.cel) / C.fps);
  const [a] = celAt(L, C, S.time, d);
  seek(clamp(a + L.st, 0, C.dur - 1 / C.fps));
}
export function repeatCel() {
  const C = comp(),
    L = sel1(),
    f = paintOf(L);
  if (!f) return toast(T('celE'));
  const [t0, t1] = celAt(L, C, S.time);
  for (let d = -1; d > -200; d--) {
    const [a] = celAt(L, C, S.time, d);
    if (a < L.ip - L.st - 1e-6) break;
    const l = f.strokes.filter((s) => s.t1 !== undefined && s.t0 !== undefined && living(s, a + 1e-4));
    if (l.length) {
      f.strokes.push(...l.map((s) => ({ ...copy(s), id: uid(), t0, t1 })));
      return commit();
    }
  }
  toast(T('celE'));
}
