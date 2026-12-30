// Subtitle files (SRT and WebVTT) become one text layer whose words change with keyframes.
import { S, comp, newLayer, addLayer, commit, bus } from './model.js';
import { uid } from './util.js';
import { media } from './media.js';
import { toast } from './widgets.js';
import { T, words } from './text.js';

words({
  subsN: 'Subtitles',
  subsOk: 'subtitles added as one text layer',
  subsNo: 'No subtitles were found in this file',
});
export const isSubs = (f) => /\.(srt|vtt)$/i.test(f.name);
const sec = (s) => {
  const p = s.replace(',', '.').split(':').map(Number);
  return p.reduce((a, x) => a * 60 + x, 0);
};
export function cues(txt) {
  const out = [];
  for (const b of txt
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)) {
    const l = b.split('\n'),
      i = l.findIndex((x) => x.includes('-->'));
    if (i < 0) continue;
    const m = /((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)/.exec(l[i]);
    if (!m) continue;
    const s = l
        .slice(i + 1)
        .join('\n')
        .replace(/<[^>]*>|\{\\[^}]*\}/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .trim(),
      a = sec(m[1]),
      z = sec(m[2]);
    if (s && z > a) out.push([a, z, s]);
  }
  return out.sort((p, q) => p[0] - q[0]);
}
/* Most files are UTF-8 today; older Arabic and French ones are not. */
async function read(f) {
  const b = await f.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    const u = new Uint8Array(b);
    if (u[0] === 255 && u[1] === 254) return new TextDecoder('utf-16le').decode(b);
    const a = new TextDecoder('windows-1256').decode(b);
    return /[\u0621-\u064A]{2}/.test(a) ? a : new TextDecoder('windows-1252').decode(b);
  }
}
export async function addSubs(f) {
  const q = cues(await read(f));
  if (!q.length) return toast(`${f.name}: ${T('subsNo')}`, 'bad');
  const C = comp(),
    snap = (t) => Math.round(t * C.fps) / C.fps,
    end = q[q.length - 1][1],
    k = [],
    put = (t, v) => {
      t = snap(t);
      const l = k[k.length - 1];
      if (l && l.t >= t - 1e-6) l.v = v;
      else k.push({ id: uid(), t, v, o: [0.33, 0], i: [0.67, 1], h: 1 });
    };
  if (!C.layers.length || S.P.sample) C.dur = Math.max(C.dur, Math.ceil(end));
  put(0, '');
  q.forEach(([a, z, s], i) => {
    put(a, s);
    if (!q[i + 1] || q[i + 1][0] > z + 0.04) put(z, '');
  });
  const ar = /[\u0600-\u06FF]/.test(q.map((x) => x[2]).join('')),
    m = Math.min(C.w, C.h),
    L = newLayer('text', C, {
      name: f.name.replace(/\.\w+$/, '') || T('subsN'),
      ip: 0,
      op: Math.min(C.dur, Math.max(end, 1)),
      tx: { font: ar ? 'Cairo' : 'Inter', weight: 700, align: 'center' },
      p: {
        size: Math.round(m * 0.056),
        position: [C.w / 2, C.h * 0.88, 0],
        fill: [1, 1, 1, 1],
        strokeC: [0, 0, 0, 1],
        strokeW: Math.max(2, Math.round(m * 0.005)),
        boxW: Math.round(C.w * 0.84),
      },
    });
  L.p.text = { v: q[0][2], k };
  addLayer(L, C, 0);
  media.font(
    L.tx.font,
    700,
    q
      .map((x) => x[2])
      .join(' ')
      .slice(0, 2000),
  );
  commit();
  bus.emit('applied');
  toast(`${q.length} ${T('subsOk')}`);
  return L;
}
