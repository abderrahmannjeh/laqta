// Opens Lottie animations (.json, .lottie) as editable scenes: the format mirrors After Effects, so layers, shapes, keyframes and mattes map one to one.
import { S, newLayer, newComp, newItem, newMask, newAnim, newFx, zoom0 } from './model.js';
import { FXMAP, fontOf, near, hang } from './aemap.js';
import { FX } from './effects.js';
import { compile } from './expr.js';
import { media } from './media.js';
import { uid, clamp, copy } from './util.js';

export const isLottie = (j) => !!j && Array.isArray(j.layers) && Number.isFinite(j.op) && j.w > 0 && j.h > 0;
const num = (v, d = 0) => {
    const x = Array.isArray(v) ? v[0] : v;
    return Number.isFinite(x) ? x : d;
  },
  n1 =
    (m = 1, a = 0) =>
    (v) =>
      num(v) * m + a,
  xy = (v) => [num(v?.[0]), num(v?.[1])],
  xyz = (v, z = 0) => [num(v?.[0]), num(v?.[1]), num(v?.[2], z)],
  bool = (v) => !!num(v);
const rgb = (v) => {
    const k = v.some((x) => x > 1.001) ? 255 : 1;
    return [clamp(num(v[0]) / k), clamp(num(v[1] / k)), clamp(num(v[2] / k)), 1];
  },
  path = (v) => {
    const p = Array.isArray(v) ? v[0] : v;
    return p?.v ? { c: !!p.c, v: copy(p.v), i: copy(p.i), o: copy(p.o) } : { c: true, v: [], i: [], o: [] };
  };
