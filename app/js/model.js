// The project: compositions, layers, properties, keyframes, expressions, history. No DOM and no GL in here.
import {
  uid,
  copy,
  bez,
  lerp,
  clamp,
  mod,
  m4,
  D2R,
  EASES,
  emitter,
  strSeed,
  noise1,
  snapT,
  invH,
  plane,
  applyH,
} from './util.js';
import { compile, LIB, Ref, rng, plain } from './expr.js';
import { FX } from './effects.js';
import { install } from './isf.js';
import { KINDS as CUTS } from './trans.js';
import { ACT } from './actor.js';
import { tr } from './text.js';

export const bus = emitter();
/* Session state (not saved with the project). */
export const S = {
  P: null,
  time: 0,
  sel: [],
  keys: new Set(),
  tool: 'select',
  fx: null,
  mask: null,
  open: new Map(),
  autoEase: true,
  snap: true,
  graph: false,
  prop: null,
  err: new Map(),
  clip: null,
};

/* ---------- property definitions ----------
   k key, l label [ar, fr, en], t type, d default (value or f(layer, comp)).
   types: n number, v vector (position-like), s scale, c colour, b switch, e choice, str text, path, layer, asset, curve */
const n = (k, l, d, o) => ({ k, l, t: 'n', d, ...o }),
  c = (k, l, d, o) => ({ k, l, t: 'c', d, ...o });
const deg = { unit: '°' },
  pct = { unit: '%', min: 0, max: 100, sl: 1 };
export const TR = [
  { k: 'anchor', l: 'Anchor point', t: 'v', d: [0, 0, 0] },
  { k: 'position', l: 'Position', t: 'v', d: [0, 0, 0], spatial: 1, if: (L) => !L.sep },
  { k: 'scale', l: 'Scale', t: 's', d: [100, 100, 100], unit: '%' },
  { k: 'ori', l: 'Orientation', t: 'v', d: [0, 0, 0], arc: 1, if: (L) => L.d3 },
  n('rx', 'X rotation', 0, { ...deg, if: (L) => L.d3 }),
  n('ry', 'Y rotation', 0, { ...deg, if: (L) => L.d3 }),
  n('rotation', 'Rotation', 0, deg),
  n('opacity', 'Opacity', 100, pct),
];
/* Position split into one property per direction (only on layers where that was asked for). */
export const SEP = [
  n('px', 'X position', 0),
  n('py', 'Y position', 0),
  n('pz', 'Z position', 0, { if: (L) => L.d3 || L.type === 'camera' }),
];
export const CAM = [
  {
    k: 'position',
    l: 'Position',
    t: 'v',
    d: (L, C) => [C.w / 2, C.h / 2, -zoom0(C)],
    spatial: 1,
    z: 1,
    if: (L) => !L.sep,
  },
  { k: 'poi', l: 'Point of interest', t: 'v', d: (L, C) => [C.w / 2, C.h / 2, 0], z: 1 },
  n('zoom', 'Zoom', (L, C) => zoom0(C), { min: 10, step: 5, unit: 'px' }),
  n('rotation', 'Roll', 0, deg),
  n('aperture', 'Depth blur', 0, { min: 0, max: 200, sl: 1 }),
  n('focus', 'Focus distance', (L, C) => zoom0(C), { min: 1, step: 5, unit: 'px' }),
];
/* Lights, and how a 3D layer's surface answers to them. */
const LK =
    (...a) =>
    (L) =>
      a.includes(L.li.kind),
  LF = (L) => L.li.fall !== 'none' && LK('point', 'spot')(L),
  LS = (L) => !!L.li.shadows && L.li.kind !== 'ambient';
export const LIT = [
  {
    k: 'position',
    l: 'Position',
    t: 'v',
    d: (L, C) => [Math.round(C.w * 0.3), Math.round(C.h * 0.12), -Math.round(C.w * 0.4)],
    spatial: 1,
    z: 1,
    if: (L) => L.li.kind !== 'ambient' && !L.sep,
  },
  { k: 'poi', l: 'Point of interest', t: 'v', d: (L, C) => [C.w / 2, C.h / 2, 0], z: 1, if: LK('spot', 'parallel') },
  n('inten', 'Intensity', 100, { min: 0, max: 1000, unit: '%', sl: 1, slMax: 300 }),
  c('lcol', 'Colour', [1, 1, 1, 1]),
  n('cone', 'Cone angle', 90, { min: 1, max: 179, ...deg, if: LK('spot') }),
  n('cfea', 'Cone feather', 50, { ...pct, if: LK('spot') }),
  n('frad', 'Falloff radius', 500, { min: 0, step: 5, unit: 'px', if: LF }),
  n('fdis', 'Falloff distance', 500, { min: 1, step: 5, unit: 'px', if: (L) => LF(L) && L.li.fall === 'smooth' }),
  n('sdark', 'Shadow darkness', 100, { ...pct, if: LS }),
  n('sdiff', 'Shadow diffusion', 20, { min: 0, max: 1000, unit: 'px', if: LS }),
];
const e = (k, l, o, d, q) => ({ k, l, t: 'e', o, d, ...q }),
  b = (k, l, d, q) => ({ k, l, t: 'b', d, ...q });
export const MAT = [
  e('mCast', 'Casts shadows', ['Off', 'On', 'Only the shadow'], 0),
  e('mAcc', 'Accepts shadows', ['Off', 'On', 'Only the shadow'], 1),
  b('mLit', 'Accepts lights', true),
  n('mTrn', 'Light transmission', 0, pct),
  n('mAmb', 'Ambient', 100, pct),
  n('mDif', 'Diffuse', 50, pct),
  n('mSpe', 'Specular intensity', 50, pct),
  n('mShi', 'Specular shininess', 5, pct),
  n('mMet', 'Metal', 100, pct),
];
const deepL = (L) => L.p.exD && (L.p.exD.v > 0 || L.p.exD.k || L.p.exD.x);
export const GEO = [
  n('exD', 'Extrusion depth', 0, { min: 0, max: 5000, unit: 'px', if: (L) => L.type !== 'model' }),
  n('exB', 'Bevel', 0, { min: 0, max: 100, step: 0.5, unit: 'px', if: deepL }),
  c('exC', 'Side colour', [0.5, 0.5, 0.55, 0], { alpha: 1, if: deepL }),
  n('exR', 'Reflection', 0, { ...pct, if: (L) => L.type === 'model' || deepL(L) }),
];
export const canExtrude = (L) => ['text', 'shape', 'solid', 'image'].includes(L.type);
/* Puppet pins live inside the puppet effect. */
export const PIN = { pos: [{ k: 'pos', l: 'Position', t: 'pt', d: [0, 0] }] };
PIN.adv = [...PIN.pos, n('rot', 'Rotation', 0, deg), n('scl', 'Scale', 100, { min: 1, max: 1000, unit: '%' })];
PIN.starch = [
  ...PIN.pos,
  n('amt', 'Stiffness', 60, { min: 0, max: 100, unit: '%' }),
  n('ext', 'Extent', 80, { min: 1, max: 5000, unit: 'px' }),
];
PIN.over = [
  ...PIN.pos,
  n('amt', 'In front', 50, { min: -100, max: 100, unit: '%' }),
  n('ext', 'Extent', 80, { min: 1, max: 5000, unit: 'px' }),
];
export const TXT = [
  { k: 'text', l: 'Source text', t: 'str', d: () => tr('New text') },
  n('size', 'Font size', 120, { min: 1, max: 2000, unit: 'px' }),
  c('fill', 'Fill colour', [1, 1, 1, 1]),
  c('strokeC', 'Stroke colour', [0, 0, 0, 1]),
  n('strokeW', 'Stroke width', 0, { min: 0, max: 200, step: 0.5, unit: 'px' }),
  n('tracking', 'Tracking', 0, { min: -100, max: 500, unit: 'px' }),
  n('leading', 'Leading', 125, { min: 20, max: 400, unit: '%' }),
  n('boxW', 'Box width (0 = free)', 0, { min: 0, max: 8000, step: 5, unit: 'px' }),
  n('arc', 'Arc', 0, { min: -360, max: 360, ...deg }),
  { ...n('pathM', 'Margin on the path', 0, { min: -20000, max: 20000, unit: 'px' }), if: (L) => !!L.tx?.path },
  c('bgC', 'Box colour', [0.9, 0.2, 0.17, 0], { alpha: 1 }),
  n('bgPad', 'Box padding', 28, { min: 0, max: 600, unit: 'px' }),
  n('bgR', 'Box radius', 14, { min: 0, max: 600, unit: 'px' }),
];
const kind =
    (...a) =>
    (L) =>
      a.includes(L.sh.kind),
  stroked = (L) => L.sh.stroke,
  grad = (L) => L.sh.fill === 'linear' || L.sh.fill === 'radial';
