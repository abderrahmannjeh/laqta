// Panels for the tools and for effects that need more than sliders: pins, strokes, trackers, the roto brush.
import { S, bus, comp, layer, commit, showName, visual, PIN } from './model.js';
import { h } from './util.js';
import { btn, icon, num, slider, colour, choice, toggle, toast } from './widgets.js';
import { stepCel, repeatCel } from './onion.js';
import { kit, PAINT, readOutline } from './tools.js';
import { pickColour, redraw } from './viewer.js';
import { rotoSpread, covered } from './roto.js';
import { stabilize, trackPlane, attach, trackCamera, placeAt } from './track.js';
import { T, words } from './text.js';

words({
  brushS: 'Brush',
  stampS: 'Clone stamp',
  eraserS: 'Eraser',
  rotoS: 'Roto brush',
  pinS: 'Puppet pins',
  kSize: 'Size',
  kHard: 'Hardness',
  kOp: 'Opacity',
  kCol: 'Colour',
  kDur: 'Lasts',
  durAll: 'Whole layer',
  durFrame: 'This frame',
  durSome: 'Some frames',
  durWrite: 'Writes itself on',
  kFrames: 'Frames',
  kOn: 'Seconds',
  rotoAdd: 'Subject',
  rotoSub: 'Background',
  rotoH: 'Paint over the subject. Hold Alt to mark background.',
  rotoF: 'Forward',
  rotoB: 'Backward',
  rotoC: 'Clear',
  rotoN: 'frames cut out',
  rotoP: 'Carry the cut-out through the clip',
  stampH: 'Alt-click to choose what to copy, then paint.',
  pinPos: 'Position',
  pinAdv: 'Bend',
  pinStarch: 'Starch',
  pinOver: 'Overlap',
  pinK: 'Pin type',
  pinAdd: 'Add pins',
  pinRe: 'Read the outline again',
  pinH: 'Click the layer to add a pin; drag pins to bend it.',
  strokes: 'strokes',
  strokeC: 'Remove all strokes',
  paintGo: 'Paint',
  analyse: 'Analyse the clip',
  again: 'Analyse again',
  solveB: 'Solve the camera',
  solveE: 'Average error',
  pickPts: 'Click points in the picture, then add something there.',
  atText: 'Text',
  atSolid: 'Solid',
  atNull: 'Null',
  atShadow: 'Shadow catcher',
  ptsN: 'points chosen',
  planeH: 'Put the four corners on a flat surface, then track.',
  planeGo: 'Track forward',
  planeOn: 'Attach layer',
  chooseL: 'Choose a layer…',
});
let R = null;
export const mountKit = (r) => {
  R = r;
};
const row = (label, ...w) => h('div.prow.pl0', null, h('i.k0'), h('span.pl', null, label), h('div.pf', null, w)),
  val = (k, o) => {
    const q = {
      get: () => kit[k],
      set: (v) => {
        kit[k] = v;
        redraw();
      },
      ...o,
    };
    return o.sl ? [slider(q), num(q)] : [num(q)];
  },
  seg = (get, set, opts) =>
    h(
      'div.seg',
      null,
      opts.map(([v, l]) =>
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(get() === v),
            onclick: (e) => {
              set(v);
              e.currentTarget.parentElement
                .querySelectorAll('button')
                .forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
              redraw();
            },
          },
          l,
        ),
      ),
    ),
  wide = (ic, l, f, o = {}) =>
    h('button.sec.sm.wide', { type: 'button', disabled: !!o.dis, id: o.id, onclick: f }, icon(ic, 15), l),
  run = (f) =>
    Promise.resolve()
      .then(f)
      .catch((e) => {
        console.error(e);
        toast(e.message, 'bad');
      });

