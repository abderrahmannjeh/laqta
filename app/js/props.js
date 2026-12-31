// The properties panel: every setting of the selected layer, or of the scene when nothing is selected.
import {
  S,
  bus,
  comp,
  layer,
  selLayers,
  sel1,
  showName,
  typeName,
  groups,
  find,
  placed,
  canExtrude,
  LIT,
  MAT,
  GEO,
  setVal,
  getVal,
  near,
  commit,
  toggleKey,
  toggleAnim,
  setParent,
  isChild,
  visual,
  hasAudio,
  asset,
  newMask,
  newAnim,
  rawSize,
  isTree,
  separate,
  SEP,
  LABELS,
  TR,
  SHP,
  TXT,
  CAM,
  AUD,
  TIME,
  CUT,
  srcDur,
  layerIndex,
  toComp,
} from './model.js';
import { h, copy, clamp, $, $$, invH, applyH, plane } from './util.js';
import { btn, icon, num, slider, colour, choice, toggle, menu, tok, toast } from './widgets.js';
import { FX, curveLUT } from './effects.js';
import { BLENDS, MATTES, MASKMODES, bounds } from './render.js';
import { media, FONTS, WEIGHTS } from './media.js';
import { pickColour, pickPoint, centreAnchor, redraw } from './viewer.js';
import { arrangeRow } from './arrange.js';
import { bake } from './assist.js';
import { KINDS, EASE } from './trans.js';
import { everyCut, setKind } from './cuts.js';
import { ACT, PARTS } from './actor.js';
import { rectPath, ellPath } from './raster.js';
import { restartAudio, player } from './play.js';
import { toolPanel, fxExtra } from './kit.js';
import { contents, toContents, gradBox } from './contents.js';
import { trackMask } from './track.js';
import { T, words } from './text.js';

words({
  fbL: 'Slow motion',
  fb0: 'Repeat frames',
  fb1: 'Blend frames',
  fb2: 'Smooth (follows the movement)',
  fbH: 'How moments between two frames of the video are made when it is slowed down',
  wigL: 'Wiggle',
  onPath: 'Follow a mask',
  pathR: 'Reversed',
  pathP: 'Upright to the path',
  pathH: 'Draw a mask on this layer with the pen and the text can follow it.',
  maskN: 'Mask',
  lig: 'Light',
  matS: 'Material',
  geoS: 'Depth and surface',
  spot: 'Spot',
  point: 'Point',
  parallel: 'Parallel',
  ambient: 'Ambient',
  fall: 'Falloff',
  smooth: 'Smooth',
  square: 'Inverse square',
  castS: 'Casts shadows',
  clipL: 'Animation',
  solidN: 'Effects and masks do not show on extruded layers.',
  tr: 'Transform',
  txt: 'Text',
  shp: 'Shape',
  cam: 'Camera',
  mixS: 'Blending and links',
  masksS: 'Masks',
  fxS: 'Effects',
  timeS: 'Time and source',
  aud: 'Audio',
  anims: 'Text animation',
  sceneS: 'Scene settings',
  font: 'Font',
  weight: 'Weight',
  italic: 'Italic',
  align: 'Alignment',
  dir: 'Direction',
  auto: 'Auto',
  rtl: 'Right to left',
  ltr: 'Left to right',
  left: 'Left',
  center: 'Centre',
  right: 'Right',
  addFont: 'Add a font file…',
  strokeOver: 'Stroke over fill',
  kind: 'Type',
  kRect: 'Rectangle',
  kEll: 'Ellipse',
  kPoly: 'Polygon',
  kStar: 'Star',
  kPath: 'Free path',
  kLine: 'Line',
  fillK: 'Fill',
  fSolid: 'Solid',
  fLin: 'Linear gradient',
  fRad: 'Radial gradient',
  fNone: 'None',
  strokeK: 'Stroke',
  cap: 'Line cap',
  cRound: 'Round',
  cButt: 'Butt',
  cSquare: 'Square',
  editPath: 'Edit path',
  donePath: 'Done',
  blend: 'Blend mode',
  matte: 'Track matte',
  matteM: 'Matte type',
  orient: 'Orient along path',
  fillCol: 'Colour',
  addMask: 'Add mask',
  mRect: 'Rectangle',
  mEll: 'Ellipse',
  mPen: 'With the pen',
  inv: 'Inverted',
  mode: 'Mode',
  addFx: 'Add effect',
  up: 'Move up',
  down: 'Move down',
  resetFx: 'Reset',
  dupFx: 'Duplicate effect',
  copyFx: 'Copy effect',
  speed: 'Speed',
  rev: 'Reverse',
  remapT: 'Time remapping',
  freeze: 'Freeze this frame',
  source: 'Source',
  tIn: 'In',
  tOut: 'Out',
  addAnim: 'Add animator',
  by: 'Based on',
  byC: 'Letter',
  byW: 'Word',
  byL: 'Line',
  shapeS: 'Shape',
  sSq: 'Square',
  sUp: 'Ramp up',
  sDn: 'Ramp down',
  sTr: 'Triangle',
  sRo: 'Round',
  rand: 'Random order',
  resetTr: 'Reset transform',
  cAnchor: 'Centre anchor',
  toCentre: 'Centre in scene',
  fitC: 'Fill scene',
  fitIn: 'Fit in scene',
  flipH: 'Flip horizontally',
  flipV: 'Flip vertically',
  linkS: 'Link dimensions',
  exprAdd: 'Add expression',
  exprRm: 'Remove expression',
  exprEx: 'Examples',
  resetP: 'Reset value',
  pickColour: 'Pick from the picture',
  pickPt: 'Place in the picture',
  noLayer: 'None',
  importLut: 'Import a .cube…',
  nSel: 'layers selected; changes apply to all',
  sepD: 'Separate dimensions',
  joinD: 'Join dimensions',
  name: 'Name',
  size: 'Size',
  fpsL: 'Frames/s',
  durL: 'Duration',
  bgL: 'Background',
  shutter: 'Shutter angle',
  samples: 'Blur samples',
  deepL: '16-bit colour (finer, slower)',
  hintSel: 'Select a layer to see its properties',
  trackM: 'Track',
  trackMk: 'Track this mask forward',
  tPoint: 'A point',
  tPlane: 'A flat surface',
  tCam: 'The camera in 3D',
  tStab: 'Stabilize the shot',
  tRoto: 'Cut out a subject',
});
export const EXPR = [
  ['Wiggle', 'wiggle(2, 30)'],
  ['Loop keyframes', "loopOut('cycle')"],
  ['Ping-pong', "loopOut('pingpong')"],
  ['Grow with time', 'value + time * 60'],
  ['Swing', 'value + Math.sin(time * 3) * 10'],
  [
    'Bounce after a key',
    'n = 0;\nif (numKeys > 0) { n = nearestKey(time).index; if (key(n).time > time) n--; }\nif (n > 0) {\n  t = time - key(n).time;\n  v = velocityAtTime(key(n).time - thisComp.frameDuration / 10);\n  value + v * 0.05 * Math.sin(4 * t * 2 * Math.PI) / Math.exp(6 * t)\n} else value',
  ],
  ['Follow the sound', 'value * (1 + audioLevel() * 0.5)'],
  ['Trail layer 1', 'thisComp.layer(1).position.valueAtTime(time - 0.2)'],
  ['Stop motion', 'posterizeTime(8); wiggle(3, 20)'],
];
let el,
  acts,
  live = [],
  post = [],
  shut = new Set(),
  linkS = true;