export const SHP = [
  { k: 'size', l: 'Size', t: 'v2', d: [400, 400], if: (L) => L.sh.kind !== 'path' },
  n('round', 'Roundness', 0, { min: 0, max: 2000, unit: 'px', if: kind('rect', 'poly', 'star') }),
  n('points', 'Points', 5, { min: 3, max: 60, step: 1, if: kind('poly', 'star') }),
  n('inner', 'Inner radius', 45, { ...pct, if: kind('star') }),
  { k: 'path', l: 'Path', t: 'path', d: null, if: kind('path') },
  c('fill', 'Fill colour', [0.95, 0.29, 0.24, 1], { alpha: 1, if: (L) => L.sh.fill !== 'none' }),
  c('fill2', 'Second colour', [0.16, 0.35, 0.85, 1], { alpha: 1, if: grad }),
  n('gradA', 'Gradient angle', 90, { ...deg, if: (L) => L.sh.fill === 'linear' }),
  c('strokeC', 'Stroke colour', [1, 1, 1, 1], { alpha: 1, if: stroked }),
  n('strokeW', 'Stroke width', 12, { min: 0, max: 1000, step: 0.5, unit: 'px', if: stroked }),
  n('dash', 'Dash', 0, { min: 0, max: 2000, unit: 'px', if: stroked }),
  n('gap', 'Gap', 20, { min: 0, max: 2000, unit: 'px', if: stroked }),
  n('dashO', 'Dash offset', 0, { unit: 'px', if: stroked }),
  n('trimS', 'Trim start', 0, pct),
  n('trimE', 'Trim end', 100, pct),
  n('trimO', 'Trim offset', 0, deg),
  n('copies', 'Copies', 1, { min: 1, max: 300, step: 1 }),
  { k: 'repP', l: 'Copy offset', t: 'v2', d: [120, 0], if: (L) => rep(L) },
  n('repR', 'Copy rotation', 0, { ...deg, if: (L) => rep(L) }),
  n('repS', 'Copy scale', 100, { unit: '%', if: (L) => rep(L) }),
  n('repO', 'End opacity', 100, { ...pct, if: (L) => rep(L) }),
];
const rep = (L) => L.p.copies && (L.p.copies.v > 1 || L.p.copies.k);
/* Contents of a shape layer: a tree of groups, paths, path operations and paints, read from top to bottom.
   A paint fills or strokes every path above it in its group; an operation reshapes every path above it. */
const V2 = (k, l, d, o) => ({ k, l, t: 'v2', d, ...o }),
  PX = { min: 0, max: 5000, unit: 'px' },
  any = { unit: 'px' };
const PEN = [
  n('op', 'Opacity', 100, pct),
  n('w', 'Width', 8, { min: 0, max: 2000, step: 0.5, unit: 'px' }),
  e('cap', 'Line cap', ['Butt', 'Round', 'Square'], 1),
  e('join', 'Line join', ['Miter', 'Round', 'Bevel'], 1),
  n('ml', 'Miter limit', 4, { min: 1, max: 100, step: 0.5 }),
  n('d1', 'Dash', 0, PX),
  n('g1', 'Gap', 0, PX),
  n('d2', 'Dash 2', 0, PX),
  n('g2', 'Gap 2', 0, PX),
  n('do', 'Dash offset', 0, any),
];
const GRD = [
    e('kind', 'Type', ['Linear', 'Radial'], 0),
    V2('s', 'Start point', [-100, 0]),
    V2('e', 'End point', [100, 0]),
    {
      k: 'stops',
      l: 'Colours',
      t: 'grad',
      d: [
        [0, 1, 0.4, 0.3, 1],
        [1, 0.3, 0.35, 0.95, 1],
      ],
    },
    n('hl', 'Highlight length', 0, { min: -100, max: 100, unit: '%' }),
    n('ha', 'Highlight angle', 0, deg),
  ],
  RULE = e('rule', 'Fill rule', ['Non-zero', 'Even-odd'], 0),
  DIR = e('dir', 'Direction', ['Clockwise', 'Counter-clockwise'], 0);
export const VEC = {
  gr: {
    n: 'Group',
    i: 'folder',
    p: [
      V2('anchor', 'Anchor point', [0, 0]),
      V2('pos', 'Position', [0, 0]),
      V2('scale', 'Scale', [100, 100], { unit: '%' }),
      n('skew', 'Skew', 0, { min: -85, max: 85, ...deg }),
      n('skax', 'Skew axis', 0, deg),
      n('rot', 'Rotation', 0, deg),
      n('op', 'Opacity', 100, pct),
    ],
  },
  rc: {
    n: 'Rectangle',
    i: 'rect',
    p: [V2('size', 'Size', [200, 200]), V2('pos', 'Position', [0, 0]), n('round', 'Roundness', 0, PX), DIR],
  },
  el: { n: 'Ellipse', i: 'ellipse', p: [V2('size', 'Size', [200, 200]), V2('pos', 'Position', [0, 0]), DIR] },
  sr: {
    n: 'Polystar',
    i: 'star',
    p: [
      e('kind', 'Type', ['Star', 'Polygon'], 0),
      n('pts', 'Points', 5, { min: 3, max: 200, step: 1 }),
      V2('pos', 'Position', [0, 0]),
      n('rot', 'Rotation', 0, deg),
      n('or', 'Outer radius', 120, PX),
      n('ir', 'Inner radius', 55, PX),
      n('os', 'Outer roundness', 0, { unit: '%' }),
      n('is', 'Inner roundness', 0, { unit: '%' }),
      DIR,
    ],
  },
  sh: {
    n: 'Path',
    i: 'pen',
    p: [
      {
        k: 'path',
        l: 'Path',
        t: 'path',
        d: {
          c: true,
          v: [
            [-100, -100],
            [100, -100],
            [100, 100],
            [-100, 100],
          ],
          i: [
            [0, 0],
            [0, 0],
            [0, 0],
            [0, 0],
          ],
          o: [
            [0, 0],
            [0, 0],
            [0, 0],
            [0, 0],
          ],
        },
      },
    ],
  },
  fl: {
    n: 'Fill',
    i: 'drop',
    paint: 1,
    p: [c('col', 'Colour', [0.95, 0.29, 0.24, 1]), n('op', 'Opacity', 100, pct), RULE],
  },
  st: { n: 'Stroke', i: 'line', paint: 1, p: [c('col', 'Colour', [1, 1, 1, 1]), ...PEN] },
  gf: { n: 'Gradient fill', i: 'drop', paint: 1, p: [...GRD, n('op', 'Opacity', 100, pct), RULE] },
  gs: { n: 'Gradient stroke', i: 'line', paint: 1, p: [...GRD, ...PEN] },
  mm: {
    n: 'Merge paths',
    i: 'layers',
    p: [e('mode', 'Mode', ['Merge', 'Add', 'Subtract', 'Intersect', 'Exclude intersections'], 1)],
  },
  op: {
    n: 'Offset paths',
    i: 'cube',
    p: [
      n('amt', 'Amount', 10, any),
      e('join', 'Line join', ['Miter', 'Round', 'Bevel'], 1),
      n('ml', 'Miter limit', 4, { min: 1, max: 100 }),
    ],
  },
  pb: { n: 'Pucker and bloat', i: 'star', p: [n('amt', 'Amount', 30, { min: -500, max: 500, unit: '%' })] },
  rp: {
    n: 'Repeater',
    i: 'copy',
    p: [
      n('num', 'Copies', 3, { min: 0, max: 500, step: 1 }),
      n('off', 'Offset', 0, { step: 0.1 }),
      e('ord', 'Composite', ['Below', 'Above'], 0),
      V2('anchor', 'Anchor point', [0, 0]),
      V2('pos', 'Position', [100, 0]),
      V2('scale', 'Scale', [100, 100], { unit: '%' }),
      n('rot', 'Rotation', 0, deg),
      n('so', 'Start opacity', 100, pct),
      n('eo', 'End opacity', 100, pct),
    ],
  },
  rd: { n: 'Round corners', i: 'rect', p: [n('r', 'Radius', 10, PX)] },
  tm: {
    n: 'Trim paths',
    i: 'cut',
    p: [
      n('s', 'Start', 0, pct),
      n('e', 'End', 100, pct),
      n('o', 'Offset', 0, deg),
      e('mode', 'Trim', ['Simultaneously', 'Individually'], 0),
    ],
  },
  tw: { n: 'Twist', i: 'loop', p: [n('ang', 'Angle', 90, deg), V2('center', 'Centre', [0, 0])] },
  wp: {
    n: 'Wiggle paths',
    i: 'graph',
    p: [
      n('size', 'Size', 10, PX),
      n('det', 'Detail', 10, { min: 0, max: 100 }),
      e('pt', 'Points', ['Corner', 'Smooth'], 0),
      n('freq', 'Wiggles per second', 2, { min: 0, max: 100, step: 0.1 }),
      n('cor', 'Correlation', 50, pct),
      n('ph', 'Phase', 0, deg),
      n('seed', 'Random seed', 0, { min: 0, max: 9999, step: 1 }),
    ],
  },
  zz: {
    n: 'Zig zag',
    i: 'graph',
    p: [
      n('size', 'Size', 10, any),
      n('rid', 'Ridges per segment', 5, { min: 0, max: 100, step: 1 }),
      e('pt', 'Points', ['Corner', 'Smooth'], 0),
    ],
  },
};
export const eachItem = (items, f, up = null) => {
  for (const q of items || []) {
    f(q, up, items);
    if (q.it) eachItem(q.it, f, q);
  }
};
export const findItem = (items, id) => {
  for (const q of items || []) {
    if (q.id === id) return q;
    const r = q.it && findItem(q.it, id);
    if (r) return r;
  }
  return null;
};
export const newItem = (t, p = {}, o = {}) => ({
  id: uid(),
  t,
  on: true,
  name: '',
  p: mk(VEC[t].p, null, null, p),
  ...(t === 'gr' ? { it: [] } : {}),
  ...o,
});
export const isTree = (L) => L.type === 'shape' && L.sh.kind === 'tree';
/* Settings of a transition; each kind shows only those it uses. */
const uses = (k) => (L) => !!CUTS[L.kind]?.u.split(' ').includes(k);
export const CUT = [
  n('done', 'Completion', 0, { ...pct, if: (L) => L.hand }),
  n('ang', 'Direction', 0, { ...deg, step: 5, if: uses('ang') }),
  n('amt', 'Strength', 50, { ...pct, if: uses('amt') }),
  n('soft', 'Softness', 0, { ...pct, if: uses('soft') }),
  n('cnt', 'Pieces', 10, { min: 1, max: 80, step: 1, if: uses('cnt') }),
  c('col', 'Colour', [0, 0, 0, 1], { alpha: 1, if: uses('col') }),
  n('seed', 'Variation', 1, { min: 0, max: 999, step: 1, if: uses('seed') }),
];
export const AUD = [n('level', 'Audio level', 100, { min: 0, max: 400, unit: '%', sl: 1, slMax: 200 })];
export const TIME = [n('remap', 'Time remap', 0, { min: 0, step: 0.01, unit: 's', if: (L) => L.remap })];
export const MSK = [
  { k: 'path', l: 'Mask path', t: 'path', d: null },
  n('feather', 'Feather', 0, { min: 0, max: 1000, unit: 'px' }),
  n('expand', 'Expansion', 0, { min: -1000, max: 1000, unit: 'px' }),
  n('opacity', 'Mask opacity', 100, pct),
];
export const ANI = [
  n('start', 'Start', 0, { unit: '%', min: -100, max: 200 }),
  n('end', 'End', 100, { unit: '%', min: -100, max: 200 }),
  n('offset', 'Offset', 0, { unit: '%', min: -200, max: 200 }),
  { k: 'pos', l: 'Position', t: 'v2', d: [0, 0] },
  { k: 'scale', l: 'Scale', t: 'v2', d: [100, 100], unit: '%' },
  n('rot', 'Rotation', 0, deg),
  n('opacity', 'Opacity', 100, pct),
  n('blur', 'Blur', 0, { min: 0, max: 200, unit: 'px' }),
  n('track', 'Tracking', 0, { min: -500, max: 2000, unit: 'px' }),
  n('spring', 'Springiness', 0, pct),
  n('code', 'Random letters', 0, pct),
  c('fill', 'Colour', [1, 0.33, 0.28, 0], { alpha: 1 }),
  { ...n('wf', 'Wiggles per second', 2, { min: 0, max: 60, step: 0.1 }), w: 1 },
  { ...n('wc', 'Correlation', 50, pct), w: 1 },
];
export const zoom0 = (C) => Math.round((C.w * 50) / 36);

