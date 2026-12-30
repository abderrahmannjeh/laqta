// The roto brush at work: strokes on one frame give a cut-out, which is then carried to the other frames.
import { S, comp, commit } from './model.js';
import { bounds } from './render.js';
import { media, writeMatte } from './media.js';
import { store } from './files.js';
import { feed, working, framesOf, sized, compute } from './feed.js';
import { frameAt } from './matte.js';
import { strokeOn } from './paint.js';
import { pack, unpack } from './seg.js';
import { uid } from './util.js';
import { toast } from './widgets.js';
import { T, words } from './text.js';

words({
  rotoRun: 'Following the subject',
  rotoFirst: 'Paint over the subject first',
  rotoNone: 'Nothing could be separated here. Paint a longer stroke over the subject.',
  rotoDone: 'Done. Step through the frames and correct where needed.',
  rotoBusy: 'Cutting out…',
});
let last = null,
  busy = false;
const size = (L, C) => {
  const b = bounds(L, C);
  return [...sized(b[2] - b[0], b[3] - b[1], 480), b];
};
async function frame(R, C, L, t) {
  const [W, H] = size(L, C),
    k = [L.id, L.src, frameAt(L, C, t), W, H].join('|');
  if (last?.k === k) return last.px;
  let px = null;
  await feed(R, C, L, [t], W, H, (p) => {
    px = p;
  });
  last = { k, px };
  return px;
}
function seeds(f, n, W, H, b) {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d', { willReadFrequently: true }),
    k = W / (b[2] - b[0]),
    one = (kind) => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, W, H);
      let any = false;
      for (const s of f.strokes)
        if (s.f === n && s.k === kind) {
          any = true;
          strokeOn(c, { ...s, hard: 100, size: Math.max(s.size * 0.7, 2.2 / k) }, 0, 1, '#fff', k, b[0], b[1], 1);
        }
      const d = c.getImageData(0, 0, W, H).data,
        m = new Uint8Array(W * H);
      if (any) for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 120 ? 1 : 0;
      return m;
    },
    fg = one('fg'),
    bg = one('bg');
  for (let i = 0; i < fg.length; i++)
    if (fg[i] && bg[i]) {
      const after = f.strokes.filter((s) => s.f === n).pop()?.k;
      after === 'bg' ? (fg[i] = 0) : (bg[i] = 0);
    }
  return { fg, bg };
}
const matteOf = (f, W, H) => {
  const M = f.seg && media.get(f.seg).matte;
  return M && M.w === W && M.h === H ? { w: W, h: H, f: new Map(M.f) } : { w: W, h: H, f: new Map() };
};
function keep(f, M) {
  const id = uid(),
    blob = writeMatte(M),
    name = `roto-${id}.matte`;
  media.store.set(id, { blob, matte: M });
  store('media', id, blob);
  if (f.seg) delete S.P.assets[f.seg];
  S.P.assets[id] = { id, kind: 'matte', name, size: blob.size, mime: 'application/octet-stream' };
  f.seg = id;
}
export const covered = (f) => (f.seg ? media.get(f.seg).matte?.f.size || 0 : 0);

/* A stroke was added, changed or removed on the current frame. */
export async function rotoFrame(L, f, R) {
  if (busy) return;
  busy = true;
  const C = comp(),
    t = S.time,
    n = frameAt(L, C, t),
    [W, H, b] = size(L, C);
  try {
    const px = await frame(R, C, L, t),
      { fg, bg } = seeds(f, n, W, H, b),
      M = matteOf(f, W, H),
      base = f.base === undefined || f.base === n,
      prev = base ? null : M.f.has(n) ? unpack(M.f.get(n), W * H) : null,
      m = await compute('fromStrokes', { px, W, H, fg, bg, prev });
    if (!m) toast(T('rotoNone'), 'bad');
    else {
      if (f.base === undefined) f.base = n;
      M.f.set(n, pack(m));
      keep(f, M);
    }
  } finally {
    busy = false;
  }
  commit();
}
/* Carry the cut-out of the current frame forwards (1) or backwards (-1). */
export async function rotoSpread(L, f, R, dir) {
  const C = comp(),
    [W, H, b] = size(L, C),
    M = matteOf(f, W, H),
    n0 = frameAt(L, C, S.time);
  if (!M.f.has(n0)) return toast(T('rotoFirst'), 'bad');
  let times = dir > 0 ? framesOf(L, C, S.time) : framesOf(L, C, L.ip, S.time + 0.5 / C.fps).reverse();
  const seen = new Set();
  times = times.filter((t) => {
    const k = frameAt(L, C, t);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const win = working(T('rotoRun'));
  let m = unpack(M.f.get(n0), W * H),
    prev = null,
    n = 0,
    pal = null;
  try {
    await feed(R, C, L, times, W, H, async (px, i, t) => {
      if (win.stopped) return false;
      const k = frameAt(L, C, t);
      if (prev) {
        m = await compute('step', { a: prev, b: px, W, H, m, pal });
        const { fg, bg } = seeds(f, k, W, H, b);
        if (f.strokes.some((s) => s.f === k)) m = (await compute('fromStrokes', { px, W, H, fg, bg, prev: m })) || m;
        if (f.strokes.some((s) => s.f === k)) pal = await compute('palette', { px, m });
        M.f.set(k, pack(m));
        n++;
      } else pal = await compute('palette', { px, m });
      prev = px;
      win.set((i + 1) / times.length, `${i + 1} / ${times.length}`);
      const q = px.slice();
      for (let j = 0; j < m.length; j++)
        if (!m[j]) {
          q[j * 4] = q[j * 4] * 0.3 + 120;
          q[j * 4 + 1] *= 0.3;
          q[j * 4 + 2] = q[j * 4 + 2] * 0.3 + 20;
        }
      win.show(q, W, H);
    });
  } finally {
    win.close();
  }
  if (n) {
    keep(f, M);
    commit();
    toast(T('rotoDone'));
  }
}
