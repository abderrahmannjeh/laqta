// Lines layers up with each other or with the scene, and spreads them evenly, by the way they look at this moment.
import { S, comp, layer, selLayers, placed, getRaw, setVal, commit } from './model.js';
import { extra } from './viewer.js';
import { btn } from './widgets.js';
import { h } from './util.js';
import { T, words } from './text.js';

words({
  aL: 'Align left',
  aC: 'Align horizontal centres',
  aR: 'Align right',
  aT: 'Align top',
  aM: 'Align vertical centres',
  aB: 'Align bottom',
  dH: 'Space evenly across',
  dV: 'Space evenly down',
  arrT: 'Align',
});

const KINDS = [
  ['alL', 'aL', 0, 0],
  ['alC', 'aC', 0, 0.5],
  ['alR', 'aR', 0, 1],
  ['alT', 'aT', 1, 0],
  ['alM', 'aM', 1, 0.5],
  ['alB', 'aB', 1, 1],
  ['spH', 'dH', 0],
  ['spV', 'dV', 1],
];
/* Layers whose parent moves along are left to the parent. */
const movers = (C) => {
  const ids = new Set(S.sel),
    led = (l) => {
      for (let q = l.parent && layer(l.parent, C), n = 0; q && n < 50; q = q.parent && layer(q.parent, C), n++)
        if (ids.has(q.id)) return true;
      return false;
    };
  return selLayers()
    .filter((l) => placed(l) && !l.lock && !led(l))
    .map((L) => ({ L, b: extra.box(C, L) }))
    .filter((q) => q.b);
};
function arrange([, , ax, at]) {
  const C = comp(),
    ls = movers(C),
    shift = (q, d) => {
      if (Math.abs(d) < 0.005) return;
      const v = extra.toParent(C, q.L)(ax ? 0 : d, ax ? d : 0);
      setVal(
        q.L,
        'position',
        getRaw(q.L, 'position').map((x, i) => Math.round((x + (v[i] || 0)) * 100) / 100),
      );
    };
  if (!ls.length) return;
  if (at === undefined) {
    if (ls.length < 3) return;
    const mid = (q) => (q.b[ax] + q.b[ax + 2]) / 2;
    ls.sort((a, b) => mid(a) - mid(b));
    const a = mid(ls[0]),
      s = (mid(ls[ls.length - 1]) - a) / (ls.length - 1);
    ls.forEach((q, i) => shift(q, a + s * i - mid(q)));
  } else {
    const lo = ls.length > 1 ? Math.min(...ls.map((q) => q.b[ax])) : 0,
      hi = ls.length > 1 ? Math.max(...ls.map((q) => q.b[ax + 2])) : ax ? C.h : C.w;
    for (const q of ls) shift(q, lo + (hi - lo) * at - (q.b[ax] + (q.b[ax + 2] - q.b[ax]) * at));
  }
  commit();
}
export const arrangeRow = () =>
  h(
    'div.arr',
    { role: 'toolbar', 'aria-label': T('arrT') },
    KINDS.map((k) => btn(k[0], T(k[1]), () => arrange(k), { size: 17, dis: k[3] === undefined && S.sel.length < 3 })),
  );
