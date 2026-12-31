// Start-up: builds the window, wires the panels together, keyboard, drag and drop, session restore.
import {
  S,
  bus,
  comp,
  layer,
  selLayers,
  sel1,
  eye3,
  VIEWS,
  placed,
  commit,
  undo,
  redo,
  hist,
  addLayer,
  newLayer,
  newFx,
  newMask,
  setProject,
  setVal,
  getVal,
  getRaw,
  visual,
  asset,
  removeLayers,
  reid,
  zoom0,
  rawSize,
  srcTime,
  selKeys,
  easeKeys,
  typeName,
} from './model.js';
import { h, $, $$, clamp, copy, timecode, isTyping, uid } from './util.js';
import { btn, icon, logo, menu, closeMenu, toast, choice, press, forgetTokens, num } from './widgets.js';
import { Renderer, bounds } from './render.js';
import { media } from './media.js';
import {
  mountViewer,
  view,
  redraw,
  fit,
  setZoom,
  scale,
  selectLayer,
  deleteVertex,
  endPen,
  penActive,
  centreAnchor,
} from './viewer.js';
import {
  mountTimeline,
  split,
  dup,
  del,
  pre,
  trimTo,
  jumpKey,
  reveal,
  mark,
  work,
  copyKeys,
  pasteKeys,
  nudgeKeys,
  renameSel,
  keyMenu,
} from './timeline.js';
import { mountProps, trMenu, addMask, render as renderProps } from './props.js';
import { mountLibrary, openTab, bring, addComp, render as renderLib, applyMotion } from './library.js';
import { CHIPS } from './cinema.js';
import { newDialog, exportDialog, keysDialog, aboutDialog, saveProject, savePicture, guard } from './dialogs.js';
import { player, toggle, seek, play, pause, setVolume } from './play.js';
import {
  loadPlugins,
  openProject,
  autosave,
  restore,
  saveNow,
  load,
  tidy,
  importFiles,
  store,
  downloads,
} from './files.js';
import { assistMenu } from './assist.js';
import { queue, queueDialog } from './queue.js';
import { desk } from './desk.js';
import { mountRam, preview, caching } from './ram.js';
import { canTrace, traceShapes, traceMasks } from './trace.js';
import { overlays, anyOver, mountScopes } from './rulers.js';
import { saveMine, loadMine } from './mine.js';
import { install } from './isf.js';
import { ACCEPT, OPEN, takeDocs, isDoc, dropped, isDrawing, toShapes } from './imports.js';
import { autoFilm } from './autofilm.js';
import { demo, GROUPS } from './presets.js';
import { trackLayer, stabilize, trackCamera, startPlane } from './track.js';
import { mountTools, removePin, kit, PAINT } from './tools.js';
import { mountKit } from './kit.js';
import { SHAPES } from './shapes.js';
import { T, lang, rtl, LANGS, words } from './text.js';

words({
  tBrush: 'Brush, clone stamp, eraser (Ctrl B)',
  tRotoT: 'Roto brush (W)',
  tPin: 'Puppet pin (Ctrl P)',
  tSelect: 'Select and move (V)',
  tHand: 'Hand (H)',
  tAnchor: 'Anchor point (Y)',
  tPen: 'Pen: path or mask (G)',
  tShape: 'Shape or mask (Q)',
  tText: 'Text (X)',
  asShape: 'Shape',
  asMask: 'Mask',
  undo: 'Undo (Ctrl Z)',
  redo: 'Redo (Ctrl Shift Z)',
  menuT: 'Menu',
  openP: 'Open project…',
  saveP: 'Save project',
  imp: 'Import files…',
  demoP: 'Open the sample project',
  install: 'Install as a desktop app',
  playT: 'Play (Space)',
  prevF: 'Previous frame',
  nextF: 'Next frame',
  toA: 'To start',
  toB: 'To end',
  loopT: 'Loop playback',
  soundT: 'Sound',
  guidesT: 'Guides',
  alphaT: 'Show transparency',
  stillT: 'Save this frame as a picture',
  zoomV: 'Zoom',
  fitV: 'Fit',
  qualV: 'Preview quality',
  qAuto: 'Auto res',
  qFull: 'Full res',
  qHalf: 'Half res',
  qQuart: 'Quarter res',
  aLight: 'Light',
  viewV: '3D view',
  view3: '3D view',
  aText: 'Text',
  aShape: 'Shape',
  aSolid: 'Solid colour',
  aGrad: 'Gradient background',
  aAdj: 'Adjustment layer',
  aNull: 'Null object',
  aCam: '3D camera',
  aPart: 'Particles',
  aNoise: 'Smoke and clouds',
  aSpec: 'Audio spectrum',
  aMedia: 'Video, picture or sound…',
  aReady: 'From the Cinema library',
  aScene: 'Scene from this project',
  aPen: 'Draw with the pen',
  tabTime: 'Timeline',
  tabProps: 'Properties',
  tabLib: 'Library',
  add: 'Add',
  projN: 'Project name',
  pasteL: 'Paste',
  copyL: 'Copy',
  motion: 'Add motion',
  toShapes: 'Convert to shapes',
  saveAsP: 'Save as…',
  lookM: 'Appearance',
  lookD: 'Dark',
  lookL: 'Light',
  lookA: 'Same as the system',
  saveAll: 'Save with all media in one file…',
  make3d: 'Cameras and lights only affect 3D layers, so the layers were switched to 3D',
  dropH: 'Drop files here',
  noGL: 'This browser lacks WebGL 2, which the editor needs. Try an up-to-date Chrome, Edge or Firefox.',
  openedP: 'Project opened',
  freezeD: 'Frame frozen',
});
const app = $('#app'),
  pref = {
    get(k) {
      try {
        return localStorage.getItem('laqta.' + k);
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('laqta.' + k, v);
      } catch {
        /* private window */
      }
    },
  };
