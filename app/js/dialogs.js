// Dialogs: new project, scene settings, export, shortcuts.
import { S, bus, comp, commit, newComp, setProject, newProject } from './model.js';
import { h, clamp, timecode, bytes, $ } from './util.js';
import { dialog, field, choice, num, toggle, icon, logo, btn, toast, hush } from './widgets.js';
import { SIZES, TEMPLATES } from './presets.js';
import { exportComp, bitrate, range, FORMATS, still } from './play.js';
import { saveFile, safeName, writeProject } from './files.js';
import { desk } from './desk.js';
import { enqueue } from './queue.js';
import { media } from './media.js';
import { view, redraw } from './viewer.js';
import { T, tr, ltr, words } from './text.js';

words({
  newP: 'New project',
  create: 'Create',
  startW: 'Start from',
  frame: 'Frame size',
  secU: 's',
  replaces: 'The current project will be replaced. Save it first if you want to keep it.',
  saveFirst: 'Save current',
  exp: 'Export',
  fmt: 'Format',
  res: 'Resolution',
  qual: 'Quality',
  qLow: 'Light',
  qMid: 'Medium',
  qHigh: 'High',
  qMax: 'Maximum',
  rng: 'Range',
  rAll: 'Whole scene',
  rWa: 'Work area',
  withA: 'Include sound',
  alphaE: 'Transparent background',
  begin: 'Start export',
  est: 'Estimated size',
  busyE: 'Exporting',
  leftE: 'left',
  minU: 'min',
  cancelE: 'Cancel',
  ready: 'Your file is ready',
  saveF: 'Save file',
  failE: 'Export failed: ',
  savedF: 'File saved',
  pngDesc: 'PNG pictures in a zip',
  keepOpen: 'Keep this page open until it finishes.',
  noAac:
    'This browser cannot write AAC sound, so the file uses Opus. Browsers, VLC and video sites play it; some older players stay silent.',
  noAvc: 'This browser cannot write H.264, so the picture uses ',
  noEncoder: 'This browser cannot encode video. Try an up-to-date Chrome or Edge.',
  noAudio: 'There is no sound in this range',
  noAudioEnc: 'No sound: this browser cannot encode it',
  noSave: 'Saving is not available in this view',
  noSaveHere: 'This app cannot save files. Open the page in a browser or on a computer.',
  tooLarge: 'The file is too large to save here. Lower the resolution or quality.',
  badFile: 'Not a valid project file',
  keysT: 'Keyboard shortcuts',
  newS: 'New scene',
});

