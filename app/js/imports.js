// Whatever arrives as a whole project or as a set of files: After Effects, Lottie and Photoshop documents, numbered pictures, and footage that has gone missing.
import { S, bus, comp, commit, setProject, newProject, newLayer, addLayer, upgrade, newItem } from './model.js';
import { media, kindOf } from './media.js';
import { keepMedia, seqBlob, unzip, openProject, isOwn, restore } from './files.js';
import { desk } from './desk.js';
import { dialog, field, num, icon, toast, hush } from './widgets.js';
import { h } from './util.js';
import { T, words } from './text.js';

words({
  impR: 'Imported',
  impF: 'Could not read this file: ',
  impNone: 'nothing to show was found in it',
  reading: 'Reading the project…',
  scN: ['scene', 'scenes'],
  lyN: ['layer', 'layers'],
  okB: 'Done',
  missT: 'Missing files',
  missP:
    'The project points to files that are not here yet. Choose them, or the folder they are in: they are matched by name.',
  pickF: 'Choose files…',
  pickD: 'Choose a folder…',
  later: 'Later',
  found: ' found',
  stillM: ' still missing',
  findM: 'Find missing files…',
  more: 'and %n more',
  skT: 'Left out',
  skP: 'These have no counterpart here.',
  exT: 'Expressions switched off',
  exP: 'They use something this program does not know, so the stored value is shown instead.',
  foT: 'Fonts not installed here',
  foP: 'A stand-in is shown until you import the font files.',
  noT: 'Good to know',
  n_par: 'Non-square pixels are treated as square.',
  n_guide: 'Guide layers are switched off.',
  n_psd: 'Layers taken from Photoshop files need the .psd file.',
  n_camrot: 'A camera or light that is both aimed at a point and turned by hand keeps only its aim.',
  n_runs: 'Text with several styles in one layer takes the first style.',
  n_curvekeys: 'Animated curves keep their first shape.',
  n_track: 'Stabilizing and camera tracking need to be analysed again: select the effect and press Analyse.',
  n_points: 'Effect points on text and shape layers may need to be moved.',
  n_stencil: 'The luminescent blending mode is shown as normal.',
  seqT: 'Numbered pictures',
  seqP: 'These pictures are numbered. Play them as one clip?',
  seqY: 'One clip',
  seqN: 'Separate pictures',
  seqF: 'Frames per second',
  noShapes: 'Nothing to convert in this drawing',
});
const AE = /\.(aep|aepx|aet|aetx)$/i,
  PS = /\.ps[db]$/i,
  LOT = /\.lottie$/i,
  JS = /\.json$/i,
  n = (k, x) => `${x} ${T(k)[x === 1 ? 0 : 1]}`,
  esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  file = (p) =>
    String(p || '')
      .split(/[\\/]/)
      .pop();
export const ACCEPT =
    'video/*,image/*,audio/*,.cube,.ttf,.otf,.woff,.woff2,.mkv,.mov,.glb,.gltf,.obj,.fs,.vs,.frag,.isf,.aep,.aepx,.aet,.json,.lottie,.psd,.psb,.tif,.tiff,.tga,.srt,.vtt',
  OPEN = '.laqta,.zip,.json,.aep,.aepx,.aet,.lottie,.psd,.psb';
export const isDoc = (f) => AE.test(f.name) || PS.test(f.name) || LOT.test(f.name) || JS.test(f.name);

