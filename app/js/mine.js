// The person's own presets: effects, movement and text style of a layer, kept on this computer and usable in every project.
import { S, selLayers, visual, separate, getRaw, TR, SEP, commit, bus } from './model.js';
import { h, copy, uid } from './util.js';
import { dialog, menu, toast, toggle, icon, field } from './widgets.js';
import { FX } from './effects.js';
import { plugins } from './isf.js';
import { media } from './media.js';
import { load, store } from './files.js';
import { T, words } from './text.js';

words({
  mineT: 'My presets',
  mineS: 'Save as my preset…',
  mineN: 'Name of the preset',
  mineH: 'Save the effects, movement or text style of a layer from its menu, then use them in any project.',
  mineFx: 'Effects',
  mineMo: 'Movement',
  mineTx: 'Text style',
  mineNo: 'This layer has no effects, movement or text style to save',
  mineOk: 'Preset saved. It is in the Motion tab.',
  renameP: 'Rename',
  removeP: 'Remove',
  saveB: 'Save',
});

let all = [];
export async function loadMine() {
  all = (await load('kv', 'mine')) || [];
  bus.emit('mine');
}
const keepAll = () => {
  store('kv', 'mine', all);
  bus.emit('mine');
};
const KEYS = [...TR, ...SEP].map((d) => d.k),
  STYLE = ['size', 'fill', 'strokeC', 'strokeW', 'tracking', 'leading', 'arc', 'bgC', 'bgPad', 'bgR'];