let R,
  dsk = null,
  instState = 'unavailable';

/* ---------- actions the panels call ---------- */
const picker = (accept, multi, f) => {
  const i = h('input', { type: 'file', accept, multiple: multi, style: { display: 'none' } });
  document.body.append(i);
  i.addEventListener('change', () => {
    const fs = [...i.files];
    i.remove();
    if (fs.length) f(fs);
  });
  i.addEventListener('cancel', () => i.remove());
  i.click();
};
const to3d = () => {
  const C = comp();
  if (C.layers.some((l) => l.d3 && l.type !== 'camera' && l.type !== 'light')) return;
  for (const l of C.layers) if (visual(l) && l.type !== 'adjust' && !(l.type === 'solid' && l.w >= C.w)) l.d3 = true;
  toast(T('make3d'));
};
const put = (type, o, after) => {
  const C = comp(),
    L = newLayer(type, C, o);
  addLayer(L, C);
  after?.(L, C);
  commit();
  bus.emit('applied');
  return L;
};
const acts = {
  addMenu: () => [
    {
      l: T('aText'),
      i: 'text',
      f: () => {
        const L = put('text', { ip: 0 });
        goProps();
        bus.emit('edittext', L);
      },
    },
    {
      l: T('aShape'),
      i: 'shape',
      sub: SHAPES.map((s) => ({ l: s.n, i: s.i, f: () => put('shape', s.o(comp())) })).concat([
        {
          l: T('aPen'),
          i: 'pen',
          f: () => {
            view.asMask = false;
            setTool('pen');
          },
        },
      ]),
    },
    { l: T('aMedia'), i: 'import', k: 'Ctrl I', f: () => acts.pickFiles() },
    {
      l: T('aReady'),
      i: 'film',
      sub: [
        ['title', 'text'],
        ['who', 'actor'],
        ['set', 'image'],
        ['el', 'magic'],
        ['snd', 'sound'],
        ['cut', 'trans'],
        ['style', 'film'],
        ['look', 'adjust'],
        ['cam', 'camera'],
      ].map(([k, i]) => ({
        l: T(CHIPS.find((c) => c[0] === k)[1]),
        i,
        f: () => {
          openTab('cine', k);
          show('lib');
        },
      })),
    },
    { sep: 1 },
    { l: T('aSolid'), i: 'solid', f: () => put('solid', { w: comp().w, h: comp().h, color: [0.16, 0.35, 0.85, 1] }) },
    {
      l: T('aGrad'),
      i: 'image',
      f: () => {
        const L = put('solid', { name: T('aGrad'), w: comp().w, h: comp().h, color: [1, 1, 1, 1] }, (L, C) => {
          L.fx.push(newFx('four', L, C));
          C.layers = [...C.layers.filter((l) => l !== L), L];
        });
        return L && undefined;
      },
    },
    {
      l: T('aPart'),
      i: 'magic',
      f: () =>
        put('solid', { name: T('aPart'), w: comp().w, h: comp().h, color: [1, 1, 1, 1], blend: 'screen' }, (L, C) => {
          const f = newFx('particles', L, C, { pos: [C.w / 2, C.h * 0.8] });
          L.fx.push(f);
          S.fx = f.id;
        }),
    },
    {
      l: T('aNoise'),
      i: 'mb',
      f: () =>
        put('solid', { name: T('aNoise'), w: comp().w, h: comp().h, color: [1, 1, 1, 1], blend: 'screen' }, (L, C) => {
          L.fx.push(newFx('fractal', L, C, { kind: 3, size: C.w / 5, con: 170, bri: -20 }));
        }),
    },
    {
      l: T('aSpec'),
      i: 'audio',
      f: () =>
        put('solid', { name: T('aSpec'), w: comp().w, h: Math.round(comp().h * 0.4), color: [1, 1, 1, 1] }, (L, C) => {
          L.fx.push(newFx('spectrum', L, C, { hgt: 90 }));
        }),
    },
    { sep: 1 },
    { l: T('aAdj'), i: 'adjust', f: () => put('adjust', {}) },
    { l: T('aNull'), i: 'null', f: () => put('null', {}) },
    {
      l: T('aCam'),
      i: 'camera',
      f: () => {
        to3d();
        put('camera', {});
      },
    },
    {
      l: T('aLight'),
      i: 'light',
      sub: ['spot', 'point', 'parallel', 'ambient'].map((k) => ({
        l: T(k),
        i: 'light',
        f: () => {
          to3d();
          const C = comp();
          if (k !== 'ambient')
            for (const l of C.layers)
              if (l.d3 && l.p.mCast && !l.p.mCast.k && !C.layers.some((q) => q.type === 'light')) l.p.mCast.v = 1;
          put('light', { li: { kind: k }, name: `${T(k)} ${T('aLight').toLowerCase()}` }, (L) => {
            if (k === 'ambient') L.p.inten.v = 30;
          });
        },
      })),
    },
    Object.keys(S.P.comps).length > 1 && {
      l: T('aScene'),
      i: 'comp',
      sub: Object.values(S.P.comps)
        .filter((c) => c.id !== S.P.cur)
        .map((c) => ({ l: c.name, own: 1, i: 'comp', f: () => addComp(c.id) })),
    },
  ],
  layerMenu: (L) => [
    {
      l: T('motion'),
      i: 'ease',
      sub: GROUPS.filter((g) => g.id !== 'text' || L.type === 'text').flatMap((g) => [
        { head: g.n },
        ...g.items.filter((i) => !i.ok || i.ok(L)).map((i) => ({ l: i.n, i: 'kf', f: () => applyMotion(g.id, i.id) })),
      ]),
    },
    L.p.anchor && { l: T('tr'), i: 'sliders', sub: trMenu(L, comp()) },
    visual(L) && {
      l: T('addMask'),
      i: 'mask',
      sub: [
        { l: T('mRect'), i: 'rect', f: () => addMask(L, 'rect') },
        { l: T('mEll'), i: 'ellipse', f: () => addMask(L, 'ell') },
        { l: T('mPen'), i: 'pen', f: () => acts.penMask() },
      ],
    },
    { sep: 1 },
    { l: T('copyL'), i: 'copy', k: 'Ctrl C', f: copyLayers },
    { l: T('pasteL'), k: 'Ctrl V', dis: !S.clip, f: paste },
    { l: T('dup'), k: 'Ctrl D', f: dup },
    { l: T('split'), i: 'split', k: 'Ctrl Shift D', f: split },
    { l: T('trimIn'), k: 'Alt [', f: () => trimTo('in') },
    { l: T('trimOut'), k: 'Alt ]', f: () => trimTo('out') },
    { l: T('pre'), i: 'comp', k: 'Ctrl Shift C', f: pre },
    { sep: 1 },
    (L.type === 'video' || L.type === 'comp') && { l: T('trackM'), i: 'track', sub: acts.trackMenu(L) },
    { l: T('assist'), i: 'magic', sub: assistMenu(L, R) },
    { l: T('mineS'), i: 'save', f: () => saveMine(L) },
    canTrace(L) &&
      L.type !== 'shape' && {
        l: T('toShapes'),
        i: 'shape',
        f: () =>
          (isDrawing(L) ? toShapes(L) : (async () => traceShapes(L, R))()).catch((e) => {
            console.error(e);
            toast(e.message, 'bad');
          }),
      },
    canTrace(L) && { l: T('traceM'), i: 'mask', f: () => traceMasks(L, R) },
    (L.type === 'video' || L.type === 'comp') && { l: T('freeze'), i: 'still', f: () => acts.freeze(L) },
    {
      l: T('rename'),
      k: 'F2',
      f: () => {
        selectLayer(L.id);
        renameSel();
      },
    },
    {
      l: T('del'),
      i: 'trash',
      k: 'Del',
      f: () => {
        S.keys.clear();
        del();
      },
    },
  ],
  textPresets: (L) =>
    GROUPS.find((g) => g.id === 'text').items.map((i) => ({ l: i.n, i: 'text', f: () => applyMotion('text', i.id) })),
  pickFiles: () => picker(ACCEPT, true, (fs) => bring(fs)),
  newScene: () => newDialog(true),
  autoFilm: () => autoFilm({ guard, done: (now) => now && exportDialog(R, true) }),
  compSettings: () => {
    selectLayer(null);
    goProps();
  },
  showEffects: () => {
    openTab('fx');
    show('lib');
  },
  tool: (t) => setTool(t),
  renderer: () => R,
  trackMenu: (L) => {
    const go = (f) => () => {
      f().catch((e) => {
        console.error(e);
        toast(e.message, 'bad');
      });
    };
    return [
      { l: T('tPoint'), i: 'target', f: () => acts.track(L) },
      {
        l: T('tPlane'),
        i: 'poly',
        f: () => {
          startPlane(L);
          goProps();
        },
      },
      { l: T('tCam'), i: 'camera', f: go(() => trackCamera(L, R)) },
      { l: T('tStab'), i: 'monitor', f: go(() => stabilize(L, R)) },
      { l: T('tRoto'), i: 'roto', f: () => setTool('roto') },
    ];
  },
  penMask: () => {
    view.asMask = true;
    setTool('pen');
    toast(T('penHint'));
  },
  track: (L) => trackLayer(L, R),
  importInto: (accept, f) =>
    picker(accept, false, async (fs) => {
      const out = await bring(fs, false);
      if (out[0]) f(out[0]);
    }),
  replaceAsset: (A) =>
    picker(ACCEPT, false, async ([f]) => {
      const { out, bad } = await importFiles([f]);
      if (!out[0]) return toast(T('badFiles') + bad.join(), 'bad');
      const N = out[0];
      for (const C of Object.values(S.P.comps))
        for (const L of C.layers)
          if (L.src === A.id) {
            if (L.type !== N.kind && !['image', 'video', 'seq'].includes(N.kind)) continue;
            L.src = N.id;
            if (['image', 'video', 'seq'].includes(N.kind)) L.type = N.kind === 'image' ? 'image' : 'video';
          }
      delete S.P.assets[A.id];
      media.dropVideos();
      commit();
    }),
  resetFx: (L, f) => {
    f.p = newFx(f.type, L, comp()).p;
    commit();
  },
  freeze: (L) => {
    const C = comp(),
      t = srcTime(L, C, S.time);
    L.remap = true;
    L.p.remap = { v: t };
    commit();
    toast(T('freezeD'));
  },
};
function copyLayers() {
  const ls = selLayers();
  if (!ls.length) return;
  S.clip = { layers: copy(ls) };
}
function paste() {
  if (S.clip?.keys) return pasteKeys();
  if (!S.clip?.layers) return;
  const C = comp(),
    map = {},
    ls = copy(S.clip.layers);
  for (const l of ls) {
    const o = l.id;
    reid(l);
    map[o] = l.id;
  }
  for (const l of ls) {
    l.parent = map[l.parent] || (layer(l.parent, C) ? l.parent : null);
    if (l.matte) l.matte = map[l.matte.id] ? { ...l.matte, id: map[l.matte.id] } : null;
  }
  const s = sel1();
  C.layers.splice(s ? C.layers.indexOf(s) : 0, 0, ...ls);
  S.sel = ls.map((l) => l.id);
  commit();
}