export function mountProps(root, ui) {
  el = root;
  acts = ui;
  for (const k of ['change', 'project', 'select', 'select2', 'tool', 'kit'])
    bus.on(k, () => {
      if (!hold) render();
    });
  for (const k of ['time', 'edit', 'keys']) bus.on(k, refresh);
  bus.on('painted', () => post.forEach((f) => f()));
  bus.on('edittext', () =>
    requestAnimationFrame(() => {
      const t = $('textarea.src', el);
      if (t) {
        t.focus();
        t.select();
      }
    }),
  );
}
let hold = false,
  lastR = 0;
const refresh = () => {
  if (player.playing) {
    const n = performance.now();
    if (n - lastR < 120) return;
    lastR = n;
  }
  for (const f of live) f();
}; // a few times a second is enough while playing

/* Editing with several layers selected changes the same setting on all of them. */
const targets = (L, path) =>
  path.includes(':') || S.sel.length < 2 ? [L] : selLayers().filter((l) => !l.lock && find(l, path));
const put = (L, path, v, end) => {
  for (const l of targets(L, path)) setVal(l, path, v);
  end ? commit() : bus.emit('edit');
};
const upd = (L, f) => {
  for (const l of S.sel.length > 1 ? selLayers() : [L]) f(l);
  commit();
};

function section(id, title, kids, tools) {
  const s = h(
    'section.sec' + (shut.has(id) ? '.shut' : ''),
    { 'data-s': id },
    h(
      'div.sh',
      null,
      h(
        'button.st',
        {
          type: 'button',
          'aria-expanded': String(!shut.has(id)),
          onclick: () => {
            shut.has(id) ? shut.delete(id) : shut.add(id);
            s.classList.toggle('shut');
          },
        },
        icon('down', 14),
        title,
      ),
      tools,
    ),
    h('div.sb', null, kids),
  );
  return s;
}
const plain = (label, w, hint) =>
  h('div.prow.pl0', { title: hint || null }, h('i.k0'), h('span.pl', null, label), h('div.pf', null, w));

