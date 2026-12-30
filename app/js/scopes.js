// Colour scopes: what the finished picture contains, as a waveform, an RGB parade, a vectorscope or a histogram.
import { bus } from './model.js';
import { h, css } from './util.js';
import { btn } from './widgets.js';
import { T, words } from './text.js';

words({
  scopeT: 'Colour scopes',
  scW: 'Waveform',
  scP: 'Parade',
  scV: 'Vector',
  scH: 'Histogram',
  scSkin: 'skin',
  close: 'Close',
});
const KINDS = [
    ['wave', 'scW'],
    ['parade', 'scP'],
    ['vector', 'scV'],
    ['histo', 'scH'],
  ],
  SW = 240,
  SH = 135,
  W = 300,
  H = 168;
let R = null,
  el = null,
  kind = 'wave',
  cv,
  x,
  small,
  sx,
  due = 0,
  last = 0;
try {
  kind = localStorage.getItem('laqta.scope') || kind;
} catch {
  /* private window */
}
export const scopesOn = () => !!el;
export function toggleScopes(renderer, stage, on = !el) {
  R = renderer;
  if (!on) {
    el?.remove();
    el = null;
    return;
  }
  if (el) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv = h('canvas', { width: W * dpr, height: H * dpr });
  x = cv.getContext('2d');
  x.scale(dpr, dpr);
  small = document.createElement('canvas');
  small.width = SW;
  small.height = SH;
  sx = small.getContext('2d', { willReadFrequently: true });
  const seg = h(
    'div.seg',
    null,
    KINDS.map(([k, l]) =>
      h(
        'button',
        {
          type: 'button',
          'data-sc': k,
          'aria-pressed': String(kind === k),
          onclick: (e) => {
            kind = k;
            try {
              localStorage.setItem('laqta.scope', k);
            } catch {
              /* private window */
            }
            for (const b of e.currentTarget.parentNode.children)
              b.setAttribute('aria-pressed', String(b.dataset.sc === k));
            measure();
          },
        },
        T(l),
      ),
    ),
  );
  el = h(
    'div.scopes',
    {
      onpointerdown: (e) => e.stopPropagation(),
      onwheel: (e) => e.stopPropagation(),
      ondblclick: (e) => e.stopPropagation(),
    },
    h(
      'div.sch',
      null,
      seg,
      btn(
        'close',
        T('close'),
        () => {
          toggleScopes(R, stage, false);
        },
        { size: 14 },
      ),
    ),
    cv,
  );
  stage.append(el);
  measure();
  /* The bar moves the panel out of the way. */
  const bar = el.firstChild;
  bar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const a = el.getBoundingClientRect(),
      s = stage.getBoundingClientRect(),
      dx = e.clientX - a.left,
      dy = e.clientY - a.top;
    bar.setPointerCapture(e.pointerId);
    const go = (q) => {
      el.style.cssText = `left:${Math.max(0, Math.min(s.width - a.width, q.clientX - s.left - dx))}px;top:${Math.max(0, Math.min(s.height - a.height, q.clientY - s.top - dy))}px;right:auto;bottom:auto`;
    };
    bar.addEventListener('pointermove', go);
    bar.addEventListener('pointerup', () => bar.removeEventListener('pointermove', go), { once: true });
  });
}
bus.on('painted', () => {
  if (!el || due) return;
  due = setTimeout(
    () => {
      due = 0;
      if (el) measure();
    },
    Math.max(0, 90 - (performance.now() - last)),
  );
});
const lines = (l, x0, y0, w, hh) => {
    x.font = '9px sans-serif';
    x.textBaseline = 'middle';
    for (const [v, t] of l) {
      const y = y0 + hh * (1 - v);
      x.fillStyle = 'rgba(255,255,255,.14)';
      x.fillRect(x0, Math.round(y), w, 1);
      x.fillStyle = 'rgba(255,255,255,.5)';
      x.textAlign = 'right';
      x.fillText(t, x0 - 3, y);
    }
  },
  LV = [
    [0, '0'],
    [0.25, '25'],
    [0.5, '50'],
    [0.75, '75'],
    [1, '100'],
  ];