/* ---------- window ---------- */
const TOOLS = [
  ['select', 'select', 'tSelect'],
  ['hand', 'hand', 'tHand'],
  ['anchor', 'target', 'tAnchor'],
  ['pen', 'pen', 'tPen'],
  ['rect', 'rect', 'tShape'],
  ['text', 'text', 'tText'],
  ['brush', 'brush', 'tBrush'],
  ['roto', 'roto', 'tRotoT'],
  ['pin', 'pin', 'tPin'],
];
let shapeTool = 'rect',
  brushTool = 'brush';
export function setTool(t) {
  if (['rect', 'ellipse', 'poly', 'star'].includes(t)) shapeTool = t;
  if (PAINT.includes(t)) brushTool = t;
  if (t === 'roto' && kit.size === 40) kit.size = 24;
  S.tool = t;
  bus.emit('tool');
}
const show = (t) => {
    app.dataset.tab = t;
    $$('.nav button', app).forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === t));
  },
  goProps = () => {
    if (matchMedia('(max-width: 999px)').matches) show('props');
  };

function build() {
  const name = h('input.pname', {
    type: 'text',
    id: 'p-name',
    dir: 'auto',
    'aria-label': T('projN'),
    value: S.P?.name || '',
  });
  name.addEventListener('change', () => {
    S.P.name = name.value.trim().slice(0, 80) || S.P.name;
    commit();
  });
  name.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') name.blur();
  });
  const tools = h(
      'div.tools',
      { role: 'toolbar' },
      TOOLS.map(([k, i, l]) => {
        const b = btn(i, T(l), (e, b) => {
          if (k === 'rect')
            menu(
              b,
              [
                ['rect', 'kRect'],
                ['ellipse', 'kEll'],
                ['poly', 'kPoly'],
                ['star', 'kStar'],
              ].map(([t, n]) => ({ l: T(n), i: t, on: S.tool === t, f: () => setTool(t) })),
            );
          else if (k === 'brush')
            menu(
              b,
              [
                ['brush', 'brushS'],
                ['stamp', 'stampS'],
                ['eraser', 'eraserS'],
              ].map(([t, n]) => ({
                l: T(n),
                i: t,
                on: S.tool === t,
                f: () => {
                  setTool(t);
                  goProps();
                },
              })),
            );
          else if (k === 'pin')
            menu(
              b,
              [
                ['pos', 'pinPos'],
                ['adv', 'pinAdv'],
                ['starch', 'pinStarch'],
                ['over', 'pinOver'],
              ].map(([t, n]) => ({
                l: T(n),
                i: 'pin',
                on: S.tool === 'pin' && kit.pin === t,
                f: () => {
                  kit.pin = t;
                  setTool('pin');
                },
              })),
            );
          else setTool(S.tool === k ? 'select' : k);
        });
        b.dataset.k = k;
        return b;
      }),
    ),
    as = h(
      'div.seg.as',
      null,
      [
        [false, 'asShape'],
        [true, 'asMask'],
      ].map(([v, l]) =>
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              view.asMask = v;
              syncTools();
            },
          },
          T(l),
        ),
      ),
    );
  const u = btn('undo', T('undo'), undo, { id: 'b-undo' }),
    r = btn('redo', T('redo'), redo, { id: 'b-redo' });
  const top = h(
    'header.top',
    null,
    h('div.brand', null, logo(24), h('b', null, T('app'))),
    name,
    h('div.ur', null, u, r),
    h('div.grow'),
    tools,
    as,
    h('div.grow'),
    btn('keys', T('keysT'), keysDialog, { cls: 'wd' }),
    btn('menu', T('menuT'), (e, b) => menu(b, mainMenu()), { id: 'b-menu' }),
    h(
      'button.pri',
      {
        type: 'button',
        id: 'b-export',
        onclick: () => {
          pause();
          exportDialog(R);
        },
      },
      icon('export', 17),
      h('span', null, T('exp')),
    ),
    h('claude-people'),
    h('claude-comment'),
    h('claude-share'),
  );
  const stage = h('div.stage', { dir: 'ltr' }),
    P = (i, t, f, o) => btn(i, T(t), f, o),
    pb = P('play', 'playT', toggle, { cls: 'big', id: 'b-play', size: 22 }),
    tc = h('output.tc', { dir: 'ltr' });
  const zs = choice({
      get: () => (view.zoom === 'fit' ? 'fit' : String(view.zoom)),
      set: (v) => (v === 'fit' ? fit() : setZoom(+v)),
      options: [['fit', T('fitV')], ...[0.25, 0.5, 1, 2, 4].map((z) => [String(z), z * 100 + '%'])],
      label: T('zoomV'),
      id: 'v-zoom',
    }),
    qs = choice({
      get: () => String(view.res),
      set: (v) => {
        view.res = v;
        redraw();
      },
      options: [
        ['auto', T('qAuto')],
        ['1', T('qFull')],
        ['.5', T('qHalf')],
        ['.25', T('qQuart')],
      ],
      label: T('qualV'),
      id: 'v-res',
    }),
    v3 = choice({
      get: () => eye3.mode,
      set: (v) => setView(v),
      options: Object.entries(VIEWS),
      label: T('viewV'),
      id: 'v-3d',
    });
  const lp = P(
      'loop',
      'loopT',
      (e, b) => {
        player.loop = !player.loop;
        press(b, player.loop);
      },
      { on: player.loop },
    ),
    snd = P(
      player.volume ? 'vol' : 'mute',
      'soundT',
      (e, b) => {
        setVolume(player.volume ? 0 : 1);
        b.replaceChildren(icon(player.volume ? 'vol' : 'mute'));
        press(b, player.volume > 0);
      },
      { on: player.volume > 0 },
    ),
    gd = P(
      'grid',
      'guidesT',
      (e, b) =>
        menu(
          b,
          overlays(() => press(b, anyOver())),
        ),
      { on: anyOver(), cls: 'wd' },
    ),
    rm = P('ram', 'ramT', () => preview(), { id: 'b-ram' }),
    al = P(
      'alpha',
      'alphaT',
      (e, b) => {
        view.alpha = !view.alpha;
        press(b, view.alpha);
        redraw();
      },
      { on: view.alpha, cls: 'wd' },
    ),
    more = P(
      'more',
      'menuT',
      (e, b) =>
        menu(b, [
          { l: T('ramT').replace(' (0)', ''), i: 'ram', f: () => preview() },
          { l: T('guidesT'), i: 'grid', on: anyOver(), sub: overlays() },
          {
            l: T('alphaT'),
            i: 'alpha',
            on: view.alpha,
            f: () => {
              view.alpha = !view.alpha;
              redraw();
            },
          },
          {
            l: T('loopT'),
            i: 'loop',
            on: player.loop,
            f: () => {
              player.loop = !player.loop;
            },
          },
          { l: T('stillT'), i: 'still', f: () => savePicture(R) },
          { l: T('fitV'), i: 'fit', f: fit },
          {
            l: T('view3'),
            i: 'view3',
            sub: Object.entries(VIEWS).map(([k, l]) => ({ l, on: eye3.mode === k, f: () => setView(k) })),
          },
          { sep: 1 },
          ...[
            ['auto', 'qAuto'],
            ['1', 'qFull'],
            ['.5', 'qHalf'],
            ['.25', 'qQuart'],
          ].map(([v, l]) => ({
            l: `${T('qualV')}: ${T(l).replace(' res', '')}`,
            on: String(view.res) === v,
            f: () => {
              view.res = v;
              redraw();
            },
          })),
        ]),
      { cls: 'nr' },
    );
  const bar = h(
    'div.vbar',
    { dir: 'ltr' },
    h(
      'div.vl',
      null,
      zs,
      qs,
      v3,
      gd,
      al,
      P('still', 'stillT', () => savePicture(R), { cls: 'wd' }),
    ),
    h(
      'div.vc',
      null,
      P('start', 'toA', () => seek(0)),
      P('prevf', 'prevF', () => step(-1)),
      pb,
      P('nextf', 'nextF', () => step(1)),
      P('end', 'toB', () => seek(comp().dur)),
      rm,
      lp,
      snd,
    ),
    h('div.vr', null, tc, more),
  );
  const lib = h('aside.lib'),
    props = h('aside.props', { id: 'props' }),
    tl = h('section.tl'),
    g1 = h('div.gut.v.a', { role: 'separator' }),
    g2 = h('div.gut.v.b', { role: 'separator' }),
    g3 = h('div.gut.h', { role: 'separator' });
  const nav = h(
    'nav.nav',
    null,
    [
      ['time', 'timeline', 'tabTime'],
      ['props', 'sliders', 'tabProps'],
      ['lib', 'magic', 'tabLib'],
    ].map(([k, i, l]) =>
      h(
        'button',
        {
          type: 'button',
          'data-tab': k,
          'aria-pressed': String((app.dataset.tab || 'time') === k),
          onclick: () => show(k),
        },
        icon(i, 20),
        h('span', null, T(l)),
      ),
    ),
    h(
      'button.plus',
      { type: 'button', id: 'b-add2', onclick: (e) => menu(e.currentTarget, acts.addMenu()) },
      icon('plus', 22),
      h('span', null, T('add')),
    ),
  );
  app.replaceChildren(
    top,
    lib,
    g1,
    h('main.view', null, stage, bar),
    g2,
    props,
    g3,
    tl,
    nav,
    h('div.dropz', null, icon('import', 40), h('b', null, T('dropH'))),
  );
  app.dataset.tab ||= 'time';
  mountTools(R);
  mountKit(R);
  mountViewer(stage, R);
  mountScopes(R, stage);
  mountLibrary(lib, R, acts);
  mountProps(props, acts);
  mountTimeline(tl, acts);
  gutters(g1, g2, g3);
  const syncTools = () => {
    $$('button', tools).forEach((b) => {
      const k = b.dataset.k,
        sh = ['rect', 'ellipse', 'poly', 'star'].includes(S.tool);
      press(b, k === 'rect' ? sh : k === 'brush' ? PAINT.includes(S.tool) : S.tool === k);
      if (k === 'rect') b.replaceChildren(icon(sh ? S.tool : shapeTool));
      if (k === 'brush') b.replaceChildren(icon(brushTool));
    });
    as.classList.toggle('on', ['pen', 'rect', 'ellipse', 'poly', 'star'].includes(S.tool));
    [...as.children].forEach((b, i) => b.setAttribute('aria-pressed', String(!!i === view.asMask)));
  };
  bus.on('tool', syncTools);
  syncTools();
  bus.on('ram', () => {
    press(rm, caching());
    rm.classList.toggle('hot', caching());
  });
  const setView = (v) => {
      eye3.mode = v;
      eye3.k = 0.4;
      eye3.c = null;
      v3.show();
      redraw();
    },
    any3 = () => {
      const on = comp().layers.some((l) => l.d3);
      v3.hidden = !on;
      if (!on && eye3.mode !== 'cam') setView('cam');
    };
  for (const k of ['change', 'project']) bus.on(k, any3);
  const sync = () => {
    u.disabled = !hist.canUndo;
    r.disabled = !hist.canRedo;
    if (document.activeElement !== name) name.value = S.P.name;
  };
  for (const k of ['change', 'project']) bus.on(k, sync);
  const tm = () => {
    tc.textContent = timecode(S.time, comp().fps);
  };
  bus.on('time', tm);
  bus.on('project', tm);
  bus.on('change', tm);
  bus.on('play', () => {
    pb.replaceChildren(icon(player.playing ? 'pause' : 'play', 22));
    app.classList.toggle('playing', player.playing);
  });
  bus.on('zoom', () => {
    const o = zs.querySelector('option[data-z]');
    o?.remove();
    if (view.zoom !== 'fit' && ![0.25, 0.5, 1, 2, 4].includes(view.zoom))
      zs.append(h('option', { value: String(view.zoom), 'data-z': '1' }, Math.round(view.zoom * 100) + '%'));
    zs.show();
  });
}
const step = (n) => {
  pause();
  seek(S.time + n / comp().fps);
};
function gutters(a, b, c) {
  const root = document.documentElement.style,
    set = (k, v) => {
      root.setProperty(k, v + 'px');
      pref.set(k, v);
    };
  for (const k of ['--wl', '--wp', '--ht']) {
    const v = +pref.get(k);
    if (v) root.setProperty(k, v + 'px');
  }
  const dragG = (el, f) =>
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      el.classList.add('on');
      const st = f(),
        x0 = e.clientX,
        y0 = e.clientY,
        mv = (ev) => st(ev.clientX - x0, ev.clientY - y0);
      el.addEventListener('pointermove', mv);
      el.addEventListener(
        'pointerup',
        () => {
          el.classList.remove('on');
          el.removeEventListener('pointermove', mv);
        },
        { once: true },
      );
    });
  dragG(a, () => {
    const w = $('.lib').offsetWidth;
    return (dx) => set('--wl', clamp(w + dx, 180, 460));
  });
  dragG(b, () => {
    const w = $('.props').offsetWidth;
    return (dx) => set('--wp', clamp(w - dx, 250, 560));
  });
  dragG(c, () => {
    const w = $('.tl').offsetHeight;
    return (dx, dy) => set('--ht', clamp(w - dy, 130, innerHeight - 260));
  });
}
/* Every panel reads its texts when it is built, so another language starts the page again with the same project. */
async function setLang(v) {
  pause();
  await saveNow();
  pref.set('lang', v);
  location.reload();
}
const mainMenu = () => [
  { l: T('newP') + '…', i: 'plus', f: () => newDialog() },
  { l: T('afM'), i: 'film', f: () => acts.autoFilm() },
  { l: T('openP'), i: 'folder', k: 'Ctrl O', f: openFile },
  { l: T('saveP'), i: 'save', k: 'Ctrl S', f: () => saveProject() },
  desk && { l: T('saveAsP'), i: 'save', k: 'Ctrl Shift S', f: () => saveProject({ as: true }) },
  desk && { l: T('saveAll'), i: 'save', f: () => saveProject({ whole: true }) },
  { l: T('imp'), i: 'import', k: 'Ctrl I', f: acts.pickFiles },
  { l: T('queueT') + (queue.length ? ` (${queue.length})` : ''), i: 'export', k: 'Ctrl M', f: () => queueDialog(R) },
  { sep: 1 },
  { l: T('sceneS'), i: 'monitor', f: acts.compSettings },
  {
    l: T('demoP'),
    i: 'video',
    f: async () => {
      if (!(await guard())) return;
      media.dropVideos();
      setProject(demo());
      seek(5.6);
      media.allFonts();
    },
  },
  { sep: 1 },
  desk && {
    l: T('lookM'),
    i: 'solid',
    sub: [
      ['dark', 'lookD'],
      ['light', 'lookL'],
      ['auto', 'lookA'],
    ].map(([v, k]) => ({
      l: T(k),
      on: (pref.get('look') || 'dark') === v,
      f: () => {
        pref.set('look', v);
        look();
      },
    })),
  },
  {
    l: 'Language · اللغة',
    i: 'text',
    sub: LANGS.map(([v, l]) => ({ l, on: v === lang, f: () => v !== lang && setLang(v) })),
  },
  { l: T('keysT'), i: 'keys', f: keysDialog },
  { l: T('aboutT'), i: 'info', f: aboutDialog },
  instState === 'available' && {
    l: T('install'),
    i: 'monitor',
    f: () =>
      dsk.install
        .request()
        .then((s) => {
          instState = s === 'installed' ? 'installed' : instState;
        })
        .catch(() => {}),
  },
];
const openFile = () => picker(OPEN, false, ([f]) => openDoc(f));
export async function openDoc(f) {
  try {
    if (!(await guard())) return;
    if (isDoc(f)) await takeDocs([f], true);
    else {
      await openProject(f);
      toast(T('openedP'));
    }
    seek(0);
  } catch (e) {
    console.warn(e);
    toast(e.message, 'bad');
  }
}