/* ---------- one property row ---------- */
function prow(L, path, d) {
  const q = find(L, path);
  if (!q) return '';
  const { p: P } = q,
    C = comp(),
    still = ['curve', 'asset', 'layer'].includes(d.t);
  const kb = still
    ? h('i.k0')
    : btn(
        'kf',
        T('addKey'),
        () => {
          for (const l of targets(L, path)) toggleKey(l, path);
          if (!S.open.get(L.id)) S.open.set(L.id, 'u');
          S.prop = { id: L.id, path };
          commit();
        },
        { size: 15, cls: 'kb' },
      );
  const more = (e) => {
    e.preventDefault();
    const c = P.x !== undefined;
    menu({ x: e.clientX, y: e.clientY }, [
      !still && {
        l: T('addKey'),
        i: 'kf',
        f: () => {
          toggleKey(L, path);
          commit();
        },
      },
      P.k && {
        l: T('rmAnim'),
        i: 'x',
        f: () => {
          toggleAnim(L, path);
          commit();
        },
      },
      d.k === 'position' && {
        l: T('sepD'),
        i: 'split',
        f: () => {
          for (const l of targets(L, path)) separate(l, true);
          commit();
        },
      },
      L.sep &&
        SEP.includes(d) && {
          l: T('joinD'),
          i: 'link',
          f: () => {
            for (const l of targets(L, path)) separate(l, false);
            commit();
          },
        },
      !still && {
        l: c ? T('exprRm') : T('exprAdd'),
        i: 'expr',
        f: () => {
          if (c) delete P.x;
          else P.x = '';
          S.err.delete(L.id + '|' + path);
          commit();
          if (!c) requestAnimationFrame(() => $(`[data-x="${CSS.escape(path)}"]`, el)?.focus());
        },
      },
      c &&
        P.x && {
          l: T('bakeT'),
          i: 'kfon',
          f: () => {
            for (const l of targets(L, path)) {
              const p = find(l, path)?.p;
              if (p?.x) bake(l, path, p);
            }
          },
        },
      {
        l: T('resetP'),
        i: 'undo',
        f: () => {
          const [w, hh] = rawSize(L, C);
          const v =
            typeof d.d === 'function'
              ? d.d(L.type === 'camera' ? L : { x: 0, y: 0, w: w || C.w, h: hh || C.h }, C)
              : d.d;
          put(
            L,
            path,
            d.k === 'anchor' && w
              ? [w / 2, hh / 2, 0]
              : d.k === 'position' && L.type !== 'camera'
                ? [C.w / 2, C.h / 2, 0]
                : v,
            true,
          );
        },
      },
    ]);
  };
  const lab = h(
      'button.pl',
      {
        type: 'button',
        title: d.l,
        onclick: (e) => {
          S.prop = { id: L.id, path };
          if (P.k) {
            S.keys = new Set(P.k.map((k) => k.id));
          }
          bus.emit('keys');
          more(e);
        },
        oncontextmenu: more,
      },
      d.l,
    ),
    f = fields(L, path, d);
  live.push(() => {
    if (!still) {
      kb.classList.toggle('an', !!P.k);
      kb.classList.toggle('at', !!P.k && !!near(P, S.time - L.st, C.fps));
    }
    f.forEach((x) => x.show?.());
  });
  const r = h('div.prow.t-' + d.t, { 'data-p': path }, kb, lab, h('div.pf', null, f));
  return P.x === undefined ? r : [r, exprBox(L, path, P)];
}
function exprBox(L, path, P) {
  const id = L.id + '|' + path,
    ta = h('textarea.expr', {
      dir: 'ltr',
      rows: String(clamp((P.x.match(/\n/g) || []).length + 1, 1, 9)),
      spellcheck: 'false',
      placeholder: 'wiggle(2, 30)',
      'data-x': path,
      'aria-label': T('exprAdd'),
    }),
    er = h('p.er', { dir: 'auto' });
  ta.value = P.x;
  ta.addEventListener('input', () => {
    P.x = ta.value;
    hold = true;
    bus.emit('edit');
    ta.rows = clamp((ta.value.match(/\n/g) || []).length + 1, 1, 9);
    clearTimeout(ta.t);
    ta.t = setTimeout(() => {
      commit();
      hold = false;
    }, 600);
  });
  ta.addEventListener('blur', () => {
    clearTimeout(ta.t);
    if (hold) {
      hold = false;
      commit();
    }
  });
  ta.addEventListener('keydown', (e) => e.stopPropagation());
  const show = () => {
    const m = S.err.get(id);
    er.textContent = m && P.x ? m : '';
    ta.classList.toggle('bad', !!(m && P.x));
  };
  post.push(show);
  return h(
    'div.xbox',
    null,
    ta,
    h(
      'div.xbar',
      null,
      er,
      btn(
        'magic',
        T('exprEx'),
        (e, b) =>
          menu(
            b,
            EXPR.map(([n, x]) => ({
              l: n,
              i: 'expr',
              f: () => {
                P.x = x;
                commit();
              },
            })),
          ),
        { text: T('exprEx'), size: 14 },
      ),
    ),
  );
}
function fields(L, path, d) {
  const g = () => getVal(L, path),
    lab = d.l,
    N = (o) => num({ min: d.min, max: d.max, step: d.step, unit: d.unit, label: lab, ...o });
  switch (d.t) {
    case 'n': {
      const o = { get: g, set: (v, e) => put(L, path, v, e) },
        a = N(o);
      return d.sl
        ? [
            slider({
              ...o,
              min: d.min,
              max: d.max,
              slMax: d.slMax,
              step: d.step ?? (d.max <= 5 ? 0.01 : 1),
              label: lab,
            }),
            a,
          ]
        : [a];
    }
    case 'v':
    case 'v2':
    case 'pt': {
      const n = d.t === 'v' && (L.d3 || d.z) ? 3 : 2,
        a = Array.from({ length: n }, (_, i) =>
          N({
            get: () => g()[i] ?? 0,
            set: (v, e) => {
              const x = [...g()];
              x[i] = v;
              put(L, path, x, e);
            },
            bare: 1,
            label: lab + ' ' + 'XYZ'[i],
          }),
        );
      if (d.t === 'pt')
        a.push(
          btn(
            'target',
            T('pickPt'),
            () =>
              pickPoint((p) => {
                const H = invH(plane(toComp(L, comp(), S.time)));
                if (!H) return;
                const q = applyH(H, ...p);
                put(L, path, [q[0], q[1]], true);
              }),
            { size: 15 },
          ),
        );
      return a;
    }
    case 's': {
      const n = L.d3 ? 3 : 2,
        a = Array.from({ length: n }, (_, i) =>
          N({
            get: () => g()[i] ?? 100,
            set: (v, e) => {
              const x = [...g()],
                o = x[i];
              x[i] = v;
              if (linkS) for (let k = 0; k < n; k++) if (k !== i) x[k] = Math.abs(o) > 0.01 ? (x[k] * v) / o : v;
              put(L, path, x, e);
            },
            bare: i < n - 1,
            step: 0.5,
            label: lab + ' ' + 'XYZ'[i],
          }),
        );
      a.push(
        btn(
          'link',
          T('linkS'),
          (e, b) => {
            linkS = !linkS;
            b.setAttribute('aria-pressed', linkS);
          },
          { on: linkS, size: 14 },
        ),
      );
      return a;
    }
    case 'c':
      return [colour({ get: g, set: (v, e) => put(L, path, v, e), alpha: d.alpha, label: lab, pick: pickColour })];
    case 'b':
      return [toggle({ get: g, set: (v) => put(L, path, v, true), label: lab })];
    case 'e':
      return [choice({ get: g, set: (v) => put(L, path, v, true), options: d.o.map((o, i) => [i, o]), label: lab })];
    case 'layer':
      return [
        choice({
          get: g,
          set: (v) => {
            put(L, path, v, true);
          },
          options: [
            ['', T('noLayer')],
            ...comp()
              .layers.filter((l) => l !== L && (d.audio ? hasAudio(l) : visual(l)))
              .map((l) => [l.id, showName(l)]),
          ],
          label: lab,
        }),
      ];
    case 'asset':
      return [
        choice({
          get: g,
          set: (v) => {
            if (v === '+') {
              acts.importInto('.cube', (a) => a.kind === 'lut' && put(L, path, a.id, true));
              redrawSoon();
            } else put(L, path, v, true);
          },
          options: [
            ['', T('noLayer')],
            ...Object.values(S.P.assets)
              .filter((a) => a.kind === d.kind)
              .map((a) => [a.id, a.name]),
            ['+', T('importLut')],
          ],
          label: lab,
        }),
      ];
    case 'path':
      return [
        h(
          'button.sec.sm',
          {
            type: 'button',
            onclick: () => {
              const id = path === 'path' ? 'path' : path.split(':')[1];
              S.mask = S.mask === id ? null : id;
              S.tool = 'select';
              bus.emit('tool');
              render();
              redraw();
            },
          },
          icon('pen', 15),
          S.mask === (path === 'path' ? 'path' : path.split(':')[1]) ? T('donePath') : T('editPath'),
        ),
      ];
    case 'curve':
      return [curveBox(L, path)];
    case 'grad':
      return [gradBox(g, (v, e) => put(L, path, v, e))];
    case 'str': {
      const ta = h('textarea.src', { dir: 'auto', rows: '3', 'aria-label': lab, id: 'src-text' });
      ta.show = () => {
        if (document.activeElement !== ta) ta.value = g();
      };
      ta.show();
      ta.addEventListener('input', () => {
        setVal(L, path, ta.value);
        bus.emit('edit');
        media.font(L.tx.font, L.tx.weight, ta.value);
      });
      ta.addEventListener('change', () => {
        hold = true;
        commit();
        hold = false;
      });
      ta.addEventListener('keydown', (e) => e.stopPropagation());
      return [ta];
    }
  }
  return [];
}
const redrawSoon = () => setTimeout(redraw, 50);