/* Opens every project-like file of a set and returns the files that are plain media. With fresh, the result replaces the current project. */
export async function takeDocs(files, fresh = false) {
  const docs = files.filter(isDoc),
    rest = files.filter((f) => !isDoc(f));
  if (!docs.length) return rest;
  let first = fresh || !!S.P.sample;
  const used = new Set();
  for (const f of docs) {
    let was = '';
    const unsaved = S.dirty;
    try {
      if (JS.test(f.name)) {
        const j = JSON.parse(await f.text());
        if (isOwn(j)) {
          await openProject(f);
          toast(T('openedP'));
          continue;
        }
        if (!Array.isArray(j.layers)) {
          if (docs.some((d) => LOT.test(d.name) || AE.test(d.name))) continue;
          throw new Error(T('badFile'));
        }
      }
      toast(T('reading'));
      await new Promise((r) => setTimeout(r, 30));
      const blank = first ? newProject({ w: 1920, h: 1080 }) : null;
      if (blank) {
        was = JSON.stringify(S.P);
        media.dropVideos();
        for (const id of [...media.store.keys()]) media.forget(id);
        setProject(blank);
      }
      const got = AE.test(f.name)
        ? await aep(f)
        : PS.test(f.name)
          ? await (await import('./psd.js')).fromPsd(f, f.name)
          : await lottie(f, rest, used);
      if (!got.comps[got.rep.main]) throw new Error(T('impNone'));
      Object.assign(S.P.comps, got.comps);
      S.P.cur = got.rep.main;
      S.sel = [];
      S.time = 0;
      if (blank) {
        delete S.P.comps[S.P.main];
        S.P.main = got.rep.main;
        S.P.name = f.name.replace(/\.[^.]+$/, '');
      }
      upgrade(S.P);
      keep(got);
      first = false;
      was = '';
      const bin = rest.filter((r) => !used.has(r));
      if (bin.length) for (const r of (await relink(bin, false)).used) used.add(r);
      if (got.rep.missing.length && desk) await auto(f);
      commit();
      bus.emit('media');
      bus.emit('opencomp', got.rep.main);
      hush();
      media.allFonts().then(() => bus.emit('frame'));
      report(got.rep);
    } catch (e) {
      console.error(e);
      if (was) {
        await restore(was);
        if (unsaved) bus.emit('commit');
      }
      toast(T('impF') + f.name + (e.message ? ` (${e.message})` : ''), 'bad');
    }
  } // an unreadable file must not cost the open project
  return rest.filter((r) => !used.has(r));
}
const keep = (got) => {
  for (const C of Object.values(got.comps))
    for (const L of C.layers) {
      const b = media.get(L.src || '').blob;
      if (b && S.P.assets[L.src]) keepMedia(S.P.assets[L.src], b);
    }
};
async function aep(f) {
  const { fromAep } = await import('./aemap.js');
  return fromAep(await f.arrayBuffer(), f.name.replace(/\.[^.]+$/, ''));
}
async function lottie(f, rest, used) {
  const { fromLottie, isLottie } = await import('./lottie.js');
  let j,
    bin = new Map();
  if (LOT.test(f.name)) {
    bin = await unzip(f);
    const k = [...bin.keys()].filter((k) => /^(a|animations)\/.*\.json$/i.test(k)).sort()[0];
    if (!k) throw new Error(T('badFile'));
    j = JSON.parse(await bin.get(k).text());
  } else j = JSON.parse(await f.text());
  if (!isLottie(j)) throw new Error(T('badFile'));
  return fromLottie(j, f.name.replace(/\.[^.]+$/, ''), (path, nm) => {
    for (const [k, b] of bin)
      if (file(k) === nm)
        return new File([b], nm, {
          type: /svg$/i.test(nm) ? 'image/svg+xml' : /jpe?g$/i.test(nm) ? 'image/jpeg' : 'image/png',
        });
    const r = rest.find((r) => r.name.toLowerCase() === nm.toLowerCase());
    if (r) used.add(r);
    return r || null;
  });
}

/* ---------- missing footage ---------- */
export const missing = () =>
  Object.values(S.P.assets).filter((A) => A.kind !== 'matte' && (!media.get(A.id).blob || media.get(A.id).bad));
export async function relink(files, save = true) {
  const by = new Map(files.map((f) => [f.name.toLowerCase(), f])),
    used = new Set();
  let done = 0;
  for (const A of missing()) {
    const q = A.need || {};
    let f = null;
    if (A.kind === 'seq') {
      const re = new RegExp(
          '^' + esc(q.prefix || A.name.replace(/\.[^.]+$/, '')) + '(\\d+)' + esc(q.ext || '') + '$',
          'i',
        ),
        fs = files.filter((x) => re.test(x.name)).sort((a, b) => +re.exec(a.name)[1] - +re.exec(b.name)[1]);
      if (fs.length) {
        f = await pack(fs);
        fs.forEach((x) => used.add(x));
      }
    } else {
      f = by.get(A.name.toLowerCase()) || by.get(file(q.path).toLowerCase()) || null;
      if (f) used.add(f);
    }
    if (!f) continue;
    const box = [A.w, A.h],
      kind = kindOf(f);
    if (kind === 'video' || kind === 'audio' || kind === 'image') A.kind = kind;
    A.mime = f.type;
    if (q.layer && PS.test(f.name)) {
      const p = await psdLayer(f, q.layer, box);
      if (p) {
        f = p;
        A.kind = 'image';
      }
    }
    await media.revive(A, f);
    if (media.get(A.id).bad) {
      A.w = box[0];
      A.h = box[1];
      continue;
    }
    A.size = f.size;
    delete A.need;
    for (const C of Object.values(S.P.comps))
      for (const L of C.layers)
        if (L.src === A.id && ['image', 'video'].includes(L.type) && ['image', 'video', 'seq'].includes(A.kind))
          L.type = A.kind === 'image' ? 'image' : 'video';
    keepMedia(A, f);
    done++;
  }
  if (done) {
    upgrade(S.P);
    if (save) {
      commit();
      bus.emit('media');
    }
  }
  return { done, left: missing().length, used };
}
async function psdLayer(f, name, box) {
  const { loadPsd } = await import('./psd.js'),
    P = await loadPsd(f),
    find = (l) => {
      for (const q of l || []) {
        if (q.name === name && q.canvas) return q;
        const r = find(q.children);
        if (r) return r;
      }
      return null;
    },
    q = find(P.children);
  if (!q) return null;
  const full = box[0] === P.width && box[1] === P.height,
    c = document.createElement('canvas');
  c.width = full ? P.width : q.canvas.width;
  c.height = full ? P.height : q.canvas.height;
  c.getContext('2d').drawImage(q.canvas, full ? q.left || 0 : 0, full ? q.top || 0 : 0);
  return new File([await new Promise((r) => c.toBlob(r, 'image/png'))], name + '.png', { type: 'image/png' });
}
async function auto(f) {
  try {
    const got = await desk.locate(
      f,
      missing().map((A) => ({ ...A.need, name: A.name, kind: A.kind })),
    );
    if (got?.length) await relink(got, false);
  } catch (e) {
    console.warn(e);
  }
}
export const pick = (o, f) => {
  const i = h('input', { type: 'file', multiple: o.multi, accept: o.accept, style: { display: 'none' } });
  if (o.dir) i.webkitdirectory = true;
  document.body.append(i);
  i.addEventListener('change', () => {
    const fs = [...i.files];
    i.remove();
    if (fs.length) f(fs);
  });
  i.addEventListener('cancel', () => i.remove());
  i.click();
};

