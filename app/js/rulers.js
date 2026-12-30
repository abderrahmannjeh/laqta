// Grid, rulers and guides over the picture, and the places layers snap to while they are moved.
import { S, comp, commit } from './model.js';
import { view, extra, redraw } from './viewer.js';
import { tok } from './widgets.js';
import { toggleScopes, scopesOn } from './scopes.js';
import { T, words } from './text.js';

words({
  ratioT: 'Film frame',
  safeT: 'Safe areas and thirds',
  rulT: 'Rulers and guides',
  gridT: 'Grid',
  gridOff: 'Off',
  clearG: 'Remove all guides',
});

const B = 18,
  CY = '#18b9c8',
  step = (z) => {
    for (let p = 1; ; p *= 10) for (const m of [1, 2, 5]) if (m * p * z >= 58) return m * p;
  };
const say = () => {
  try {
    localStorage.setItem('laqta.over', JSON.stringify([view.guides, view.rulers, view.grid]));
  } catch {
    /* private window */
  }
  redraw();
};
try {
  [view.guides = false, view.rulers = false, view.grid = 0] = JSON.parse(localStorage.getItem('laqta.over') || '[]');
} catch {
  /* start plain */
}
export const overlays = (f) => {
  const C = comp(),
    set = (k, v) => () => {
      view[k] = v;
      say();
      f?.();
    };
  return [
    {
      l: T('scopeT'),
      i: 'graph',
      on: scopesOn(),
      f: () => {
        toggleScopes(...scopeAt());
        f?.();
      },
    },
    {
      l: T('ratioT'),
      i: 'rect',
      on: !!view.ratio,
      sub: [
        [0, T('gridOff')],
        [2.39, '2.39 : 1'],
        [2, '2 : 1'],
        [1.85, '1.85 : 1'],
        [16 / 9, '16 : 9'],
        [4 / 3, '4 : 3'],
        [1, '1 : 1'],
        [4 / 5, '4 : 5'],
        [9 / 16, '9 : 16'],
      ].map(([v, l]) => ({
        l,
        on: (view.ratio || 0) === v,
        f: () => {
          view.ratio = v;
          redraw();
          f?.();
        },
      })),
    },
    { l: T('safeT'), i: 'target', on: view.guides, f: set('guides', !view.guides) },
    { l: T('rulT'), i: 'split', on: view.rulers, f: set('rulers', !view.rulers) },
    {
      l: T('gridT'),
      i: 'grid',
      on: !!view.grid,
      sub: [0, 10, 20, 50, 100, 200].map((n) => ({
        l: n ? n + ' px' : T('gridOff'),
        on: (view.grid || 0) === n,
        f: set('grid', n),
      })),
    },
    C.guides?.length
      ? {
          l: T('clearG'),
          i: 'trash',
          f: () => {
            delete C.guides;
            commit();
            redraw();
          },
        }
      : null,
  ].filter(Boolean);
};
export const anyOver = () => !!(view.guides || view.rulers || view.grid || view.ratio || scopesOn());
let scopeAt = () => [];
export const mountScopes = (R, stage) => {
  scopeAt = () => [R, stage];
};