const mk = (defs, L, C, over = {}) =>
  Object.fromEntries(
    defs.map((d) => [
      d.k,
      {
        v: copy(over[d.k] !== undefined ? over[d.k] : typeof d.d === 'function' ? d.d(L, C) : d.d),
        ...(d.arc ? { arc: 1 } : 0),
      },
    ]),
  );

/* ---------- factories ---------- */
export const LABELS = [
  '#dc7464',
  '#6f9ce0',
  '#89b473',
  '#ad91d0',
  '#dea64f',
  '#5cb6ae',
  '#d583a8',
  '#a0a0a0',
  '#c6bc63',
  '#88acc9',
];
const LABEL_OF = {
  solid: 0,
  text: 0,
  shape: 1,
  image: 5,
  video: 5,
  comp: 8,
  null: 7,
  adjust: 3,
  camera: 6,
  audio: 2,
  light: 4,
  model: 9,
  trans: 4,
  actor: 6,
};
export const newComp = (o) => ({
  id: uid(),
  name: 'Comp',
  w: 1920,
  h: 1080,
  fps: 30,
  dur: 10,
  bg: [0.07, 0.07, 0.08, 1],
  layers: [],
  markers: [],
  wa: null,
  mb: { angle: 180, n: 12 },
  ...o,
});
export const newProject = (o) => {
  const C = newComp({ name: tr('Scene 1'), ...o });
  return { v: 1, name: tr('Untitled project'), comps: { [C.id]: C }, assets: {}, main: C.id, cur: C.id, deep: false };
};

export function newLayer(type, C, o = {}) {
  const { p: over = {}, ...rest } = o,
    dur = C.dur;
  const L = {
    id: uid(),
    type,
    name: '',
    label: LABEL_OF[type] ?? 0,
    st: 0,
    ip: 0,
    op: dur,
    on: true,
    solo: false,
    lock: false,
    parent: null,
    blend: 'normal',
    matte: null,
    d3: false,
    mb: false,
    masks: [],
    fx: [],
    p: {},
    ...rest,
  };
  if (type === 'camera') {
    L.p = mk(CAM, L, C, over);
    L.d3 = true;
    return L;
  }
  if (type === 'light') {
    L.li = { kind: 'spot', fall: 'none', shadows: true, ...o.li };
    L.p = mk(LIT, L, C, over);
    L.d3 = true;
    return L;
  }
  if (type === 'trans') {
    const K = CUTS[L.kind] || CUTS.dissolve;
    L.p = mk(CUT, L, C, { ...K.o, ...over });
    L.ease ||= K.e;
    return L;
  }
  if (type === 'text') {
    L.tx = { font: 'Inter', weight: 700, italic: false, align: 'center', dir: 'auto', over: false, ...o.tx };
    L.anim = o.anim || [];
    Object.assign(L.p, mk(TXT, L, C, over));
  }
  if (type === 'shape') {
    if (o.sh?.kind === 'tree') L.items = o.items || [];
    L.sh = { kind: 'rect', fill: 'solid', stroke: false, cap: 'round', join: 'round', ...o.sh };
    Object.assign(L.p, mk(SHP, L, C, over));
  }
  if (type === 'actor') {
    L.ac = {
      body: 'man',
      hair: 'short',
      hat: 'none',
      eyes: 'none',
      beard: 'none',
      wear: 'tee',
      legs: 'long',
      cape: 'none',
      ...o.ac,
    };
    L.voice ??= '';
    Object.assign(L.p, mk(ACT, L, C, over));
  }
  if (type !== 'audio') {
    const [w, h] = rawSize(L, C),
      centred = type === 'actor' || type === 'text' || type === 'shape' || type === 'null' || type === 'model';
    Object.assign(
      L.p,
      mk(TR, L, C, { anchor: centred ? [0, 0, 0] : [w / 2, h / 2, 0], position: [C.w / 2, C.h / 2, 0], ...over }),
    );
    if (visual(L) && type !== 'adjust') Object.assign(L.p, mk(MAT, L, C, over));
    if (canExtrude(L) || type === 'model')
      Object.assign(L.p, mk(GEO, L, C, { ...(type === 'model' ? { exR: 40 } : {}), ...over }));
    if (type === 'model') L.d3 = true;
  }
  if (type === 'audio' || type === 'video' || type === 'comp') Object.assign(L.p, mk(AUD, L, C, over));
  if (type === 'video' || type === 'comp') {
    Object.assign(L.p, mk(TIME, L, C, over));
    L.speed ??= 100;
    L.rev ??= false;
    L.remap ??= false;
  }
  if (type === 'audio') {
    L.speed ??= 100;
    L.rev ??= false;
  }
  return L;
}
export const newMask = (path, o = {}) => ({
  id: uid(),
  mode: 'add',
  inv: false,
  name: '',
  p: mk(MSK, null, null, { path, ...o }),
});
export const newAnim = (o = {}) => ({
  id: uid(),
  by: 'char',
  shape: 'square',
  rand: false,
  name: '',
  p: mk(ANI, null, null, o.p),
  ...Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'p')),
});
export function newFx(type, L, C, o = {}) {
  const F = FX[type];
  const [w, h] = L ? rawSize(L, C) : [C.w, C.h],
    b = L && !w && probe.size?.(L, C),
    box = b ? { x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] } : { x: 0, y: 0, w, h };
  const f = { id: uid(), type, on: true, p: mk(F.p, box, C, o) };
  F.init?.(f);
  return f;
}

/* ---------- lookups ---------- */
export const comp = (id = S.P.cur) => S.P.comps[id];
export const layer = (id, C = comp()) => C.layers.find((l) => l.id === id);
export const selLayers = () => {
  const C = comp();
  return C.layers.filter((l) => S.sel.includes(l.id));
};
export const sel1 = () => {
  const a = selLayers();
  return a.length ? a.find((l) => l.id === S.sel[0]) || a[0] : null;
};
export const asset = (id) => S.P.assets[id];
export const layerIndex = (L, C = comp()) => C.layers.indexOf(L) + 1;
export const typeName = (type) =>
  ({
    solid: 'Solid',
    text: 'Text',
    shape: 'Shape',
    image: 'Image',
    video: 'Video',
    audio: 'Audio',
    comp: 'Composition',
    null: 'Null',
    adjust: 'Adjustment layer',
    camera: 'Camera',
    light: 'Light',
    model: '3D model',
    trans: 'Transition',
    actor: 'Character',
  })[type];