/* ---------- curves widget ---------- */
let ch = 'm';
function curveBox(L, path) {
  const cv = h('canvas.curve', { width: 440, height: 300 }),
    c = cv.getContext('2d'),
    V = () => getVal(L, path),
    COL = { m: 'tx', r: 'gx', g: 'gy', b: 'gz' },
    tabs = h(
      'div.seg',
      null,
      ['m', 'r', 'g', 'b'].map((k) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(k === ch),
            'data-c': k,
            onclick: () => {
              ch = k;
              box.show();
            },
          },
          { m: 'RGB', r: 'R', g: 'G', b: 'B' }[k],
        ),
      ),
    ),
    X = (x) => 14 + x * 412,
    Y = (y) => 286 - y * 272,
    box = h('div.cbox', null, tabs, cv);
  box.show = () => {
    tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === ch));
    c.clearRect(0, 0, 440, 300);
    c.strokeStyle = tok('ln');
    c.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      c.beginPath();
      c.moveTo(X(i / 4), Y(0));
      c.lineTo(X(i / 4), Y(1));
      c.moveTo(X(0), Y(i / 4));
      c.lineTo(X(1), Y(i / 4));
      c.stroke();
    }
    const v = V();
    for (const k of ['r', 'g', 'b', 'm']) {
      if (k !== ch && v[k].length === 2 && v[k][0][1] === 0 && v[k][1][1] === 1) continue;
      const a = curveLUT(v[k]);
      c.globalAlpha = k === ch ? 1 : 0.35;
      c.strokeStyle = tok(COL[k]);
      c.lineWidth = 3;
      c.beginPath();
      a.forEach((y, i) => (i ? c.lineTo(X(i / 255), Y(y)) : c.moveTo(X(0), Y(y))));
      c.stroke();
    }
    c.globalAlpha = 1;
    for (const p of v[ch]) {
      c.beginPath();
      c.arc(X(p[0]), Y(p[1]), 7, 0, 7);
      c.fillStyle = tok('panel');
      c.fill();
      c.strokeStyle = tok(COL[ch]);
      c.stroke();
    }
  };
  box.show();
  cv.addEventListener('pointerdown', (e) => {
    const r = cv.getBoundingClientRect(),
      at = (ev) => [
        clamp((((ev.clientX - r.left) * 440) / r.width - 14) / 412),
        clamp((286 - ((ev.clientY - r.top) * 300) / r.height) / 272),
      ],
      p = at(e),
      v = copy(V());
    let i = v[ch].findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.07);
    if (i < 0) {
      v[ch].push(p);
      v[ch].sort((a, b) => a[0] - b[0]);
      i = v[ch].findIndex((q) => q[0] === p[0]);
    }
    const me = v[ch][i],
      put1 = () => {
        put(L, path, copy(v), false);
        box.show();
      };
    put1();
    cv.setPointerCapture(e.pointerId);
    const mv = (ev) => {
      const q = at(ev),
        k = v[ch].indexOf(me),
        lo = k ? v[ch][k - 1][0] + 0.01 : 0,
        hi = k < v[ch].length - 1 ? v[ch][k + 1][0] - 0.01 : 1;
      me[0] = clamp(q[0], lo, hi);
      me[1] = q[1];
      put1();
    };
    const up = () => {
      cv.removeEventListener('pointermove', mv);
      hold = true;
      commit();
      hold = false;
    };
    cv.addEventListener('pointermove', mv);
    cv.addEventListener('pointerup', up, { once: true });
  });
  cv.addEventListener('dblclick', (e) => {
    const r = cv.getBoundingClientRect(),
      p = [(((e.clientX - r.left) * 440) / r.width - 14) / 412, (286 - ((e.clientY - r.top) * 300) / r.height) / 272],
      v = copy(V()),
      i = v[ch].findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.08);
    if (i > 0 && i < v[ch].length - 1) {
      v[ch].splice(i, 1);
      put(L, path, v, true);
    }
  });
  return box;
}