export function newDialog(asScene) {
  const st = { size: '1920x1080', fps: 30, dur: 10, tpl: 'blank', name: '' },
    tp = h(
      'div.tpls',
      null,
      Object.entries(TEMPLATES).map(([k, v]) =>
        h(
          'button.tpl',
          {
            type: 'button',
            'aria-pressed': String(k === st.tpl),
            onclick: (e) => {
              st.tpl = k;
              tp.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === e.currentTarget));
            },
          },
          h('i', { 'data-t': k }, h('b')),
          h('span', null, v[0]),
        ),
      ),
    );
  const sz = h(
    'div.sizes',
    null,
    SIZES.map(([k, l]) => {
      const [w, hh] = k.split('x').map(Number),
        m = 34 / Math.max(w, hh);
      return h(
        'button.size',
        {
          type: 'button',
          'aria-pressed': String(k === st.size),
          onclick: (e) => {
            st.size = k;
            sz.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === e.currentTarget));
          },
        },
        h('i', { style: { width: w * m + 'px', height: hh * m + 'px' } }),
        h('span', null, l),
        h('small', { dir: 'ltr' }, k.replace('x', '×')),
      );
    }),
  );
  const go = async () => {
    const [w, hh] = st.size.split('x').map(Number),
      o = { w, h: hh, fps: st.fps, dur: st.dur };
    if (asScene) {
      const C = newComp({ name: tr(`Scene ${Object.keys(S.P.comps).length + 1}`), ...o });
      S.P.comps[C.id] = C;
      S.P.cur = C.id;
      S.sel = [];
      S.time = 0;
      await TEMPLATES[st.tpl][1](C);
      commit();
      bus.emit('opencomp', C.id);
    } else {
      media.dropVideos();
      const P = newProject(o);
      S.P = P;
      await TEMPLATES[st.tpl][1](Object.values(P.comps)[0]);
      setProject(P);
    }
    S.sel = [];
    media.allFonts();
    bus.emit('select');
  };
  dialog(
    T(asScene ? 'newS' : 'newP'),
    [
      h('h3', null, T('frame')),
      sz,
      h(
        'div.frow',
        null,
        field(
          T('fpsL'),
          choice({
            get: () => st.fps,
            set: (v) => (st.fps = v),
            options: [24, 25, 30, 50, 60].map((v) => [v, String(v)]),
            id: 'n-fps',
          }),
        ),
        field(
          T('durL') + ' (' + T('secU') + ')',
          num({ get: () => st.dur, set: (v) => (st.dur = v), min: 0.5, max: 3600, step: 0.5, id: 'n-dur' }),
        ),
      ),
      h('h3', null, T('startW')),
      tp,
      asScene || !S.dirty ? '' : h('p.hint', null, T('replaces')),
    ],
    [
      { l: T('create'), pri: 1, id: 'n-go', f: go },
      asScene || !S.dirty
        ? null
        : {
            l: T('saveFirst'),
            i: 'save',
            f: () => {
              saveProject();
              return true;
            },
          },
    ].filter(Boolean),
  );
}

export async function saveProject(o) {
  try {
    toast(T('saving'));
    if (await writeProject(safeName(S.P.name), o)) {
      toast(T('savedF'));
      bus.emit('filed');
      return true;
    }
    hush();
  } catch (e) {
    toast(e.message, 'bad');
  }
  return false;
}
/* Asks before a project with unsaved changes is replaced; false when the person changes their mind. */
export const guard = () =>
  !S.dirty
    ? Promise.resolve(true)
    : new Promise((ok) => {
        dialog(
          T('unsT'),
          h('p', { style: { margin: '0 0 4px', color: 'var(--t2)' } }, T('unsP')),
          [
            {
              l: T('saveP'),
              pri: 1,
              i: 'save',
              id: 'u-save',
              f: async () => {
                if (!(await saveProject())) return true;
                ok(true);
              },
            },
            { l: T('unsNo'), id: 'u-no', f: () => ok(true) },
          ],
          { onclose: () => ok(false) },
        );
      });
words({
  unsT: 'Save the current project first?',
  unsP: 'It has changes that are not in a saved file yet.',
  unsNo: 'Continue without saving',
});
words({ saving: 'Preparing the project file…', showF: 'Show in folder' });
export async function savePicture(R) {
  const C = comp();
  view.hold = true;
  try {
    const b = await still(R, C, S.time, view.alpha);
    view.hold = false;
    redraw();
    if (await saveFile(`${safeName(C.name)}-${Math.round(S.time * C.fps)}.png`, b)) toast(T('savedF'));
  } catch (e) {
    view.hold = false;
    redraw();
    toast(e.message, 'bad');
  }
}