/* ---------- keyboard ---------- */
const nudge = (dx, dy) => {
  const ls = selLayers().filter((l) => !l.lock && l.p.position);
  if (!ls.length) return false;
  for (const l of ls) {
    const v = getRaw(l, 'position');
    setVal(l, 'position', [v[0] + dx, v[1] + dy, v[2] ?? 0]);
  }
  bus.emit('edit');
  clearTimeout(nudge.t);
  nudge.t = setTimeout(commit, 350);
  return true;
};
function key(e) {
  if (isTyping() || document.querySelector('dialog[open]')) return;
  const c = e.ctrlKey || e.metaKey,
    s = e.shiftKey,
    a = e.altKey,
    k = e.key.length === 1 ? e.key.toLowerCase() : e.key,
    code = e.code;
  let used = true;
  const L = (x) => code === 'Key' + x; // physical keys, so shortcuts work on an Arabic layout
  if (c) {
    if (L('Z')) s ? redo() : undo();
    else if (L('Y')) redo();
    else if (L('D')) s ? split() : dup();
    else if (L('C')) {
      if (s) pre();
      else if (!copyKeys()) copyLayers();
    } else if (L('X')) {
      if (copyKeys()) del();
      else {
        copyLayers();
        del();
      }
    } else if (L('V')) paste();
    else if (L('A')) {
      S.sel = comp()
        .layers.filter((l) => !l.lock)
        .map((l) => l.id);
      bus.emit('select');
    } else if (L('S')) saveProject({ as: s });
    else if (L('O')) openFile();
    else if (L('I')) acts.pickFiles();
    else if (L('E')) exportDialog(R);
    else if (L('M')) queueDialog(R);
    else if (L('K')) acts.compSettings();
    else if (L('B')) setTool(PAINT.includes(S.tool) ? PAINT[(PAINT.indexOf(S.tool) + 1) % 3] : brushTool);
    else if (L('P')) setTool('pin');
    else if (k === 'ArrowLeft') step(s ? -10 : -1);
    else if (k === 'ArrowRight') step(s ? 10 : 1);
    else used = false;
  } else if (a && (code === 'BracketLeft' || code === 'BracketRight')) trimTo(code === 'BracketLeft' ? 'in' : 'out');
  else if (a && (k === 'ArrowLeft' || k === 'ArrowRight'))
    used = nudgeKeys((k === 'ArrowLeft' ? -1 : 1) * (s ? 10 : 1));
  else if (a && L('W')) setTool('roto');
  else if (a) used = false;
  else if (k === '0' || code === 'Numpad0') preview();
  else if (k === ' ') toggle();
  else if (k === 'PageUp') step(s ? -10 : -1);
  else if (k === 'PageDown') step(s ? 10 : 1);
  else if (k === 'Home') seek(0);
  else if (k === 'End') seek(comp().dur);
  else if (/^Arrow/.test(k)) {
    const n = s ? 10 : 1,
      d = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[k];
    if (!nudge(...d) && d[0]) step(d[0]);
  } else if (k === 'Delete' || k === 'Backspace') {
    if (!deleteVertex() && !removePin()) del();
  } else if (k === 'Escape') {
    if (endPen()) {
      /* path finished */
    } else if (S.mask) {
      S.mask = null;
      bus.emit('select2');
      redraw();
    } else if (S.tool !== 'select') setTool('select');
    else {
      S.keys.clear();
      selectLayer(null);
    }
  } else if (k === 'Enter') {
    if (!endPen()) renameSel();
  } else if (k === 'F9') {
    if (easeKeys(s ? 'easeOut' : 'ease')) commit();
  } else if (k === 'F2') renameSel();
  else if (code === 'BracketLeft') trimTo('start');
  else if (code === 'BracketRight') trimTo('end');
  else if (k === ',') setZoom(scale() / 1.25);
  else if (k === '.') setZoom(scale() * 1.25);
  else if (s && k === '?') keysDialog();
  else if (L('J')) jumpKey(-1);
  else if (L('K')) jumpKey(1);
  else if (L('I') && sel1()) seek(sel1().ip);
  else if (L('O') && sel1()) seek(sel1().op - 1 / comp().fps);
  else if (L('B')) work(0);
  else if (L('N')) work(1);
  else if (L('M')) mark();
  else if (L('P')) reveal(['position', 'px', 'py', 'pz']);
  else if (L('S')) reveal(['scale']);
  else if (L('R')) reveal(['rotation', 'rx', 'ry', 'ori']);
  else if (L('T')) reveal(['opacity']);
  else if (L('A')) reveal(['anchor']);
  else if (L('L')) reveal(['level']);
  else if (L('U')) {
    for (const l of S.sel.length ? selLayers() : comp().layers)
      S.open.get(l.id) === 'u' ? S.open.delete(l.id) : S.open.set(l.id, 'u');
    bus.emit('open');
  } else if (L('V')) setTool('select');
  else if (L('H')) setTool('hand');
  else if (L('Y')) setTool('anchor');
  else if (L('G')) setTool('pen');
  else if (L('Q')) {
    const o = ['rect', 'ellipse', 'poly', 'star'];
    setTool(o.includes(S.tool) ? o[(o.indexOf(S.tool) + 1) % 4] : shapeTool);
  } else if (L('X')) setTool('text');
  else if (L('W')) setTool('roto');
  else used = false;
  if (used) e.preventDefault();
}

