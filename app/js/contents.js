// The "Contents" panel of a shape layer: a nested list of groups, paths, operations and paints, and the gradient editor.
import { S, bus, comp, commit, VEC, newItem, eachItem, findItem } from './model.js';
import { h, copy, clamp, css } from './util.js';
import { btn, icon, menu, toggle, colour } from './widgets.js';
import { asTree } from './vector.js';
import { rectPath } from './raster.js';
import { pickColour } from './viewer.js';
import { T, tr, words } from './text.js';

words({
  contS: 'Contents',
  addIt: 'Add',
  paths: 'Paths',
  paints: 'Fill and stroke',
  ops: 'Path operations',
  groupIt: 'Put in a group',
  ungroup: 'Take out of the group',
  dupIt: 'Duplicate',
  toCont: 'Turn into contents',
  toContH: 'Adds groups, several paths and path operations such as Repeater, Trim, Twist or Wiggle.',
  empty: 'Nothing here yet. Add a path, then a fill or a stroke.',
  addStop: 'Click the bar to add a colour. Drag a handle to move it, double-click it to remove it.',
});
const open = new Map(),
  PATHS = ['rc', 'el', 'sr', 'sh'],
  PAINT = ['fl', 'st', 'gf', 'gs'],
  OPS = ['tm', 'rp', 'rd', 'op', 'mm', 'pb', 'tw', 'wp', 'zz'];
export let picked = null; // the item that new ones are added to
const label = (q) => q.name || VEC[q.t].n,
  count = (L) => {
    let n = 0;
    eachItem(L.items, () => n++);
    return n;
  };

function insert(L, list, t) {
  const C = comp(),
    m = Math.round(Math.min(C.w, C.h) * 0.3),
    q = newItem(
      t,
      t === 'rc' || t === 'el'
        ? { size: [m, m] }
        : t === 'sr'
          ? { or: m / 2, ir: m / 4 }
          : t === 'sh'
            ? { path: rectPath(-m / 2, -m / 2, m, m) }
            : t === 'gf' || t === 'gs'
              ? { s: [-m / 2, 0], e: [m / 2, 0] }
              : t === 'tm'
                ? { e: 60 }
                : t === 'rp'
                  ? { pos: [m * 0.6, 0] }
                  : {},
    );
  if (PATHS.includes(t) || t === 'gr') list.unshift(q);
  else list.push(q);
  if (t === 'gr') q.it.push(newItem('rc', { size: [m, m] }), newItem('fl'));
  open.set(q.id, true);
  picked = q.id;
  commit();
}
const addMenu = (L, list) =>
  [{ head: T('paths') }, ...PATHS, null, ...PAINT, null, ...OPS, null, 'gr'].map((t) =>
    t === null ? { sep: 1 } : typeof t !== 'string' ? t : { l: VEC[t].n, i: VEC[t].i, f: () => insert(L, list, t) },
  );

/* rows(defs, prefix) draws ordinary property rows. */
export function contents(L, rows, section) {
  const many = count(L) > 8;
  const card = (q, i, list, up) => {
    const V = VEC[q.t];
    if (!V) return '';
    const shown = open.get(q.id) ?? !many,
      b = h('div.item.vi' + (picked === q.id ? '.on' : '') + (shown ? '' : '.shut'), {
        'data-v': q.t,
        onpointerdown: (e) => {
          e.stopPropagation();
          if (picked !== q.id) {
            picked = q.id;
            document.querySelectorAll('.vi').forEach((x) => x.classList.toggle('on', x === b));
          }
        },
      });
    const mv = (d) => {
        const j = i + d;
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        commit();
      },
      name = h('input.q', { type: 'text', value: tr(label(q)), 'aria-label': T('name') });
    name.addEventListener('change', () => {
      q.name = name.value.trim().slice(0, 80);
      commit();
    });
    b.append(
      h(
        'div.ih',
        null,
        toggle({
          get: () => q.on,
          set: (v) => {
            q.on = v;
            commit();
          },
          label: label(q),
        }),
        icon(V.i, 14),
        h(
          'button.st',
          {
            type: 'button',
            dir: 'auto',
            'aria-expanded': String(shown),
            onclick: () => {
              open.set(q.id, !shown);
              bus.emit('select2');
            },
          },
          tr(label(q)),
        ),
        q.it ? btn('plus', T('addIt'), (e, w) => menu(w, addMenu(L, q.it)), { size: 15 }) : '',
        btn(
          'more',
          label(q),
          (e, w) =>
            menu(w, [
              { el: name },
              { l: T('up'), dis: !i, f: () => mv(-1) },
              { l: T('down'), dis: i === list.length - 1, f: () => mv(1) },
              {
                l: T('dupIt'),
                i: 'copy',
                f: () => {
                  const n = copy(q);
                  fresh([n]);
                  list.splice(i, 0, n);
                  commit();
                },
              },
              {
                l: T('groupIt'),
                i: 'folder',
                f: () => {
                  const g = newItem('gr');
                  g.it = [q];
                  list[i] = g;
                  open.set(g.id, true);
                  commit();
                },
              },
              q.it && {
                l: T('ungroup'),
                i: 'folder',
                f: () => {
                  list.splice(i, 1, ...q.it);
                  commit();
                },
              },
            ]),
          { size: 15 },
        ),
        btn(
          'trash',
          T('del'),
          () => {
            list.splice(i, 1);
            if (S.mask === q.id) S.mask = null;
            commit();
          },
          { size: 15 },
        ),
      ),
    );
    if (shown)
      b.append(
        h(
          'div.fxb',
          null,
          q.it
            ? h(
                'div.kids',
                null,
                q.it.map((k, j) => card(k, j, q.it, q)),
              )
            : '',
          rows(V.p, `vec:${q.id}:`),
        ),
      );
    return b;
  };
  return section(
    'cont',
    T('contS'),
    L.items.length ? L.items.map((q, i) => card(q, i, L.items, null)) : h('p.hint', null, T('empty')),
    btn(
      'plus',
      T('addIt'),
      (e, b) => {
        const g = picked && findItem(L.items, picked),
          at = g?.it || L.items;
        menu(b, addMenu(L, at));
      },
      { text: T('addIt'), size: 15 },
    ),
  );
}
export const fresh = (items) => {
  let n = 0;
  const u = () =>
    Date.now().toString(36).slice(-4) + (n++).toString(36) + Math.floor(Math.random() * 46656).toString(36);
  eachItem(items, (q) => {
    q.id = u();
    for (const k in q.p) if (q.p[k].k) for (const x of q.p[k].k) x.id = u();
  });
};
export function toContents(L) {
  asTree(L, newItem);
  picked = null;
  commit();
}