extra.under = (C, A) => {
  if (!view.grid) return;
  const c = A.c,
    z = A.z(),
    a = A.st([0, 0]),
    b = A.st([C.w, C.h]);
  let g = view.grid;
  while (g * z < 6) g *= 5;
  c.lineWidth = 1;
  for (const [n, w] of [
    [0, C.w],
    [1, C.h],
  ])
    for (let i = 1; i * g < w; i++)
      for (const [d, k] of [
        [0.5, i % 5 ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.4)'],
        [1.5, i % 5 ? 'rgba(0,0,0,.13)' : 'rgba(0,0,0,.28)'],
      ]) {
        const p = Math.round(a[n] + i * g * z) + d;
        c.strokeStyle = k;
        c.beginPath();
        n ? (c.moveTo(a[0], p), c.lineTo(b[0], p)) : (c.moveTo(p, a[1]), c.lineTo(p, b[1]));
        c.stroke();
      }
};
extra.rulers = (C, A) => {
  if (!view.rulers) return;
  const c = A.c,
    z = A.z(),
    o = A.st([0, 0]),
    [W, H] = A.size(),
    s = step(z),
    sub = (s * z) / 10 >= 5 ? 10 : 5;
  c.lineWidth = 1;
  for (const g of C.guides || [])
    for (const [d, k] of [
      [1.5, 'rgba(0,0,0,.4)'],
      [0.5, CY],
    ]) {
      const p = Math.round(o[g.a === 'x' ? 0 : 1] + g.v * z) + d;
      c.strokeStyle = k;
      c.beginPath();
      g.a === 'x' ? (c.moveTo(p, B), c.lineTo(p, H)) : (c.moveTo(B, p), c.lineTo(W, p));
      c.stroke();
    }
  c.fillStyle = tok('panel');
  c.fillRect(0, 0, W, B);
  c.fillRect(0, 0, B, H);
  c.strokeStyle = tok('t3');
  c.fillStyle = tok('t2');
  c.font = '10px Barlow, sans-serif';
  c.textBaseline = 'top';
  for (const n of [0, 1])
    for (let i = Math.floor((B - o[n]) / z / (s / sub)); ; i++) {
      const v = (i * s) / sub,
        p = Math.round(o[n] + v * z) + 0.5;
      if (p > (n ? H : W)) break;
      if (p < B) continue;
      const big = i % sub === 0;
      c.beginPath();
      n ? (c.moveTo(big ? 6 : 13, p), c.lineTo(B, p)) : (c.moveTo(p, big ? 6 : 13), c.lineTo(p, B));
      c.stroke();
      if (big) {
        const t = String(Math.round(v));
        if (n) {
          c.save();
          c.translate(2, p - 3);
          c.rotate(-Math.PI / 2);
          c.fillText(t, 0, 0);
          c.restore();
        } else c.fillText(t, p + 3, 2);
      }
    }
  c.fillStyle = tok('panel');
  c.fillRect(0, 0, B, B);
  if (live) {
    const p = A.st([live.v, live.v]),
      t = String(live.v);
    c.fillStyle = CY;
    c.font = '12px Barlow, sans-serif';
    live.a === 'x' ? c.fillText(t, p[0] + 5, B + 5) : c.fillText(t, B + 5, p[1] + 4);
  }
};
let live = null;
const near = (C, p, A) =>
  view.rulers &&
  S.tool === 'select' &&
  (C.guides || []).find((g) => Math.abs(A.st([g.v, g.v])[g.a === 'x' ? 0 : 1] - p[g.a === 'x' ? 0 : 1]) <= 4);
const drag = (C, g, A) => {
  let on = true;
  live = g;
  return {
    move(e, n) {
      const u = A.un(...n),
        i = g.a === 'x' ? 0 : 1;
      g.v = Math.round(u[i]);
      on = n[i] > B && n[i] < A.size()[i];
      redraw();
    },
    end() {
      live = null;
      if (!on) C.guides = C.guides.filter((q) => q !== g);
      if (!C.guides.length) delete C.guides;
      commit();
      redraw();
    },
  };
};
/* Pulling from a ruler makes a new guide; dropping a guide on its ruler or outside removes it. */
extra.rule = (C, p, A) => {
  if (!view.rulers || (p[0] >= B && p[1] >= B)) return null;
  if (p[0] < B && p[1] < B) return { move() {}, end() {} };
  const a = p[1] < B ? 'y' : 'x',
    g = { a, v: Math.round(A.un(...p)[a === 'x' ? 0 : 1]) };
  (C.guides ||= []).push(g);
  const d = drag(C, g, A);
  d.move(null, p);
  return d;
};
extra.guide = (C, p, A) => {
  const g = near(C, p, A);
  return g ? drag(C, g, A) : null;
};
extra.over = (C, p, A) => {
  if (!view.rulers) return '';
  const r = p[1] < B ? 'y' : p[0] < B ? 'x' : near(C, p, A)?.a;
  return r ? (r === 'x' ? 'ew-resize' : 'ns-resize') : '';
};
extra.stops = (C, ax, at) => [
  ...(view.rulers ? (C.guides || []).filter((g) => g.a === ax).map((g) => g.v) : []),
  ...(view.grid ? [Math.round(at / view.grid) * view.grid] : []),
];