/* ---------- the plugins that come with Laqta ---------- */
/* The desktop program reads them from its folder; in a browser, the server that gives the page gives the same list. */
const bundled = async () => {
  if (desk) return desk.plugins();
  const r = await fetch('plugins/index.json');
  return r.ok ? r.json() : [];
};
async function mountPlugins() {
  try {
    for (const q of await bundled())
      try {
        install({ ...q, own: 1 });
      } catch (e) {
        console.warn(q.name, e.message);
      }
  } catch (e) {
    console.warn('plugins', e);
  }
}

/* ---------- the desktop program ---------- */
const look = () => {
  const v = pref.get('look') || 'dark';
  if (v === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = v;
};
async function mountDesk() {
  /* Fonts installed on the computer, with the weights each family really has. */
  try {
    const W = [
        [/thin|hairline/i, 100],
        [/(extra|ultra)\s*light/i, 200],
        [/light/i, 300],
        [/medium/i, 500],
        [/(semi|demi)\s*bold/i, 600],
        [/(extra|ultra)\s*bold|heavy/i, 800],
        [/black/i, 900],
        [/bold/i, 700],
      ],
      m = {};
    for (const f of await window.queryLocalFonts())
      (m[f.family] ||= new Set()).add((W.find(([r]) => r.test(f.style)) || [0, 400])[1]);
    media.sysW = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, [...v].sort((a, b) => a - b)]));
    media.system = Object.keys(m)
      .filter((f) => !/^[.@]/.test(f))
      .sort((a, b) => a.localeCompare(b));
  } catch (e) {
    console.warn('fonts', e.message);
  }
  const paper = () => {
      const s = getComputedStyle($('.top') || document.body),
        hex = (c) =>
          '#' +
          (c.match(/[\d.]+/g) || [0, 0, 0])
            .slice(0, 3)
            .map((x) => Math.round(+x).toString(16).padStart(2, '0'))
            .join('');
      desk.theme(hex(s.backgroundColor), hex(s.color));
    },
    title = () => desk.title(desk.project ? desk.project.split(/[\\/]/).pop() : S.P.name, !!S.dirty);
  bus.on('project', () => {
    desk.project = S.P.file || null;
    title();
  });
  bus.on('dirty', title);
  desk.onBye(saveNow);
  bus.on('theme', () => setTimeout(paper, 60));
  setTimeout(paper, 400);
  desk.onOpen(async (paths) => {
    const fs = await desk.files(paths);
    for (const f of fs)
      if (/\.(laqta|zip)$/i.test(f.name) || isDoc(f)) await openDoc(f);
      else await bring([f]);
  });
  setTimeout(() => desk.ready(), 600);
}