/* Turn counts into a soft glow of one colour. */
function glow(n, w, hh, k, [r, g, b], to) {
  for (let i = 0; i < w * hh; i++) {
    if (!n[i]) continue;
    const a = 1 - Math.exp(-n[i] * k),
      j = i * 4;
    to[j] = Math.min(255, to[j] + r * a);
    to[j + 1] = Math.min(255, to[j + 1] + g * a);
    to[j + 2] = Math.min(255, to[j + 2] + b * a);
    to[j + 3] = Math.max(to[j + 3], 255 * Math.min(1, a * 1.4));
  }
}
function lay(d, w, hh, x0, y0, W1, H1) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = hh;
  c.getContext('2d').putImageData(new ImageData(d, w, hh), 0, 0);
  x.drawImage(c, x0, y0, W1, H1);
}
function measure() {
  last = performance.now();
  if (!R || !R.canvas.width) return;
  sx.clearRect(0, 0, SW, SH);
  sx.drawImage(R.canvas, 0, 0, SW, SH);
  const p = sx.getImageData(0, 0, SW, SH).data;
  x.clearRect(0, 0, W, H);
  const X0 = 24,
    Y0 = 8,
    w = W - X0 - 8,
    hh = H - 16;
  if (kind === 'wave' || kind === 'parade') {
    const N = 128,
      out = new Uint8ClampedArray(SW * N * 4),
      par = kind === 'parade',
      ch = par
        ? [
            [0, [255, 92, 84]],
            [1, [92, 220, 120]],
            [2, [96, 150, 255]],
          ]
        : [[3, [178, 236, 208]]];
    for (const [c, col] of ch) {
      const n = new Uint16Array(SW * N);
      for (let y = 0; y < SH; y++)
        for (let i = 0; i < SW; i++) {
          const j = (y * SW + i) * 4,
            v = c < 3 ? p[j + c] : p[j] * 0.2126 + p[j + 1] * 0.7152 + p[j + 2] * 0.0722,
            k = par ? c * 80 + Math.floor(i / 3) : i;
          n[(N - 1 - Math.min(N - 1, Math.floor(v / 2))) * SW + k]++;
        }
      glow(n, SW, N, par ? 0.09 : 0.2, col, out);
    }
    lay(out, SW, N, X0, Y0, w, hh);
    lines(LV, X0, Y0, w, hh);
    if (par)
      for (const k of [1, 2]) {
        x.fillStyle = 'rgba(255,255,255,.2)';
        x.fillRect(X0 + (w * k) / 3, Y0, 1, hh);
      }
  } else if (kind === 'histo') {
    const n = [0, 1, 2].map(() => new Float32Array(128));
    for (let i = 0; i < p.length; i += 4) for (let c = 0; c < 3; c++) n[c][p[i + c] >> 1]++;
    const top = n.flatMap((q) => [...q.slice(2, 126)]).sort((a, b) => b - a),
      m = Math.max(1, Math.min(top[0], top[12] * 3));
    x.globalCompositeOperation = 'lighter';
    n.forEach((q, c) => {
      x.fillStyle = ['#d8463f', '#3ba85a', '#3f6fd8'][c];
      x.beginPath();
      x.moveTo(X0, Y0 + hh);
      for (let i = 0; i < 128; i++) x.lineTo(X0 + (w * i) / 127, Y0 + hh * (1 - Math.min(1, Math.sqrt(q[i] / m))));
      x.lineTo(X0 + w, Y0 + hh);
      x.fill();
    });
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = 'rgba(255,255,255,.14)';
    for (let i = 0; i <= 4; i++) x.fillRect(X0 + Math.round((w * i) / 4), Y0, 1, hh);
  } else {
    const r = hh / 2,
      cx = W / 2,
      cy = Y0 + r,
      N = 160,
      a = new Float32Array(N * N),
      col = new Float32Array(N * N * 3),
      at = (R0, G, B) => [-0.1146 * R0 - 0.3854 * G + 0.5 * B, 0.5 * R0 - 0.4542 * G - 0.0458 * B];
    for (let i = 0; i < p.length; i += 4) {
      const [u, v] = at(p[i], p[i + 1], p[i + 2]),
        k = Math.round(N / 2 - ((v / 140) * N) / 2) * N + Math.round(N / 2 + ((u / 140) * N) / 2);
      if (k < 0 || k >= N * N) continue;
      a[k]++;
      for (let c = 0; c < 3; c++) col[k * 3 + c] += p[i + c];
    }
    const out = new Uint8ClampedArray(N * N * 4);
    for (let k = 0; k < N * N; k++)
      if (a[k]) {
        const g = 1 - Math.exp(-a[k] * 0.5);
        for (let c = 0; c < 3; c++) out[k * 4 + c] = 90 + (col[k * 3 + c] / a[k]) * 0.75;
        out[k * 4 + 3] = 255 * (0.35 + 0.65 * g);
      }
    x.strokeStyle = 'rgba(255,255,255,.2)';
    x.lineWidth = 1;
    for (const q of [1, 0.5]) {
      x.beginPath();
      x.arc(cx, cy, r * q - 0.5, 0, 7);
      x.stroke();
    }
    x.beginPath();
    x.moveTo(cx - r, cy);
    x.lineTo(cx + r, cy);
    x.moveTo(cx, cy - r);
    x.lineTo(cx, cy + r);
    x.stroke();
    lay(out, N, N, cx - r, cy - r, r * 2, r * 2);
    x.font = '9px sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    for (const [t, c] of [
      ['R', [191, 0, 0]],
      ['Y', [191, 191, 0]],
      ['G', [0, 191, 0]],
      ['C', [0, 191, 191]],
      ['B', [0, 0, 191]],
      ['M', [191, 0, 191]],
    ]) {
      const [u, v] = at(...c),
        qx = cx + (u / 140) * r,
        qy = cy - (v / 140) * r;
      x.strokeStyle = css([c[0] / 191, c[1] / 191, c[2] / 191, 0.9]);
      x.strokeRect(qx - 4, qy - 4, 8, 8);
      x.fillStyle = 'rgba(255,255,255,.75)';
      x.fillText(t, qx + (u > 0 ? 11 : -11), qy);
    }
    const s = (123 * Math.PI) / 180;
    x.strokeStyle = 'rgba(255,205,160,.85)';
    x.beginPath();
    x.moveTo(cx, cy);
    x.lineTo(cx + Math.cos(s) * r * 0.9, cy - Math.sin(s) * r * 0.9);
    x.stroke();
    x.fillStyle = 'rgba(255,205,160,.95)';
    x.fillText(T('scSkin'), cx + Math.cos(s) * r - 6, cy - Math.sin(s) * r * 0.9 - 7);
  }
}