const KINDS = {
  tree: 'Shape',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  poly: 'Polygon',
  star: 'Star',
  line: 'Line',
  path: 'Path',
};
export const nameOf = (L) =>
  L.name ||
  (L.type === 'trans' && CUTS[L.kind]?.n) ||
  (L.sh && KINDS[L.sh.kind]) ||
  (L.type === 'text' && L.p.text
    ? String(L.p.text.k ? L.p.text.k[0].v : L.p.text.v)
        .replace(/\s+/g, ' ')
        .slice(0, 40)
    : '') ||
  (L.src && (asset(L.src)?.name || S.P.comps[L.src]?.name)) ||
  typeName(L.type);
/* What the lists show: names given by the program follow the chosen language, the person's own words stay as they are. */
export const showName = (L) => (L.name || (L.type !== 'text' && !L.src) ? tr(nameOf(L)) : nameOf(L));
export const visual = (L) =>
  L.type !== 'audio' && L.type !== 'trans' && L.type !== 'null' && L.type !== 'camera' && L.type !== 'light';
export const placed = (L) => L.type !== 'audio' && L.type !== 'trans' && L.type !== 'camera' && L.type !== 'light'; // has an anchor, a scale and a box in the picture
export const hasAudio = (L) => L.type === 'audio' || L.type === 'comp' || (L.type === 'video' && !!asset(L.src)?.audio);

/* Size of a layer's own pixels (text and shapes report theirs through the renderer). */
export function rawSize(L, C) {
  if (L.type === 'solid') return [L.w, L.h];
  if (L.type === 'image' || L.type === 'video') {
    const a = asset(L.src);
    return a ? [a.w, a.h] : [100, 100];
  }
  if (L.type === 'comp') {
    const k = S.P.comps[L.src];
    return k ? [k.w, k.h] : [C.w, C.h];
  }
  if (L.type === 'null') return [100, 100];
  if (L.type === 'text' || L.type === 'shape' || L.type === 'model' || L.type === 'actor') return [0, 0];
  return [C.w, C.h];
}

/* Every group of animatable properties of a layer: {id, title, defs, p, prefix, ref} */
export function groups(L, all) {
  const g = [];
  if (L.type === 'text') {
    g.push({ id: 'txt', defs: TXT, p: L.p, pre: '' });
    for (const a of L.anim) g.push({ id: 'anim', defs: ANI, p: a.p, pre: `anim:${a.id}:`, ref: a });
  }
  if (L.type === 'actor') g.push({ id: 'act', defs: ACT, p: L.p, pre: '' });
  if (L.type === 'shape')
    if (isTree(L))
      eachItem(L.items, (q) => {
        if (VEC[q.t]) g.push({ id: 'vec', defs: VEC[q.t].p, p: q.p, pre: `vec:${q.id}:`, ref: q });
      });
    else g.push({ id: 'shp', defs: SHP, p: L.p, pre: '' });
  if (L.type === 'camera') g.push({ id: 'cam', defs: CAM, p: L.p, pre: '' });
  else if (L.type === 'light') g.push({ id: 'cam', defs: LIT, p: L.p, pre: '' });
  else if (L.type === 'trans') {
    g.push({ id: 'cam', defs: CUT, p: L.p, pre: '' });
    return g;
  } else if (L.type !== 'audio') g.push({ id: 'tr', defs: TR, p: L.p, pre: '' });
  if (L.sep) g.push({ id: 'tr', defs: SEP, p: L.p, pre: '' });
  if ((all || L.d3) && visual(L) && L.type !== 'adjust') {
    if (canExtrude(L) || L.type === 'model') g.push({ id: 'geo', defs: GEO, p: L.p, pre: '' });
    g.push({ id: 'mat', defs: MAT, p: L.p, pre: '' });
  }
  for (const m of L.masks) g.push({ id: 'mask', defs: MSK, p: m.p, pre: `mask:${m.id}:`, ref: m });
  for (const f of L.fx)
    if (FX[f.type]) {
      g.push({ id: 'fx', defs: FX[f.type].p, p: f.p, pre: `fx:${f.id}:`, ref: f });
      for (const q of f.pins || [])
        g.push({ id: 'pin', defs: PIN[q.kind], p: q.p, pre: `pin:${q.id}:`, ref: q, of: f });
    }
  if (L.p.level) g.push({ id: 'aud', defs: AUD, p: L.p, pre: '' });
  if (L.p.remap) g.push({ id: 'time', defs: TIME, p: L.p, pre: '' });
  return g;
}
export function eachProp(L, f) {
  for (const g of groups(L))
    for (const d of g.defs) {
      const p = g.p[d.k];
      if (p) f(p, g.pre + d.k, d, g);
    }
}
export function find(L, path) {
  const a = path.split(':');
  if (a.length === 1) {
    const d = (
      L.sep && a[0][0] === 'p' && a[0].length === 2
        ? SEP
        : L.type === 'camera'
          ? CAM
          : L.type === 'light'
            ? LIT
            : L.type === 'trans'
              ? CUT
              : [
                  ...(L.type === 'text' ? TXT : L.type === 'shape' ? SHP : L.type === 'actor' ? ACT : []),
                  ...TR,
                  ...AUD,
                  ...TIME,
                  ...GEO,
                  ...MAT,
                ]
    ).find((d) => d.k === path);
    return L.p[path] && d ? { p: L.p[path], d } : null;
  }
  const host =
    a[0] === 'vec'
      ? findItem(L.items, a[1])
      : (a[0] === 'fx'
          ? L.fx
          : a[0] === 'mask'
            ? L.masks
            : a[0] === 'pin'
              ? L.fx.flatMap((f) => f.pins || [])
              : L.anim
        )?.find((x) => x.id === a[1]);
  if (!host || !host.p[a[2]]) return null;
  const defs =
    a[0] === 'vec'
      ? VEC[host.t].p
      : a[0] === 'fx'
        ? FX[host.type].p
        : a[0] === 'mask'
          ? MSK
          : a[0] === 'pin'
            ? PIN[host.kind]
            : ANI;
  return { p: host.p[a[2]], d: defs.find((d) => d.k === a[2]), host };
}

/* ---------- evaluation ---------- */
export function mix(a, b, u) {
  if (typeof a === 'number') return typeof b === 'number' ? lerp(a, b, u) : a;
  if (Array.isArray(a))
    return Array.isArray(a[0]) && (!b || a.length !== b.length)
      ? u < 1
        ? a
        : b
      : a.map((x, i) => (typeof x === 'number' ? lerp(x, b[i] ?? x, u) : Array.isArray(x) ? mix(x, b[i], u) : x));
  if (a && a.v && b && b.v) {
    // bezier paths
    if (a.v.length !== b.v.length) return u < 1 ? a : b;
    const f = (k) => a[k].map((q, i) => [lerp(q[0], b[k][i][0], u), lerp(q[1], b[k][i][1], u)]);
    return { c: a.c, v: f('v'), i: f('i'), o: f('o') };
  }
  return a;
}
const cub = (a, b, c0, d, t) => {
  const s = 1 - t;
  return s * s * s * a + 3 * s * s * t * b + 3 * s * t * t * c0 + t * t * t * d;
};
/* Point at a fraction of the arc length of a spatial segment, so speed follows the easing and not the handles. */
function along(a, b, u) {
  const p0 = a.v,
    p3 = b.v,
    p1 = p0.map((x, i) => x + (a.to?.[i] || 0)),
    p2 = p3.map((x, i) => x + (b.ti?.[i] || 0));
  const at = (t) => p0.map((_, i) => cub(p0[i], p1[i], p2[i], p3[i], t));
  const N = 40,
    L = [0];
  let q = p0;
  for (let i = 1; i <= N; i++) {
    const r = at(i / N);
    L.push(L[i - 1] + Math.hypot(r[0] - q[0], r[1] - q[1], (r[2] || 0) - (q[2] || 0)));
    q = r;
  }
  if (u <= 0 || u >= 1 || !L[N]) return mix(p0, p3, u);
  const want = u * L[N];
  let i = 1;
  while (i < N && L[i] < want) i++;
  return at((i - 1 + (want - L[i - 1]) / (L[i] - L[i - 1] || 1)) / N);
}
/* Orientation turns the short way round, on the arc between the two attitudes, instead of mixing its three angles. */
const quat = (v) => {
  const [a, b, c] = v.map((x) => (x * D2R) / 2),
    q = (p, r) => [
      p[3] * r[0] + p[0] * r[3] + p[1] * r[2] - p[2] * r[1],
      p[3] * r[1] - p[0] * r[2] + p[1] * r[3] + p[2] * r[0],
      p[3] * r[2] + p[0] * r[1] - p[1] * r[0] + p[2] * r[3],
      p[3] * r[3] - p[0] * r[0] - p[1] * r[1] - p[2] * r[2],
    ];
  return q(q([Math.sin(a), 0, 0, Math.cos(a)], [0, Math.sin(b), 0, Math.cos(b)]), [0, 0, Math.sin(c), Math.cos(c)]);
};
export function swing(a, b, u) {
  const p = quat(a),
    q = quat(b),
    d = p.reduce((s, x, i) => s + x * q[i], 0),
    k = Math.abs(d);
  let s0 = 1 - u,
    s1 = u;
  if (1 - k > 1e-5) {
    const w = Math.acos(k),
      n = Math.sin(w);
    s0 = Math.sin(s0 * w) / n;
    s1 = Math.sin(s1 * w) / n;
  }
  if (d < 0) s1 = -s1;
  const [x, y, z, w] = p.map((e, i) => e * s0 + q[i] * s1),
    g = (e) => {
      const r = e / D2R;
      return Math.abs(r) < 1e-9 ? 0 : (r + 360) % 360;
    };
  return [
    g(Math.atan2(2 * (w * x - y * z), 1 - 2 * (x * x + y * y))),
    g(Math.asin(clamp(2 * (w * y + x * z), -1, 1))),
    g(Math.atan2(2 * (w * z - x * y), 1 - 2 * (y * y + z * z))),
  ];
}
export function raw(P, t) {
  const k = P.k;
  if (!k || !k.length) return P.v;
  if (t <= k[0].t + 1e-6) return k[0].v;
  const N = k.length - 1;
  if (t >= k[N].t - 1e-6) return k[N].v;
  let lo = 0,
    hi = N;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (k[m].t <= t + 1e-6) lo = m;
    else hi = m;
  }
  const a = k[lo],
    b = k[hi];
  if (a.h || typeof a.v === 'string' || typeof a.v === 'boolean') return a.v;
  const u = bez(a.o[0], a.o[1], b.i[0], b.i[1], (t - a.t) / (b.t - a.t));
  return P.arc ? swing(a.v, b.v, u) : a.to || b.ti ? along(a, b, u) : mix(a.v, b.v, u);
}
let deep = 0;
const joined = (L, f) => [f(L.p.px, 'px'), f(L.p.py, 'py'), f(L.p.pz, 'pz')];
export function ev(P, t, L, C, key = '') {
  if (L && L.sep && P === L.p.position) return joined(L, (q, k) => ev(q, t, L, C, k));
  const v = raw(P, t);
  if (!P.x || P.xoff || deep > 10) return v;
  const e = compile(P.x),
    id = L.id + '|' + key;
  if (e.err) {
    S.err.set(id, e.err);
    return v;
  }
  deep++;
  try {
    const r = shape(e.run(host(P, v, t, L, C, key)), v);
    S.err.delete(id);
    return r;
  } catch (x) {
    S.err.set(id, x.message);
    return v;
  } finally {
    deep--;
  }
}
/* Make an expression's result fit the property it drives. */
function shape(r, v) {
  r = plain(r);
  if (Array.isArray(v)) {
    if (typeof r === 'number') return v.map((x, i) => (i < 2 || (v.length === 4 && i < 3) ? r : x));
    if (Array.isArray(r)) return v.map((x, i) => (Number.isFinite(+r[i]) ? +r[i] : x));
    return v;
  }
  if (typeof v === 'number') {
    r = +(Array.isArray(r) ? r[0] : r);
    return Number.isFinite(r) ? r : v;
  }
  if (typeof v === 'string') return typeof r === 'number' ? String(+r.toFixed(4)) : String(r);
  if (typeof v === 'boolean') return !!r;
  return v;
}