const listOf = (a, max = 8) =>
    h(
      'ul.rl',
      null,
      a.slice(0, max).map((x) => h('li', { dir: 'auto' }, x)),
      a.length > max ? h('li.t', null, T('more').replace('%n', a.length - max)) : '',
    ),
  names = () => missing().map((A) => (A.kind === 'seq' ? A.name : file(A.need?.path || A.name)));
function missBox(done) {
  const box = h('div.miss'),
    show = () => {
      const m = names();
      box.replaceChildren(
        ...(m.length
          ? [
              h('h3', null, `${T('missT')} (${m.length})`),
              h('p.hint', null, T('missP')),
              listOf([...new Set(m)]),
              h(
                'div.brow',
                null,
                h(
                  'button.pri',
                  { type: 'button', id: 'm-files', onclick: () => pick({ multi: true }, take) },
                  icon('import'),
                  T('pickF'),
                ),
                'webkitdirectory' in document.createElement('input') && matchMedia('(hover: hover)').matches
                  ? h(
                      'button.sec',
                      { type: 'button', id: 'm-dir', onclick: () => pick({ dir: true, multi: true }, take) },
                      icon('folder'),
                      T('pickD'),
                    )
                  : '',
              ),
            ]
          : []),
      );
      if (!m.length) done?.();
    };
  const take = async (fs) => {
    const r = await relink(fs);
    toast(`${r.done}${T('found')}${r.left ? `, ${r.left}${T('stillM')}` : ''}`, r.done ? '' : 'bad');
    show();
  };
  show();
  return box;
}
export const findMissing = () => {
  const d = dialog(
    T('missT'),
    missBox(() => d?.close()),
    [{ l: T('later') }],
  );
};
export function report(rep) {
  const sk = [...rep.skipped].sort((a, b) => b[1] - a[1]).map(([k, x]) => (x > 1 ? `${k} ×${x}` : k)),
    body = [h('p.sum', null, `${n('scN', rep.scenes)} · ${n('lyN', rep.layers)}`)],
    sec = (t, p, l) => l.length && body.push(h('h3', null, t), p ? h('p.hint', null, p) : '', listOf(l));
  const m = missing().length;
  if (m) body.push(missBox());
  sec(T('skT'), T('skP'), sk);
  sec(T('exT'), T('exP'), [...new Set(rep.expr)]);
  sec(
    T('foT'),
    T('foP'),
    [...(rep.fonts || [])].filter((f) => !installed(f)),
  );
  sec(
    T('noT'),
    '',
    [...rep.notes].map((k) => T('n_' + k)),
  );
  if (body.length === 1) return toast(`${T('impR')}: ${body[0].textContent}`);
  dialog(`${T('impR')}: ${rep.name}`, h('div.rep', null, body), [{ l: T(m ? 'later' : 'okB'), pri: !m, id: 'r-ok' }]);
}
/* A font that is not installed measures exactly like the generic one behind it. */
export function installed(f) {
  const x = document.createElement('canvas').getContext('2d'),
    w = (s) => {
      x.font = s;
      return x.measureText('mmWWlliiQ@10ض').width;
    };
  return ['monospace', 'serif'].some((g) => w(`40px "${f}", ${g}`) !== w(`40px ${g}`));
}