/* Times become relative to the start of the layer; every keyframe gets a new name when the preset is used. */
const walk = (o, dt, ids) => {
  if (Array.isArray(o)) o.forEach((q) => walk(q, dt, ids));
  else if (o && typeof o === 'object') {
    if (Array.isArray(o.k))
      for (const q of o.k)
        if (q && typeof q.t === 'number') {
          q.t += dt;
          if (ids) q.id = uid();
        }
    for (const v of Object.values(o)) walk(v, dt, ids);
  }
  return o;
};
const moving = (L) => KEYS.filter((k) => L.p[k] && (L.p[k].k?.length || L.p[k].x));
export function saveMine(L) {
  const has = { fx: L.fx.length > 0, mo: moving(L).length > 0 || !!L.anim?.length, tx: L.type === 'text' },
    want = { ...has };
  if (!has.fx && !has.mo && !has.tx) return toast(T('mineNo'));
  const name = h('input.tin1', {
      type: 'text',
      dir: 'auto',
      value: L.name || '',
      'aria-label': T('mineN'),
      id: 'mine-n',
    }),
    row = (k, l) =>
      has[k]
        ? h(
            'label',
            null,
            toggle({
              get: () => want[k],
              set: (v) => {
                want[k] = v;
              },
              label: T(l),
            }),
            T(l),
          )
        : '';
  name.addEventListener('keydown', (e) => e.stopPropagation());
  dialog(
    T('mineS').replace('…', ''),
    [field(T('mineN'), name), h('div.sw2', null, row('fx', 'mineFx'), row('mo', 'mineMo'), row('tx', 'mineTx'))],
    [
      {
        l: T('saveB'),
        pri: true,
        f: () => {
          const d = { dur: L.op - L.ip };
          if (want.fx) d.fx = copy(L.fx);
          if (want.mo) {
            d.p = Object.fromEntries(moving(L).map((k) => [k, copy(L.p[k])]));
            d.d3 = !!L.d3;
            d.sep = !!L.sep;
            if (L.anim?.length) d.anim = copy(L.anim);
          }
          if (want.tx) {
            d.tx = copy(L.tx);
            delete d.tx.path;
            d.st = Object.fromEntries(STYLE.filter((k) => L.p[k]).map((k) => [k, copy(L.p[k])]));
          }
          walk(d, -(L.ip - L.st));
          all.push({ id: uid(), n: name.value.trim().slice(0, 60) || T('mineT'), d });
          keepAll();
          toast(T('mineOk'));
        },
      },
    ],
  );
  setTimeout(() => {
    name.focus();
    name.select();
  }, 60);
}
function use(q) {
  const ls = selLayers().filter((l) => l.type !== 'audio');
  if (!ls.length) return toast(T('selFirst'));
  for (const L of ls) {
    const d = walk(copy(q.d), L.ip - L.st, true);
    for (const f of d.fx || []) {
      const F = FX[f.type];
      if (!F || (!visual(L) && !F.audio && !F.none)) continue;
      f.id = uid();
      if (F.plugin && plugins.has(f.type)) (S.P.plug ||= {})[f.type] = plugins.get(f.type);
      L.fx.push(f);
      S.fx = f.id;
    }
    if (L.type === 'text') {
      if (d.anim)
        for (const a of d.anim) {
          a.id = uid();
          L.anim.push(a);
        }
      if (d.tx) {
        Object.assign(L.tx, d.tx);
        Object.assign(L.p, d.st);
        media.font(L.tx.font, L.tx.weight, String(getRaw(L, 'text')));
      }
    }
    if (d.p && L.p.anchor) {
      if (d.d3 && L.type !== 'adjust') L.d3 = true;
      const flat = KEYS.some((k) => d.p[k] && k.length === 2 && k[0] === 'p');
      if (flat !== !!L.sep && (flat || d.p.position)) separate(L, flat);
      for (const [k, P] of Object.entries(d.p)) if (L.p[k]) L.p[k] = settle(L, k, P, d.dur);
    }
    S.open.set(L.id, 'u');
  }
  commit();
  bus.emit('applied');
}
/* Movement keeps its shape and ends (or starts, for an exit) where the layer already is. */
function settle(L, k, P, dur) {
  if (!P.k?.length || !['position', 'scale', 'rotation', 'px', 'py', 'pz'].includes(k)) return P;
  const at = P.k[0].t - (L.ip - L.st),
    ref = P.k[at < dur / 2 ? P.k.length - 1 : 0].v,
    cur = getRaw(L, k);
  if (typeof ref === 'number') {
    for (const q of P.k) q.v = q.v - ref + cur;
    return P;
  }
  for (const q of P.k)
    q.v = q.v.map((v, i) => (k === 'scale' ? (ref[i] ? (v / ref[i]) * cur[i] : v) : v - (ref[i] || 0) + (cur[i] || 0)));
  return P;
}
export function mineGroup(match) {
  const l = all.filter((q) => match(q.n)),
    again = (e, q) => {
      e.preventDefault();
      menu({ x: e.clientX, y: e.clientY }, [
        {
          l: T('renameP'),
          f: () => {
            const i = h('input.tin1', { type: 'text', dir: 'auto', value: q.n, 'aria-label': T('mineN') });
            i.addEventListener('keydown', (e) => e.stopPropagation());
            dialog(
              T('renameP'),
              [field(T('mineN'), i)],
              [
                {
                  l: T('saveB'),
                  pri: true,
                  f: () => {
                    q.n = i.value.trim().slice(0, 60) || q.n;
                    keepAll();
                  },
                },
              ],
            );
          },
        },
        {
          l: T('removeP'),
          i: 'trash',
          f: () => {
            all = all.filter((x) => x !== q);
            keepAll();
          },
        },
      ]);
    };
  return h(
    'div.mgroup',
    null,
    h('h3', null, T('mineT')),
    l.length
      ? h(
          'div.mlist',
          null,
          l.map((q) =>
            h(
              'button.mo.own',
              { type: 'button', 'data-m': 'mine:' + q.id, onclick: () => use(q), oncontextmenu: (e) => again(e, q) },
              icon(q.d.p || q.d.anim ? 'ease' : q.d.fx ? 'fx' : 'text', 20),
              h('span', { dir: 'auto' }, q.n),
            ),
          ),
        )
      : all.length
        ? ''
        : h('p.hint', null, T('mineH')),
  );
}
