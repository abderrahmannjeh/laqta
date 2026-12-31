// The timeline: layers, property rows, keyframes, the ruler and the value graph.
import {
  VEC,
  S,
  bus,
  comp,
  layer,
  selLayers,
  showName,
  hasAudio,
  visual,
  placed,
  groups,
  eachProp,
  find,
  raw,
  ev,
  commit,
  revert,
  selKeys,
  settleKeys,
  toggleKey,
  toggleAnim,
  setVal,
  getVal,
  near,
  easeKeys,
  dropKey,
  removeLayers,
  dupLayers,
  splitLayer,
  setParent,
  isChild,
  precompose,
  srcDur,
  asset,
  TR,
  LABELS,
  typeName,
  newKey,
  addLayer,
  layerIndex,
} from './model.js';
import { h, clamp, snapT, timecode, parseTime, uid, copy, lerp, EASES, $, $$ } from './util.js';
import { btn, icon, menu, num, slider, press, tok, toast, dialog, choice } from './widgets.js';
import { player, seek, range, restartAudio } from './play.js';
import { selectLayer, view } from './viewer.js';
import { media } from './media.js';
import { FX } from './effects.js';
import { keyAssist } from './assist.js';
import { T, tr, words } from './text.js';

words({
  addLayer: 'Add layer',
  split: 'Split at playhead',
  dup: 'Duplicate',
  del: 'Delete',
  pre: 'Pre-compose',
  graph: 'Graph editor',
  snap: 'Snapping',
  autoEase: 'Ease new keyframes automatically',
  zoomT: 'Timeline zoom',
  show: 'Show or hide',
  solo: 'Solo',
  lock: 'Lock',
  d3: '3D layer',
  mblur: 'Motion blur',
  fxon: 'Effects on',
  muteA: 'Mute',
  rename: 'Rename',
  label: 'Layer colour',
  showAnim: 'Animated properties (U)',
  showTr: 'Transform properties',
  parent: 'Parent',
  none: 'None',
  easing: 'Easing',
  addKey: 'Add keyframe here',
  rmAnim: 'Remove animation',
  easeL: 'Linear',
  easeE: 'Easy ease (F9)',
  easeI: 'Ease in',
  easeO: 'Ease out',
  easeS: 'Strong',
  easeN: 'Snappy',
  easeB: 'Overshoot',
  easeA: 'Anticipate',
  easeH: 'Hold',
  smoothPath: 'Curved path',
  linePath: 'Straight path',
  copyK: 'Copy keyframes',
  revK: 'Reverse keyframes',
  waIn: 'Work area start (B)',
  waOut: 'Work area end (N)',
  waClear: 'Work area = whole scene',
  addMark: 'Add marker (M)',
  rmMark: 'Delete marker',
  fitT: 'Fit duration',
  emptyTL: 'Empty scene: add text, a shape, or import a file',
  graphHint: 'Select an animated property to see its curve',
  toStart: 'Move in point here ( [ )',
  trimIn: 'Trim before playhead',
  trimOut: 'Trim after playhead',
});
const EASE_LIST = [
  ['linear', 'easeL'],
  ['ease', 'easeE'],
  ['easeIn', 'easeI'],
  ['easeOut', 'easeO'],
  ['strong', 'easeS'],
  ['snap', 'easeN'],
  ['back', 'easeB'],
  ['antic', 'easeA'],
  ['hold', 'easeH'],
];
let root,
  scr,
  inn,
  top,
  rul,
  rows,
  ph,
  gcv,
  wa,
  tcode,
  pps = 100,
  HW = 320,
  busy = false,
  minP = 10,
  acts,
  zs,
  crumbs;
let EDGE = 46; // free space after the end of the scene
// HW is where time zero sits: the header column plus an 8 px inset, so a keyframe at zero is fully visible.
export const compact = () => matchMedia('(max-width: 999px)').matches;
const X = (t) => t * pps,
  Tm = (x) => x / pps;

export function mountTimeline(el, ui) {
  root = el;
  acts = ui;
  wa = h('div.wa', null, h('i.l'), h('i.r'));
  rul = h('canvas.rul');
  rows = h('div.rows', { role: 'list' });
  ph = h('div.ph', { 'aria-hidden': 'true' });
  gcv = h('canvas.graph', { hidden: true });
  tcode = h('input.tcode', { type: 'text', dir: 'ltr', inputmode: 'numeric', 'aria-label': 'timecode', id: 'tcode' });
  tcode.addEventListener('focus', () => tcode.select());
  tcode.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') tcode.blur();
  });
  tcode.addEventListener('change', () => {
    const t = parseTime(tcode.value, comp().fps);
    if (t !== null) seek(t);
    time();
  });
  top = h('div.ttop', null, h('div.th.corner', null, tcode), h('div.trk', null, rul, wa));
  inn = h('div.tin', null, top, rows, ph);
  scr = h('div.tscr', { dir: 'ltr', tabindex: '-1' }, inn);
  crumbs = h('div.crumbs');
  zs = slider({
    get: () => (Math.log(pps / minP) / Math.log(900 / minP)) * 100,
    set: (v) => zoomTo(minP * (900 / minP) ** (v / 100)),
    min: 0,
    max: 100,
    step: 0.5,
    label: T('zoomT'),
  });
  zs.id = 'tzoom';
  const g = btn(
      'graph',
      T('graph'),
      () => {
        S.graph = !S.graph;
        press(g, S.graph);
        rebuild();
      },
      { on: S.graph, id: 'b-graph' },
    ),
    sn = btn(
      'magnet',
      T('snap'),
      () => {
        S.snap = !S.snap;
        press(sn, S.snap);
      },
      { on: S.snap },
    ),
    ea = btn(
      'ease',
      T('autoEase'),
      () => {
        S.autoEase = !S.autoEase;
        press(ea, S.autoEase);
      },
      { on: S.autoEase },
    );
  root.append(
    h(
      'div.tbar',
      null,
      btn('plus', T('addLayer'), (e, b) => menu(b, ui.addMenu()), { text: T('addLayer'), cls: 'lead', id: 'b-add' }),
      crumbs,
      h('div.grow'),
      h(
        'div.tg-acts',
        null,
        btn('split', T('split'), split),
        btn('copy', T('dup'), dup),
        btn('comp', T('pre'), pre),
        btn('trash', T('del'), del),
      ),
      h('div.sepv'),
      ea,
      sn,
      g,
      h('div.zoom', null, zs, btn('fit', T('fitT'), fitTime)),
    ),
    scr,
    gcv,
  );
  scr.addEventListener('scroll', () => {
    ruler();
    if (S.graph) graph();
  });
  new ResizeObserver(() => {
    const sm = scr.clientWidth < 700;
    EDGE = sm ? 14 : 46;
    HW = sm ? Math.max(118, Math.min(150, scr.clientWidth * 0.36)) : 330;
    root.style.setProperty('--hw', HW + 'px');
    HW += 8;
    limits();
    ruler();
    time();
    if (S.graph) graph();
  }).observe(scr);
  for (const k of ['change', 'project', 'select', 'select2', 'keys', 'open'])
    bus.on(k, () => {
      if (!busy) rebuild();
    });
  bus.on('time', time);
  bus.on('edit', () => {
    values();
    if (S.graph) graph();
  });
  bus.on('theme', () => {
    ruler();
    rebuild();
  });
  bus.on('ram', ruler);
  bus.on('project', () => requestAnimationFrame(fitTime));
  ruled();
  rowed();
  graphed();
  scr.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault();
        const r = scr.getBoundingClientRect();
        zoomTo(pps * Math.exp(-e.deltaY * 0.004), e.clientX - r.left);
      }
    },
    { passive: false },
  );
  pinch();
}
function limits() {
  const C = S.P && comp();
  if (!C) return;
  minP = Math.max(0.2, ((scr.clientWidth - HW - EDGE) / C.dur) * 0.92);
  if (pps < minP) pps = minP;
  root.style.setProperty('--pps', pps);
  inn.style.width = HW + X(C.dur) + EDGE + 'px';
}
export function fitTime() {
  limits();
  zoomTo(minP);
}
function zoomTo(v, x = HW + (scr.clientWidth - HW) / 2) {
  const t = Tm(scr.scrollLeft + x - HW);
  pps = clamp(v, minP, 900);
  root.style.setProperty('--pps', pps);
  inn.style.width = HW + X(comp().dur) + EDGE + 'px';
  scr.scrollLeft = X(t) - x + HW;
  zs?.show();
  ruler();
  time();
  waves();
  if (S.graph) graph();
}
function pinch() {
  let st = null;
  scr.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 2) {
        st = null;
        return;
      }
      e.preventDefault();
      const [a, b] = e.touches,
        d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        m = (a.clientX + b.clientX) / 2 - scr.getBoundingClientRect().left;
      if (!st) st = { d, p: pps };
      else zoomTo((st.p * d) / st.d, m);
    },
    { passive: false },
  );
}