const grad = (n) => (v) => {
  const out = [],
    al = [];
  for (let i = 0; i < n; i++) out.push(v.slice(i * 4, i * 4 + 4));
  for (let i = n * 4; i + 1 < v.length; i += 2) al.push([v[i], v[i + 1]]);
  const a = (t) => {
      if (!al.length) return 1;
      if (t <= al[0][0]) return al[0][1];
      for (let i = 1; i < al.length; i++)
        if (t <= al[i][0]) {
          const [p, x] = al[i - 1],
            [q, y] = al[i];
          return q > p ? x + ((y - x) * (t - p)) / (q - p) : y;
        }
      return al[al.length - 1][1];
    },
    ts = new Set(out.map((s) => s[0]));
  const c = (t) => {
    if (t <= out[0][0]) return out[0];
    for (let i = 1; i < out.length; i++)
      if (t <= out[i][0]) {
        const p = out[i - 1],
          q = out[i],
          u = q[0] > p[0] ? (t - p[0]) / (q[0] - p[0]) : 1;
        return p.map((x, j) => x + (q[j] - x) * u);
      }
    return out[out.length - 1];
  };
  for (const [t] of al)
    if (![...ts].some((x) => Math.abs(x - t) < 1e-3)) {
      out.push([t, ...c(t).slice(1)]);
    }
  return out.sort((p, q) => p[0] - q[0]).map((s) => [s[0], s[1], s[2], s[3], a(s[0])]);
};
/* The exporter writes expressions with helper calls; they are turned back into plain ones. */
const plainX = (x) =>
  x
    .replace(/^\s*var \$bm_rt;\s*/, '')
    .replace(/\$bm_rt\s*=\s*/g, '')
    .replace(/\$bm_(sum|add)\(/g, 'add(')
    .replace(/\$bm_sub\(/g, 'sub(')
    .replace(/\$bm_mul\(/g, 'mul(')
    .replace(/\$bm_div\(/g, 'div(')
    .replace(/\$bm_neg\(/g, 'mul(-1,')
    .replace(/\$bm_mod\(/g, 'mod(')
    .trim()
    .replace(/;$/, '');

export async function fromLottie(J, name, find = () => null) {
  const fr = J.fr || 30,
    comps = {},
    ids = new Map(),
    rep = { name, scenes: 0, layers: 0, missing: [], skipped: new Map(), expr: [], notes: new Set() },
    skip = (n) => rep.skipped.set(n, (rep.skipped.get(n) || 0) + 1),
    refs = new Map((J.assets || []).map((a) => [a.id, a])),
    imgs = new Map();
  const size = {};
  const seen = (ls) => {
    for (const l of ls || [])
      if (l.ty === 0 && l.refId) {
        const s = (size[l.refId] ||= [0, 0, 0]);
        s[0] = Math.max(s[0], l.w || 0);
        s[1] = Math.max(s[1], l.h || 0);
      }
  };
  seen(J.layers);
  for (const a of J.assets || []) seen(a.layers);
  const mk = (nm, w, h, layers) => {
    const end = Math.max(J.op / fr, 0.1, ...layers.map((l) => Math.min(l.op / fr || 0, 3600))),
      C = newComp({
        name: nm,
        w: Math.max(1, Math.round(w)),
        h: Math.max(1, Math.round(h)),
        fps: Math.round(fr * 1000) / 1000,
        dur: end,
        bg: [1, 1, 1, 1],
        under: true,
      });
    comps[C.id] = C;
    return C;
  };
  const root = mk(J.nm || name, J.w, J.h, J.layers);
  root.dur = (J.op - J.ip) / fr;
  rep.main = root.id;
  for (const m of J.markers || []) root.markers.push({ t: (m.tm - J.ip) / fr, l: String(m.cm ?? '').slice(0, 80) });
  for (const a of J.assets || [])
    if (a.layers)
      ids.set(a.id, mk(a.nm || a.id, a.w || size[a.id]?.[0] || J.w, a.h || size[a.id]?.[1] || J.h, a.layers));
  for (const a of J.assets || [])
    if ((!a.layers && (a.p || a.u) && !/\.(mp3|wav|m4a|ogg)$/i.test(a.p || '')) || (!a.layers && a.p && a.t === 2)) {
      const fn = (a.p || '').split('/').pop();
      let b = null;
      if (/^data:/.test(a.p)) {
        const [hd, d] = a.p.split(','),
          m = hd.slice(5).split(';')[0],
          raw = /base64/.test(hd) ? atob(d) : decodeURIComponent(d),
          u = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i);
        b = new File([u], `${a.id}.${(m.split('/')[1] || 'png').replace('svg+xml', 'svg').replace('jpeg', 'jpg')}`, {
          type: m,
        });
      } else b = find((a.u || '') + a.p, fn);
      let A = null;
      if (b)
        try {
          A = await media.add(b);
        } catch {
          b = null;
        }
      if (!A) {
        A = { id: uid(), kind: 'image', name: fn || a.id, size: 0, mime: '', w: a.w, h: a.h, need: { path: fn } };
        S.P.assets[A.id] = A;
        rep.missing.push(A);
      }
      imgs.set(a.id, [A, a.w || A.w || 1, a.h || A.h || 1]);
    }
  const fonts = new Map();
  for (const f of J.fonts?.list || []) {
    const q = fontOf(f.fName);
    if (!q.known && f.fFamily) q.font = f.fFamily;
    fonts.set(f.fName, q);
    await Promise.race([
      media.font(q.font, q.known ? near(q.font, q.weight) : q.weight),
      new Promise((r) => setTimeout(r, 5000)),
    ]);
    if (!q.known) (rep.fonts ||= new Set()).add(q.font);
  }
  const X = { fr, ids, imgs, fonts, rep, skip, chars: J.chars };
  build(root, J.layers, X, J.ip / fr);
  for (const a of J.assets || []) if (a.layers) build(ids.get(a.id), a.layers, X, 0);
  rep.scenes = Object.keys(comps).length;
  return { comps, rep };
}

/* A property: a constant, or keys carrying their easing handles. */
function prop(P, conv, X, st) {
  const out = { v: null };
  if (P && typeof P.x === 'string') {
    const x = plainX(P.x);
    out.x = x;
    if (compile(x).err) {
      out.xoff = true;
      X.rep.expr.push(P.nm || 'Expression');
    }
  }
  const k = P?.k;
  if (!P || k === undefined) return { v: conv(P?.v ?? 0) };
  if (!(P.a || (Array.isArray(k) && k[0] && typeof k[0] === 'object' && 't' in k[0]))) {
    out.v = conv(Array.isArray(k) || typeof k === 'object' ? k : [k]);
    return out;
  }
  const K = [],
    val = (i) => k[i]?.s ?? k[i - 1]?.e ?? k[i - 1]?.s,
    arr = (v) => (Array.isArray(v) ? v : [v]);
  for (let i = 0; i < k.length; i++) {
    const s = val(i);
    if (s === undefined) continue;
    K.push({
      id: uid(),
      t: k[i].t / X.fr - st,
      v: conv(arr(s)),
      o: [1 / 3, 1 / 3],
      i: [2 / 3, 2 / 3],
      ...(k[i].h ? { h: 1 } : {}),
    });
  }
  for (let i = 0; i < K.length - 1; i++) {
    const q = k[i],
      a = arr(val(i)),
      b = arr(q.e ?? val(i + 1));
    if (q.h) continue;
    if (q.e && k[i + 1]?.s && JSON.stringify(q.e) !== JSON.stringify(k[i + 1].s)) {
      /* the value jumps on the next key */
    }
    let d = 0;
    if (typeof a[0] === 'number')
      a.forEach((x, j) => {
        if (Math.abs((b[j] ?? x) - x) > Math.abs((b[d] ?? a[d]) - a[d])) d = j;
      });
    const at = (e, f) => (Array.isArray(e) ? (e[Math.min(d, e.length - 1)] ?? f) : (e ?? f));
    if (q.o) K[i].o = [clamp(at(q.o.x, 1 / 3)), at(q.o.y, 1 / 3)];
    if (q.i) K[i + 1].i = [clamp(at(q.i.x, 2 / 3)), at(q.i.y, 2 / 3)];
    if (q.to && Math.hypot(...q.to) > 1e-4) K[i].to = [...q.to];
    if (q.ti && Math.hypot(...q.ti) > 1e-4) K[i + 1].ti = [...q.ti];
  }
  out.v = K[0]?.v ?? conv([0]);
  if (K.length > 1) out.k = K;
  return out;
}

function build(C, layers, X, shift) {
  const { fr, ids, imgs, rep, skip } = X,
    made = new Map(),
    order = [];
  for (const q of layers) {
    let type = { 0: 'comp', 1: 'solid', 2: 'image', 3: 'null', 4: 'shape', 5: 'text', 13: 'camera' }[q.ty],
      o = {};
    if (!type) {
      if (q.ty === 6) skip('Audio layers');
      order.push(null);
      continue;
    }
    let w = 0,
      h = 0;
    if (type === 'comp') {
      const K = ids.get(q.refId);
      if (!K) {
        order.push(null);
        continue;
      }
      o.src = K.id;
      w = q.w || K.w;
      h = q.h || K.h;
    } else if (type === 'image') {
      const A = imgs.get(q.refId);
      if (!A) {
        order.push(null);
        continue;
      }
      o.src = A[0].id;
      w = A[1];
      h = A[2];
    } else if (type === 'solid') {
      const m = /^#?([0-9a-f]{6})/i.exec(q.sc || '#808080'),
        n = parseInt(m ? m[1] : '808080', 16);
      w = q.sw || 100;
      h = q.sh || 100;
      Object.assign(o, { w, h, color: [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1] });
    } else if (type === 'shape') {
      o.sh = { kind: 'tree' };
      o.items = [];
    }
    const L = newLayer(type, C, { name: q.nm || '', ...o }),
      sr = q.sr || 1,
      st = (q.st || 0) / fr;
    L.st = st - shift;
    L.ip = Math.max(0, q.ip / fr - shift);
    L.op = Math.min(C.dur, q.op / fr - shift);
    if (L.op <= L.ip) {
      L.on = false;
      L.op = L.ip + 1 / fr;
    }
    if (L.speed !== undefined && sr !== 1) L.speed = Math.round(1e4 / sr) / 100;
    L.on = L.on && !q.hd;
    if (type === 'comp') L.mute = false;
    if (q.ao) L.orient = true;
    if (q.ddd && type !== 'camera') L.d3 = true;
    L.blend =
      [
        'normal',
        'multiply',
        'screen',
        'overlay',
        'darken',
        'lighten',
        'dodge',
        'burn',
        'hard',
        'soft',
        'diff',
        'excl',
        'hue',
        'sat',
        'color',
        'lum',
        'add',
        'hardmix',
      ][q.bm || 0] || 'normal';
    const P = (p, c) => prop(p, c, X, st),
      T = q.ks || {};
    if (T.p?.s) {
      L.sep = true;
      L.p.px = P(T.p.x, n1());
      L.p.py = P(T.p.y, n1());
      L.p.pz = T.p.z ? P(T.p.z, n1()) : { v: 0 };
      L.p.position = { v: [0, 0, 0] };
    } else if (T.p) L.p.position = P(T.p, xyz);
    if (type === 'camera') {
      if (q.pe) L.p.zoom = P(q.pe, n1());
      if (T.a) L.p.poi = P(T.a, xyz);
      else {
        const z = L.p.zoom?.v || zoom0(C),
          p = L.p.position.v;
        L.p.poi = { v: [p[0], p[1], p[2] + z] };
      }
      if (T.rz || T.r) L.p.rotation = P(T.rz || T.r, n1());
    } else {
      if (T.a) L.p.anchor = P(T.a, xyz);
      else L.p.anchor = { v: [0, 0, 0] };
      if (T.s) L.p.scale = P(T.s, (v) => xyz(v, 100));
      if (T.r || T.rz) L.p.rotation = P(T.r || T.rz, n1());
      if (T.rx) L.p.rx = P(T.rx, n1());
      if (T.ry) L.p.ry = P(T.ry, n1());
      if (T.or) L.p.ori = { ...P(T.or, xyz), arc: 1 };
      if (T.o) L.p.opacity = P(T.o, n1());
    }
    if (type === 'shape') L.items = tree(q.shapes, P, skip);
    if (type === 'text') words(L, q, C, X, P);
    if (q.tm && L.p.remap) {
      L.remap = true;
      L.p.remap = P(q.tm, n1());
    }
    for (const m of q.masksProperties || []) {
      if (!m.pt) continue;
      const M = newMask(null, {});
      M.name = m.nm || '';
      M.inv = !!m.inv;
      M.mode = { a: 'add', s: 'sub', i: 'int', l: 'add', d: 'int', f: 'diff', n: 'none' }[m.mode] || 'add';
      M.p.path = P(m.pt, path);
      if (m.o) M.p.opacity = P(m.o, n1());
      if (m.x) M.p.expand = P(m.x, n1());
      if (m.f) M.p.feather = P(m.f, n1());
      L.masks.push(M);
    }
    for (const e of q.ef || []) effect(L, e, C, X, P);
    for (const s of q.sy || []) style(L, s, C, P, skip);
    L.id = uid();
    if (q.ind !== undefined) made.set(q.ind, L);
    order.push(L);
    C.layers.push(L);
    rep.layers++;
  }
  layers.forEach((q, i) => {
    const L = order[i];
    if (!L) return;
    if (q.parent !== undefined && made.get(q.parent)) L.parent = made.get(q.parent).id;
    if (q.tt) {
      const M = q.tp !== undefined ? made.get(q.tp) : order[i - 1];
      if (M) {
        L.matte = { id: M.id, mode: ['a', 'ai', 'l', 'li'][q.tt - 1] || 'a' };
        M.on = false;
      }
    }
    if (q.td) L.on = false;
  });
}

/* ---------- shapes ---------- */
function tree(list, P, skip) {
  const out = [],
    tr = (t) => ({
      anchor: t.a && P(t.a, xy),
      pos: t.p && P(t.p, xy),
      scale: t.s && P(t.s, xy),
      rot: t.r && P(t.r, n1()),
      op: t.o && P(t.o, n1()),
      skew: t.sk && P(t.sk, n1()),
      skax: t.sa && P(t.sa, n1()),
    }),
    put = (q, t, m) => {
      const it = newItem(t);
      it.name = q.nm || '';
      it.on = !q.hd;
      for (const [k, v] of Object.entries(m)) if (v) it.p[k] = v;
      out.push(it);
      return it;
    },
    e1 = n1(1, -1),
    dash = (q) =>
      Object.fromEntries(
        (q.d || [])
          .map((d, i, a) => [
            d.n === 'o' ? 'do' : (d.n === 'g' ? 'g' : 'd') + (a.slice(0, i).filter((x) => x.n === d.n).length + 1),
            P(d.v, n1()),
          ])
          .filter(([k]) => /^(d1|d2|g1|g2|do)$/.test(k)),
      );
  const pen = (q) => ({
      w: q.w && P(q.w, n1()),
      cap: { v: (q.lc || 2) - 1 },
      join: { v: (q.lj || 2) - 1 },
      ml: { v: num(q.ml2 ? q.ml2.k : q.ml, 4) },
      ...dash(q),
    }),
    gr = (q) => ({
      kind: { v: (q.t || 1) - 1 },
      s: q.s && P(q.s, xy),
      e: q.e && P(q.e, xy),
      hl: q.h && P(q.h, n1()),
      ha: q.a && P(q.a, n1()),
      stops: q.g && P(q.g.k, grad(q.g.p)),
      op: q.o && P(q.o, n1()),
    }),
    dir = (q) => ({ v: q.d === 3 ? 1 : 0 }),
    solid = (q) => {
      if (q.p.g1 || !q.p.d1) return;
      q.p.g1 = copy(q.p.d1);
    };
  for (const q of list || [])
    switch (q.ty) {
      case 'gr': {
        const t = (q.it || []).find((x) => x.ty === 'tr');
        put(q, 'gr', t ? tr(t) : {}).it = tree(
          (q.it || []).filter((x) => x !== t),
          P,
          skip,
        );
        break;
      }
      case 'rc':
        put(q, 'rc', { size: P(q.s, xy), pos: P(q.p, xy), round: q.r && P(q.r, n1()), dir: dir(q) });
        break;
      case 'el':
        put(q, 'el', { size: P(q.s, xy), pos: P(q.p, xy), dir: dir(q) });
        break;
      case 'sr':
        put(q, 'sr', {
          kind: { v: (q.sy || 1) - 1 },
          pts: q.pt && P(q.pt, n1()),
          pos: q.p && P(q.p, xy),
          rot: q.r && P(q.r, n1()),
          or: q.or && P(q.or, n1()),
          ir: q.ir && P(q.ir, n1()),
          os: q.os && P(q.os, n1()),
          is: q.is && P(q.is, n1()),
          dir: dir(q),
        });
        break;
      case 'sh':
        put(q, 'sh', { path: P(q.ks, path) });
        break;
      case 'fl':
        put(q, 'fl', { col: q.c && P(q.c, rgb), op: q.o && P(q.o, n1()), rule: { v: q.r === 2 ? 1 : 0 } });
        break;
      case 'st':
        solid(put(q, 'st', { col: q.c && P(q.c, rgb), op: q.o && P(q.o, n1()), ...pen(q) }));
        break;
      case 'gf':
        put(q, 'gf', { ...gr(q), rule: { v: q.r === 2 ? 1 : 0 } });
        break;
      case 'gs':
        solid(put(q, 'gs', { ...gr(q), ...pen(q) }));
        break;
      case 'mm':
        put(q, 'mm', { mode: { v: (q.mm || 1) - 1 } });
        break;
      case 'op':
        put(q, 'op', { amt: P(q.a, n1()), join: { v: (q.lj || 1) - 1 }, ml: q.ml && P(q.ml, n1()) });
        break;
      case 'pb':
        put(q, 'pb', { amt: P(q.a, n1()) });
        break;
      case 'rp': {
        const t = tr(q.tr || {});
        put(q, 'rp', {
          num: P(q.c, n1()),
          off: q.o && P(q.o, n1()),
          ord: { v: (q.m || 1) - 1 },
          anchor: t.anchor,
          pos: t.pos,
          scale: t.scale,
          rot: t.rot,
          so: q.tr?.so && P(q.tr.so, n1()),
          eo: q.tr?.eo && P(q.tr.eo, n1()),
        });
        break;
      }
      case 'rd':
        put(q, 'rd', { r: P(q.r, n1()) });
        break;
      case 'tm':
        put(q, 'tm', { s: P(q.s, n1()), e: P(q.e, n1()), o: q.o && P(q.o, n1()), mode: { v: q.m === 2 ? 1 : 0 } });
        break;
      case 'tw':
        put(q, 'tw', { ang: P(q.a, n1()), center: q.c && P(q.c, xy) });
        break;
      case 'zz':
        put(q, 'zz', { rid: P(q.r, n1()), size: P(q.s, n1()), pt: q.pt && P(q.pt, e1) });
        break;
      case 'tr':
      case 'no':
        break;
      default:
        skip('Shape: ' + (q.nm || q.ty));
    }
  return out;
}

/* ---------- text ---------- */
function words(L, q, C, X, P) {
  const K = q.t?.d?.k || [],
    d = K[0]?.s;
  if (!d) return;
  const f = X.fonts.get(d.f) || fontOf(d.f),
    col = (c) => (c ? (Array.isArray(c) ? [...rgb(c)] : [0, 0, 0, 1]) : null);
  L.tx = {
    font: f.font,
    weight: f.known ? near(f.font, f.weight) : f.weight,
    italic: f.italic,
    align: ['left', 'right', 'center', 'left', 'right', 'center', 'left'][d.j] || 'left',
    dir: 'auto',
    over: !!d.of,
  };
  const vary = (k, fn) => {
    const v = K.map((x) => fn(x.s));
    L.p[k] = { v: v[0] };
    if (v.some((x) => JSON.stringify(x) !== JSON.stringify(v[0])))
      L.p[k].k = K.map((x, i) => ({
        id: uid(),
        t: x.t / X.fr - L.st,
        v: v[i],
        h: 1,
        o: [1 / 3, 1 / 3],
        i: [2 / 3, 2 / 3],
      }));
  };
  vary('text', (s) => (s.ca === 1 ? String(s.t).toUpperCase() : String(s.t)).replace(/\r|\u0003/g, '\n'));
  vary('size', (s) => s.s);
  vary('fill', (s) => col(s.fc) || [0, 0, 0, 0]);
  vary('strokeC', (s) => col(s.sc) || [0, 0, 0, 1]);
  vary('strokeW', (s) => (s.sc ? s.sw || 0 : 0));
  vary('tracking', (s) => ((s.tr || 0) / 1000) * s.s);
  vary('leading', (s) => (s.lh ? clamp((s.lh / s.s) * 100, 20, 400) : 120));
  if (d.sz) L.p.boxW.v = d.sz[0];
  for (const a of q.t.a || []) {
    const N = newAnim({ name: a.nm || '' }),
      s = a.s || {},
      A = a.a || {},
      len = Math.max(1, [...String(L.p.text.v)].length),
      pc = s.r === 2 ? n1(100 / len) : n1();
    if (s.s) N.p.start = P(s.s, pc);
    if (s.e) N.p.end = P(s.e, pc);
    if (s.o) N.p.offset = P(s.o, pc);
    N.by = ['char', 'char', 'char', 'word', 'line'][s.b] || 'char';
    N.shape = ['square', 'square', 'up', 'down', 'tri', 'round', 'tri'][s.sh] || 'square';
    N.rand = !!s.rn;
    for (const [k, m, c] of [
      ['p', 'pos', xy],
      ['s', 'scale', xy],
      ['r', 'rot', n1()],
      ['o', 'opacity', n1()],
      ['bl', 'blur', n1()],
      ['t', 'track', n1(d.s / 1000)],
      ['fc', 'fill', rgb],
    ])
      if (A[k]) N.p[m] = P(A[k], c);
    L.anim.push(N);
  }
  hang(L, C, d.sz ? [d.ps?.[0] || 0, d.ps?.[1] || 0, (d.ps?.[0] || 0) + d.sz[0]] : null, d.ls || 0);
}

/* ---------- effects and styles: the format names them like After Effects does ---------- */
function effect(L, e, C, X, P) {
  const mn =
      e.mn ||
      {
        20: 'ADBE Tint',
        21: 'ADBE Fill',
        22: 'ADBE Stroke',
        23: 'ADBE Tritone',
        24: 'ADBE Pro Levels2',
        25: 'ADBE Drop Shadow',
        26: 'ADBE Radial Wipe',
        27: 'ADBE Displacement Map',
        28: 'ADBE Set Matte3',
        29: 'ADBE Gaussian Blur 2',
        30: 'ADBE Twirl',
        33: 'ADBE Spherize',
      }[e.ty],
    M = FXMAP[mn];
  if (!M || !FX[M[0]]) return X.skip(e.nm || mn || 'Effect');
  const [type, map, fix = {}] = M,
    f = newFx(type, L, C, fix),
    val = (r) =>
      typeof r === 'number'
        ? (e.ef || []).find((x, i) => (x.mn ? x.mn.endsWith('-' + String(r).padStart(4, '0')) : i === r - 1))
        : (e.ef || []).find((x) => (x.nm || '').toLowerCase().startsWith(r.toLowerCase()));
  f.on = e.en !== 0;
  if (e.nm && FX[type].none) f.name = e.nm;
  for (const [k, [r, how, arg]] of Object.entries(map)) {
    const q = val(r);
    if (!q?.v || how === 'layer') continue;
    const one = [e.ty === 25 && k === 'op' ? 100 / 255 : e.ty === 21 && k === 'amount' ? 100 : 1];
    let c = how;
    if (how === 'pc') c = n1(one[0]);
    else if (how === 'col') c = rgb;
    else if (how === 'pt') c = xy;
    else if (how === 'pt3') c = xyz;
    else if (how === 'en') c = (v) => Math.max(0, num(v) - arg);
    else if (typeof how === 'string') continue;
    f.p[k] = P(q.v, c);
  }
  L.fx.push(f);
}
function style(L, s, C, P, skip) {
  const pc = n1(),
    T = {
      0: ['stroke', { col: [s.c, rgb], wid: [s.s, pc], op: [s.o, pc] }],
      1: ['shadow', { col: [s.c, rgb], op: [s.o, pc], dist: [s.d, pc], r: [s.s, pc], angle: [s.a, n1(-1, 180)] }],
      2: ['ishadow', { col: [s.c, rgb], op: [s.o, pc], dist: [s.d, pc], r: [s.s, pc], angle: [s.a, n1(-1, 180)] }],
      3: ['oglow', { col: [s.c, rgb], op: [s.o, pc], r: [s.s, pc] }],
      4: ['iglow', { col: [s.c, rgb], op: [s.o, pc], r: [s.s, pc] }],
      7: ['colov', { col: [s.c, rgb], op: [s.so || s.o, pc] }],
    }[s.ty];
  if (!T) return skip(s.nm || 'Layer style');
  const f = newFx(T[0], L, C);
  for (const [k, [p, c]] of Object.entries(T[1])) if (p) f.p[k] = P(p, c);
  L.fx.push(f);
}