/* ---------- what an expression can see ---------- */
const ks = (P) => P.k || [];
const loop = (P, t, type, back) => {
  const k = ks(P);
  if (k.length < 2) return raw(P, t);
  type = plain(type) || 'cycle';
  const a = k[0].t,
    b = k[k.length - 1].t,
    d = b - a;
  if (back ? t >= a : t <= b) return raw(P, t);
  if (type === 'continue') {
    const e = 0.001,
      q = back ? a : b,
      v0 = raw(P, back ? q : q - e),
      v1 = raw(P, back ? q + e : q);
    return mix(v0, v1, (t - (back ? q : q - e)) / e);
  }
  const n0 = Math.floor((t - a) / d),
    u = mod(t - a, d);
  if (type === 'pingpong') return raw(P, n0 % 2 ? b - u : a + u);
  const v = raw(P, a + u);
  if (type !== 'offset') return v;
  const v0 = raw(P, a),
    v1 = raw(P, b);
  return Array.isArray(v) ? v.map((x, i) => x + n0 * (v1[i] - v0[i])) : v + n0 * (v1 - v0);
};
const vel = (P, t) => {
  const e = 0.005,
    a = raw(P, t - e),
    b = raw(P, t + e);
  return Array.isArray(a) ? a.map((x, i) => (b[i] - x) / (2 * e)) : (b - a) / (2 * e);
};
const keyRef = (P, i, L) => {
  const k = ks(P)[i - 1];
  if (!k) throw new Error('key ' + i);
  return new Ref(
    (n0) => ({ time: k.t + L.st, value: k.v, index: i })[n0],
    () => k.v,
  );
};
const nearest = (P, t, L) => {
  let b = 0,
    d = 1e9;
  ks(P).forEach((k, i) => {
    const e = Math.abs(k.t + L.st - t);
    if (e < d) {
      d = e;
      b = i + 1;
    }
  });
  return keyRef(P, b, L);
};
export const probe = { audio: () => 0, size: null }; // the media and render modules plug in here

function propRef(P, L, C, key, t) {
  const at = (q) => ev(P, plain(q) - L.st, L, C, key);
  return new Ref(
    (k) =>
      ({
        get value() {
          return at(t);
        },
        get velocity() {
          return vel(P, t - L.st);
        },
        get speed() {
          const v = vel(P, t - L.st);
          return Array.isArray(v) ? Math.hypot(...v) : Math.abs(v);
        },
        get numKeys() {
          return ks(P).length;
        },
        valueAtTime: at,
        velocityAtTime: (q) => vel(P, plain(q) - L.st),
        key: (i) => keyRef(P, plain(i), L),
        nearestKey: (q) => nearest(P, plain(q), L),
        loopOut: (ty) => loop(P, t - L.st, ty),
        loopIn: (ty) => loop(P, t - L.st, ty, 1),
        wiggle: (f, a) => wig(at(t), t, plain(f), plain(a), strSeed(L.id + key)),
      })[k],
    () => at(t),
  );
}
const wig = (v, t, f, a, seed, oct = 1, fall = 0.5) => {
  const w = (i) => {
    let s = 0,
      m = 1,
      q = f;
    for (let o = 0; o < oct; o++) {
      s += noise1(t * q + 100, seed + i * 97 + o * 13) * m;
      m *= fall;
      q *= 2;
    }
    return s;
  };
  return Array.isArray(v) ? v.map((x, i) => x + w(i) * (Array.isArray(a) ? (a[i] ?? 0) : a)) : v + w(0) * a;
};
const TRN = {
  anchorPoint: 'anchor',
  anchor: 'anchor',
  position: 'position',
  scale: 'scale',
  rotation: 'rotation',
  zRotation: 'rotation',
  xRotation: 'rx',
  yRotation: 'ry',
  orientation: 'ori',
  xPosition: 'px',
  yPosition: 'py',
  zPosition: 'pz',
  opacity: 'opacity',
  pointOfInterest: 'poi',
  zoom: 'zoom',
};
const TXN = { sourceText: 'text' };
function layerRef(L, C, t) {
  const pr = (k) => (L.p[k] ? propRef(L.p[k], L, C, k, t) : undefined);
  const tr = new Ref((k) => pr(TRN[k]));
  return new Ref((k) => {
    if (TRN[k]) return pr(TRN[k]);
    switch (k) {
      case 'transform':
        return tr;
      case 'name':
        return nameOf(L);
      case 'index':
        return layerIndex(L, C);
      case 'inPoint':
        return L.ip;
      case 'outPoint':
        return L.op;
      case 'startTime':
        return L.st;
      case 'width':
        return rawSize(L, C)[0];
      case 'height':
        return rawSize(L, C)[1];
      case 'hasParent':
        return !!L.parent;
      case 'parent':
        return L.parent && layer(L.parent, C) ? layerRef(layer(L.parent, C), C, t) : undefined;
      case 'text':
        return new Ref((q) => pr(TXN[q] || q));
      case 'content':
        return (q) => pr(plain(q));
      case 'effect':
        return (q) => {
          q = plain(q);
          const f =
            typeof q === 'number'
              ? L.fx[q - 1]
              : L.fx.find((f) => f.name === q) || L.fx.find((f) => FX[f.type] && (FX[f.type].n === q || f.type === q));
          if (!f) throw new Error('effect ' + q);
          const defs = FX[f.type].p;
          return (pp) => {
            pp = plain(pp);
            const d = typeof pp === 'number' ? defs[pp - 1] : defs.find((d) => d.k === pp || d.l === pp);
            if (!d) throw new Error('param ' + pp);
            return propRef(f.p[d.k], L, C, `fx:${f.id}:${d.k}`, t);
          };
        };
      case 'toComp':
      case 'toWorld':
        return (q) => {
          q = plain(q);
          const r = m4.p(world(L, C, t), q[0], q[1], q[2] || 0);
          return [r[0], r[1], r[2]];
        };
      case 'audioLevel':
        return () => probe.audio(L, t);
      case 'travel':
        return L.type === 'actor' ? probe.travel(L, C, t) : 0;
    }
  });
}
const compRef = (C, t) =>
  new Ref(
    (k) =>
      ({
        width: C.w,
        height: C.h,
        duration: C.dur,
        frameDuration: 1 / C.fps,
        numLayers: C.layers.length,
        name: C.name,
        layer: (q) => {
          q = plain(q);
          const l = typeof q === 'number' ? C.layers[q - 1] : C.layers.find((l) => nameOf(l) === q);
          if (!l) throw new Error('layer ' + q);
          return layerRef(l, C, t);
        },
      })[k],
  );