/* ---------- gradient editor ---------- */
export function gradBox(get, set) {
  let at = 0;
  const bar = h('div.gbar'),
    row = h('div.pf'),
    box = h('div.gbox', { title: T('addStop') }, bar, row),
    sorted = (v) => [...v].sort((a, b) => a[0] - b[0]),
    sample = (v, x) => {
      const s = sorted(v);
      if (x <= s[0][0]) return s[0].slice(1);
      for (let i = 1; i < s.length; i++)
        if (x <= s[i][0]) {
          const u = (x - s[i - 1][0]) / Math.max(s[i][0] - s[i - 1][0], 1e-6);
          return s[i].slice(1).map((q, k) => s[i - 1][k + 1] + (q - s[i - 1][k + 1]) * u);
        }
      return s[s.length - 1].slice(1);
    };
  const col = colour({
    get: () => (get()[at] || get()[0]).slice(1),
    set: (c, e) => {
      const v = copy(get());
      v[at] = [v[at][0], ...c];
      set(v, e);
      box.show();
    },
    alpha: 1,
    pick: pickColour,
    label: T('fillCol'),
  });
  row.append(col);
  box.show = () => {
    const v = get();
    at = clamp(at, 0, v.length - 1);
    bar.style.setProperty(
      '--g',
      `linear-gradient(90deg,${sorted(v)
        .map((s) => `${css(s.slice(1))} ${(s[0] * 100).toFixed(1)}%`)
        .join(',')})`,
    );
    bar.replaceChildren(
      ...v.map((s, i) =>
        h('button.gs' + (i === at ? '.on' : ''), {
          type: 'button',
          style: { left: s[0] * 100 + '%', '--c': css(s.slice(1)) },
          'aria-label': `${Math.round(s[0] * 100)}%`,
          'data-i': String(i),
        }),
      ),
    );
    col.show();
  };
  bar.addEventListener('pointerdown', (e) => {
    const r = bar.getBoundingClientRect(),
      X = (ev) => clamp((ev.clientX - r.left) / r.width),
      v = copy(get()),
      hitS = e.target.closest?.('.gs');
    if (hitS) at = +hitS.dataset.i;
    else {
      const x = X(e);
      v.push([x, ...sample(v, x)]);
      at = v.length - 1;
      set(v, false);
    }
    box.show();
    try {
      bar.setPointerCapture(e.pointerId);
    } catch {
      /* gone */
    }
    const mv = (ev) => {
        const w = copy(get());
        w[at][0] = Math.round(X(ev) * 1000) / 1000;
        set(w, false);
        box.show();
      },
      up = () => {
        bar.removeEventListener('pointermove', mv);
        set(sortKeep(copy(get())), true);
        box.show();
      };
    bar.addEventListener('pointermove', mv);
    bar.addEventListener('pointerup', up, { once: true });
  });
  const sortKeep = (v) => {
    const me = v[at];
    v.sort((a, b) => a[0] - b[0]);
    at = v.indexOf(me);
    return v;
  };
  bar.addEventListener('dblclick', (e) => {
    const q = e.target.closest?.('.gs'),
      v = copy(get());
    if (!q || v.length < 3) return;
    v.splice(+q.dataset.i, 1);
    at = 0;
    set(v, true);
    box.show();
  });
  box.show();
  return box;
}
