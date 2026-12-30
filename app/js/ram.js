// Preview of every frame: the frames are drawn once with full care, kept in video memory, then played in real time.
import { S, bus, comp, eye3 } from './model.js';
import { media } from './media.js';
import { range, player, play, pause } from './play.js';
import { view, extra, redraw, previewSize } from './viewer.js';
import { toast } from './widgets.js';
import { T, words } from './text.js';

words({
  ramT: 'Preview every frame (0)',
  ramCut:
    'The preview stops where the memory for it ends. Choose a lower preview quality or a shorter work area for more.',
});

const ROOM = matchMedia('(pointer: coarse)').matches ? 1.8e8 : Math.min(1.1e9, (navigator.deviceMemory || 4) * 1.4e8);
let R = null,
  fb = null,
  held = null,
  stale = false,
  busy = null; // held: { id, sig, look, W, H, m: frame -> texture }
export const mountRam = (r) => {
  R = r;
};
export const caching = () => !!busy;

const look = () => [view.alpha, eye3.mode, eye3.k, eye3.c, eye3.off].join(),
  sig = () =>
    JSON.stringify(S.P, (k, v) =>
      k === 'wa' || k === 'cur' || k === 'file' || k === 'guides' || k === 'label' ? undefined : v,
    );
function drop() {
  if (!held) return;
  const gl = R.G.gl;
  if (!gl.isContextLost()) for (const t of held.m.values()) gl.deleteTexture(t);
  held = null;
  stale = false;
  mark();
}
/* The runs of frames that are ready, for the green line over the timeline. */
function mark() {
  S.kept = null;
  if (held && !stale && held.m.size) {
    const f = comp().fps,
      a = [...held.m.keys()].sort((x, y) => x - y),
      runs = [];
    for (const i of a) {
      const r = runs[runs.length - 1];
      if (r && r[1] === i) r[1] = i + 1;
      else runs.push([i, i + 1]);
    }
    S.kept = { id: held.id, runs: runs.map(([p, q]) => [p / f, q / f]) };
  }
  bus.emit('ram');
}
bus.on('edit', () => {
  if (held && !stale) {
    stale = true;
    mark();
  }
});
bus.on('change', () => {
  if (!held) return;
  if (sig() !== held.sig) drop();
  else if (stale) {
    stale = false;
    mark();
  }
});
for (const k of ['fonts', 'project'])
  bus.on(k, () => {
    if (held && !busy) drop();
  });
bus.on('glreset', () => {
  held = null;
  fb = null;
  mark();
});
bus.on('project2', () => bus.emit('ram'));

/* Shows a kept frame instead of drawing it. While paused only when it has the size wanted now. */
extra.kept = (C, W, H) => {
  if (
    !held ||
    stale ||
    busy ||
    held.id !== C.id ||
    held.look !== look() ||
    (!player.playing && (held.W !== W || held.H !== H))
  )
    return false;
  const t = held.m.get(Math.round(S.time * C.fps));
  if (!t) return false;
  const gl = R.G.gl,
    cv = R.canvas;
  if (gl.isContextLost()) return false;
  if (cv.width !== held.W || cv.height !== held.H) {
    cv.width = held.W;
    cv.height = held.H;
  }
  fb ||= gl.createFramebuffer();
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  gl.blitFramebuffer(0, 0, held.W, held.H, 0, 0, held.W, held.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return true;
};
/* Copies what was just drawn. False when the graphics card has no room left. */
function keep(i) {
  const gl = R.G.gl;
  while (gl.getError()) {
    /* clear older ones */
  }
  const t = R.G.texture(gl.NEAREST);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, held.W, held.H);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, held.W, held.H);
  if (gl.getError()) {
    gl.deleteTexture(t);
    return false;
  }
  held.m.set(i, t);
  return true;
}
const breathe = () =>
  new Promise((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = r;
    c.port2.postMessage(0);
  });

/* Draws the work area frame by frame, then plays it. Pressing again plays what is ready; Escape just stops. */
export async function preview() {
  if (busy) {
    busy.stop = 'play';
    return;
  }
  pause();
  const C = comp(),
    [a, b] = range(C),
    i0 = Math.round(a * C.fps),
    n = Math.max(1, Math.round((b - a) * C.fps));
  let [W, H] = previewSize(C);
  const fit = () => Math.max(1, Math.floor(ROOM / (W * H * 4)));
  if (fit() < n) {
    const k = Math.max(0.5, Math.sqrt(fit() / n));
    W = Math.max(2, Math.round(W * k));
    H = Math.max(2, Math.round(H * k));
  }
  const N = Math.min(n, fit()),
    s = sig(),
    l = look();
  if (!held || stale || held.sig !== s || held.look !== l || held.id !== C.id || held.W !== W || held.H !== H) {
    drop();
    held = { id: C.id, sig: s, look: l, W, H, m: new Map() };
  }
  const mine = held,
    want = Array.from({ length: N }, (_, i) => i0 + i).filter((i) => !held.m.has(i)),
    job = (busy = { stop: '' }),
    was = view.hold,
    key = (e) => {
      if (e.key === 'Escape') {
        job.stop = 'end';
        e.stopPropagation();
        e.preventDefault();
      } else if (e.key === ' ') {
        job.stop = 'play';
        e.stopPropagation();
        e.preventDefault();
      }
    };
  if (want.length) {
    view.hold = true;
    addEventListener('keydown', key, true);
    bus.emit('ram');
    try {
      await media.allFonts();
      media.startExact(
        R.G,
        media.plan(
          C,
          want.map((i) => i / C.fps),
        ),
      );
      let t0 = performance.now();
      for (const i of want) {
        if (job.stop || stale || held !== mine) break;
        await media.prepare(C, i / C.fps);
        if (held !== mine) break;
        R.draw(C, i / C.fps, W, H, { bg: !view.alpha, exact: true });
        if (!keep(i)) break;
        if (performance.now() - t0 > 60) {
          mark();
          await breathe();
          t0 = performance.now();
        }
      }
    } catch (e) {
      console.error(e);
      toast(e.message, 'bad');
      job.stop = 'end';
    } finally {
      await media.endExact();
      view.hold = was;
      removeEventListener('keydown', key, true);
    }
  }
  busy = null;
  mark();
  if (held !== mine || stale || job.stop === 'end') return redraw();
  let end = i0;
  while (held.m.has(end)) end++;
  if (end === i0) return redraw();
  if (end < i0 + n && !job.stop) toast(T('ramCut'));
  player.span = [a, end / C.fps];
  S.time = a;
  play();
}