function host(P, v, lt, L, C, key) {
  let time = lt + L.st;
  const seed = strSeed(L.id + key);
  let rnd = rng(seed + Math.round(time * C.fps) * 7919);
  const self = () => layerRef(L, C, time);
  const T = {
    wiggle: (f, a, o, m, t) =>
      wig(
        v,
        t === undefined ? time : plain(t),
        plain(f),
        plain(a),
        seed,
        plain(o) || 1,
        m === undefined ? 0.5 : plain(m),
      ),
    loopOut: (ty) => loop(P, time - L.st, ty),
    loopIn: (ty) => loop(P, time - L.st, ty, 1),
    valueAtTime: (q) => raw(P, plain(q) - L.st),
    velocityAtTime: (q) => vel(P, plain(q) - L.st),
    key: (i) => keyRef(P, plain(i), L),
    nearestKey: (q) => nearest(P, plain(q), L),
    random: (a, b) => rnd(a, b),
    gaussRandom: (a, b) => {
      const u = Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(6.2831853 * rnd()) * 0.3 + 0.5;
      a = plain(a);
      b = plain(b);
      return a === undefined ? u : b === undefined ? a * u : lerp(a, b, u);
    },
    seedRandom: (s, still) => {
      rnd = rng(seed + plain(s) * 131 + (plain(still) ? 0 : Math.round(time * C.fps) * 7919));
      return 0;
    },
    posterizeTime: (f) => {
      f = plain(f);
      time = Math.floor(time * f + 1e-6) / f;
      v = raw(P, time - L.st);
      return 0;
    },
    timeToFrames: (q) => Math.round((q === undefined ? time : plain(q)) * C.fps),
    framesToTime: (q) => plain(q) / C.fps,
    audioLevel: (q) => {
      const l = q === undefined ? null : C.layers.find((l) => nameOf(l) === plain(q));
      return probe.audio(l, time, C);
    },
    comp: (q) => {
      const k = Object.values(S.P.comps).find((k) => k.name === plain(q));
      if (!k) throw new Error('comp ' + plain(q));
      return compRef(k, time);
    },
  };
  return (k) => {
    switch (k) {
      case 'time':
        return time;
      case 'value':
        return v;
      case 'thisComp':
        return compRef(C, time);
      case 'thisLayer':
        return self();
      case 'thisProperty':
        return propRef({ ...P, x: '' }, L, C, key, time);
      case 'numKeys':
        return ks(P).length;
      case 'velocity':
        return vel(P, time - L.st);
    }
    return T[k] || LIB[k] || self().get(k);
  };
}

/* ---------- transforms ---------- */
export function local(L, C, t) {
  const lt = t - L.st,
    p = L.p,
    g = (k) => ev(p[k], lt, L, C, k),
    a = g('anchor'),
    q = g('position'),
    s = g('scale');
  let r = g('rotation');
  if (L.orient && (L.sep ? ks(p.px).length + ks(p.py).length : ks(p.position).length) > 1) {
    const e = 0.5 / C.fps,
      A = ev(p.position, lt - e, L, C),
      B = ev(p.position, lt + e, L, C);
    if (Math.hypot(B[0] - A[0], B[1] - A[1]) > 1e-4) r += Math.atan2(B[1] - A[1], B[0] - A[0]) / D2R;
  }
  let m = m4.t(q[0], q[1], L.d3 ? q[2] || 0 : 0);
  if (L.d3) {
    const o = g('ori');
    if (o[0]) m = m4.mul(m, m4.rx(o[0] * D2R));
    if (o[1]) m = m4.mul(m, m4.ry(o[1] * D2R));
    if (o[2]) m = m4.mul(m, m4.rz(o[2] * D2R));
    const x = g('rx'),
      y = g('ry');
    if (x) m = m4.mul(m, m4.rx(x * D2R));
    if (y) m = m4.mul(m, m4.ry(y * D2R));
  }
  if (r) m = m4.mul(m, m4.rz(r * D2R));
  m = m4.mul(m, m4.s(s[0] / 100, s[1] / 100, L.d3 ? (s[2] ?? 100) / 100 : 1));
  return m4.mul(m, m4.t(-a[0], -a[1], L.d3 ? -(a[2] || 0) : 0));
}
/* A camera or a light carries its children along: its own place, looking the way it looks. */
function rigM(L, C, t) {
  const g = (k) => ev(L.p[k], t - L.st, L, C, k),
    p = g('position'),
    q = L.p.poi ? g('poi') : [p[0], p[1], p[2] + 1];
  let f = [0, 1, 2].map((i) => q[i] - (p[i] || 0));
  const l = Math.hypot(...f) || 1;
  f = f.map((x) => x / l);
  let r = [f[2], 0, -f[0]];
  const k = Math.hypot(...r);
  r = k > 1e-6 ? r.map((x) => x / k) : [1, 0, 0];
  const d = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]],
    m = [...r, 0, ...d, 0, ...f, 0, p[0], p[1], p[2] || 0, 1],
    a = L.type === 'camera' ? g('rotation') : 0;
  return a ? m4.mul(m, m4.rz(a * D2R)) : m;
}
export function parentWorld(L, C, t, guard = 0) {
  const P = L.parent && layer(L.parent, C);
  if (!P || P.type === 'audio' || guard > 23) return null;
  const m = placed(P) ? local(P, C, t) : rigM(P, C, t),
    up = parentWorld(P, C, t, guard + 1);
  return up ? m4.mul(up, m) : m;
}
export function world(L, C, t) {
  const m = local(L, C, t),
    p = parentWorld(L, C, t);
  return p ? m4.mul(p, m) : m;
}

/* The preview can look at the scene from the side instead of through its camera. Exports always use the camera. */
export const eye3 = { mode: 'cam', off: 0, k: 0.4, c: null };
export const VIEWS = {
  cam: 'Active camera',
  front: 'Front',
  back: 'Back',
  left: 'Left',
  right: 'Right',
  top: 'Top',
  bottom: 'Bottom',
  c1: 'Custom view 1',
  c2: 'Custom view 2',
};
const AXES = {
  front: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  back: [
    [-1, 0, 0],
    [0, 1, 0],
    [0, 0, -1],
  ],
  left: [
    [0, 0, -1],
    [0, 1, 0],
    [1, 0, 0],
  ],
  right: [
    [0, 0, 1],
    [0, 1, 0],
    [-1, 0, 0],
  ],
  top: [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ],
  bottom: [
    [1, 0, 0],
    [0, 0, 1],
    [0, -1, 0],
  ],
};
function sideView(C) {
  const c = eye3.c || [C.w / 2, C.h / 2, 0],
    z = zoom0(C),
    k = eye3.k;
  if (eye3.mode[0] === 'c') {
    const s = eye3.mode === 'c1' ? -1 : 1,
      D = (z / k) * 0.55,
      e = [c[0] + s * D * 0.62, c[1] - D * 0.5, c[2] - D * 0.75];
    return { ...camM(e, c, z, 0, C, true), eye: e, poi: c, zoom: z, aperture: 0, focus: z, side: 1 };
  }
  const [r, d, f] = AXES[eye3.mode],
    o = (v, q) => -(v[0] * c[0] + v[1] * c[1] + v[2] * c[2]) * k + q,
    F = 1e5; // no perspective: the last row is constant, the third still orders by depth
  return {
    M: [
      r[0] * k,
      d[0] * k,
      f[0],
      0,
      r[1] * k,
      d[1] * k,
      f[1],
      0,
      r[2] * k,
      d[2] * k,
      f[2],
      0,
      o(r, C.w / 2),
      o(d, C.h / 2),
      -(f[0] * c[0] + f[1] * c[1] + f[2] * c[2]) + F,
      1,
    ],
    r,
    d,
    f,
    eye: c.map((x, i) => x - f[i] * F),
    poi: c,
    zoom: k,
    aperture: 0,
    focus: z,
    ortho: 1,
    side: 1,
  };
}
/* Every light that shines at time t, in world space. */
export function lights(C, t) {
  const out = [];
  for (const L of C.layers) {
    if (L.type !== 'light' || !L.on || t < L.ip - 1e-6 || t >= L.op - 1e-6) continue;
    const lt = t - L.st,
      g = (k) => ev(L.p[k], lt, L, C, k),
      pw = parentWorld(L, C, t);
    let p = g('position'),
      q = g('poi');
    if (pw) {
      p = m4.p(pw, ...p).slice(0, 3);
      q = m4.p(pw, ...q).slice(0, 3);
    }
    let d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const l = Math.hypot(...d) || 1;
    d = d.map((x) => x / l);
    const c0 = g('lcol'),
      k = g('inten') / 100,
      half = (g('cone') / 2) * D2R;
    out.push({
      id: L.id,
      kind: L.li.kind,
      pos: p,
      poi: q,
      dir: d,
      col: [c0[0] * k, c0[1] * k, c0[2] * k],
      out: Math.cos(half),
      inn: Math.cos(half * (1 - (g('cfea') / 100) * 0.98)),
      fall: ['none', 'smooth', 'square'].indexOf(L.li.fall),
      rad: g('frad'),
      dis: g('fdis'),
      shadows: LS(L),
      dark: g('sdark') / 100,
      diff: g('sdiff'),
      half,
    });
  }
  return out;
}

