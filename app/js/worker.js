// Long calculations run here so the window stays responsive.
import { solveCamera } from './solve.js';
import { fromStrokes, step, palette } from './seg.js';
const jobs = {
  solveCamera: (a, say) => solveCamera(a.tracks, a.N, a.W, a.H, { ...a.o, progress: say }),
  fromStrokes: (a) => fromStrokes(a.px, a.W, a.H, a.fg, a.bg, a.prev),
  step: (a) => step(a.a, a.b, a.W, a.H, a.m, { pal: a.pal }).m,
  palette: (a) => palette(a.px, a.m),
};
self.onmessage = (e) => {
  const { id, job, args } = e.data;
  try {
    self.postMessage({ id, out: jobs[job](args, (p) => self.postMessage({ id, p })) });
  } catch (x) {
    self.postMessage({ id, err: x.message });
  }
};