/* ---------- actions shared with menus and shortcuts ---------- */
export const split = () => {
    const ls = selLayers().filter((l) => !l.lock);
    let n = 0;
    for (const l of ls) if (splitLayer(l, S.time)) n++;
    if (n) commit();
  },
  dup = () => {
    if (S.keys.size && S.graph) return;
    if (S.sel.length) {
      dupLayers([...S.sel]);
      commit();
    }
  };
export const pre = () => {
  const L = precompose('Comp' + ' ' + (Object.keys(S.P.comps).length + 1));
  if (L) commit();
};
export function del() {
  if (S.keys.size) {
    for (const { P, k } of selKeys()) dropKey(P, k);
    S.keys.clear();
  } else if (S.sel.length) removeLayers([...S.sel]);
  else return;
  commit();
}
export function trimTo(edge) {
  const t = S.time,
    C = comp();
  for (const l of selLayers()) {
    if (l.lock) continue;
    if (edge === 'in' && t < l.op) l.ip = lim(l, t, 'in', C);
    else if (edge === 'out') {
      const o = t + 1 / C.fps;
      if (o > l.ip) l.op = lim(l, o, 'out', C);
    } else if (edge === 'start') shift(l, t - l.ip);
    else if (edge === 'end') shift(l, t + 1 / C.fps - l.op);
  }
  commit();
}
const shift = (l, d) => {
  l.st += d;
  l.ip += d;
  l.op += d;
};
/* Footage cannot be stretched past its own length by dragging an edge. */
function lim(l, t, e, C) {
  if ((l.type === 'video' || l.type === 'audio' || l.type === 'comp') && !l.remap) {
    const D = srcDur(l) / ((l.speed ?? 100) / 100);
    if (e === 'in') t = Math.max(t, l.st);
    else t = Math.min(t, l.st + D);
  }
  return e === 'in' ? Math.min(t, l.op - 1 / C.fps) : Math.max(t, l.ip + 1 / C.fps);
}
export function nudgeKeys(n) {
  const C = comp(),
    a = selKeys();
  if (!a.length) return false;
  for (const { k } of a) k.t += n / C.fps;
  settleKeys(a, C.fps);
  commit();
  return true;
}
export function jumpKey(dir) {
  const ts = new Set(),
    C = comp();
  for (const l of S.sel.length ? selLayers() : C.layers) {
    ts.add(l.ip);
    ts.add(l.op);
    eachProp(l, (P) => P.k?.forEach((k) => ts.add(k.t + l.st)));
  }
  for (const m of C.markers) ts.add(m.t);
  const a = [...ts].map((t) => snapT(t, C.fps)).sort((p, q) => p - q),
    t = dir > 0 ? a.find((x) => x > S.time + 1e-4) : a.reverse().find((x) => x < S.time - 1e-4);
  if (t !== undefined) seek(t);
}
export function reveal(keys) {
  for (const l of selLayers()) {
    const cur = S.open;
    const m = JSON.stringify(keys);
    cur.get(l.id) === m ? cur.delete(l.id) : cur.set(l.id, m);
  }
  bus.emit('open');
}
export function smoothPath(on) {
  const seen = new Set();
  for (const { P, d } of selKeys())
    if (d.spatial && !seen.has(P)) {
      seen.add(P);
      P.k.forEach((k, i) => {
        if (!on) {
          delete k.to;
          delete k.ti;
          return;
        }
        if (!S.keys.has(k.id)) return;
        const a = P.k[i - 1]?.v || k.v,
          b = P.k[i + 1]?.v || k.v,
          v = a.map((x, j) => (b[j] - x) / 6);
        k.to = v;
        k.ti = v.map((x) => -x);
      });
    }
  commit();
}
export function copyKeys() {
  const a = selKeys();
  if (!a.length) return false;
  const t0 = Math.min(...a.map((q) => q.k.t + q.L.st));
  S.clip = { keys: a.map((q) => ({ path: q.path, L: q.L.id, k: { ...copy(q.k), t: q.k.t + q.L.st - t0 } })) };
  return true;
}
export function pasteKeys() {
  if (!S.clip?.keys) return false;
  const C = comp(),
    from = new Set(S.clip.keys.map((q) => q.L)),
    to = from.size > 1 ? null : selLayers();
  S.keys.clear();
  for (const q of S.clip.keys)
    for (const l of to?.length ? to : [layer(q.L, C)]) {
      if (!l) continue;
      let r = find(l, q.path);
      if (!r && q.path.includes(':')) {
        const s = q.path.split(':'),
          src = layer(q.L, C),
          f = src && s[0] === 'fx' && src.fx.find((f) => f.id === s[1]),
          g = f && l.fx.find((x) => x.type === f.type);
        if (g) r = find(l, `fx:${g.id}:${s[2]}`);
      }
      if (!r) continue;
      const k = { ...copy(q.k), id: uid(), t: snapT(S.time + q.k.t, C.fps) - l.st };
      r.p.k = (r.p.k || []).filter((x) => Math.abs(x.t - k.t) > 0.4 / C.fps);
      r.p.k.push(k);
      r.p.k.sort((a, b) => a.t - b.t);
      S.keys.add(k.id);
    }
  commit();
  return true;
}
function reverseKeys() {
  const by = new Map();
  for (const q of selKeys()) (by.get(q.P) || by.set(q.P, []).get(q.P)).push(q.k);
  for (const [P, ks] of by) {
    if (ks.length < 2) continue;
    const a = ks[0].t,
      b = ks[ks.length - 1].t;
    ks.forEach((k) => {
      k.t = a + b - k.t;
      const o = k.o;
      k.o = [1 - k.i[0], 1 - k.i[1]];
      k.i = [1 - o[0], 1 - o[1]];
      const t = k.to;
      k.to = k.ti;
      k.ti = t;
      if (!k.to) delete k.to;
      if (!k.ti) delete k.ti;
    });
    P.k.sort((x, y) => x.t - y.t);
  }
  commit();
}
export const easeMenu = () => EASE_LIST.map(([k, l]) => ({ l: T(l), i: 'ease', el: easeRow(k, T(l)) }));
function easeRow(k, l) {
  const c0 = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  c0.setAttribute('viewBox', '-2 -7 24 34');
  c0.setAttribute('class', 'es');
  const e = EASES[k],
    p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute(
    'd',
    k === 'hold'
      ? 'M0 20H20V0'
      : `M0 20C${e[0][0] * 20} ${20 - e[0][1] * 20} ${e[1][0] * 20} ${20 - e[1][1] * 20} 20 0`,
  );
  c0.append(p);
  return h(
    'button',
    {
      type: 'button',
      role: 'menuitem',
      onclick: () => {
        easeKeys(k);
        commit();
        document.querySelector('.menu')?.remove();
      },
    },
    c0,
    h('span', null, l),
  );
}