/* The camera as a matrix from world space to homogeneous composition pixels. Which camera is on is decided at the moment `on`: the instants that motion blur mixes around a picture all belong to that picture's camera. */
export function camera(C, t, on = t) {
  if (eye3.mode !== 'cam' && !eye3.off && C.id === S.P.cur) return sideView(C);
  const K = C.layers.find((l) => l.type === 'camera' && l.on && on >= l.ip && on < l.op),
    z = zoom0(C);
  if (!K)
    return {
      M: camM([C.w / 2, C.h / 2, -z], [C.w / 2, C.h / 2, 0], z, 0, C),
      eye: [C.w / 2, C.h / 2, -z],
      zoom: z,
      aperture: 0,
      focus: z,
    };
  const lt = t - K.st,
    g = (k) => ev(K.p[k], lt, K, C, k);
  let eye = g('position'),
    poi = g('poi');
  const pw = parentWorld(K, C, t);
  if (pw) {
    eye = m4.p(pw, ...eye).slice(0, 3);
    poi = m4.p(pw, ...poi).slice(0, 3);
  }
  const zm = g('zoom'),
    r = camM(eye, poi, zm, g('rotation') * D2R, C, true);
  return { ...r, eye, poi, zoom: zm, aperture: g('aperture'), focus: g('focus'), layer: K };
}
function camM(e, p, zm, roll, C, full) {
  let f = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
  const fl = Math.hypot(...f) || 1;
  f = f.map((x) => x / fl);
  if (fl < 1e-3) f = [0, 0, 1];
  let r = [f[2], 0, -f[0]];
  const rl = Math.hypot(...r);
  r = rl < 1e-6 ? [1, 0, 0] : r.map((x) => x / rl); // down(0,1,0) x forward
  let d = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
  if (roll) {
    const c0 = Math.cos(roll),
      s0 = Math.sin(roll),
      R = r.map((x, i) => x * c0 + d[i] * s0),
      D = d.map((x, i) => x * c0 - r[i] * s0);
    r = R;
    d = D;
  }
  const X = r.map((x, i) => zm * x + (C.w / 2) * f[i]),
    Y = d.map((x, i) => zm * x + (C.h / 2) * f[i]),
    o = (v) => -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]);
  const M = [X[0], Y[0], f[0], f[0], X[1], Y[1], f[1], f[1], X[2], Y[2], f[2], f[2], o(X), o(Y), o(f), o(f)];
  return full ? { M, r, d, f } : M;
}
/* Layer units -> homogeneous composition pixels. */
export const toComp = (L, C, t, cam) => {
  const w = world(L, C, t);
  return L.d3 ? m4.mul((cam || camera(C, t)).M, w) : w;
};
export function hit(L, C, t, x, y) {
  const h = invH(plane(toComp(L, C, t)));
  return h ? applyH(h, x, y) : null;
}

/* Composition time -> source time for footage and nested compositions. */
export const srcDur = (L) => (L.type === 'comp' ? S.P.comps[L.src]?.dur || 0 : asset(L.src)?.dur || 0);
export function srcTime(L, C, t) {
  const lt = t - L.st;
  if (L.remap && L.p.remap) return ev(L.p.remap, lt, L, C, 'remap');
  const s = (lt * (L.speed ?? 100)) / 100;
  return L.rev ? srcDur(L) - s : s;
}

/* ---------- editing ---------- */
const sortK = (P) => P.k.sort((a, b) => a.t - b.t);
export const near = (P, lt, fps) => (P.k || []).find((k) => Math.abs(k.t - lt) < 0.5 / fps);
const HOLD = { e: 1, b: 1, str: 1, layer: 1, asset: 1, curve: 1 }; // choices and switches jump, they never blend
export const newKey = (t, v, d) => {
  const e = S.autoEase ? EASES.ease : EASES.linear,
    k = { id: uid(), t, v: copy(v), o: [...e[0]], i: [...e[1]] };
  if (d && HOLD[d.t]) k.h = 1;
  return k;
};
export function setVal(L, path, v, t = S.time, C = comp()) {
  if (path === 'position' && L.sep) {
    const o = getRaw(L, path, t);
    ['px', 'py', 'pz'].forEach((k, i) => {
      if (Math.abs((v[i] || 0) - o[i]) > 1e-9) setVal(L, k, v[i] || 0, t, C);
    });
    return;
  }
  const q = find(L, path);
  if (!q) return;
  const P = q.p;
  if (!P.k) {
    P.v = copy(v);
    return;
  }
  const lt = snapT(t, C.fps) - L.st,
    k = near(P, lt, C.fps);
  if (k) k.v = copy(v);
  else {
    P.k.push(newKey(lt, v, q.d));
    sortK(P);
  }
}
export const getVal = (L, path, t = S.time, C = comp()) => {
  const q = find(L, path);
  return q ? ev(q.p, t - L.st, L, C, path) : undefined;
};
export const getRaw = (L, path, t = S.time) => {
  if (path === 'position' && L.sep) return joined(L, (q) => raw(q, t - L.st));
  const q = find(L, path);
  return q ? raw(q.p, t - L.st) : undefined;
};
export function toggleAnim(L, path, t = S.time, C = comp()) {
  const { p: P, d } = find(L, path);
  if (P.k) {
    P.v = copy(raw(P, t - L.st));
    P.k.forEach((k) => S.keys.delete(k.id));
    delete P.k;
  } else P.k = [newKey(snapT(t, C.fps) - L.st, P.v, d)];
}
export function toggleKey(L, path, t = S.time, C = comp()) {
  const { p: P, d } = find(L, path),
    lt = snapT(t, C.fps) - L.st;
  if (!P.k) return toggleAnim(L, path, t, C);
  const k = near(P, lt, C.fps);
  if (k) dropKey(P, k);
  else {
    P.k.push(newKey(lt, raw(P, lt), d));
    sortK(P);
  }
}
export function dropKey(P, k) {
  P.k = P.k.filter((x) => x !== k);
  S.keys.delete(k.id);
  if (!P.k.length) {
    P.v = copy(k.v);
    delete P.k;
  }
}
export function selKeys() {
  const r = [];
  for (const L of comp().layers)
    eachProp(L, (P, path, d) => {
      for (const k of ks(P)) if (S.keys.has(k.id)) r.push({ L, P, path, d, k });
    });
  return r;
}
/* After keys move in time: sort, and let a moved key replace one it lands on. */
export function settleKeys(moved, fps) {
  for (const P of new Set(moved.map((m) => m.P))) {
    sortK(P);
    const keep = [];
    for (const k of P.k) {
      const q = keep[keep.length - 1];
      if (q && Math.abs(q.t - k.t) < 0.4 / fps) {
        if (S.keys.has(k.id)) keep[keep.length - 1] = k;
      } else keep.push(k);
    }
    P.k = keep;
  }
}
export function easeKeys(name) {
  const e = EASES[name],
    a = selKeys();
  for (const { k } of a) {
    if (name === 'hold') {
      k.h = 1;
      continue;
    }
    delete k.h;
    k.o = [...e[0]];
    k.i = [...e[1]];
  }
  return a.length;
}