/* ---------- start ---------- */
async function start(state = {}) {
  const cv = h('canvas.gl');
  try {
    R = new Renderer(cv);
  } catch {
    app.replaceChildren(h('div.stop', null, logo(56), h('p', null, T('noGL'))));
    return;
  }
  mountRam(R);
  if (desk) look();
  await loadPlugins();
  await mountPlugins();
  if (desk) await mountDesk();
  build();
  loadMine();
  const was = await load('kv', 'dirty'),
    dirt = (v) => {
      if (!!S.dirty !== v) {
        S.dirty = v;
        store('kv', 'dirty', v);
      }
      bus.emit('dirty');
    };
  if (state.p && (await restore(state.p))) {
    S.dirty = !!was;
    if (state.t) seek(state.t);
  } else if (await restore()) S.dirty = !!was;
  else {
    setProject(demo());
    seek(5.6);
  }
  bus.emit('dirty');
  bus.on('commit', () => dirt(!S.P.sample));
  bus.on('project', () => dirt(false));
  bus.on('filed', () => dirt(false));
  bus.emit('tool');
  bus.on('commit', autosave);
  bus.on('project', autosave);
  bus.on('opencomp', (id) => {
    if (!S.P.comps[id]) return;
    pause();
    S.P.cur = id;
    S.sel = [];
    S.fx = S.mask = S.prop = null;
    S.keys.clear();
    S.time = Math.min(S.time, comp().dur - 1 / comp().fps);
    bus.emit('project2');
    bus.emit('change');
    bus.emit('time');
    fit();
  });
  bus.on('edittext', goProps);
  bus.on('applied', () => {
    if (matchMedia('(max-width: 999px)').matches && app.dataset.tab === 'lib') show('time');
  });
  bus.on('glreset', () => {
    media.resetGL();
    R.reset();
    redraw();
  });
  addEventListener('keydown', key);
  media.allFonts().then(redraw);
  tidy();
  media.font('Barlow', 500).then(() => bus.emit('theme'));
  if (rtl) media.font('IBM Plex Sans Arabic', 400).then(() => bus.emit('theme'));
  let dn = 0;
  addEventListener('dragenter', (e) => {
    if (e.dataTransfer?.types.includes('Files')) {
      dn++;
      app.classList.add('dropping');
    }
  });
  addEventListener('dragleave', () => {
    if (--dn <= 0) {
      dn = 0;
      app.classList.remove('dropping');
    }
  });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault();
    dn = 0;
    app.classList.remove('dropping');
    dropped(e.dataTransfer).then((f) => {
      if (f.length === 1 && /\.(zip|laqta)$/i.test(f[0].name)) openDoc(f[0]);
      else if (f.length) bring(f);
    });
  });
  addEventListener('paste', (e) => {
    if (isTyping()) return;
    const f = [...(e.clipboardData?.files || [])];
    if (f.length) {
      e.preventDefault();
      bring(f);
    }
  });
  const retheme = () => {
    forgetTokens();
    bus.emit('theme');
  };
  new MutationObserver(retheme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', retheme);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pause();
      saveNow();
    }
  });
  window.claude?.hot?.snapshot?.(() => ({ p: JSON.stringify(S.P), t: S.time }));
  app.classList.add('up');
  try {
    dsk = await window.claude?.use?.('desktop');
    instState = (await dsk?.install?.state?.()) || 'unavailable';
    if (dsk?.app) dsk.app.dock.setIcon(appIcon()).catch(() => {});
  } catch {
    /* not offered here */
  }
}
function appIcon() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#1b1b1d';
  x.beginPath();
  x.roundRect(12, 12, 232, 232, 52);
  x.fill();
  x.strokeStyle = '#f3f3f1';
  x.lineWidth = 17;
  for (const [a, b, d] of [
    [66, 66, 1],
    [190, 66, 2],
    [190, 190, 3],
    [66, 190, 4],
  ]) {
    const u = d === 1 || d === 4 ? 1 : -1,
      v = d < 3 ? 1 : -1;
    x.beginPath();
    x.moveTo(a, b + v * 44);
    x.lineTo(a, b);
    x.lineTo(a + u * 44, b);
    x.stroke();
  }
  x.fillStyle = '#ff5a4d';
  x.translate(128, 128);
  x.rotate(Math.PI / 4);
  x.fillRect(-32, -32, 64, 64);
  return c.toDataURL('image/png');
}
window.laqta = {
  S,
  bus,
  comp,
  commit,
  setProject,
  media,
  player,
  seek,
  play,
  pause,
  get R() {
    return R;
  },
}; // handy from the browser console
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