/* ---------- ruler, work area, markers ---------- */
function ruler() {
  if (!S.P) return;
  const C = comp(),
    w = Math.max(1, scr.clientWidth - HW),
    hh = 30,
    d = Math.min(devicePixelRatio || 1, 2);
  if (rul.width !== Math.round(w * d)) {
    rul.width = Math.round(w * d);
    rul.height = hh * d;
    rul.style.width = w + 'px';
  }
  const c = rul.getContext('2d');
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, w, hh);
  const x0 = scr.scrollLeft,
    F = Math.round(C.fps),
    steps = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30]
      .filter((f) => f < F && F % f === 0)
      .map((f) => f / C.fps)
      .concat([1, 2, 5, 10, 15, 30, 60, 120, 300, 600]),
    big = steps.find((s) => X(s) > 74) || 600,
    idx = steps.indexOf(big),
    small = steps.slice(0, idx).find((s) => X(s) >= 6 && Math.abs(big / s - Math.round(big / s)) < 1e-6) || big;
  c.fillStyle = tok('t2');
  c.strokeStyle = tok('t3');
  c.font = '11px Barlow, sans-serif';
  c.textBaseline = 'top';
  c.lineWidth = 1;
  for (let i = Math.floor(Tm(x0) / small); i * small <= C.dur + 1e-6; i++) {
    const t = i * small,
      x = Math.round(X(t) - x0) + 0.5;
    if (x > w + 60) break;
    const m = Math.abs(t / big - Math.round(t / big)) < 1e-4;
    c.globalAlpha = m ? 0.9 : 0.4;
    c.beginPath();
    c.moveTo(x, m ? 16 : 23);
    c.lineTo(x, hh);
    c.stroke();
    if (m) {
      c.globalAlpha = 1;
      const f = Math.round(t * C.fps) % Math.round(C.fps),
        s = Math.floor(t + 1e-4);
      c.fillText(
        f ? `${f}f` : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`,
        x + 3,
        7,
      );
    }
  }
  c.globalAlpha = 1;
  for (const m of C.markers) {
    const x = X(m.t) - x0;
    if (x < -8 || x > w + 8) continue;
    c.fillStyle = tok('mark');
    c.beginPath();
    c.moveTo(x - 5, 0);
    c.lineTo(x + 5, 0);
    c.lineTo(x + 5, 6);
    c.lineTo(x, 12);
    c.lineTo(x - 5, 6);
    c.fill();
    if (m.l) {
      c.font = '10px Barlow, sans-serif';
      c.fillText(m.l, x + 7, 0);
      c.font = '11px Barlow, sans-serif';
    }
  }
  if (S.kept?.id === C.id) {
    c.fillStyle = tok('mark');
    for (const [p, q] of S.kept.runs) c.fillRect(X(p) - x0, hh - 3, X(q - p), 3);
  }
  const [a, b] = range(C);
  wa.style.left = X(a) + 'px';
  wa.style.width = X(b - a) + 'px';
  wa.classList.toggle('all', !C.wa);
}
const evT = (e) => {
  const r = scr.getBoundingClientRect();
  return Tm(e.clientX - r.left + scr.scrollLeft - HW);
};
function track(el, e, mv, up) {
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    /* gone */
  }
  const x0 = e.clientX,
    y0 = e.clientY;
  let on = false;
  const m = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!on && Math.hypot(ev.clientX - x0, ev.clientY - y0) < (e.pointerType === 'mouse' ? 3 : 7)) return;
      on = true;
      mv(ev, ev.clientX - x0, ev.clientY - y0);
    },
    u = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      el.removeEventListener('pointermove', m);
      el.removeEventListener('pointerup', u);
      el.removeEventListener('pointercancel', u);
      up?.(on, ev);
    };
  el.addEventListener('pointermove', m);
  el.addEventListener('pointerup', u);
  el.addEventListener('pointercancel', u);
}
function ruled() {
  const go = (e) => {
    let t = clamp(evT(e), 0, comp().dur);
    if (e.shiftKey) t = snapTo(t, []);
    seek(t);
  };
  top.querySelector('.trk').addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const C = comp(),
      g = e.target;
    if (g.parentElement === wa) {
      const side = g.className === 'l' ? 0 : 1,
        w0 = [...range(C)];
      e.stopPropagation();
      return track(
        g,
        e,
        (ev) => {
          const t = snapT(clamp(evT(ev), 0, C.dur), C.fps);
          w0[side] = side ? Math.max(t, w0[0] + 1 / C.fps) : Math.min(t, w0[1] - 1 / C.fps);
          C.wa = w0[0] < 1e-6 && w0[1] > C.dur - 1e-6 ? null : [...w0];
          ruler();
        },
        () => {
          commit();
          restartAudio();
        },
      );
    }
    const mk = C.markers.find(
      (m) => Math.abs(X(m.t) - X(evT(e))) < 8 && e.clientY - top.getBoundingClientRect().top < 14,
    );
    if (mk)
      return track(
        rul,
        e,
        (ev) => {
          mk.t = snapT(clamp(evT(ev), 0, C.dur), C.fps);
          ruler();
        },
        (on) => {
          if (on) commit();
          else
            menu({ x: e.clientX, y: e.clientY }, [
              { el: labelField(mk) },
              {
                l: T('rmMark'),
                i: 'trash',
                f: () => {
                  C.markers = C.markers.filter((m) => m !== mk);
                  commit();
                },
              },
            ]);
        },
      );
    go(e);
    track(rul, e, go);
  });
  top.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const C = comp();
    menu({ x: e.clientX, y: e.clientY }, [
      { l: T('addMark'), i: 'marker', f: mark },
      { sep: 1 },
      { l: T('waIn'), f: () => work(0) },
      { l: T('waOut'), f: () => work(1) },
      {
        l: T('waClear'),
        dis: !C.wa,
        f: () => {
          C.wa = null;
          commit();
        },
      },
    ]);
  });
}
function labelField(m) {
  const i = h('input.q', { type: 'text', value: m.l || '', placeholder: T('rename') });
  i.addEventListener('change', () => {
    m.l = i.value.slice(0, 40);
    commit();
  });
  return i;
}
export function mark() {
  const C = comp(),
    t = snapT(S.time, C.fps),
    i = C.markers.findIndex((m) => Math.abs(m.t - t) < 0.5 / C.fps);
  i >= 0 ? C.markers.splice(i, 1) : C.markers.push({ t, l: '' });
  commit();
}
export function work(side) {
  const C = comp(),
    r = [...range(C)];
  r[side] = side ? Math.min(C.dur, S.time + 1 / C.fps) : S.time;
  if (r[0] < r[1]) {
    C.wa = r[0] < 1e-6 && r[1] > C.dur - 1e-6 ? null : r;
    commit();
    restartAudio();
  }
}

/* ---------- rows ---------- */
let refresh = [];
function shown(L) {
  const m = S.open.get(L.id);
  if (!m) return [];
  const out = [];
  let keys = null;
  try {
    keys = m === 'tr' || m === 'u' ? null : JSON.parse(m);
  } catch {
    /* fall through */
  }
  eachProp(L, (P, path, d, g) => {
    if (d.if && !d.if(L)) return;
    if (
      keys
        ? keys.includes(path)
        : P.k || P.x || (m === 'tr' && (g.id === 'tr' || g.id === 'cam')) || (m === 'tr' && L.type === 'audio')
    )
      out.push({ P, path, d, g });
  });
  return out;
}
const labelOf = (d, g) =>
  (g.id === 'fx'
    ? tr(g.ref.name || FX[g.ref.type].n) + ' · '
    : g.id === 'vec'
      ? tr(g.ref.name || VEC[g.ref.t].n) + ' · '
      : g.id === 'pin'
        ? tr(g.ref.name || 'Pin') + ' · '
        : g.id === 'mask'
          ? T('mask') + ' · '
          : g.id === 'anim'
            ? T('animr') + ' · '
            : '') + tr(d.l);
words({ mask: 'Mask', animr: 'Animator' });
function rebuild() {
  if (!S.P) return;
  limits();
  const C = comp(),
    small = scr.clientWidth < 700,
    st0 = scr.scrollTop;
  refresh = [];
  crumbs.replaceChildren(
    ...Object.values(S.P.comps)
      .filter((k) => k.id === S.P.cur || k.id === S.P.main || Object.keys(S.P.comps).length < 7)
      .map((k) =>
        h(
          'button.crumb',
          {
            type: 'button',
            'aria-pressed': String(k.id === S.P.cur),
            onclick: () => bus.emit('opencomp', k.id),
            ondblclick: () => acts.compSettings(),
            dir: 'auto',
          },
          k.name,
        ),
      ),
  );
  const fr = document.createDocumentFragment();
  if (!C.layers.length) fr.append(h('div.empty', { dir: 'auto' }, T('emptyTL')));
  C.layers.forEach((L, i) => {
    fr.append(layerRow(C, L, i, small));
    for (const q of shown(L)) fr.append(propRow(C, L, q, small));
  });
  rows.replaceChildren(fr);
  scr.scrollTop = st0;
  ruler();
  time();
  waves();
  gcv.hidden = !S.graph;
  root.classList.toggle('gr', S.graph);
  if (S.graph) graph();
}
function layerRow(C, L, i, small) {
  const on = S.sel.includes(L.id),
    op = S.open.has(L.id),
    sw = (ic, off, k, t, cls) => {
      const b = btn(
        L[k] ? ic : off || ic,
        t,
        (e) => {
          e.stopPropagation();
          const v = !L[k],
            ids = on ? S.sel : [L.id];
          for (const l of C.layers) if (ids.includes(l.id)) l[k] = v;
          commit();
        },
        { on: L[k], size: 16, cls },
      );
      return b;
    };
  const nm = h('span.nm', { dir: 'auto' }, showName(L)),
    bar = h(
      'div.bar',
      { style: { '--a': L.ip, '--d': L.op - L.ip, '--c': LABELS[L.label] }, 'data-t': L.type },
      h('i.hl'),
      h('span', { dir: 'auto' }, showName(L)),
      h('i.hr'),
    );
  if (L.type === 'audio' || (L.type === 'video' && asset(L.src)?.audio)) bar.append(h('canvas.wv'));
  const r = h(
    'div.row.ly' + (on ? '.on' : '') + (L.on ? '' : '.off') + (L.lock ? '.lk' : ''),
    { 'data-id': L.id, role: 'listitem' },
    h(
      'div.th',
      null,
      btn(
        op ? 'down' : 'right',
        T('showTr'),
        (e) => {
          e.stopPropagation();
          op ? S.open.delete(L.id) : S.open.set(L.id, 'tr');
          bus.emit('open');
        },
        { size: 14, cls: 'tw' },
      ),
      L.type === 'audio'
        ? btn(
            L.mute ? 'mute' : 'vol',
            T('muteA'),
            (e) => {
              e.stopPropagation();
              L.mute = !L.mute;
              commit();
              restartAudio();
            },
            { on: !L.mute, size: 16 },
          )
        : sw('eye', 'eyeoff', 'on', T('show')),
      small ? '' : sw('solo', '', 'solo', T('solo'), 'so'),
      small ? '' : sw('lock', 'unlock', 'lock', T('lock'), 'lo'),
      h('i.lab', { style: { background: LABELS[L.label] } }),
      icon(L.type === 'adjust' ? 'adjust' : L.type, 15),
      nm,
      small
        ? ''
        : h(
            'span.sws',
            null,
            L.fx.length ? h('span.fxn', { title: L.fx.map((f) => tr(FX[f.type]?.n)).join(', ') }, icon('fx', 15)) : '',
            visual(L) ? sw('mb', '', 'mb', T('mblur')) : '',
            placed(L) && L.type !== 'model' ? sw('cube', '', 'd3', T('d3')) : '',
            L.parent
              ? h('span.fxn', { title: T('parent') + ': ' + showName(layer(L.parent) || {}) }, icon('link', 15))
              : '',
          ),
    ),
    h('div.trk', null, bar),
  );
  return r;
}
function propRow(C, L, { P, path, d, g }, small) {
  const at = () => near(P, S.time - L.st, C.fps),
    k = btn(
      'kf',
      T('addKey'),
      (e) => {
        e.stopPropagation();
        toggleKey(L, path);
        commit();
      },
      { size: 14, cls: 'kb' },
    ),
    val = h('span.pv');
  const cur = S.prop && S.prop.id === L.id && S.prop.path === path,
    set = (f) => (v, end) => {
      const x = getVal(L, path);
      setVal(L, path, f(x, v));
      end ? commit() : bus.emit('edit');
    };
  if (!small) {
    if (d.t === 'n')
      val.append(
        num({
          get: () => getVal(L, path),
          set: set((x, v) => v),
          min: d.min,
          max: d.max,
          step: d.step,
          unit: d.unit,
          bare: 1,
          label: d.l,
        }),
      );
    else if (d.t === 'v' || d.t === 's' || d.t === 'v2' || d.t === 'pt')
      for (let i = 0; i < ((d.t === 'v' || d.t === 's') && (L.d3 || d.z) ? 3 : 2); i++)
        val.append(
          num({
            get: () => getVal(L, path)[i] ?? 0,
            set: set((x, v) => {
              const y = [...x];
              y[i] = v;
              return y;
            }),
            step: d.t === 's' ? 0.5 : 1,
            bare: 1,
            label: d.l,
          }),
        );
    else if (d.t === 'c') val.append(h('i.cd'));
  }
  const r = h(
    'div.row.pr' + (cur ? '.on' : ''),
    { 'data-id': L.id, 'data-p': path },
    h(
      'div.th',
      null,
      small ? '' : btn('left', '', () => jumpP(P, L, -1), { size: 12, cls: 'mini' }),
      k,
      small ? '' : btn('right', '', () => jumpP(P, L, 1), { size: 12, cls: 'mini' }),
      h('span.nm', { dir: 'auto' }, labelOf(d, g)),
      P.x ? h('span.fxn', { title: P.x }, icon('expr', 14)) : '',
      val,
    ),
    h(
      'div.trk',
      null,
      P.k?.length > 1
        ? h('i.span', { style: { '--a': P.k[0].t + L.st, '--d': P.k[P.k.length - 1].t - P.k[0].t } })
        : '',
      (P.k || []).map((q) =>
        h(
          'button.k' + (q.h ? '.h' : isLin(q) ? '' : '.e') + (S.keys.has(q.id) ? '.on' : ''),
          { type: 'button', 'data-k': q.id, style: { '--t': q.t + L.st }, 'aria-label': timecode(q.t + L.st, C.fps) },
          d.t === 'e'
            ? h('span.kl', null, d.o[q.v])
            : d.t === 'str'
              ? h('span.kl', { dir: 'auto' }, String(q.v).replace(/\s+/g, ' ').slice(0, 22))
              : '',
        ),
      ),
    ),
  );
  refresh.push(() => {
    k.classList.toggle('at', !!at());
    k.classList.toggle('an', !!P.k);
    val.querySelectorAll('input').forEach((i) => i.show?.());
    const cd = val.querySelector('.cd');
    if (cd) {
      const c = getVal(L, path);
      cd.style.background = `rgb(${c.slice(0, 3).map((x) => Math.round(x * 255))})`;
    }
  });
  return r;
}
const isLin = (k) => Math.abs(k.o[0] - k.o[1]) < 0.01 && Math.abs(k.i[0] - k.i[1]) < 0.01;
const jumpP = (P, L, d) => {
  const a = (P.k || []).map((k) => k.t + L.st),
    t = d > 0 ? a.find((x) => x > S.time + 1e-4) : a.reverse().find((x) => x < S.time - 1e-4);
  if (t !== undefined) seek(t);
};
let lastV = 0;
function values() {
  if (player.playing) {
    const n = performance.now();
    if (n - lastV < 120) return;
    lastV = n;
  }
  for (const f of refresh) f();
}
function time() {
  if (!S.P) return;
  const C = comp();
  ph.style.transform = `translateX(${HW + X(S.time)}px)`;
  if (document.activeElement !== tcode) tcode.value = timecode(S.time, C.fps);
  values();
  if (player.playing) {
    const x = X(S.time) - scr.scrollLeft,
      w = scr.clientWidth - HW;
    if (x > w - 30 || x < 0) scr.scrollLeft = X(S.time) - 40;
  }
}
function waves() {
  requestAnimationFrame(() => {
    const C = comp();
    for (const cv of $$('.wv', rows)) {
      const L = layer(cv.closest('.row').dataset.id, C),
        q = L && media.get(L.src);
      if (!q?.peaks) continue;
      const w = Math.min(4000, Math.max(8, Math.round(X(L.op - L.ip)))),
        hh = 24;
      cv.width = w;
      cv.height = hh;
      const c = cv.getContext('2d');
      c.fillStyle = 'rgba(0,0,0,.42)';
      const sp = (L.speed ?? 100) / 100;
      for (let x = 0; x < w; x++) {
        const t = (L.ip - L.st + (x / w) * (L.op - L.ip)) * sp,
          i = Math.floor(t * 200),
          j = Math.max(i + 1, Math.floor((t + ((L.op - L.ip) * sp) / w) * 200));
        let m = 0;
        for (let k = i; k < j; k++) m = Math.max(m, q.peaks[k] || 0);
        const y = Math.max(0.5, m * hh * 0.48);
        c.fillRect(x, hh / 2 - y, 1, y * 2);
      }
    }
  });
}

/* ---------- snapping ---------- */
function snapTo(t, skip) {
  if (!S.snap) return t;
  const C = comp(),
    a = [0, C.dur, S.time, ...range(C), ...C.markers.map((m) => m.t)];
  for (const l of C.layers) if (!skip.includes(l.id)) a.push(l.ip, l.op);
  let b = 8 / pps,
    r = t;
  for (const x of a)
    if (Math.abs(x - t) < b) {
      b = Math.abs(x - t);
      r = x;
    }
  return r;
}

/* ---------- dragging layers, edges and keyframes ---------- */
function rowed() {
  rows.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const row = e.target.closest('.row'),
      C = comp();
    if (!row) {
      if (e.pointerType === 'mouse') {
        selectLayer(null);
        S.keys.clear();
        marquee(e);
      }
      return;
    }
    const L = layer(row.dataset.id, C),
      k = e.target.closest('.k'),
      bar = e.target.closest('.bar'),
      th = e.target.closest('.th');
    if (!L) return;
    if (k) return keyDrag(e, C, L, row.dataset.p, k);
    if (e.target.closest('button, input, select')) return;
    if (row.dataset.p) {
      if (th) {
        S.prop = { id: L.id, path: row.dataset.p };
        if (!S.sel.includes(L.id)) S.sel = [L.id];
        S.keys = new Set((find(L, row.dataset.p).p.k || []).map((q) => q.id));
        bus.emit('select2');
        bus.emit('keys');
      } else if (e.pointerType === 'mouse') marquee(e);
      return;
    }
    if (th) return layerDrag(e, C, L, row);
    if (bar) return barDrag(e, C, L, bar);
    if (e.pointerType === 'mouse') marquee(e);
    else pick(e, L);
  });
  rows.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('.row');
    if (!row) return;
    e.preventDefault();
    const L = layer(row.dataset.id),
      k = e.target.closest('.k');
    if (!L) return;
    if (k && !S.keys.has(k.dataset.k)) {
      S.keys = new Set([k.dataset.k]);
      bus.emit('keys');
    }
    if (row.dataset.p) menu({ x: e.clientX, y: e.clientY }, S.keys.size ? keyMenu() : propMenu(L, row.dataset.p));
    else {
      if (!S.sel.includes(L.id)) selectLayer(L.id);
      menu({ x: e.clientX, y: e.clientY }, acts.layerMenu(L));
    }
  });
  rows.addEventListener('dblclick', (e) => {
    const row = e.target.closest('.ly');
    if (!row) return;
    const L = layer(row.dataset.id);
    if (e.target.closest('.nm')) rename(L, row.querySelector('.th .nm'));
    else if (L.type === 'comp') bus.emit('opencomp', L.src);
    else if (L.type === 'text') bus.emit('edittext', L);
  });
}
export const keyMenu = () => [
  { head: T('easing') },
  ...easeMenu(),
  { sep: 1 },
  ...(selKeys().some((q) => q.d.spatial)
    ? [
        { l: T('smoothPath'), i: 'pen', f: () => smoothPath(true) },
        { l: T('linePath'), i: 'line', f: () => smoothPath(false) },
        { sep: 1 },
      ]
    : []),
  {
    l: T('copyK'),
    i: 'copy',
    k: 'Ctrl C',
    f: () => {
      copyKeys();
    },
  },
  { l: T('revK'), i: 'loop', f: reverseKeys },
  ...keyAssist(),
  { l: T('del'), i: 'trash', k: 'Del', f: del },
];
const propMenu = (L, path) => [
  {
    l: T('addKey'),
    i: 'kf',
    f: () => {
      toggleKey(L, path);
      commit();
    },
  },
  {
    l: T('rmAnim'),
    i: 'x',
    dis: !find(L, path).p.k,
    f: () => {
      toggleAnim(L, path);
      commit();
    },
  },
];
export function rename(L, el) {
  if (!el) return;
  const i = h('input.rn', { type: 'text', dir: 'auto', value: showName(L) });
  el.replaceWith(i);
  i.focus();
  i.select();
  let ok = false;
  const end = (s) => {
    if (ok) return;
    ok = true;
    const v = i.value.trim().slice(0, 80);
    if (s && v && v !== showName(L)) L.name = v;
    commit();
  };
  i.addEventListener('blur', () => end(true));
  i.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') end(true);
    if (e.key === 'Escape') end(false);
  });
}
export const renameSel = () => {
  const L = selLayers()[0];
  if (L) rename(L, $(`.ly[data-id="${L.id}"] .th .nm`, rows));
};
function pick(e, L) {
  if (e.shiftKey) {
    const C = comp(),
      a = C.layers.findIndex((l) => l.id === S.sel[0]),
      b = C.layers.indexOf(L);
    if (a >= 0) {
      S.sel = C.layers.slice(Math.min(a, b), Math.max(a, b) + 1).map((l) => l.id);
      bus.emit('select');
      return;
    }
  }
  selectLayer(L.id, e.ctrlKey || e.metaKey);
  S.keys.clear();
}
function barDrag(e, C, L, bar) {
  const was = S.sel.includes(L.id),
    mouse = e.pointerType === 'mouse',
    edge = e.target.className === 'hl' ? 'in' : e.target.className === 'hr' ? 'out' : null;
  if (!was || e.ctrlKey || e.metaKey || e.shiftKey) {
    pick(e, L);
    if (!mouse && !was) return;
  }
  if (L.lock) return;
  const bars = () => new Map($$('.ly', rows).map((r) => [r.dataset.id, r.querySelector('.bar')])),
    ls = (edge ? [L] : selLayers().filter((l) => !l.lock)).map((l) => ({ l, st: l.st, ip: l.ip, op: l.op })),
    B = bars(),
    cap = B.get(L.id) || bar;
  busy = true;
  track(
    cap,
    e,
    (ev, dx) => {
      let d = Tm(dx);
      const q0 = ls.find((q) => q.l === L);
      if (edge) {
        const t = snapT(snapTo((edge === 'in' ? q0.ip : q0.op) + d, [L.id]), C.fps);
        if (edge === 'in') L.ip = lim(L, Math.max(t, 0), 'in', C);
        else L.op = lim(L, t, 'out', C);
      } else {
        const a = snapTo(q0.ip + d, S.sel),
          b = snapTo(q0.op + d, S.sel);
        d = a !== q0.ip + d ? a - q0.ip : b !== q0.op + d ? b - q0.op : d;
        d = snapT(q0.ip + d, C.fps) - q0.ip;
        for (const q of ls) {
          q.l.st = q.st + d;
          q.l.ip = q.ip + d;
          q.l.op = q.op + d;
        }
      }
      for (const { l } of ls) {
        const b = B.get(l.id);
        if (b) {
          b.style.setProperty('--a', l.ip);
          b.style.setProperty('--d', l.op - l.ip);
        }
      }
      bus.emit('edit');
    },
    (on) => {
      busy = false;
      if (on) {
        commit();
        restartAudio();
      }
    },
  );
}
function layerDrag(e, C, L, row) {
  pick(e, L);
  if (e.pointerType !== 'mouse' && !row.classList.contains('on')) return;
  const ind = h('div.ins');
  let at = -1;
  const cap = $(`.ly[data-id="${L.id}"] .th`, rows) || row;
  busy = true;
  track(
    cap,
    e,
    (ev) => {
      const ly = $$('.ly', rows);
      at = ly.length;
      for (const [i, r] of ly.entries()) {
        const b = r.getBoundingClientRect();
        if (ev.clientY < b.top + b.height / 2) {
          at = i;
          break;
        }
      }
      rows.append(ind);
      const ref = ly[at] || null,
        R = rows.getBoundingClientRect();
      ind.style.top =
        (ref ? ref.getBoundingClientRect().top : ly[ly.length - 1].getBoundingClientRect().bottom) - R.top + 'px';
    },
    (on) => {
      busy = false;
      ind.remove();
      if (!on || at < 0) return;
      const mv = C.layers.filter((l) => S.sel.includes(l.id)),
        before = C.layers.slice(0, at).filter((l) => !S.sel.includes(l.id)).length,
        rest = C.layers.filter((l) => !S.sel.includes(l.id));
      rest.splice(before, 0, ...mv);
      C.layers = rest;
      commit();
    },
  );
}
function keyDrag(e, C, L, path, el) {
  const id = el.dataset.k;
  if (e.shiftKey) S.keys.has(id) ? S.keys.delete(id) : S.keys.add(id);
  else if (!S.keys.has(id)) S.keys = new Set([id]);
  S.prop = { id: L.id, path };
  if (!S.sel.includes(L.id)) S.sel = [L.id];
  const ks = selKeys().map((q) => ({ ...q, t0: q.k.t })),
    me = ks.find((q) => q.k.id === id);
  $$('.k', rows).forEach((x) => x.classList.toggle('on', S.keys.has(x.dataset.k)));
  if (!me) return;
  busy = true;
  const els = new Map($$('.k', rows).map((x) => [x.dataset.k, x]));
  track(
    el,
    e,
    (ev, dx) => {
      const t = me.t0 + L.st + Tm(dx),
        d = snapT(snapTo(t, []), C.fps) - L.st - me.t0;
      for (const q of ks) {
        q.k.t = q.t0 + d;
        els.get(q.k.id)?.style.setProperty('--t', q.k.t + q.L.st);
      }
      for (const P of new Set(ks.map((q) => q.P))) P.k.sort((a, b) => a.t - b.t);
      bus.emit('edit');
    },
    (on) => {
      busy = false;
      if (on) {
        settleKeys(ks, C.fps);
        commit();
      } else {
        if (!e.shiftKey) seek(me.k.t + L.st);
        bus.emit('keys');
        bus.emit('select2');
      }
    },
  );
}
function marquee(e) {
  const R = inn.getBoundingClientRect(),
    x0 = e.clientX - R.left,
    y0 = e.clientY - R.top,
    m = h('div.mq'),
    base = e.shiftKey ? new Set(S.keys) : new Set();
  track(
    rows,
    e,
    (ev) => {
      if (!m.isConnected) inn.append(m);
      const Q = inn.getBoundingClientRect(),
        x = ev.clientX - Q.left,
        y = ev.clientY - Q.top;
      Object.assign(m.style, {
        left: Math.min(x, x0) + 'px',
        top: Math.min(y, y0) + 'px',
        width: Math.abs(x - x0) + 'px',
        height: Math.abs(y - y0) + 'px',
      });
      const b = m.getBoundingClientRect();
      S.keys = new Set(base);
      for (const k of $$('.k', rows)) {
        const r = k.getBoundingClientRect(),
          hit =
            r.left + r.width / 2 > b.left &&
            r.left + r.width / 2 < b.right &&
            r.top + r.height / 2 > b.top &&
            r.top + r.height / 2 < b.bottom;
        if (hit) S.keys.add(k.dataset.k);
        k.classList.toggle('on', S.keys.has(k.dataset.k));
      }
    },
    (on) => {
      m.remove();
      if (!on && !e.shiftKey) S.keys.clear();
      bus.emit('keys');
    },
  );
}

/* ---------- value graph ---------- */
let G = null;
const DIM = ['gx', 'gy', 'gz'];
function graphProps() {
  const r = [],
    add = (L, path) => {
      const q = find(L, path);
      if (
        q?.p.k?.length &&
        typeof (Array.isArray(q.p.k[0].v) ? q.p.k[0].v[0] : q.p.k[0].v) === 'number' &&
        !r.some((x) => x.P === q.p)
      )
        r.push({ L, P: q.p, d: q.d, path });
    };
  const kk = selKeys();
  for (const q of kk) add(q.L, q.path);
  if (!r.length && S.prop) {
    const L = layer(S.prop.id);
    if (L) add(L, S.prop.path);
  }
  if (!r.length)
    for (const L of selLayers())
      eachProp(L, (P, path) => {
        if (!r.length && P.k) add(L, path);
      });
  return r.slice(0, 4);
}
const dims = (q) =>
    Array.isArray(q.P.k[0].v)
      ? q.d.t === 'c'
        ? 3
        : q.L.d3 || q.d.z || (q.d.t !== 'v' && q.d.t !== 's')
          ? q.P.k[0].v.length
          : 2
      : 1,
  val = (v, i) => (Array.isArray(v) ? v[i] : v);
function graph() {
  const C = comp(),
    w = Math.max(1, scr.clientWidth - HW),
    bar = root.querySelector('.tbar').offsetHeight + 30,
    hh = Math.max(1, scr.clientHeight - 30),
    d = Math.min(devicePixelRatio || 1, 2);
  Object.assign(gcv.style, { left: HW + 'px', top: bar + 'px', width: w + 'px', height: hh + 'px' });
  if (gcv.width !== Math.round(w * d) || gcv.height !== Math.round(hh * d)) {
    gcv.width = Math.round(w * d);
    gcv.height = Math.round(hh * d);
  }
  const c = gcv.getContext('2d');
  c.setTransform(d, 0, 0, d, 0, 0);
  c.fillStyle = tok('well');
  c.fillRect(0, 0, w, hh);
  const ps = graphProps(),
    x0 = scr.scrollLeft;
  c.font = '11px Barlow, sans-serif';
  if (!ps.length) {
    G = null;
    c.fillStyle = tok('t2');
    c.textAlign = 'center';
    c.fillText(T('graphHint'), w / 2, hh / 2);
    c.textAlign = 'left';
    return;
  }
  if (!G?.hold) {
    let lo = 1e9,
      hi = -1e9;
    for (const q of ps) {
      const a = q.P.k[0].t,
        b = q.P.k[q.P.k.length - 1].t;
      for (let i = 0; i <= 60; i++) {
        const v = raw(q.P, lerp(a, b, i / 60));
        for (let j = 0; j < dims(q); j++) {
          lo = Math.min(lo, val(v, j));
          hi = Math.max(hi, val(v, j));
        }
      }
    }
    if (hi - lo < 1e-6) {
      lo -= 1;
      hi += 1;
    }
    const m = (hi - lo) * 0.16;
    G = { lo: lo - m, hi: hi + m };
  }
  const Y = (v) => hh - ((v - G.lo) / (G.hi - G.lo)) * hh,
    XX = (t) => X(t) - x0;
  Object.assign(G, { ps, Y, XX, hh, w, iv: (y) => G.lo + ((hh - y) / hh) * (G.hi - G.lo), pts: [] });
  const span = G.hi - G.lo,
    e = 10 ** Math.floor(Math.log10(span / 4)),
    st = [1, 2, 5, 10].map((k) => k * e).find((s) => span / s < 7) || e * 10;
  c.strokeStyle = tok('ln');
  c.lineWidth = 1;
  c.fillStyle = tok('t3');
  for (let v = Math.ceil(G.lo / st) * st; v < G.hi; v += st) {
    const y = Math.round(Y(v)) + 0.5;
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y);
    c.stroke();
    c.fillText(String(+v.toFixed(3)), 4, y - 4);
  }
  for (const q of ps)
    for (let j = 0; j < dims(q); j++) {
      const col = dims(q) === 1 ? tok('blue') : tok(DIM[j]),
        k = q.P.k,
        a = Math.max(0, -XX(k[0].t + q.L.st)),
        n = XX(k[k.length - 1].t + q.L.st);
      c.strokeStyle = col;
      c.lineWidth = 2;
      c.beginPath();
      for (let x = Math.max(0, XX(k[0].t + q.L.st)); x <= Math.min(w, n) + 2; x += 2) {
        const y = Y(val(raw(q.P, Tm(x + x0) - q.L.st), j));
        x === Math.max(0, XX(k[0].t + q.L.st)) ? c.moveTo(x, y) : c.lineTo(x, y);
      }
      c.stroke();
      c.globalAlpha = 0.35;
      c.beginPath();
      c.moveTo(0, Y(val(k[0].v, j)));
      c.lineTo(XX(k[0].t + q.L.st), Y(val(k[0].v, j)));
      c.moveTo(n, Y(val(k[k.length - 1].v, j)));
      c.lineTo(w, Y(val(k[k.length - 1].v, j)));
      c.stroke();
      c.globalAlpha = 1;
      k.forEach((p, i) => {
        const x = XX(p.t + q.L.st),
          y = Y(val(p.v, j)),
          sel = S.keys.has(p.id);
        for (const [w0, o] of [
          ['o', k[i + 1]],
          ['i', k[i - 1]],
        ]) {
          if (!o || (!sel && !(o && S.keys.has(o.id))) || (w0 === 'o' ? p.h : o.h)) continue;
          const A = w0 === 'o' ? p : o,
            B = w0 === 'o' ? o : p,
            H = p[w0],
            hx = XX(lerp(A.t, B.t, H[0]) + q.L.st),
            hy = Y(lerp(val(A.v, j), val(B.v, j), H[1]));
          c.lineWidth = 1;
          c.strokeStyle = tok('t2');
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(hx, hy);
          c.stroke();
          c.beginPath();
          c.arc(hx, hy, 4, 0, 7);
          c.fillStyle = tok('tx');
          c.fill();
          G.pts.push({ x: hx, y: hy, w: w0, k: p, A, B, j, q });
        }
        c.beginPath();
        c.rect(x - 4, y - 4, 8, 8);
        c.fillStyle = sel ? col : tok('well');
        c.fill();
        c.lineWidth = 2;
        c.strokeStyle = col;
        c.stroke();
        G.pts.push({ x, y, k: p, j, q });
      });
    }
  const px = XX(S.time);
  c.strokeStyle = tok('red');
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(px, 0);
  c.lineTo(px, hh);
  c.stroke();
}
function graphed() {
  bus.on('time', () => {
    if (S.graph && !busy) graph();
  });
  gcv.addEventListener('pointerdown', (e) => {
    if (e.button || !G) return;
    const r = gcv.getBoundingClientRect(),
      at = (ev) => [ev.clientX - r.left, ev.clientY - r.top],
      p = at(e),
      C = comp(),
      lim0 = e.pointerType === 'mouse' ? 9 : 22;
    let g = null,
      b = lim0;
    for (const q of G.pts) {
      const d = Math.hypot(q.x - p[0], q.y - p[1]) - (q.w ? 2 : 0);
      if (d < b) {
        b = d;
        g = q;
      }
    }
    if (!g) {
      S.keys.clear();
      bus.emit('keys');
      seek(evT(e));
      return track(gcv, e, (ev) => seek(evT(ev)));
    }
    G.hold = true;
    busy = true;
    if (g.w)
      return track(
        gcv,
        e,
        (ev) => {
          const [x, y] = at(ev),
            a = val(g.A.v, g.j),
            z = val(g.B.v, g.j),
            t = Tm(x + scr.scrollLeft) - g.q.L.st,
            H = g.k[g.w];
          H[0] = clamp((t - g.A.t) / (g.B.t - g.A.t), 0.001, 0.999);
          if (Math.abs(z - a) > 1e-6) H[1] = clamp((G.iv(y) - a) / (z - a), -4, 5);
          if (!ev.altKey) {
            const i = g.q.P.k.indexOf(g.k),
              o = g.w === 'o' ? g.q.P.k[i - 1] : g.q.P.k[i + 1],
              ow = g.w === 'o' ? 'i' : 'o';
            if (o && ev.shiftKey) {
              const dt = g.B.t - g.A.t,
                dv = z - a,
                od = Math.abs(o.t - g.k.t),
                ov = Math.abs(val(o.v, g.j) - val(g.k.v, g.j)),
                sl = g.w === 'o' ? (H[1] * dv) / (H[0] * dt) : ((1 - H[1]) * dv) / ((1 - H[0]) * dt),
                l = g.w === 'o' ? 1 - g.k[ow][0] : g.k[ow][0];
              if (ov > 1e-6) {
                const s0 = g.w === 'o' ? val(g.k.v, g.j) - val(o.v, g.j) : val(o.v, g.j) - val(g.k.v, g.j),
                  dy = (sl * l * od) / s0;
                g.k[ow][1] = g.w === 'o' ? 1 - dy : dy;
              }
            }
          }
          bus.emit('edit');
        },
        (on) => {
          G.hold = false;
          busy = false;
          if (on) commit();
        },
      );
    if (e.shiftKey) S.keys.has(g.k.id) ? S.keys.delete(g.k.id) : S.keys.add(g.k.id);
    else if (!S.keys.has(g.k.id)) S.keys = new Set([g.k.id]);
    const ks = selKeys().map((q) => ({ ...q, t0: q.k.t, v0: copy(q.k.v) }));
    graph();
    track(
      gcv,
      e,
      (ev, dx, dy) => {
        const t = ev.shiftKey && Math.abs(dy) > Math.abs(dx) ? 0 : snapT(Tm(dx), C.fps),
          v = ev.shiftKey && Math.abs(dx) >= Math.abs(dy) ? 0 : (-dy / G.hh) * (G.hi - G.lo);
        for (const q of ks) {
          q.k.t = q.t0 + t;
          if (q.P !== g.q.P) continue;
          q.k.v = Array.isArray(q.v0)
            ? q.v0.map((x, i) => (i === g.j ? x + v : x))
            : clamp(q.v0 + v, q.d.min ?? -1e9, q.d.max ?? 1e9);
        }
        for (const P of new Set(ks.map((q) => q.P))) P.k.sort((a, b) => a.t - b.t);
        bus.emit('edit');
      },
      (on) => {
        G.hold = false;
        busy = false;
        if (on) {
          settleKeys(ks, C.fps);
          commit();
        } else bus.emit('keys');
      },
    );
  });
  gcv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (S.keys.size) menu({ x: e.clientX, y: e.clientY }, keyMenu());
  });
}