export function addLayer(L, C = comp(), at) {
  if (at === undefined) {
    const s = sel1();
    at = s ? C.layers.indexOf(s) : 0;
  }
  if (L.type === 'camera' || L.type === 'light') at = 0;
  C.layers.splice(Math.max(0, at), 0, L);
  S.sel = [L.id];
  S.fx = null;
  S.mask = null;
  return L;
}
export function removeLayers(ids, C = comp()) {
  C.layers = C.layers.filter((l) => !ids.includes(l.id));
  for (const l of C.layers) {
    if (ids.includes(l.parent)) l.parent = null;
    if (l.matte && ids.includes(l.matte.id)) l.matte = null;
  }
  S.sel = S.sel.filter((i) => !ids.includes(i));
}
export function dupLayers(ids, C = comp()) {
  const map = {},
    out = [];
  for (const id of ids) {
    const i = C.layers.findIndex((l) => l.id === id);
    if (i < 0) continue;
    const q = reid(copy(C.layers[i]));
    map[id] = q.id;
    C.layers.splice(i, 0, q);
    out.push(q);
  }
  for (const l of out) {
    for (const k of ['a', 'b']) if (l.type === 'trans' && map[l[k]]) l[k] = map[l[k]];
    if (map[l.parent]) l.parent = map[l.parent];
    if (l.matte && map[l.matte.id]) l.matte.id = map[l.matte.id];
  }
  S.sel = out.map((l) => l.id);
  return out;
}
export function reid(L) {
  L.id = uid();
  eachProp(L, (P) => {
    if (P.k) for (const k of P.k) k.id = uid();
  });
  return L;
}
export function splitLayer(L, t, C = comp()) {
  if (L.type === 'trans' || t <= L.ip + 1e-4 || t >= L.op - 1e-4) return null;
  const q = reid(copy(L));
  L.op = t;
  q.ip = t;
  for (const T of C.layers) if (T.type === 'trans' && T.a === L.id) T.a = q.id;
  C.layers.splice(C.layers.indexOf(L), 0, q);
  S.sel = [q.id];
  return q;
}
export const isChild = (id, of, C = comp()) => {
  let l = layer(id, C),
    g = 0;
  while (l && g++ < 50) {
    if (l.id === of) return true;
    l = l.parent && layer(l.parent, C);
  }
  return false;
};
/* Move a layer without touching its animation: every keyframe gets the same shift. */
export function shiftPos(L, d) {
  if (L.sep)
    ['px', 'py', 'pz'].forEach((k, i) => {
      const P = L.p[k];
      if (P.k) for (const q of P.k) q.v += d[i] || 0;
      else P.v += d[i] || 0;
    });
  else if (L.p.position.k) for (const k of L.p.position.k) k.v = k.v.map((x, i) => x + (d[i] || 0));
  else L.p.position.v = L.p.position.v.map((x, i) => x + (d[i] || 0));
}
/* Split position into X, Y and Z, or join them again. */
export function separate(L, on) {
  if (!!L.sep === !!on || !L.p.position) return;
  const P = L.p.position,
    D = ['px', 'py', 'pz'];
  if (on) {
    D.forEach((k, i) => {
      L.p[k] = { v: P.v[i] || 0 };
      if (P.k) L.p[k].k = P.k.map((q) => ({ ...copy(q), id: uid(), v: q.v[i] || 0, to: undefined, ti: undefined }));
    });
    delete P.k;
    delete P.x;
    L.sep = true;
    return;
  }
  const all = [...new Set(D.flatMap((k) => ks(L.p[k]).map((q) => +q.t.toFixed(5))))].sort((a, b) => a - b),
    at = (t) => D.map((k) => raw(L.p[k], t)),
    lead = (t) => D.map((k) => ks(L.p[k]).find((q) => Math.abs(q.t - t) < 1e-4)).find(Boolean);
  P.v = at(0);
  if (all.length)
    P.k = all.map((t) => {
      const q = lead(t);
      return { id: uid(), t, v: at(t), o: [...q.o], i: [...q.i], ...(q.h ? { h: 1 } : {}) };
    });
  for (const k of D) delete L.p[k];
  delete L.sep;
}
/* Re-parent without a visible jump (exact for 2D; close enough for 3D rotations about one axis). */
export function setParent(L, pid, C = comp(), t = S.time) {
  if (pid && isChild(pid, L.id, C)) return false;
  if (L.type === 'camera' || L.type === 'light') {
    L.parent = pid || null;
    return true;
  }
  const W = world(L, C, t);
  L.parent = pid || null;
  const pw = parentWorld(L, C, t),
    inv = pw ? m4.inv(pw) : m4.id();
  if (!inv) return true;
  const m = m4.mul(inv, W),
    a = ev(L.p.anchor, t - L.st, L, C),
    q = m4.p(m, a[0], a[1], L.d3 ? a[2] || 0 : 0);
  const old = getRaw(L, 'position', t),
    dp = [q[0] - old[0], q[1] - old[1], q[2] - (old[2] || 0)],
    bump = (v) => v.map((x, i) => x + (dp[i] || 0));
  shiftPos(L, dp);
  const sx = Math.hypot(m[0], m[1], m[2]) * 100,
    sy = Math.hypot(m[4], m[5], m[6]) * 100,
    det = m[0] * m[5] - m[1] * m[4];
  if (!L.p.scale.k) L.p.scale.v = [sx, det < 0 ? -sy : sy, L.p.scale.v[2]];
  if (!L.p.rotation.k && !L.d3) L.p.rotation.v = Math.atan2(m[1], m[0]) / D2R;
  return true;
}
export function precompose(name, C = comp()) {
  const ls = selLayers();
  if (!ls.length) return null;
  const ids = ls.map((l) => l.id),
    at = C.layers.indexOf(ls[0]);
  const N = newComp({ name, w: C.w, h: C.h, fps: C.fps, dur: C.dur, bg: [0, 0, 0, 0], mb: copy(C.mb), layers: ls });
  S.P.comps[N.id] = N;
  const L = newLayer('comp', C, {
    src: N.id,
    ip: Math.min(...ls.map((l) => l.ip)),
    op: Math.max(...ls.map((l) => l.op)),
    mb: ls.some((l) => l.mb),
  });
  C.layers = C.layers.filter((l) => !ids.includes(l.id));
  for (const l of ls) if (l.parent && !ids.includes(l.parent)) l.parent = null;
  for (const l of C.layers) {
    if (ids.includes(l.parent)) l.parent = L.id;
    if (l.matte && ids.includes(l.matte.id)) l.matte = null;
  }
  C.layers.splice(at, 0, L);
  S.sel = [L.id];
  return L;
}
export const usesComp = (id, inside) => {
  const C = S.P.comps[id];
  return id === inside || (!!C && C.layers.some((l) => l.type === 'comp' && usesComp(l.src, inside)));
};

/* Projects saved by an earlier version get the settings that did not exist yet. */
export function upgrade(P) {
  for (const q of Object.values(P.plug || {}))
    try {
      install(q);
    } catch (e) {
      console.warn(q.name, e);
    }
  const keep = S.P;
  S.P = P;
  try {
    for (const C of Object.values(P.comps)) {
      C.mb ||= { angle: 180, n: 12 };
      C.markers ||= [];
      for (const L of C.layers) {
        L.masks ||= [];
        L.fx ||= [];
        if (L.type === 'text') L.anim ||= [];
        for (const g of groups(L, true)) {
          const [w, h] = rawSize(L, C),
            box = g.id === 'fx' ? { x: 0, y: 0, w: w || C.w, h: h || C.h } : L;
          for (const d of g.defs) {
            if (!g.p[d.k]) g.p[d.k] = { v: copy(d.was ?? (typeof d.d === 'function' ? d.d(box, C) : d.d)) };
            if (d.arc) g.p[d.k].arc = 1;
          }
        }
      }
    }
  } finally {
    S.P = keep;
  }
  return P;
}

/* ---------- history ---------- */
const H = { u: [], r: [], cur: '' };
export const hist = {
  get canUndo() {
    return H.u.length > 0;
  },
  get canRedo() {
    return H.r.length > 0;
  },
};
export function setProject(P) {
  S.P = upgrade(P);
  H.u.length = H.r.length = 0;
  H.cur = JSON.stringify(P);
  S.sel = [];
  S.keys.clear();
  S.open.clear();
  S.err.clear();
  S.time = 0;
  S.fx = S.mask = S.prop = null;
  bus.emit('project');
  bus.emit('change');
}
/* Transitions stay on the cut they belong to when a clip is moved, and go when their clips are gone. */
function tie(P) {
  for (const C of Object.values(P.comps)) {
    if (!C.layers.some((l) => l.type === 'trans')) continue;
    const by = new Map(C.layers.map((l) => [l.id, l]));
    C.layers = C.layers.filter((T) => {
      if (T.type !== 'trans') return true;
      if (!by.has(T.a)) T.a = null;
      if (!by.has(T.b)) T.b = null;
      if (!T.a && !T.b) return false;
      const at = T.b ? by.get(T.b).ip : by.get(T.a).op,
        d = at - (T.at ?? at);
      if (Math.abs(d) > 1e-6) {
        T.ip += d;
        T.op += d;
        T.st += d;
      }
      T.at = at;
      return true;
    });
  }
}
/* The moment a clip shows while a transition reaches beyond its own edges: scenes hold their last frame, footage runs on. */
export const hold = (L, C, t) => (L.type === 'comp' ? clamp(t, L.ip, Math.max(L.ip, L.op - 1 / C.fps)) : t);
/* Posterize time on an adjustment layer holds everything under it: where that layer sits, and the moment shown below it. */
export function heldAt(C, t) {
  const i = C.layers.findIndex(
    (l) =>
      l.type === 'adjust' &&
      l.on &&
      t >= l.ip - 1e-6 &&
      t < l.op - 1e-6 &&
      l.fx.some((f) => f.on && f.type === 'posterT'),
  );
  if (i < 0) return null;
  const L = C.layers[i],
    q = L.fx.find((f) => f.on && f.type === 'posterT'),
    r = ev(q.p.fps, t - L.st, L, C);
  return { i, t: L.st + Math.floor((t - L.st) * r + 1e-6) / r };
}
export const cutsAt = (C, t) =>
  C.layers.filter((l) => l.type === 'trans' && l.on && t >= l.ip - 1e-6 && t < l.op - 1e-6);
export function commit() {
  tie(S.P);
  S.sel = S.sel.filter((i) => layer(i, comp()));
  let s = JSON.stringify(S.P);
  if (s !== H.cur) {
    if (S.P.sample) {
      delete S.P.sample;
      s = JSON.stringify(S.P);
    }
    H.u.push(H.cur);
    if (H.u.length > 150) H.u.shift();
    H.r.length = 0;
    H.cur = s;
    bus.emit('commit');
  }
  bus.emit('change');
}
function step(from, to) {
  if (!from.length) return false;
  to.push(H.cur);
  H.cur = from.pop();
  const cur = S.P.cur;
  S.P = JSON.parse(H.cur);
  if (S.P.comps[cur]) S.P.cur = cur;
  const C = comp();
  S.sel = S.sel.filter((i) => layer(i, C));
  S.time = clamp(S.time, 0, C.dur);
  S.err.clear();
  bus.emit('commit');
  bus.emit('change');
  return true;
}
export const undo = () => step(H.u, H.r),
  redo = () => step(H.r, H.u);
export const revert = () => {
  S.P = JSON.parse(H.cur);
  bus.emit('change');
};
