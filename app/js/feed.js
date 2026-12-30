// Hands the frames of one layer to a tracker, one after the other, and runs heavy work off the main thread when it can.
import { eye3 } from './model.js';
import { media } from './media.js';
import { view, redraw } from './viewer.js';
import { dialog } from './widgets.js';
import { h } from './util.js';
import { T, words } from './text.js';

words({ stop: 'Stop', working: 'Analysing…' });
/* A window with a progress bar and a small live picture. */
export function working(title) {
  let stopped = false;
  const bar = h('progress', { max: '1', value: '0' }),
    msg = h('p.est', { dir: 'auto' }, '…'),
    pic = h('canvas.xprev', { width: 480, height: 270 }),
    d = dialog(
      title,
      [pic, bar, msg],
      [
        {
          l: T('stop'),
          f: () => {
            stopped = true;
            return true;
          },
        },
      ],
      {
        modal: true,
        cls: 'exp',
        onclose: () => {
          stopped = true;
        },
      },
    );
  return {
    get stopped() {
      return stopped;
    },
    set(p, m) {
      bar.value = p;
      if (m !== undefined) msg.textContent = m;
    },
    show(px, W, H, draw) {
      if (pic.width !== W) {
        pic.width = W;
        pic.height = H;
      }
      const c = pic.getContext('2d');
      c.putImageData(new ImageData(new Uint8ClampedArray(px.buffer, px.byteOffset, W * H * 4), W, H), 0, 0);
      draw?.(c);
    },
    canvas: pic,
    close: () => d.close(),
  };
}
export const pause0 = () =>
  new Promise((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = r;
    c.port2.postMessage(0);
  });
/* on(px, i, t) gets each picture; returning false ends the run. */
export async function feed(R, C, L, times, W, H, on, o = {}) {
  const held = view.hold;
  view.hold = true;
  eye3.off++;
  media.startExact(R.G, media.planOne(L, C, times));
  try {
    for (let i = 0; i < times.length; i++) {
      await media.prepareOne(L, C, times[i]);
      const p = R.picture(C, L, times[i], W, H, o);
      if ((await on(p.px, i, times[i], p)) === false) return i;
      await pause0();
    }
    return times.length;
  } finally {
    await media.endExact();
    eye3.off--;
    view.hold = held;
    redraw();
  }
}
/* A working size with the layer's proportions. */
export function sized(w, h, max) {
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.max(16, Math.round(w * k)), Math.max(16, Math.round(h * k))];
}
export const framesOf = (L, C, a = L.ip, b = L.op) => {
  const i0 = Math.ceil(Math.max(a, L.ip, 0) * C.fps - 1e-6),
    i1 = Math.ceil(Math.min(b, L.op, C.dur) * C.fps - 1e-6);
  return Array.from({ length: Math.max(0, i1 - i0) }, (_, i) => (i0 + i) / C.fps);
};

let wk = null,
  seq = 0;
const wait = new Map();
export function compute(job, args, say) {
  if (wk === null)
    try {
      wk = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      wk.onmessage = (e) => {
        const { id, out, err, p } = e.data,
          q = wait.get(id);
        if (!q) return;
        if (p !== undefined) return q.say?.(p);
        wait.delete(id);
        err ? q.no(new Error(err)) : q.ok(out);
      };
      wk.onerror = () => {
        const all = [...wait.values()];
        wait.clear();
        wk = false;
        for (const q of all) here(q.job, q.args, q.say).then(q.ok, q.no);
      };
    } catch {
      wk = false;
    }
  if (!wk) return here(job, args, say);
  return new Promise((ok, no) => {
    const id = ++seq;
    wait.set(id, { ok, no, say, job, args });
    wk.postMessage({ id, job, args });
  });
}
async function here(job, a, say) {
  await new Promise((r) => setTimeout(r, 20));
  if (job === 'solveCamera')
    return (await import('./solve.js')).solveCamera(a.tracks, a.N, a.W, a.H, { ...a.o, progress: say });
  const m = await import('./seg.js');
  return job === 'step'
    ? m.step(a.a, a.b, a.W, a.H, a.m, { pal: a.pal }).m
    : job === 'palette'
      ? m.palette(a.px, a.m)
      : m.fromStrokes(a.px, a.W, a.H, a.fg, a.bg, a.prev);
}