/* ---------- export ---------- */
const last = { format: 'mp4', scale: 1, quality: 'high', audio: true, alpha: false, part: 'all' };
/* now: start straight away with the usual settings. */
export function exportDialog(R, now) {
  const C = comp(),
    st = { ...last, fps: C.fps, part: C.wa ? 'wa' : 'all' },
    body = h('div'),
    info = h('p.est'),
    foot = {};
  const d = dialog(
    T('exp'),
    body,
    [
      {
        l: T('qAdd'),
        id: 'x-queue',
        f: () => {
          Object.assign(last, st, { fps: undefined });
          enqueue(st, dims());
        },
      },
      {
        l: T('begin'),
        pri: 1,
        id: 'x-go',
        i: 'export',
        f: () => {
          run();
          return true;
        },
      },
    ],
    { cls: 'exp' },
  );
  const dims = () => [Math.max(2, Math.round(C.w * st.scale)), Math.max(2, Math.round(C.h * st.scale))],
    rg = () => (st.part === 'wa' && C.wa ? range(C) : [0, C.dur]);
  const form = () => {
    const [a, b] = rg(),
      seg = (k, o) =>
        h(
          'div.seg',
          null,
          o.map(([v, l]) =>
            h(
              'button',
              {
                type: 'button',
                'data-v': String(v),
                'aria-pressed': String(st[k] === v),
                onclick: () => {
                  st[k] = v;
                  if (k === 'format') {
                    st.fps = v === 'gif' ? Math.min(20, C.fps) : C.fps;
                    if (v === 'gif' && st.scale > 0.5) st.scale = Math.min(0.5, 960 / Math.max(C.w, C.h));
                    if (v !== 'gif' && st.scale < 0.5) st.scale = 1;
                  }
                  form();
                },
              },
              l,
            ),
          ),
        );
    const vid = st.format === 'mp4' || st.format === 'webm',
      sizes = [1.5, 1, 0.75, 0.5, 0.25]
        .filter((s) => Math.max(C.w, C.h) * s <= 4096)
        .map((s) => [s, `${Math.round(C.w * s)}×${Math.round(C.h * s)}`]);
    if (!sizes.some((s) => s[0] === st.scale)) sizes.push([st.scale, dims().join('×')]);
    body.replaceChildren(
      ...[
        h('h3', null, T('fmt')),
        seg(
          'format',
          Object.entries(FORMATS).map(([k, v]) => [k, v[0]]),
        ),
        h(
          'div.frow',
          null,
          st.format === 'wav'
            ? ''
            : field(
                T('res'),
                choice({
                  get: () => st.scale,
                  set: (v) => {
                    st.scale = v;
                    est();
                  },
                  options: sizes,
                  id: 'x-res',
                }),
              ),
          st.format === 'wav'
            ? ''
            : field(
                T('fpsL'),
                choice({
                  get: () => st.fps,
                  set: (v) => {
                    st.fps = v;
                    est();
                  },
                  options: [...new Set([C.fps, 10, 12, 15, 20, 24, 25, 30, 50, 60])]
                    .sort((p, q) => p - q)
                    .map((v) => [v, String(v)]),
                  id: 'x-fps',
                }),
              ),
        ),
        vid
          ? [
              h('h3', null, T('qual')),
              seg('quality', [
                ['low', T('qLow')],
                ['mid', T('qMid')],
                ['high', T('qHigh')],
                ['max', T('qMax')],
              ]),
            ]
          : '',
        C.wa
          ? [
              h('h3', null, T('rng')),
              seg('part', [
                ['all', T('rAll')],
                ['wa', T('rWa')],
              ]),
            ]
          : '',
        h(
          'div.sw2',
          null,
          vid
            ? h(
                'label',
                null,
                toggle({
                  get: () => st.audio,
                  set: (v) => {
                    st.audio = v;
                    est();
                  },
                  label: T('withA'),
                }),
                T('withA'),
              )
            : '',
          st.format === 'webm' || st.format === 'png'
            ? h(
                'label',
                null,
                toggle({ get: () => st.alpha, set: (v) => (st.alpha = v), label: T('alphaE') }),
                T('alphaE'),
              )
            : '',
        ),
        info,
      ]
        .flat(3)
        .filter(Boolean),
    );
    est();
  };
  const est = () => {
    const [w, hh] = dims(),
      [a, b] = rg(),
      n = b - a,
      s =
        st.format === 'mp4' || st.format === 'webm'
          ? ((bitrate(w, hh, st.fps, st.quality) + (st.audio ? 192000 : 0)) / 8) * n
          : st.format === 'gif'
            ? w * hh * st.fps * n * 0.55
            : st.format === 'png'
              ? w * hh * 1.4 * st.fps * n
              : n * 192000;
    info.textContent = `${ltr(timecode(n, C.fps))} · ${T('est')} ≈ ${ltr(bytes(Math.max(1000, s)))}`;
  };
  form();
  if (now) run();
  async function run() {
    const nm = safeName(C.name),
      path = !desk
        ? undefined
        : st.format === 'png'
          ? await desk.folder().then((p) => p && desk.join(p, nm + ' frames'))
          : await desk.saveAs(`${nm}.${st.format}`);
    if (desk && !path) return;
    Object.assign(last, st, { fps: undefined });
    const ac = new AbortController(),
      bar = h('progress', { max: '1', value: '0' }),
      msg = h('p.est', { dir: 'auto' }, '…'),
      pic = h('canvas.xprev', { width: 480, height: Math.round((480 * C.h) / C.w) }),
      pc = pic.getContext('2d'),
      t0 = performance.now();
    let shown = 0;
    d.el.querySelector('footer')?.remove();
    d.el.querySelector('h2').textContent = T('busyE');
    body.replaceChildren(
      pic,
      bar,
      msg,
      h('p.hint', null, T('keepOpen')),
      h('button.sec', { type: 'button', id: 'x-stop', onclick: () => ac.abort() }, T('cancelE')),
    );
    d.el.addEventListener('close', () => ac.abort());
    const [w, hh] = dims(),
      [a, b] = rg();
    view.hold = true;
    try {
      const r = await exportComp(
        R,
        { ...st, w, h: hh, from: a, to: b, path },
        (p) => {
          bar.value = p;
          const now = performance.now();
          if (now - shown > 180) {
            shown = now;
            if (st.format !== 'wav') {
              pc.clearRect(0, 0, pic.width, pic.height);
              pc.drawImage(R.canvas, 0, 0, pic.width, pic.height);
            }
            const s = ((now - t0) / 1000 / p) * (1 - p);
            msg.textContent = `${ltr(`${Math.round(p * 100)}%`)} · ${s > 90 ? `${Math.round(s / 60)} ${T('minU')}` : `${Math.ceil(s)} ${T('secU')}`} ${T('leftE')}`;
          }
        },
        ac.signal,
      );
      await done(r);
    } catch (e) {
      if (e.name !== 'AbortError') {
        console.error(e);
        toast(T('failE') + e.message, 'bad');
      }
      if (d.el.isConnected) d.close();
    } finally {
      view.hold = false;
      redraw();
    }
  }
  async function done(r) {
    if (r.saved && r.ext !== 'png') [r.blob] = await desk.files([r.path]);
    const url = r.blob ? URL.createObjectURL(r.blob) : '',
      name = r.saved ? r.path.split(/[\\/]/).pop() : `${safeName(C.name)}.${r.ext}`;
    d.el.querySelector('h2').textContent = T('ready');
    const isV = r.ext === 'mp4' || r.ext === 'webm',
      el = isV
        ? h('video.xprev', { src: url, controls: true, loop: true, playsinline: '' })
        : r.ext === 'gif'
          ? h('img.xprev', { src: url, alt: '' })
          : r.ext === 'wav'
            ? h('audio', { src: url, controls: true })
            : r.saved
              ? ''
              : h('p', null, T('pngDesc'));
    body.replaceChildren(
      ...[
        el,
        h(
          'p.est',
          { dir: 'ltr' },
          `${name}${r.blob ? ` · ${bytes(r.blob.size)}` : ''}` + (r.W ? ` · ${r.W}×${r.H} · ${r.frames} f` : ''),
        ),
        r.note ? h('p.hint', null, r.note) : '',
        r.saved
          ? h(
              'button.pri.wide',
              { type: 'button', id: 'x-show', onclick: () => desk.reveal(r.path) },
              icon('folder'),
              T('showF'),
            )
          : h(
              'button.pri.wide',
              {
                type: 'button',
                id: 'x-save',
                onclick: async () => {
                  try {
                    if (await saveFile(name, r.blob)) toast(T('savedF'));
                  } catch (e) {
                    toast(e.message, 'bad');
                  }
                },
              },
              icon('save'),
              T('saveF'),
            ),
      ].filter(Boolean),
    );
    bus.emit('exported', r);
  }
}