/* ---------- the panel ---------- */
const rowsOf = (L, defs, pre = '') => defs.filter((d) => !d.if || d.if(L)).map((d) => prow(L, pre + d.k, d));
export function render() {
  if (!el || !S.P) return;
  const st = el.scrollTop;
  live = [];
  post = [];
  const L = sel1(),
    C = comp();
  const out = L ? layerPanel(L, C) : scenePanel(C),
    tp = toolPanel();
  if (tp) out.unshift(section('kit', ...tp));
  el.replaceChildren(...out.flat(9).filter(Boolean));
  el.scrollTop = st;
  refresh();
}
function scenePanel(C) {
  const N = (k, o) =>
    num({
      get: () => C[k],
      set: (v, e) => {
        C[k] = v;
        if (k === 'dur') S.time = Math.min(S.time, v);
        e ? commit() : bus.emit('edit');
      },
      ...o,
    });
  return [
    h('div.phead', null, icon('comp'), h('b', { dir: 'auto' }, C.name)),
    section('scene', T('sceneS'), [
      plain(
        T('name'),
        h('input.tin1', {
          type: 'text',
          dir: 'auto',
          value: C.name,
          id: 'c-name',
          onchange: (e) => {
            C.name = e.target.value.trim().slice(0, 60) || C.name;
            commit();
          },
          onkeydown: (e) => e.stopPropagation(),
        }),
      ),
      plain(T('size'), [
        N('w', { min: 16, max: 8192, int: 1, label: 'W' }),
        h('span.x', null, '×'),
        N('h', { min: 16, max: 8192, int: 1, label: 'H' }),
      ]),
      plain(T('fpsL'), N('fps', { min: 1, max: 120, step: 1, dec: 3 })),
      plain(T('durL'), N('dur', { min: 0.1, max: 3600, step: 0.1, unit: 's' })),
      plain(
        T('bgL'),
        colour({
          get: () => C.bg,
          set: (v, e) => {
            C.bg = v;
            e ? commit() : bus.emit('edit');
          },
          alpha: 1,
          label: T('bgL'),
          pick: pickColour,
        }),
      ),
      plain(
        T('shutter'),
        num({
          get: () => C.mb.angle,
          set: (v, e) => {
            C.mb.angle = v;
            e ? commit() : bus.emit('edit');
          },
          min: 0,
          max: 720,
          step: 5,
          unit: '°',
        }),
      ),
      plain(
        T('samples'),
        num({
          get: () => C.mb.n,
          set: (v, e) => {
            C.mb.n = v;
            e ? commit() : bus.emit('edit');
          },
          min: 2,
          max: 64,
          int: 1,
        }),
      ),
      plain(
        T('deepL'),
        toggle({
          get: () => !!S.P.deep,
          set: (v) => {
            S.P.deep = v;
            commit();
          },
          label: T('deepL'),
        }),
      ),
    ]),
    h('p.hint', null, T('hintSel')),
  ];
}
function layerPanel(L, C) {
  const out = [
    h(
      'div.phead',
      null,
      h('button.lab', {
        type: 'button',
        style: { background: LABELS[L.label] },
        title: T('label'),
        'aria-label': T('label'),
        onclick: (e) =>
          menu(
            e.currentTarget,
            LABELS.map((c, i) => ({ l: ' ', c, f: () => upd(L, (l) => (l.label = i)) })),
          ),
      }),
      h('input.tin1.lname', {
        type: 'text',
        dir: 'auto',
        value: showName(L),
        id: 'l-name',
        'aria-label': T('name'),
        onchange: (e) => {
          L.name = e.target.value.trim().slice(0, 80);
          commit();
        },
        onkeydown: (e) => {
          e.stopPropagation();
          if (e.key === 'Enter') e.target.blur();
        },
      }),
      h('span.ty', null, typeName(L.type)),
    ),
  ];
  if (S.sel.length > 1) out.push(h('p.hint.top', null, `${S.sel.length} ${T('nSel')}`));
  if (L.type === 'trans') {
    out.push(transS(L, C));
    return out;
  }
  if (L.type === 'text') out.push(textS(L), animS(L));
  if (L.type === 'shape') out.push(isTree(L) ? contents(L, (defs, pre) => rowsOf(L, defs, pre), section) : shapeS(L));
  if (L.type === 'camera') out.push(section('cam', T('cam'), [...(L.sep ? rowsOf(L, SEP) : []), ...rowsOf(L, CAM)]));
  if (L.type === 'actor') out.push(actorS(L, C));
  if (L.type === 'light') out.push(lightS(L));
  if (L.type === 'model') out.push(modelS(L));
  if (L.type === 'solid')
    out.push(
      section('sol', typeName('solid'), [
        plain(
          T('fillCol'),
          colour({
            get: () => L.color,
            set: (v, e) => {
              for (const l of selLayers()) if (l.type === 'solid') l.color = v;
              e ? commit() : bus.emit('edit');
            },
            label: T('fillCol'),
            pick: pickColour,
          }),
        ),
        plain(
          T('size'),
          ['w', 'h'].map((k) =>
            num({
              get: () => L[k],
              set: (v, e) => {
                L[k] = v;
                e ? commit() : bus.emit('edit');
              },
              min: 1,
              max: 8192,
              int: 1,
            }),
          ),
        ),
      ]),
    );
  if (placed(L))
    out.push(
      section(
        'tr',
        T('tr'),
        [
          arrangeRow(),
          ...(L.sep ? [...rowsOf(L, TR.slice(0, 1)), ...rowsOf(L, SEP), ...rowsOf(L, TR.slice(1))] : rowsOf(L, TR)),
        ],
        btn('more', T('tr'), (e, b) => menu(b, trMenu(L, C)), { size: 16 }),
      ),
      linkSct(L, C),
    );
  if (L.type === 'camera' || L.type === 'light') out.push(linkSct(L, C));
  if (L.d3 && visual(L) && L.type !== 'adjust') {
    if (canExtrude(L))
      out.push(
        section('geo', T('geoS'), [
          ...rowsOf(L, GEO),
          L.p.exD.v > 0 && (L.fx.length || L.masks.length) ? h('p.hint', null, T('solidN')) : '',
        ]),
      );
    out.push(section('mat', T('matS'), rowsOf(L, MAT)));
  }
  if (visual(L) && L.type !== 'model') out.push(maskS(L, C));
  if (L.type !== 'model') out.push(fxSct(L));
  if (['video', 'audio', 'comp'].includes(L.type)) out.push(timeS(L, C));
  return out;
}
words({
  actS: 'What the character does',
  aclS: 'Look',
  actH: 'Change the action at any moment: turn on the diamond beside it, move the playhead, choose the next one.',
  voiceL: 'Voice',
  voiceH: 'The mouth follows the sound of this layer',
});
words({
  trnS: 'Transition',
  trnK: 'Kind',
  trnE: 'Pace',
  trnH: 'Completion by hand',
  trnF: 'From',
  trnT: 'To',
  trnW: 'Swap the two clips',
  trnA: 'Put it on every cut',
  trnP: 'Drag its edges in the timeline to make it longer or shorter.',
});
function transS(L, C) {
  const names = Object.entries(KINDS).map(([k, v]) => [k, v.n]),
    clips = [
      ['', T('none')],
      ...C.layers
        .filter((l) => visual(l) && l.type !== 'adjust')
        .map((l) => [l.id, `${layerIndex(l)} · ${showName(l)}`]),
    ],
    put = (k, v) => {
      L[k] = v || null;
      delete L.at;
      commit();
    };
  return section('trn', T('trnS'), [
    plain(
      T('trnK'),
      choice({
        get: () => L.kind,
        set: (v) => {
          setKind(L, v);
          commit();
        },
        options: names,
        id: 't-kind',
      }),
    ),
    plain(
      T('trnE'),
      choice({
        get: () => L.ease,
        set: (v) => {
          L.ease = v;
          commit();
        },
        options: Object.entries(EASE).map(([k, v]) => [k, v[0]]),
        id: 't-ease',
      }),
    ),
    ...rowsOf(L, CUT.slice(1)),
    plain(
      T('trnH'),
      toggle({
        get: () => !!L.hand,
        set: (v) => {
          L.hand = v || undefined;
          if (v && !L.p.done.k)
            L.p.done.k = [
              [L.ip, 0],
              [L.op - 1 / C.fps, 100],
            ].map(([t, x]) => ({
              id: 'd' + Math.floor(Math.random() * 1e9),
              t: t - L.st,
              v: x,
              o: [1 / 3, 1 / 3],
              i: [2 / 3, 2 / 3],
            }));
          commit();
        },
        label: T('trnH'),
      }),
    ),
    ...rowsOf(L, CUT.slice(0, 1)),
    plain(T('trnF'), choice({ get: () => L.a || '', set: (v) => put('a', v), options: clips })),
    plain(T('trnT'), choice({ get: () => L.b || '', set: (v) => put('b', v), options: clips })),
    h('p.hint', null, T('trnP')),
    h(
      'div.brow',
      null,
      h(
        'button.sec',
        {
          type: 'button',
          onclick: () => {
            [L.a, L.b] = [L.b, L.a];
            delete L.at;
            commit();
          },
        },
        icon('loop', 16),
        T('trnW'),
      ),
      h('button.sec', { type: 'button', id: 't-every', onclick: () => everyCut(L) }, icon('layers', 16), T('trnA')),
    ),
  ]);
}
export function trMenu(L, C) {
  const all = (f) => {
      for (const l of selLayers()) if (l.p.anchor) f(l);
      commit();
    },
    fitTo = (max) =>
      all((l) => {
        const b = bounds(l, C),
          k = Math[max ? 'max' : 'min'](C.w / (b[2] - b[0]), C.h / (b[3] - b[1])) * 100;
        setVal(l, 'rotation', 0);
        setVal(l, 'scale', [k, k, 100]);
        centre(l);
      }),
    centre = (l) => {
      const b = bounds(l, C),
        a = getVal(l, 'anchor'),
        s = getVal(l, 'scale'),
        z = getVal(l, 'position')[2] || 0;
      setVal(l, 'position', [
        C.w / 2 + ((a[0] - (b[0] + b[2]) / 2) * s[0]) / 100,
        C.h / 2 + ((a[1] - (b[1] + b[3]) / 2) * s[1]) / 100,
        z,
      ]);
    };
  return [
    { l: T('toCentre'), i: 'target', f: () => all(centre) },
    { l: T('fitIn'), i: 'fit', f: () => fitTo(false) },
    { l: T('fitC'), i: 'monitor', f: () => fitTo(true) },
    { l: T('cAnchor'), i: 'plus', f: () => all(centreAnchor) },
    { sep: 1 },
    {
      l: T('flipH'),
      i: 'loop',
      f: () =>
        all((l) => {
          const s = getVal(l, 'scale');
          setVal(l, 'scale', [-s[0], s[1], s[2]]);
        }),
    },
    {
      l: T('flipV'),
      i: 'loop',
      f: () =>
        all((l) => {
          const s = getVal(l, 'scale');
          setVal(l, 'scale', [s[0], -s[1], s[2]]);
        }),
    },
    { sep: 1 },
    {
      l: T('resetTr'),
      i: 'undo',
      f: () =>
        all((l) => {
          const [w, hh] = rawSize(l, C),
            cen = ['text', 'shape', 'null'].includes(l.type);
          separate(l, false);
          Object.assign(l.p, {
            ori: { v: [0, 0, 0] },
            anchor: { v: cen ? [0, 0, 0] : [w / 2, hh / 2, 0] },
            position: { v: [C.w / 2, C.h / 2, 0] },
            scale: { v: [100, 100, 100] },
            rotation: { v: 0 },
            rx: { v: 0 },
            ry: { v: 0 },
            opacity: { v: 100 },
          });
        }),
    },
  ];
}
/* The weights a font comes in: a font Laqta brings has the ones it brings, any other has what the computer has. */
const weightsOf = (f) => (!FONTS.includes(f) && media.sysW?.[f]) || (WEIGHTS[f] || '400;700').split(';').map(Number);
function textS(L) {
  const X = L.tx,
    set = (o) => {
      upd(L, (l) => {
        if (l.tx) Object.assign(l.tx, o);
      });
      media.font(L.tx.font, L.tx.weight, String(getVal(L, 'text')));
    },
    own = Object.values(S.P.assets)
      .filter((a) => a.kind === 'font')
      .map((a) => a.family),
    sys = media.system || [],
    ws = own.includes(X.font) ? [400, 700] : weightsOf(X.font),
    W = {
      100: 'Thin',
      200: 'ExtraLight',
      500: 'Medium',
      300: 'Light',
      400: 'Regular',
      600: 'SemiBold',
      700: 'Bold',
      800: 'ExtraBold',
      900: 'Black',
    };
  const seg = (k, opts) =>
    h(
      'div.seg',
      null,
      opts.map(([v, l, ic]) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(X[k] === v),
            title: l,
            'aria-label': l,
            onclick: () => set({ [k]: v }),
          },
          ic || l,
        ),
      ),
    );
  const al = (a) => {
    const s = icon('menu', 17);
    s.firstChild.setAttribute(
      'd',
      a === 'left' ? 'M4 5h12M4 9h7M4 13h10' : a === 'right' ? 'M4 5h12M9 9h7M6 13h10' : 'M4 5h12M6.5 9h7M5 13h10',
    );
    return s;
  };
  return section('txt', T('txt'), [
    prow(L, 'text', TXT[0]),
    plain(
      T('font'),
      choice({
        get: () => X.font,
        set: (v) => {
          if (v === '+')
            return acts.importInto(
              '.ttf,.otf,.woff,.woff2',
              (a) => a.kind === 'font' && set({ font: a.family, weight: 400 }),
            );
          const w = own.includes(v)
            ? 400
            : weightsOf(v).reduce((a, b) => (Math.abs(b - X.weight) < Math.abs(a - X.weight) ? b : a));
          set({ font: v, weight: w });
        },
        options: [
          ...own,
          ...FONTS,
          ...(own.includes(X.font) || FONTS.includes(X.font) || sys.includes(X.font) ? [] : [X.font]),
          ...sys.filter((f) => !FONTS.includes(f) && !own.includes(f)),
        ]
          .map((f) => [f, f])
          .concat([['+', T('addFont')]]),
        id: 't-font',
      }),
    ),
    plain(T('weight'), [
      choice({
        get: () => X.weight,
        set: (v) => set({ weight: v }),
        options: [...new Set([...ws, X.weight])].sort((a, b) => a - b).map((w) => [w, W[w] || String(w)]),
      }),
      h(
        'button.sq',
        {
          type: 'button',
          'aria-pressed': String(X.italic),
          title: T('italic'),
          'aria-label': T('italic'),
          onclick: () => set({ italic: !X.italic }),
        },
        h('i', { style: { fontStyle: 'italic', fontFamily: 'serif' } }, 'I'),
      ),
    ]),
    plain(
      T('align'),
      seg('align', [
        ['left', T('left'), al('left')],
        ['center', T('center'), al('center')],
        ['right', T('right'), al('right')],
      ]),
    ),
    plain(
      T('dir'),
      choice({
        get: () => X.dir,
        set: (v) => set({ dir: v }),
        options: [
          ['auto', T('auto')],
          ['rtl', T('rtl')],
          ['ltr', T('ltr')],
        ],
      }),
    ),
    plain(
      T('onPath'),
      choice({
        get: () => X.path || '',
        set: (v) => {
          if (v) {
            const M = L.masks.find((m) => m.id === v);
            if (M) M.mode = 'none';
          }
          set({ path: v || undefined });
        },
        options: [['', T('none')], ...L.masks.map((m, i) => [m.id, m.name || `${T('maskN')} ${i + 1}`])],
        id: 't-path',
      }),
    ),
    X.path
      ? h(
          'div.sw2',
          null,
          h(
            'label',
            null,
            toggle({ get: () => !!X.back, set: (v) => set({ back: v || undefined }), label: T('pathR') }),
            T('pathR'),
          ),
          h(
            'label',
            null,
            toggle({ get: () => !X.flat, set: (v) => set({ flat: v ? undefined : true }), label: T('pathP') }),
            T('pathP'),
          ),
        )
      : !L.masks.length
        ? h('p.hint', null, T('pathH'))
        : '',
    ...rowsOf(L, TXT.slice(1)),
    plain(T('strokeOver'), toggle({ get: () => X.over, set: (v) => set({ over: v }) })),
  ]);
}
function animS(L) {
  return section(
    'anims',
    T('anims'),
    L.anim.map((a, i) =>
      h(
        'div.item',
        null,
        h(
          'div.ih',
          null,
          icon('text', 15),
          h('b', null, a.name || `${T('animr')} ${i + 1}`),
          btn(
            'trash',
            T('del'),
            () => {
              L.anim.splice(i, 1);
              commit();
            },
            { size: 15 },
          ),
        ),
        plain(
          T('by'),
          choice({
            get: () => a.by,
            set: (v) => {
              a.by = v;
              commit();
            },
            options: [
              ['char', T('byC')],
              ['word', T('byW')],
              ['line', T('byL')],
            ],
          }),
        ),
        plain(
          T('shapeS'),
          choice({
            get: () => a.shape,
            set: (v) => {
              a.shape = v;
              commit();
            },
            options: [
              ['square', T('sSq')],
              ['up', T('sUp')],
              ['down', T('sDn')],
              ['tri', T('sTr')],
              ['round', T('sRo')],
            ],
          }),
        ),
        plain(
          T('rand'),
          toggle({
            get: () => a.rand,
            set: (v) => {
              a.rand = v;
              commit();
            },
            label: T('rand'),
          }),
        ),
        plain(
          T('wigL'),
          toggle({
            get: () => !!a.wig,
            set: (v) => {
              a.wig = v;
              commit();
            },
            label: T('wigL'),
          }),
        ),
        groups(L)
          .filter((g) => g.ref === a)
          .map((g) =>
            rowsOf(
              L,
              g.defs.filter((d) => !d.w || a.wig),
              g.pre,
            ),
          ),
      ),
    ),
    btn(
      'plus',
      T('addAnim'),
      (e, b) =>
        menu(b, [
          ...acts.textPresets(L),
          { sep: 1 },
          {
            l: T('addAnim'),
            i: 'plus',
            f: () => {
              L.anim.push(newAnim({ p: { opacity: 0 } }));
              commit();
            },
          },
        ]),
      { size: 16 },
    ),
  );
}
function shapeS(L) {
  const s = L.sh,
    set = (o) =>
      upd(L, (l) => {
        if (l.sh) Object.assign(l.sh, o);
      });
  return section('shp', T('shp'), [
    plain(
      T('kind'),
      choice({
        get: () => s.kind,
        set: (v) => {
          if (v === 'path' && !L.p.path.v) L.p.path.v = rectPath(-200, -200, 400, 400);
          set({ kind: v, ...(v === 'line' ? { stroke: true, fill: 'none' } : {}) });
        },
        options: [
          ['rect', T('kRect')],
          ['ellipse', T('kEll')],
          ['poly', T('kPoly')],
          ['star', T('kStar')],
          ['line', T('kLine')],
          ['path', T('kPath')],
        ],
      }),
    ),
    plain(
      T('fillK'),
      choice({
        get: () => s.fill,
        set: (v) => set({ fill: v }),
        options: [
          ['solid', T('fSolid')],
          ['linear', T('fLin')],
          ['radial', T('fRad')],
          ['none', T('fNone')],
        ],
      }),
    ),
    plain(T('strokeK'), toggle({ get: () => s.stroke, set: (v) => set({ stroke: v }), label: T('strokeK') })),
    s.stroke
      ? plain(
          T('cap'),
          choice({
            get: () => s.cap,
            set: (v) => set({ cap: v, join: v === 'round' ? 'round' : 'miter' }),
            options: [
              ['round', T('cRound')],
              ['butt', T('cButt')],
              ['square', T('cSquare')],
            ],
          }),
        )
      : '',
    ...rowsOf(L, SHP),
    h(
      'button.sec.sm.wide',
      { type: 'button', id: 'b-contents', title: T('toContH'), onclick: () => toContents(L) },
      icon('layers', 15),
      T('toCont'),
    ),
  ]);
}
function lightS(L) {
  const s = L.li,
    set = (o) =>
      upd(L, (l) => {
        if (l.li) Object.assign(l.li, o);
      });
  return section('lig', T('lig'), [
    plain(
      T('kind'),
      choice({
        get: () => s.kind,
        set: (v) => set({ kind: v }),
        options: ['spot', 'point', 'parallel', 'ambient'].map((k) => [k, T(k)]),
        id: 'l-light',
      }),
    ),
    s.kind === 'spot' || s.kind === 'point'
      ? plain(
          T('fall'),
          choice({
            get: () => s.fall,
            set: (v) => set({ fall: v }),
            options: [
              ['none', T('none')],
              ['smooth', T('smooth')],
              ['square', T('square')],
            ],
          }),
        )
      : '',
    s.kind !== 'ambient'
      ? plain(T('castS'), toggle({ get: () => s.shadows, set: (v) => set({ shadows: v }), label: T('castS') }))
      : '',
    ...rowsOf(L, LIT),
  ]);
}
function actorS(L, C) {
  const part = (k) => {
      const [n, o] = PARTS[k];
      return plain(
        n,
        choice({
          get: () => L.ac[k],
          set: (v) =>
            upd(L, (l) => {
              if (l.ac) l.ac[k] = v;
            }),
          options: Object.entries(o),
          id: 'ac-' + k,
        }),
      );
    },
    bot = L.ac.body === 'robot',
    sound = C.layers.filter((l) => l !== L && hasAudio(l)),
    rows = (ks) =>
      rowsOf(
        L,
        ACT.filter((d) => ks.includes(d.k)),
      );
  return h(
    'div',
    null,
    section('act', T('actS'), [
      h('p.hint', null, T('actH')),
      ...rows(['act', 'speed', 'go', 'left', 'size', 'mood', 'look', 'talk']),
      plain(
        T('voiceL'),
        choice({
          get: () => L.voice || '',
          set: (v) => {
            L.voice = v;
            commit();
          },
          options: [['', T('none')], ...sound.map((l) => [l.id, `${layerIndex(l)} · ${showName(l)}`])],
          id: 'ac-voice',
        }),
        T('voiceH'),
      ),
      ...rows(['shade']),
    ]),
    section('acl', T('aclS'), [
      ...(bot ? ['body'] : Object.keys(PARTS)).map(part),
      ...rows(['skin', 'hair', 'top', 'bot', 'shoe', 'acc']),
    ]),
  );
}
function modelS(L) {
  const M = media.get(L.src).model,
    a = M?.anims || [];
  return section('mdl', typeName('model'), [
    plain(T('source'), h('span.srcn', { dir: 'auto' }, asset(L.src)?.name)),
    a.length
      ? plain(
          T('clipL'),
          choice({
            get: () => L.clip || 0,
            set: (v) => {
              L.clip = v;
              commit();
            },
            options: a.map((x, i) => [i, x.name || `${T('clipL')} ${i + 1}`]),
          }),
        )
      : '',
    a.length
      ? plain(
          T('speed'),
          num({
            get: () => L.speed ?? 100,
            set: (v, e) => {
              L.speed = v;
              e ? commit() : bus.emit('edit');
            },
            min: 0,
            max: 1600,
            step: 5,
            unit: '%',
          }),
        )
      : '',
    ...rowsOf(L, GEO),
  ]);
}
function linkSct(L, C) {
  const others = C.layers.filter((l) => l !== L),
    opt = (f) => [['', T('none')], ...others.filter(f).map((l) => [l.id, `${layerIndex(l)} · ${showName(l)}`])],
    sw = (k, l) => plain(T(l), toggle({ get: () => !!L[k], set: (v) => upd(L, (q) => (q[k] = v)), label: T(l) }));
  return section('mix', T('mixS'), [
    visual(L)
      ? plain(
          T('blend'),
          choice({
            get: () => L.blend,
            set: (v) => upd(L, (l) => (l.blend = v)),
            options: Object.entries(BLENDS).map(([k, v]) => [k, v[0]]),
            id: 'l-blend',
          }),
        )
      : '',
    plain(
      T('parent'),
      choice({
        get: () => L.parent || '',
        set: (v) => {
          for (const l of selLayers()) if (l.id !== v) setParent(l, v || null);
          commit();
        },
        options: opt((l) => placed(l) && !isChild(l.id, L.id)),
        id: 'l-parent',
      }),
    ),
    visual(L)
      ? plain(
          T('matte'),
          choice({
            get: () => L.matte?.id || '',
            set: (v) => {
              L.matte = v ? { id: v, mode: L.matte?.mode || 'a' } : null;
              if (v) layer(v).on = false;
              commit();
            },
            options: opt((l) => visual(l) && l.type !== 'adjust'),
            id: 'l-matte',
          }),
        )
      : '',
    L.matte
      ? plain(
          T('matteM'),
          choice({
            get: () => L.matte.mode,
            set: (v) => {
              L.matte.mode = v;
              commit();
            },
            options: Object.entries(MATTES).map(([k, v]) => [k, v]),
          }),
        )
      : '',
    placed(L) && L.type !== 'model' ? sw('d3', 'd3') : '',
    visual(L) ? sw('mb', 'mblur') : '',
    placed(L) ? sw('orient', 'orient') : '',
  ]);
}
export function addMask(L, kind) {
  const b = bounds(L, comp()),
    w = b[2] - b[0],
    hh = b[3] - b[1],
    x = b[0] + w * 0.15,
    y = b[1] + hh * 0.15,
    m = newMask((kind === 'ell' ? ellPath : rectPath)(x, y, w * 0.7, hh * 0.7));
  L.masks.push(m);
  S.mask = m.id;
  commit();
}
function maskS(L) {
  return section(
    'masks',
    T('masksS'),
    L.masks.map((m, i) =>
      h(
        'div.item' + (S.mask === m.id ? '.on' : ''),
        null,
        h(
          'div.ih',
          null,
          icon('mask', 15),
          h('b', null, `${T('mask')} ${i + 1}`),
          choice({
            get: () => m.mode,
            set: (v) => {
              m.mode = v;
              commit();
            },
            options: Object.entries(MASKMODES).map(([k, v]) => [k, v]),
            label: T('mode'),
          }),
          L.type === 'video' || L.type === 'comp'
            ? btn('track', T('trackMk'), () => trackMask(L, m, acts.renderer()).catch((e) => toast(e.message, 'bad')), {
                size: 15,
              })
            : '',
          btn(
            'trash',
            T('del'),
            () => {
              L.masks.splice(i, 1);
              if (S.mask === m.id) S.mask = null;
              commit();
            },
            { size: 15 },
          ),
        ),
        plain(
          T('inv'),
          toggle({
            get: () => m.inv,
            set: (v) => {
              m.inv = v;
              commit();
            },
            label: T('inv'),
          }),
        ),
        groups(L)
          .filter((g) => g.ref === m)
          .map((g) => rowsOf(L, g.defs, g.pre)),
      ),
    ),
    btn(
      'plus',
      T('addMask'),
      (e, b) =>
        menu(b, [
          { l: T('mRect'), i: 'rect', f: () => addMask(L, 'rect') },
          { l: T('mEll'), i: 'ellipse', f: () => addMask(L, 'ell') },
          { l: T('mPen'), i: 'pen', f: () => acts.penMask() },
        ]),
      { size: 16 },
    ),
  );
}
function nameField(f, F) {
  const i = h('input.q', { type: 'text', value: f.name || F.n, 'aria-label': T('name') });
  i.addEventListener('change', () => {
    const v = i.value.trim().slice(0, 60);
    if (v && v !== F.n) f.name = v;
    else delete f.name;
    commit();
  });
  return i;
}
function fxSct(L) {
  const mv = (i, d) => {
    const a = L.fx,
      j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    commit();
  };
  return section(
    'fx',
    T('fxS'),
    L.fx.map((f, i) => {
      const F = FX[f.type];
      if (!F) return '';
      const key = 'fx' + f.id,
        b = h(
          'div.item.fxi' + (S.fx === f.id ? '.on' : '') + (shut.has(key) ? '.shut' : ''),
          {
            onpointerdown: () => {
              if (S.fx !== f.id) {
                S.fx = f.id;
                $$('.fxi', el).forEach((x) => x.classList.toggle('on', x === b));
                redraw();
              }
            },
          },
          h(
            'div.ih',
            null,
            toggle({
              get: () => f.on,
              set: (v) => {
                f.on = v;
                commit();
              },
              label: F.n,
            }),
            h(
              'button.st',
              {
                type: 'button',
                onclick: () => {
                  shut.has(key) ? shut.delete(key) : shut.add(key);
                  b.classList.toggle('shut');
                },
              },
              f.name || F.n,
            ),
            btn(
              'more',
              T('fxS'),
              (e, q) =>
                menu(q, [
                  { el: nameField(f, F) },
                  { l: T('up'), dis: !i, f: () => mv(i, -1) },
                  { l: T('down'), dis: i === L.fx.length - 1, f: () => mv(i, 1) },
                  {
                    l: T('dupFx'),
                    i: 'copy',
                    f: () => {
                      const n = copy(f);
                      n.id += 'c' + Math.floor(Math.random() * 1e4);
                      L.fx.splice(i + 1, 0, n);
                      commit();
                    },
                  },
                  {
                    l: T('resetFx'),
                    i: 'undo',
                    f: () => {
                      acts.resetFx(L, f);
                    },
                  },
                ]),
              { size: 16 },
            ),
            btn(
              'trash',
              T('del'),
              () => {
                L.fx.splice(i, 1);
                commit();
              },
              { size: 15 },
            ),
          ),
          h(
            'div.fxb',
            null,
            rowsOf(L, F.p, `fx:${f.id}:`),
            fxExtra(L, f, (defs, pre) => rowsOf(L, defs, pre), acts),
          ),
        );
      return b;
    }),
    btn('plus', T('addFx'), () => acts.showEffects(), { size: 16 }),
  );
}
function timeS(L, C) {
  const out = [],
    N = (k, o) =>
      num({
        get: () => L[k],
        set: (v, e) => {
          L[k] = v;
          e ? (commit(), restartAudio()) : bus.emit('edit');
        },
        ...o,
      });
  if (L.src)
    out.push(
      plain(
        T('source'),
        h('span.srcn', { dir: 'auto' }, L.type === 'comp' ? S.P.comps[L.src]?.name : asset(L.src)?.name),
      ),
    );
  out.push(
    plain(
      T('speed'),
      num({
        get: () => L.speed ?? 100,
        set: (v, e) => {
          const o = L.speed ?? 100;
          L.speed = v;
          if (!L.remap)
            L.op = Math.min(L.st + srcDur(L) / (v / 100), Math.max(L.ip + 1 / C.fps, L.ip + ((L.op - L.ip) * o) / v));
          e ? (commit(), restartAudio()) : bus.emit('edit');
        },
        min: 5,
        max: 1600,
        step: 5,
        unit: '%',
      }),
    ),
    plain(
      T('rev'),
      toggle({
        get: () => !!L.rev,
        set: (v) => {
          L.rev = v;
          commit();
          restartAudio();
        },
        label: T('rev'),
      }),
    ),
  );
  if (L.type !== 'audio') {
    out.push(
      plain(
        T('remapT'),
        toggle({
          get: () => !!L.remap,
          set: (v) => {
            L.remap = v;
            if (v && !L.p.remap.k) {
              const D = srcDur(L);
              const k = (t, x) => ({
                id: L.id + t + Math.random().toString(36).slice(2, 5),
                t,
                v: x,
                o: [1 / 3, 1 / 3],
                i: [2 / 3, 2 / 3],
              });
              L.p.remap.k = [k(L.ip - L.st, L.ip - L.st), k(Math.min(L.op - L.st, D), Math.min(L.op - L.st, D))];
              S.open.set(L.id, 'u');
            }
            commit();
          },
          label: T('remapT'),
        }),
      ),
      L.type === 'video'
        ? plain(
            T('fbL'),
            choice({
              get: () => +L.fb || 0,
              set: (v) =>
                upd(L, (l) => {
                  if (l.type === 'video') l.fb = +v;
                }),
              options: [
                [0, T('fb0')],
                [1, T('fb1')],
                [2, T('fb2')],
              ],
              id: 'l-fb',
            }),
            T('fbH'),
          )
        : '',
      ...rowsOf(L, TIME),
      h('button.sec.sm.wide', { type: 'button', onclick: () => acts.freeze(L) }, icon('still', 15), T('freeze')),
    );
    if (L.type === 'video')
      out.push(
        h(
          'button.sec.sm.wide',
          { type: 'button', id: 'b-track', onclick: (e) => menu(e.currentTarget, acts.trackMenu(L)) },
          icon('track', 15),
          T('trackM'),
        ),
      );
  }
  if (hasAudio(L)) out.push(...rowsOf(L, AUD));
  return section('time', L.type === 'audio' ? T('aud') : T('timeS'), out);
}
