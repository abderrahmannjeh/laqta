// Saving and opening: the file hand-off, zip archives, project files and the automatic local copy.
import { S, bus, setProject, newProject, comp } from './model.js';
import { media } from './media.js';
import { install, plugins } from './isf.js';
import { desk } from './desk.js';
import { debounce } from './util.js';
import { T } from './text.js';

/* ---------- hand a finished file to the person ----------
   Inside Claude the page asks its host to save; hosted anywhere else it is a normal browser download. */
let dl = null;
export const downloads = () =>
  (dl ||= (async () => {
    try {
      return (await window.claude?.use?.('downloads')) || null;
    } catch {
      return null;
    }
  })());
export async function saveFile(filename, data) {
  const blob = data instanceof Blob ? data : new Blob([data]);
  if (desk) {
    const p = await desk.saveAs(filename);
    if (!p) return false;
    await desk.write(p, blob);
    return true;
  }
  if (window.claude?.use) {
    const d = await downloads();
    if (!d) throw new Error(T('noSave'));
    try {
      await d.save({ filename, data: blob });
      return true;
    } catch (e) {
      if (e?.code === 'declined') return false;
      throw new Error(
        e?.code === 'host_unavailable' ? T('noSaveHere') : e?.code === 'too_large' ? T('tooLarge') : T('noSave'),
      );
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
export const safeName = (s) =>
  (s || 'laqta')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .trim()
    .slice(0, 80) || 'laqta';

/* ---------- zip (stored, no compression: media is compressed already) ---------- */
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();
async function crc(blob) {
  let c = 0xffffffff;
  for (let o = 0; o < blob.size; o += 4194304) {
    const b = new Uint8Array(await blob.slice(o, o + 4194304).arrayBuffer());
    for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
export async function zip(files, quick) {
  // [{ name, blob }]; quick leaves the checksums out
  const parts = [],
    dir = [];
  let off = 0;
  const enc = new TextEncoder();
  for (const { name, blob } of files) {
    const n = enc.encode(name),
      c = quick ? 0 : await crc(blob),
      h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x800, true);
    h.setUint16(12, 0x5c21, true);
    h.setUint32(14, c, true);
    h.setUint32(18, blob.size, true);
    h.setUint32(22, blob.size, true);
    h.setUint16(26, n.length, true);
    const d = new DataView(new ArrayBuffer(46));
    d.setUint32(0, 0x02014b50, true);
    d.setUint16(4, 20, true);
    d.setUint16(6, 20, true);
    d.setUint16(8, 0x800, true);
    d.setUint16(14, 0x5c21, true);
    d.setUint32(16, c, true);
    d.setUint32(20, blob.size, true);
    d.setUint32(24, blob.size, true);
    d.setUint16(28, n.length, true);
    d.setUint32(42, off, true);
    parts.push(h.buffer, n, blob);
    dir.push(d.buffer, n);
    off += 30 + n.length + blob.size;
  }
  const size = dir.reduce((s, x) => s + x.byteLength, 0),
    e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, e.buffer], { type: 'application/zip' });
}
export async function unzip(blob) {
  const tail = new DataView(await blob.slice(Math.max(0, blob.size - 66000)).arrayBuffer());
  let p = tail.byteLength - 22;
  while (p >= 0 && tail.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw new Error(T('badFile'));
  const n = tail.getUint16(p + 10, true),
    size = tail.getUint32(p + 12, true),
    at = tail.getUint32(p + 16, true),
    d = new DataView(await blob.slice(at, at + size).arrayBuffer()),
    dec = new TextDecoder(),
    out = new Map();
  let o = 0;
  for (let i = 0; i < n && o + 46 <= d.byteLength; i++) {
    const m = d.getUint16(o + 10, true),
      cs = d.getUint32(o + 20, true),
      nl = d.getUint16(o + 28, true),
      xl = d.getUint16(o + 30, true),
      cl = d.getUint16(o + 32, true),
      lo = d.getUint32(o + 42, true),
      name = dec.decode(new Uint8Array(d.buffer, o + 46, nl));
    o += 46 + nl + xl + cl;
    const lh = new DataView(await blob.slice(lo, lo + 30).arrayBuffer()),
      s = lo + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    let b = blob.slice(s, s + cs);
    if (m === 8) b = await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    out.set(name, b);
  }
  return out;
}

/* ---------- project files ---------- */
const ext = (n) => (n.match(/\.[a-z0-9]{1,5}$/i) || ['.bin'])[0].toLowerCase();
/* Remember where a file came from; without a place on disk its bytes are kept instead. */
export function keepMedia(A, blob) {
  const p = desk && (blob?.parts?.length ? blob.parts : desk.pathOf(blob));
  if (p) {
    if (Array.isArray(p)) A.paths = p;
    else A.path = p;
    return;
  }
  store('media', A.id, blob);
}
export async function packProject(whole) {
  const used = new Set(Object.values(S.P.comps).flatMap((C) => C.layers.flatMap((L) => L.fx.map((f) => f.type)))),
    P = { ...S.P };
  delete P.file;
  if (P.plug) P.plug = Object.fromEntries(Object.entries(P.plug).filter(([k]) => used.has(k)));
  const files = [{ name: 'project.json', blob: new Blob([JSON.stringify(P)], { type: 'application/json' }) }];
  for (const A of Object.values(S.P.assets)) {
    const b = media.get(A.id).blob;
    if (b && (whole || !desk || !(A.path || A.paths))) files.push({ name: `media/${A.id}${ext(A.name)}`, blob: b });
  }
  return zip(files);
}
export const isOwn = (P) => !!P && !!P.comps && !!P.assets;
const valid = (P) =>
  P &&
  typeof P === 'object' &&
  P.comps &&
  P.assets &&
  P.comps[P.cur] &&
  Object.values(P.comps).every((C) => Array.isArray(C.layers) && C.w > 0 && C.h > 0 && C.fps > 0 && C.dur > 0);
export async function openProject(file) {
  let P,
    bin = new Map();
  if (/\.json$/i.test(file.name)) P = JSON.parse(await file.text());
  else {
    bin = await unzip(file);
    const j = bin.get('project.json');
    if (!j) throw new Error(T('badFile'));
    P = JSON.parse(await j.text());
  }
  if (!valid(P)) throw new Error(T('badFile'));
  media.dropVideos();
  for (const id of [...media.store.keys()]) media.forget(id);
  const jobs = [],
    at = desk?.pathOf(file) || '',
    far = [];
  for (const A of Object.values(P.assets)) {
    let hit = false;
    for (const [name, b] of bin)
      if (name.startsWith(`media/${A.id}.`)) {
        hit = true;
        const f = new Blob([b], { type: A.mime });
        jobs.push(() => media.revive(A, f));
        delete A.path;
        delete A.paths;
        delete A.rel;
        store('media', A.id, f);
      }
    if (!hit) far.push(A);
  }
  delete P.file;
  if (at) P.file = at;
  setProject(P);
  if (far.length) jobs.push(() => fetchFar(far, at));
  for (const j of jobs) await j();
  media.allFonts();
  return true;
}

/* ---------- automatic local copy (IndexedDB); everything here may fail quietly in a private window ---------- */
let db = null;
const open = () =>
  (db ||= new Promise((r) => {
    try {
      const q = indexedDB.open('laqta', 1);
      q.onupgradeneeded = () => {
        q.result.createObjectStore('kv');
        q.result.createObjectStore('media');
      };
      q.onsuccess = () => r(q.result);
      q.onerror = () => r(null);
    } catch {
      r(null);
    }
  }));
export async function store(st, k, v) {
  const d = await open();
  if (!d) return false;
  return new Promise((r) => {
    try {
      const x = d.transaction(st, 'readwrite');
      v === undefined ? x.objectStore(st).delete(k) : x.objectStore(st).put(v, k);
      x.oncomplete = () => r(true);
      x.onerror = x.onabort = () => r(false);
    } catch {
      r(false);
    }
  });
}
export async function load(st, k) {
  const d = await open();
  if (!d) return;
  return new Promise((r) => {
    try {
      const q = d.transaction(st).objectStore(st)[k === undefined ? 'getAllKeys' : 'get'](k);
      q.onsuccess = () => r(q.result);
      q.onerror = () => r();
    } catch {
      r();
    }
  });
}
export const autosave = debounce(async () => {
  if (!S.P) return;
  const ok = await store('kv', 'project', JSON.stringify(S.P));
  bus.emit('saved', ok);
}, 900);
export const saveNow = async () => (S.P ? store('kv', 'project', JSON.stringify(S.P)) : false);
export async function restore(json) {
  json ||= await load('kv', 'project');
  if (!json) return false;
  let P;
  try {
    P = typeof json === 'string' ? JSON.parse(json) : json;
  } catch {
    return false;
  }
  if (!valid(P)) return false;
  setProject(P);
  (async () => {
    const far = Object.values(P.assets).filter((A) => desk && (A.path || A.paths));
    if (far.length) await fetchFar(far, P.file || '');
    for (const A of Object.values(P.assets)) {
      if (far.includes(A)) continue;
      const b = await load('media', A.id);
      if (b) await media.revive(A, b);
      else media.get(A.id).bad = true;
    }
    bus.emit('change');
  })();
  media.allFonts();
  return true;
}
/* Media that stayed where it was: looked up by its full path, then by its place next to the project. */
async function fetchFar(As, base) {
  if (!desk) {
    for (const A of As) media.get(A.id).bad = true;
    return;
  }
  const one = As.filter((A) => !A.paths),
    got = await desk.resolve(
      one.map((A) => ({ path: A.path, rel: A.rel, name: A.name })),
      base,
    ),
    ok = one.map((A, i) => [A, got[i]]).filter((q) => q[1]);
  for (const A of one) if (!ok.some((q) => q[0] === A)) media.get(A.id).bad = true;
  const fs = await desk.files(ok.map((q) => q[1])),
    by = new Map(fs.map((f) => [desk.pathOf(f), f]));
  for (const [A, p] of ok) {
    const f = by.get(p);
    if (f) {
      A.path = p;
      await media.revive(A, f);
    } else media.get(A.id).bad = true;
  }
  for (const A of As.filter((A) => A.paths)) {
    const there = await desk.exists(A.paths);
    const l = there.every(Boolean) ? await desk.files(A.paths) : [];
    if (l.length) await media.revive(A, await seqBlob(l));
    else media.get(A.id).bad = true;
  }
  bus.emit('media');
  bus.emit('change');
}
/* A run of numbered pictures travels as one file. On the desktop it only points at the pictures. */
export async function seqBlob(fs) {
  const z = new File(
    [
      await zip(
        fs.map((f) => ({ name: f.name, blob: f })),
        true,
      ),
    ],
    'frames.seq',
    { type: 'application/zip' },
  );
  if (desk) z.parts = fs.map((f) => desk.pathOf(f)).filter(Boolean);
  return z;
}
/* Forget media no project refers to any more. */
export async function tidy() {
  const keys = (await load('media')) || [];
  for (const k of keys) if (!S.P.assets[k]) store('media', k, undefined);
}
/* Plugins stay installed on this computer; a project also carries the ones it uses. */
const PLUG = /\.(fs|frag|isf|glsl)$/i,
  VERT = /\.(vs|vert)$/i;
export const keepPlugins = () =>
  store(
    'kv',
    'plugins',
    [...plugins.values()].filter((q) => !q.own),
  );
export async function loadPlugins() {
  for (const q of (await load('kv', 'plugins')) || [])
    try {
      install(q);
    } catch (e) {
      console.warn(q.name, e);
    }
}
async function plugIn(files, bad) {
  const V = new Map(),
    out = [];
  for (const f of files) if (VERT.test(f.name)) V.set(f.name.replace(VERT, '').toLowerCase(), await f.text());
  for (const f of files)
    if (PLUG.test(f.name)) {
      const name = f.name.replace(PLUG, '');
      try {
        out.push(install({ name, fs: await f.text(), vs: V.get(name.toLowerCase()) || '' }).id);
      } catch (e) {
        bad.push(`${f.name} (${e.message})`);
      }
    }
  return out;
}
export async function importFiles(files) {
  const out = [],
    bad = [],
    plugs = await plugIn(files, bad);
  for (const f of files.filter((f) => !PLUG.test(f.name) && !VERT.test(f.name)))
    try {
      const A = await media.add(f, f.seqInfo);
      keepMedia(A, f);
      out.push(A);
    } catch (e) {
      console.warn(e);
      bad.push(f.name);
    }
  return { out, bad, plugs };
}
/* Save the project. On the desktop it goes back to its own file; media stays outside unless the person wants everything in one place. */
export async function writeProject(name, o = {}) {
  if (!desk) return saveFile(name + '.laqta.zip', await packProject(true));
  const p = (!o.as && !o.whole && desk.project) || (await desk.saveAs(name + '.laqta'));
  if (!p) return false;
  if (!o.whole) {
    const l = Object.values(S.P.assets).filter((A) => A.path),
      rel = await desk.relative(
        p,
        l.map((A) => A.path),
      );
    l.forEach((A, i) => {
      A.rel = rel[i];
    });
    S.P.file = p;
    desk.project = p;
  }
  await desk.write(p, await packProject(o.whole));
  return true;
}
export const freshProject = (o) => {
  media.dropVideos();
  setProject(newProject(o));
};