/* ---------- shortcuts ---------- */
words({ space: 'Space' });
const KEYS = [
  [
    'Playback',
    [
      [T('space'), 'Play / pause'],
      ['PgUp / PgDn', 'Previous / next frame'],
      ['0', 'Preview every frame'],
      ['Home / End', 'Start / end'],
      ['J / K', 'Previous / next keyframe'],
      ['B / N', 'Work area in / out'],
      ['M', 'Marker'],
    ],
  ],
  [
    'Reveal properties',
    [
      ['P', 'Position'],
      ['S', 'Scale'],
      ['R', 'Rotation'],
      ['T', 'Opacity'],
      ['A', 'Anchor'],
      ['U', 'Everything animated'],
    ],
  ],
  [
    'Layers and keyframes',
    [
      ['F9', 'Easy ease'],
      ['Ctrl D', 'Duplicate'],
      ['Ctrl Shift D', 'Split'],
      ['Ctrl Shift C', 'Pre-compose'],
      ['[  ]', 'Move in / out to playhead'],
      ['Alt [  ]', 'Trim'],
      ['← ↑ → ↓', 'Nudge one pixel (Shift: ten)'],
      ['Del', 'Delete'],
      ['F2', 'Rename'],
    ],
  ],
  [
    'Tools and files',
    [
      ['V', 'Select'],
      ['H', 'Hand'],
      ['Y', 'Anchor point'],
      ['G', 'Pen'],
      ['Q', 'Shape'],
      ['X', 'Text'],
      ['Ctrl B', 'Brush, stamp, eraser'],
      ['Ctrl P', 'Puppet pin'],
      ['W / Alt W', 'Roto brush'],
      ['Ctrl Z / Ctrl Shift Z', 'Undo / redo'],
      ['Ctrl S', 'Save project'],
      ['Ctrl O', 'Open project'],
      ['Ctrl I', 'Import'],
      ['Ctrl E', 'Export'],
      ['Ctrl M', 'Render queue'],
    ],
  ],
];
words({
  aboutT: 'About Laqta',
  aboutP: 'A free motion graphics and compositing editor. No account, no subscription, and your files stay with you.',
  aboutC: 'Made with the free work of others',
  aboutB: 'Open the licences',
});
const WORKS = [
  'Mediabunny (MPL-2.0)',
  'ag-psd and pako (MIT)',
  'UTIF2 (MIT)',
  'ISF effects by Vidvox and contributors (MIT)',
  'Fonts under the SIL Open Font License',
];
export const aboutDialog = () =>
  dialog(
    T('aboutT'),
    h(
      'div.about',
      null,
      logo(52),
      h('b', null, `Laqta ${desk?.version || '2.1'}`),
      h('p', null, T('aboutP')),
      h('h3', null, T('aboutC')),
      h(
        'ul',
        null,
        WORKS.concat(desk ? ['FFmpeg AAC encoder (LGPL-2.1)', 'Electron and Chromium'] : []).map((x) =>
          h('li', null, x),
        ),
      ),
    ),
    desk?.licences ? [{ l: T('aboutB'), i: 'folder', f: () => desk.licences() }] : [],
  );
export const keysDialog = () =>
  dialog(
    T('keysT'),
    h(
      'div.kgrid',
      null,
      KEYS.map(([t, l]) =>
        h(
          'div',
          null,
          h('h3', null, t),
          l.map(([k, d]) => h('p', null, h('span', null, d), h('kbd', { dir: 'ltr' }, k))),
        ),
      ),
    ),
    [],
    { cls: 'wide' },
  );