/* Settings of the active tool, shown above everything else. */
export function toolPanel() {
  const t = S.tool,
    size = row(T('kSize'), ...val('size', { min: 1, max: 1000, slMax: 300, sl: 1, unit: 'px', label: T('kSize') }));
  if (PAINT.includes(t))
    return [
      T({ brush: 'brushS', stamp: 'stampS', eraser: 'eraserS' }[t]),
      [
        size,
        row(T('kHard'), ...val('hard', { min: 0, max: 100, sl: 1, unit: '%', label: T('kHard') })),
        row(T('kOp'), ...val('op', { min: 1, max: 100, sl: 1, unit: '%', label: T('kOp') })),
        t === 'brush'
          ? row(
              T('kCol'),
              colour({
                get: () => kit.col,
                set: (v) => {
                  kit.col = v;
                  redraw();
                },
                label: T('kCol'),
                pick: pickColour,
              }),
            )
          : '',
        row(
          T('kDur'),
          choice({
            get: () => kit.dur,
            set: (v) => {
              kit.dur = v;
              bus.emit('select2');
            },
            options: [
              ['all', T('durAll')],
              ['frame', T('durFrame')],
              ['some', T('durSome')],
              ['write', T('durWrite')],
              ['cel', T('durCel')],
            ],
            label: T('kDur'),
            id: 'k-dur',
          }),
        ),
        kit.dur === 'cel'
          ? h(
              'div',
              null,
              row(T('celN'), ...val('cel', { min: 1, max: 48, int: 1, unit: T('kFrames').toLowerCase() })),
              row(
                T('celO'),
                toggle({
                  get: () => kit.onion,
                  set: (v) => {
                    kit.onion = v;
                    redraw();
                  },
                  label: T('celO'),
                }),
              ),
              h(
                'div.brow',
                null,
                wide('prevf', T('celP'), () => stepCel(-1), { id: 'k-prev' }),
                wide('nextf', T('celX'), () => stepCel(1), { id: 'k-next' }),
              ),
              h('div.brow', null, wide('copy', T('celC'), repeatCel, { id: 'k-again' })),
              h('p.hint', null, T('celH')),
            )
          : '',
        kit.dur === 'some' ? row(T('kFrames'), ...val('frames', { min: 1, max: 9999, int: 1 })) : '',
        kit.dur === 'write' ? row(T('kOn'), ...val('on', { min: 0.05, max: 60, step: 0.05, unit: 's' })) : '',
        t === 'stamp' ? h('p.hint', null, T('stampH')) : '',
      ],
    ];
  if (t === 'roto')
    return [
      T('rotoS'),
      [
        row(
          T('kCol'),
          seg(
            () => kit.bg,
            (v) => (kit.bg = v),
            [
              [false, T('rotoAdd')],
              [true, T('rotoSub')],
            ],
          ),
        ),
        size,
        h('p.hint', null, T('rotoH')),
      ],
    ];
  if (t === 'pin')
    return [
      T('pinS'),
      [
        row(
          T('pinK'),
          choice({
            get: () => kit.pin,
            set: (v) => {
              kit.pin = v;
            },
            options: [
              ['pos', T('pinPos')],
              ['adv', T('pinAdv')],
              ['starch', T('pinStarch')],
              ['over', T('pinOver')],
            ],
            label: T('pinK'),
          }),
        ),
        h('p.hint', null, T('pinH')),
      ],
    ];
  return null;
}
/* Extra rows under an effect. rows(defs, prefix) draws ordinary property rows. */
export function fxExtra(L, f, rows, acts) {
  const C = comp();
  if (f.type === 'puppet')
    return [
      ...f.pins.map((q, i) =>
        h(
          'div.item.pinr' + (kit.sel === q.id ? '.on' : ''),
          {
            onpointerdown: () => {
              if (kit.sel !== q.id) {
                kit.sel = q.id;
                redraw();
              }
            },
          },
          h(
            'div.ih',
            null,
            icon('pin', 14),
            h('b', null, q.name),
            btn(
              'trash',
              T('del'),
              () => {
                f.pins.splice(i, 1);
                commit();
              },
              { size: 14 },
            ),
          ),
          rows(PIN[q.kind], `pin:${q.id}:`),
        ),
      ),
      h(
        'div.brow',
        null,
        wide('pin', T('pinAdd'), () => {
          S.fx = f.id;
          acts.tool('pin');
        }),
        wide('undo', T('pinRe'), () => {
          readOutline(L, f);
          commit();
        }),
      ),
    ];
  if (f.type === 'paint')
    return [
      h('p.hint', null, `${f.strokes.length} ${T('strokes')}`),
      h(
        'div.brow',
        null,
        wide('brush', T('paintGo'), () => {
          S.fx = f.id;
          acts.tool('brush');
        }),
        wide(
          'trash',
          T('strokeC'),
          () => {
            f.strokes = [];
            commit();
          },
          { dis: !f.strokes.length },
        ),
      ),
    ];
  if (f.type === 'roto') {
    const n = covered(f);
    return [
      h('p.hint', null, n ? `${n} ${T('rotoN')}` : T('rotoH')),
      h(
        'div.brow',
        null,
        wide('roto', T('rotoS'), () => {
          S.fx = f.id;
          acts.tool('roto');
        }),
        wide(
          'trash',
          T('rotoC'),
          () => {
            f.strokes = [];
            f.seg = '';
            delete f.base;
            commit();
          },
          { dis: !n },
        ),
      ),
      n ? h('p.hint', null, T('rotoP')) : '',
      n
        ? h(
            'div.brow',
            null,
            wide('prevf', T('rotoB'), () => run(() => rotoSpread(L, f, R, -1)), { id: 'roto-back' }),
            wide('nextf', T('rotoF'), () => run(() => rotoSpread(L, f, R, 1)), { id: 'roto-fwd' }),
          )
        : '',
    ];
  }
  if (f.type === 'stab')
    return [wide('track', T(f.mo ? 'again' : 'analyse'), () => run(() => stabilize(L, R)), { id: 'stab-go' })];
  if (f.type === 'camtrack') {
    const n = S.pts?.length || 0;
    return [
      wide('camera', T('solveB'), () => run(() => trackCamera(L, R)), { id: 'cam-go' }),
      f.sol ? h('p.hint', null, `${T('solveE')}: ${f.sol.err} px · ${f.sol.p.length} pts`) : '',
      f.sol ? h('p.hint', null, n ? `${n} ${T('ptsN')}` : T('pickPts')) : '',
      f.sol && n
        ? h(
            'div.brow',
            null,
            [
              ['text', 'text', 'atText'],
              ['solid', 'solid', 'atSolid'],
              ['null', 'null', 'atNull'],
              ['shadow', 'layers', 'atShadow'],
            ].map(([k, i, l]) => wide(i, T(l), () => placeAt(L, f, k), { id: 'at-' + k })),
          )
        : '',
    ];
  }
  if (f.type === 'planar') {
    const o = C.layers.filter((l) => l !== L && visual(l) && l.type !== 'adjust' && l.type !== 'model');
    return [
      h('p.hint', null, T('planeH')),
      wide('track', T('planeGo'), () => run(() => trackPlane(L, f, R)), { id: 'plane-go' }),
      row(
        T('planeOn'),
        choice({
          get: () => '',
          set: (v) => {
            const N = layer(v, C);
            if (N) attach(L, f, N);
          },
          options: [['', T('chooseL')], ...o.map((l) => [l.id, showName(l)])],
          label: T('planeOn'),
          id: 'plane-on',
        }),
      ),
    ];
  }
  return [];
}