/* ---------- numbered pictures ---------- */
const NUM = /^(.*?)(\d{2,})(\.(?:png|jpe?g|webp|bmp|tiff?|tga))$/i,
  pack = seqBlob;
export async function clips(files) {
  const g = new Map();
  for (const f of files) {
    const m = NUM.exec(f.name);
    if (m) {
      const k = (m[1] + '|' + m[3]).toLowerCase();
      g.has(k) || g.set(k, []);
      g.get(k).push([+m[2], f]);
    }
  }
  const runs = [...g.values()].filter((a) => a.length >= 5);
  if (!runs.length) return files;
  const st = { fps: comp().fps };
  const one = await new Promise((ok) => {
    let v = false;
    dialog(
      T('seqT'),
      [
        h('p', null, T('seqP')),
        listOf(
          runs.map((r) => {
            r.sort((a, b) => a[0] - b[0]);
            return `${r[0][1].name} … ${r[r.length - 1][1].name} (${r.length})`;
          }),
        ),
        h(
          'div.frow',
          null,
          field(T('seqF'), num({ get: () => st.fps, set: (x) => (st.fps = x), min: 1, max: 120, dec: 3, id: 'q-fps' })),
        ),
      ],
      [
        {
          l: T('seqY'),
          pri: 1,
          id: 'q-yes',
          f: () => {
            v = true;
          },
        },
        { l: T('seqN'), id: 'q-no' },
      ],
      { onclose: () => ok(v) },
    );
  });
  if (!one) return files;
  const gone = new Set(runs.flat().map((r) => r[1])),
    out = files.filter((f) => !gone.has(f));
  for (const r of runs) {
    const f = await pack(r.map((x) => x[1])),
      m = NUM.exec(r[0][1].name);
    f.seqInfo = { fps: st.fps, name: `${m[1]}[${m[2]}-${NUM.exec(r[r.length - 1][1].name)[2]}]${m[3]}` };
    out.push(f);
  }
  return out;
}

/* Files and folders dropped on the window. */
export async function dropped(dt) {
  const roots = [...(dt?.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!roots.some((r) => r.isDirectory)) return [...(dt?.files || [])];
  const out = [],
    walk = async (e, d) => {
      if (out.length > 6000 || d > 8) return;
      if (e.isFile) {
        const f = await new Promise((r, x) => e.file(r, x)).catch(() => null);
        if (f && !f.name.startsWith('.')) out.push(f);
      } else {
        const rd = e.createReader();
        for (;;) {
          const l = await new Promise((r, x) => rd.readEntries(r, x)).catch(() => []);
          if (!l.length) break;
          for (const q of l) await walk(q, d + 1);
        }
      }
    };
  for (const r of roots) await walk(r, 0);
  return out;
}

/* ---------- drawing to shapes ---------- */
export const isDrawing = (L) =>
  L.type === 'image' && /svg/i.test(S.P.assets[L.src]?.mime + S.P.assets[L.src]?.name) && !!media.get(L.src).blob;
export async function toShapes(L) {
  const { fromSvg } = await import('./svg.js'),
    A = S.P.assets[L.src],
    C = comp(),
    D = fromSvg(await media.get(A.id).blob.text());
  if (!D.items.length) return toast(T('noShapes'), 'bad');
  let items = D.items;
  const kx = A.w / D.w,
    ky = A.h / D.h;
  if (Math.abs(kx - 1) > 1e-3 || Math.abs(ky - 1) > 1e-3 || D.x || D.y) {
    const g = newItem('gr');
    g.name = 'Drawing';
    g.it = items;
    g.p.anchor.v = [D.x, D.y];
    g.p.scale.v = [kx * 100, ky * 100];
    items = [g];
  }
  const N = newLayer('shape', C, {
    sh: { kind: 'tree' },
    items,
    name: (L.name || A.name).replace(/\.svg$/i, ''),
    ip: L.ip,
    op: L.op,
    st: L.st,
    d3: L.d3,
    parent: L.parent,
    blend: L.blend,
  });
  for (const k of ['anchor', 'position', 'scale', 'rotation', 'opacity', 'rx', 'ry', 'ori', 'px', 'py', 'pz'])
    if (L.p[k]) N.p[k] = structuredClone(L.p[k]);
  if (L.sep) N.sep = true;
  N.fx = structuredClone(L.fx);
  addLayer(N, C, C.layers.indexOf(L));
  L.on = false;
  S.sel = [N.id];
  commit();
  bus.emit('select');
  return N;
}
