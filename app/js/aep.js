// Reads After Effects project files (.aep and the XML form .aepx) into a plain description: items, layers and property trees.
// The binary form is a tree of big-endian chunks. Nothing in here knows about Laqta's own project model; aemap.js does the translation.

/* ---------- chunks ---------- */
const four = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]),
  utf = new TextDecoder(),
  latin = new TextDecoder('windows-1252');
const WRAP = new Set(['tdsn', 'pdnm', 'fnam', 'vfdn', 'RCom']);
function tree(b, o, end) {
  const out = [];
  while (o + 8 <= end) {
    const id = four(b, o),
      n = ((b[o + 4] << 24) | (b[o + 5] << 16) | (b[o + 6] << 8) | b[o + 7]) >>> 0,
      a = o + 8,
      z = Math.min(a + n, end);
    let c;
    if (id === 'LIST' || id === 'RIFX') {
      const t = four(b, a);
      c = { id: t, list: true, b: b.subarray(a + 4, z), kids: t === 'btdk' ? [] : tree(b, a + 4, z) };
    } else c = { id, b: b.subarray(a, z), kids: WRAP.has(id) ? tree(b, a, z) : null };
    out.push(c);
    o = a + n + (n & 1);
  }
  return out;
}
const kid = (c, id) => c && c.kids && c.kids.find((k) => k.id === id),
  kids = (c, id) => (c && c.kids ? c.kids.filter((k) => k.id === id) : []);
const V = (c) => new DataView(c.b.buffer, c.b.byteOffset, c.b.byteLength),
  text = (c) => (c ? utf.decode(c.b) : ''),
  cstr = (b, o, n) => {
    let e = o;
    while (e < o + n && b[e]) e++;
    const s = b.subarray(o, e);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(s);
    } catch {
      return latin.decode(s);
    }
  };
const ratio = (d, o) => {
  const q = d.getUint32(o + 4);
  return q ? d.getInt32(o) / q : 0;
};

/* ---------- the XML form carries the same chunks: elements named after the tag, data in bdata="hex" ---------- */
function fromXml(src) {
  const doc = new DOMParser().parseFromString(src, 'application/xml'),
    hex = (s) => {
      const n = s.length >> 1,
        a = new Uint8Array(n);
      for (let i = 0; i < n; i++) a[i] = parseInt(s.substr(i * 2, 2), 16);
      return a;
    },
    enc = new TextEncoder();
  if (doc.querySelector('parsererror')) throw new Error('xml');
  const conv = (e) => {
    const tag = e.tagName;
    if (tag === 'string') return { id: 'Utf8', b: enc.encode(e.textContent), kids: null };
    const raw = e.getAttribute('bdata'),
      els = [...e.children];
    if (raw !== null) return { id: tag, b: hex(raw), kids: WRAP.has(tag) ? els.map(conv) : null };
    if (tag === 'btdk') return { id: 'btdk', list: true, b: hex(e.textContent.trim()), kids: [] };
    if (tag === 'fileReference') {
      return {
        id: 'alas',
        b: enc.encode(
          JSON.stringify({
            fullpath: e.getAttribute('fullpath') || '',
            target_is_folder: e.getAttribute('target_is_folder') === '1',
          }),
        ),
        kids: null,
      };
    }
    return { id: tag, list: true, b: new Uint8Array(0), kids: els.map(conv) };
  };
  return { id: 'Egg!', list: true, b: new Uint8Array(0), kids: [...doc.documentElement.children].map(conv) };
}

/* ---------- property streams ---------- */
const EASE = 1 / 6;
function stream(c, name, o = {}) {
  const t4 = kid(c, 'tdb4'),
    d = t4 && V(t4),
    P = { name, dims: 1, flags: 0, val: null, keys: null, expr: '', off: false };
  if (!d || d.byteLength < 0x7c) return P;
  P.dims = d.getUint16(2);
  P.flags = d.getUint16(4);
  P.base = d.getUint32(0x0c) || 1;
  P.empty = !!(d.getUint16(0x38) & 1);
  P.off = !!(d.getUint8(0x77) & 1);
  P.color = !!(d.getUint8(0x3b) & 1);
  P.mult = [d.getFloat64(0x18), d.getFloat64(0x20), d.getFloat64(0x28)];
  const sb = kid(c, 'tdsb');
  P.on = !sb || !!(V(sb).getUint32(0) & 1);
  P.sbits = sb ? V(sb).getUint32(0) : 1;
  const sn = kid(kid(c, 'tdsn') || {}, 'Utf8');
  P.title = sn ? text(sn) : '';
  const lp = kid(c, 'tdpi');
  if (lp) P.layer = V(lp).getInt32(0);
  const li = kid(c, 'tdli');
  if (li) P.mask = V(li).getInt32(0);
  const cd = kid(c, 'cdat'),
    one = !!(P.flags & 2),
    n = P.dims;
  if (cd && !P.empty) {
    const q = V(cd),
      v = [];
    for (let i = 0; i < n && i * 8 + 8 <= q.byteLength; i++) v.push(q.getFloat64(i * 8));
    P.val = v;
  }
  const L = kid(c, 'list'),
    h = L && kid(L, 'lhd3'),
    dat = L && kid(L, 'ldat');
  if (h && dat) {
    const hd = V(h),
      N = hd.getUint32(8),
      sz = hd.getUint32(0x10),
      q = V(dat);
    P.keys = [];
    for (let i = 0; i < N && (i + 1) * sz <= q.byteLength; i++) {
      const a = i * sz,
        fl = q.getUint16(a + 6),
        K = {
          t: q.getInt32(a) / P.base,
          in: q.getUint8(a + 4),
          out: q.getUint8(a + 5),
          auto: !!(fl & 16),
          rove: !!(fl & 32),
        },
        f = (k) => q.getFloat64(a + k);
      if (!one) {
        if (!P.empty) {
          const A = (k) => Array.from({ length: n }, (_, j) => f(8 + (k * n + j) * 8));
          K.v = A(0);
          K.is = A(1);
          K.ii = A(2);
          K.os = A(3);
          K.oi = A(4);
        }
      } else {
        const sf = q.getUint32(a + 8);
        K.sauto = !!(sf & 2);
        K.is = [f(0x18)];
        K.ii = [f(0x20)];
        K.os = [f(0x28)];
        K.oi = [f(0x30)];
        if (!P.empty) {
          const A = (k) =>
            Array.from({ length: n }, (_, j) => (0x38 + (k * n + j) * 8 + 8 <= sz ? f(0x38 + (k * n + j) * 8) : 0));
          K.v = A(0);
          if (P.flags & 8) {
            K.ti = A(1);
            K.to = A(2);
          }
        }
      }
      P.keys.push(K);
    }
  }
  const e = c.kids.find((k, i) => (k.id === 'Utf8' || k.id === 'expr') && i > 2);
  if (e && (e.id === 'expr' || d.getUint32(0x78))) P.expr = text(e).replace(/\0+$/, '').replace(/\r\n?/g, '\n');
  void o;
  return P;
}
/* A value list that belongs to a stream: one entry per keyframe, or a single one. */
const attach = (P, list) => {
  if (P.keys)
    P.keys.forEach((k, i) => {
      k.v = list[Math.min(i, list.length - 1)];
    });
  else P.val = list[0];
  return P;
};
function shap(c) {
  const h = kid(c, 'shph'),
    L = kid(c, 'list'),
    dat = L && kid(L, 'ldat'),
    o = { c: true, v: [], i: [], o: [] };
  if (!h) return o;
  const d = V(h),
    fl = d.getUint8(3),
    [l, t, r, b] = [4, 8, 12, 16].map((k) => d.getFloat32(k));
  o.c = !(fl & 8);
  if (!dat) return o;
  const q = V(dat),
    n = Math.floor(q.byteLength / 8),
    P = [];
  for (let i = 0; i < n; i++) {
    const x = q.getFloat32(i * 8),
      y = q.getFloat32(i * 8 + 4);
    P.push(fl & 1 ? [l + x * (r - l), t + y * (b - t)] : [x, y]);
  }
  const m = Math.floor(n / 3);
  for (let i = 0; i < m; i++) {
    const v = P[i * 3],
      out = P[i * 3 + 1],
      inn = P[(i * 3 + n - 1) % n];
    o.v.push(v);
    o.o.push([out[0] - v[0], out[1] - v[1]]);
    o.i.push([inn[0] - v[0], inn[1] - v[1]]);
  }
  if (!o.c && m) {
    o.i[0] = [0, 0];
    o.o[m - 1] = [0, 0];
  }
  return o;
}
/* Gradients are stored as XML; colour and transparency stops are merged into one list. */
function gradient(xml) {
  const doc = new DOMParser().parseFromString(xml.replace(/^[^<]*/, ''), 'application/xml'),
    arr = (key) =>
      [...doc.querySelectorAll('prop\\.pair')]
        .filter((p) => p.children[0]?.textContent === key)
        .map((p) =>
          [...p.querySelectorAll('float')]
            .filter((f) => f.parentElement.tagName === 'array')
            .map((f) => +f.textContent),
        )
        .filter((a) => a.length > 2);
  const col = arr('Stops Color').sort((a, b) => a[0] - b[0]),
    al = arr('Stops Alpha').sort((a, b) => a[0] - b[0]);
  return stops(
    col.map((c) => [c[0], c[2], c[3], c[4], c[1]]),
    al.map((a) => [a[0], a[2], a[1]]),
  );
}
/* col [pos, r, g, b, mid?], al [pos, a, mid?] -> [pos, r, g, b, a] */
export function stops(col, al) {
  const ex = (l, n) => {
      const o = [];
      l.forEach((s, i) => {
        o.push(s);
        const m = s[n],
          q = l[i + 1];
        if (q && m !== undefined && Math.abs(m - 0.5) > 0.01 && m > 0 && m < 1)
          o.push([s[0] + (q[0] - s[0]) * m, ...s.slice(1, n).map((x, k) => (x + q[k + 1]) / 2), 0.5]);
      });
      return o;
    },
    C = ex(
      col.length
        ? col
        : [
            [0, 1, 1, 1, 0.5],
            [1, 0, 0, 0, 0.5],
          ],
      4,
    ),
    A = ex(al.length ? al : [[0, 1, 0.5]], 2);
  const at = (l, x, n) => {
    if (x <= l[0][0]) return l[0].slice(1, n);
    for (let i = 1; i < l.length; i++)
      if (x <= l[i][0]) {
        const u = (x - l[i - 1][0]) / Math.max(l[i][0] - l[i - 1][0], 1e-6);
        return l[i].slice(1, n).map((q, k) => l[i - 1][k + 1] + (q - l[i - 1][k + 1]) * u);
      }
    return l[l.length - 1].slice(1, n);
  };
  const xs = [...new Set([...C, ...(A.length > 1 || A[0][1] < 1 ? A : [])].map((s) => +s[0].toFixed(5)))].sort(
    (a, b) => a - b,
  );
  return xs.map((x) => [x, ...at(C, x, 4), ...at(A, x, 2)]);
}

/* ---------- text documents: PDF-style objects ---------- */
function cos(b) {
  let i = 0;
  const ws = (c) => c === 32 || c === 10 || c === 13 || c === 9 || c === 0,
    skip = () => {
      while (i < b.length && ws(b[i])) i++;
    };
  const val = () => {
    skip();
    const c = b[i];
    if (c === 60 && b[i + 1] === 60) {
      i += 2;
      return dict(true);
    }
    if (c === 91) {
      i++;
      const a = [];
      for (;;) {
        skip();
        if (i >= b.length || b[i] === 93) {
          i++;
          return a;
        }
        a.push(val());
      }
    }
    if (c === 40) {
      i++;
      const s = [];
      let d = 1;
      while (i < b.length) {
        let x = b[i++];
        if (x === 92) {
          x = b[i++];
          s.push(x);
          continue;
        }
        if (x === 40) d++;
        if (x === 41 && !--d) break;
        s.push(x);
      }
      if (s[0] === 0xfe && s[1] === 0xff) {
        let o = '';
        for (let k = 2; k + 1 < s.length; k += 2) o += String.fromCharCode((s[k] << 8) | s[k + 1]);
        return o;
      }
      return String.fromCharCode(...s);
    }
    let s = '';
    if (c === 47) {
      i++;
      s = '/';
    }
    while (
      i < b.length &&
      !ws(b[i]) &&
      b[i] !== 47 &&
      b[i] !== 93 &&
      b[i] !== 62 &&
      b[i] !== 91 &&
      b[i] !== 60 &&
      b[i] !== 40
    )
      s += String.fromCharCode(b[i++]);
    if (s === 'true') return true;
    if (s === 'false') return false;
    if (s[0] === '/') return s;
    const n = parseFloat(s);
    if (s === '') i++;
    return Number.isNaN(n) ? s : n;
  };
  const dict = (inner) => {
    const o = {};
    for (;;) {
      skip();
      if (i >= b.length) return o;
      if (inner && b[i] === 62) {
        i += 2;
        return o;
      }
      if (b[i] !== 47) {
        i++;
        continue;
      }
      i++;
      let k = '';
      while (i < b.length && !ws(b[i]) && !'/[]<>('.includes(String.fromCharCode(b[i])))
        k += String.fromCharCode(b[i++]);
      o[k] = val();
    }
  };
  return dict(false);
}
function textDocs(c) {
  const T = cos(c.b),
    at = (o, ...k) => k.reduce((x, y) => (x == null ? x : x[y]), o),
    fonts = (at(T, '0', '1', '0') || []).map((f) => at(f, '0', '0', '0') || ''),
    frame = at(T, '0', '8', '0', 0, '0'),
    line = at(frame, '1', '0'),
    docs = at(T, '1', '1') || [];
  let box = null;
  if (Array.isArray(line) && line.length >= 8) {
    const xs = line.filter((_, i) => i % 2 === 0),
      ys = line.filter((_, i) => i % 2);
    box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  const col = (q) => {
    const a = at(q, '0', '1');
    return Array.isArray(a) && a.length >= 4 ? [a[1], a[2], a[3], a[0]] : null;
  };
  return docs.map((D) => {
    const s = String(at(D, '0', '0') ?? '')
        .replace(/\r$/, '')
        .replace(/\r|\u0003/g, '\n'),
      runs = at(D, '0', '6', '0') || [],
      S = (r) => at(r, '0', '0', '6') || {},
      a = S(runs[0]),
      par = at(D, '0', '5', '0', 0, '0', '0', '5') || {};
    return {
      text: s,
      font: fonts[a['0']] || '',
      size: a['1'] ?? 36,
      bold: !!a['2'],
      italic: !!a['3'],
      autoLead: a['4'] !== false,
      lead: a['5'],
      sx: a['6'] ?? 1,
      sy: a['7'] ?? 1,
      track: a['8'] || 0,
      shift: a['9'] || 0,
      caps: a['12'] || 0,
      fill: a['56'] === false ? null : col(a['53']),
      stroke: a['57'] ? col(a['54']) : null,
      strokeW: a['63'] || 0,
      over: a['58'] !== false,
      just: par['0'] || 0,
      rtl: par['33'] || 0,
      box,
      runs: runs.length > 2 ? runs.length : 0,
    };
  });
}

/* ---------- groups ---------- */
function group(c, name = '') {
  const G = { name, title: '', on: true, kids: [] },
    sb = kid(c, 'tdsb');
  if (sb) G.on = !!(V(sb).getUint32(0) & 1);
  const sn = kid(kid(c, 'tdsn') || {}, 'Utf8');
  if (sn && text(sn) !== '-_0_/-') G.title = text(sn);
  let cur = null;
  const body = [];
  const flush = () => {
    if (cur === null) return;
    const q = make(cur, body);
    if (q) G.kids.push(q);
    body.length = 0;
  };
  for (const k of c.kids) {
    if (k.id === 'tdmn') {
      flush();
      const n = cstr(k.b, 0, k.b.length);
      if (n === 'ADBE Group End') {
        cur = null;
        break;
      }
      cur = n;
    } else if (cur !== null) body.push(k);
  }
  flush();
  return G;
}
function make(name, body) {
  const f = (id) => body.find((k) => k.id === id),
    s = f('sspc'),
    g = f('tdgp'),
    bs = f('tdbs');
  if (s) {
    const v = kid(s, 'tdgp'),
      q = v ? group(v, name) : { name, kids: [], title: '', on: true };
    q.effect = true;
    const fn = kid(kid(s, 'fnam') || {}, 'Utf8');
    q.label = fn ? text(fn) : name;
    q.parT = kid(s, 'parT');
    return q;
  }
  if (f('mkif') && g) {
    const q = group(g, name),
      d = V(f('mkif'));
    q.inv = !!d.getUint8(0);
    q.mode = d.getUint32(4);
    return q;
  }
  const o = f('otst');
  if (o) {
    const P = stream(kid(o, 'tdbs'), name),
      L = kids(kid(o, 'otky'), 'otda').map((k) => {
        const d = V(k);
        return [d.getFloat64(0), d.getFloat64(8), d.getFloat64(16)];
      });
    return attach(P, L.length ? L : [[0, 0, 0]]);
  }
  const m = f('om-s');
  if (m) {
    const P = stream(kid(m, 'tdbs'), name);
    return attach(P, kids(kid(m, 'omks'), 'shap').map(shap));
  }
  const gr = f('GCst');
  if (gr) {
    const P = stream(kid(gr, 'tdbs'), name);
    return attach(
      P,
      kids(kid(gr, 'GCky'), 'Utf8').map((k) => gradient(text(k))),
    );
  }
  const tx = f('btds');
  if (tx) {
    const P = stream(kid(tx, 'tdbs'), name);
    try {
      return attach(P, textDocs(kid(tx, 'btdk')));
    } catch (e) {
      console.warn('text', e);
      return P;
    }
  }
  const mk = f('mrst');
  if (mk) {
    const P = stream(kid(mk, 'tdbs'), name);
    return attach(
      P,
      kids(kid(mk, 'mrky'), 'Nmrd').map((k) => {
        const d = V(kid(k, 'NmHd')),
          u = kids(k, 'Utf8').map(text);
        return { text: u[0] || '', dur: d.byteLength >= 16 && d.getUint32(12) ? d.getUint32(8) / d.getUint32(12) : 0 };
      }),
    );
  }
  if (g) return group(g, name);
  if (bs) {
    const P = stream(bs, name),
      ar = f('aRbs');
    if (ar)
      attach(
        P,
        kids(ar, 'aRbp').map((k) => k.b),
      );
    return P;
  }
  return null;
}
/* Effect parameters as the plug-in declared them: needed for the names of menus and for defaults. */
function params(c) {
  const o = {};
  let n = '';
  for (const k of c?.kids || []) {
    if (k.id === 'tdmn') n = cstr(k.b, 0, k.b.length);
    else if (k.id === 'pard') {
      const d = V(k),
        t = d.getUint32(0x0c),
        q = (o[n] = { t, l: cstr(k.b, 0x10, 32) }),
        fx = (p) => d.getInt32(p) / 65536;
      if (t === 1) q.d = d.getInt32(0x8c);
      else if (t === 2) {
        q.d = fx(0x8c);
        q.pct = !!(d.getUint16(0x92) & 1);
        q.lo = fx(0x7c);
        q.hi = fx(0x80);
      } else if (t === 3) q.d = fx(0x3c);
      else if (t === 4) q.d = d.getUint8(0x3c);
      else if (t === 5) q.d = [1, 2, 3, 0].map((i) => d.getUint8(0x3c + i) / 255);
      else if (t === 6) q.d = [fx(0x44) / 100, fx(0x48) / 100];
      else if (t === 7) q.d = d.getInt16(0x3e);
      else if (t === 10) {
        q.d = d.getFloat32(0x78);
        q.pct = !!(d.getUint16(0x7e) & 1);
        q.lo = d.getFloat32(0x68);
        q.hi = d.getFloat32(0x6c);
      }
    } else if (k.id === 'pdnm' && o[n]) o[n].items = text(kid(k, 'Utf8')).split('|');
  }
  return o;
}

/* ---------- layers and items ---------- */
const BL = {
  2: 'normal',
  3: 'diss',
  17: 'sta',
  18: 'stl',
  19: 'sia',
  20: 'sil',
  22: 'aadd',
  4: 'add',
  5: 'multiply',
  6: 'screen',
  7: 'overlay',
  8: 'soft',
  9: 'hard',
  10: 'darken',
  11: 'lighten',
  12: 'diff',
  13: 'hue',
  14: 'sat',
  15: 'color',
  16: 'lum',
  23: 'dodge',
  24: 'burn',
  25: 'excl',
  26: 'diff',
  27: 'dodge',
  28: 'burn',
  29: 'add',
  30: 'lburn',
  31: 'linear',
  32: 'vivid',
  33: 'pin',
  34: 'hardmix',
  35: 'lcol',
  36: 'dcol',
  37: 'sub',
  38: 'div',
};
function layerOf(c) {
  const h = kid(c, 'ldta');
  if (!h) return null;
  const d = V(h),
    A = d.getUint8(0x25),
    B = d.getUint8(0x26),
    F = d.getUint8(0x27),
    n = c.kids[1]?.id === 'Utf8' ? text(c.kids[1]) : '',
    sd = d.getUint32(0x6c) || 1;
  const L = {
    id: d.getUint32(0),
    stretch: d.getInt32(8) / sd,
    start: ratio(d, 0x0c),
    in: ratio(d, 0x14),
    out: ratio(d, 0x1c),
    guide: !!(A & 2),
    mix: F & 16 ? (A & 4 ? 2 : 1) : 0,
    orientPath: !!(B & 1),
    adjust: !!(B & 2),
    d3: !!(B & 4),
    solo: !!(B & 8),
    face: !!(B & 32),
    poi: !!(B & 64),
    isNull: !!(B & 128),
    on: !!(F & 1),
    audio: !!(F & 2),
    fxOn: !!(F & 4),
    mb: !!(F & 8),
    lock: !!(F & 32),
    collapse: !!(F & 128),
    src: d.getUint32(0x28),
    label: d.getUint8(0x3d),
    blend: BL[d.getUint8(0x63)] || 'normal',
    blendId: d.getUint8(0x63),
    under: !!(d.getUint8(0x67) & 1),
    matte: d.getUint8(0x6b),
    type: ['av', 'light', 'camera', 'text', 'shape', 'model'][d.getUint8(0x83)] || 'av',
    parent: d.getUint32(0x84),
    light: d.getUint8(0x8b),
    matteId: d.byteLength >= 0xa4 ? d.getUint32(0xa0) : 0,
    newMatte: d.byteLength >= 0xa4,
    name: n,
  };
  if (!L.stretch) L.stretch = 1;
  const g = kid(c, 'tdgp');
  L.root = g ? group(g) : { name: '', kids: [] };
  return L;
}
function source(pin) {
  const s = kid(pin, 'sspc');
  if (!s || s.b.length < 200) return null;
  const d = V(s),
    code = cstr(s.b, 0x16, 4),
    q = {
      code,
      w: d.getUint32(0x1e),
      h: d.getUint32(0x22),
      dur: ratio(d, 0x26),
      fps: d.getUint32(0x94) / 65536 || d.getUint32(0x3a) / 65536,
      loop: d.getUint32(0x7e) || 1,
      seq: d.getUint32(0xa8),
      first: d.getUint32(0xac),
      last: d.getUint32(0xb0),
      digits: d.getUint32(0xb4),
      audio: d.getFloat64(0xa0) > 0,
      missing: !!(d.getUint8(0x73) & 1),
      layer: kid(pin, 'Utf8') ? text(kid(pin, 'Utf8')) : '',
    };
  const op = kid(pin, 'opti');
  if (code === 'Soli' && op) {
    const o = V(op);
    q.solid = [o.getFloat32(0x0e), o.getFloat32(0x12), o.getFloat32(0x16), 1];
    q.name = cstr(op.b, 0x1a, 256);
  } else if (!code && op && op.b.length > 0x10a - 1) q.name = cstr(op.b, 0x0a, 256);
  const al = kid(kid(pin, 'Als2') || {}, 'alas');
  if (al)
    try {
      const j = JSON.parse(text(al));
      q.path = j.fullpath || '';
      q.folder = !!j.target_is_folder;
      q.up = [j.ascendcount_base || 0, j.ascendcount_target || 0];
    } catch {
      /* unreadable path */
    }
  if (q.seq === 2) {
    const u = pin.kids
      .map((k, i) => [k, i])
      .filter(([k, i]) => k.id === 'Utf8' && i > 2 && i < 7)
      .map(([k]) => text(k));
    q.prefix = u[0] || '';
    q.ext = u[1] || '';
  } else if (q.seq === 1) q.files = kids(kid(pin, 'StVc'), 'Utf8').map(text);
  return q;
}
function items(c, out, path) {
  for (const k of c.kids) {
    if (k.id !== 'Item') continue;
    const h = kid(k, 'idta');
    if (!h) continue;
    const d = V(h),
      type = d.getUint16(0),
      i = k.kids.indexOf(h),
      n = k.kids[i + 1]?.id === 'Utf8' ? text(k.kids[i + 1]) : '',
      it = { id: d.getUint32(0x10), name: n, folder: path };
    if (type === 1) {
      items(kid(k, 'Sfdr') || { kids: [] }, out, path ? path + '/' + n : n);
      continue;
    }
    if (type === 7) {
      it.kind = 'file';
      it.src = source(kid(k, 'Pin '));
      if (!it.src) continue;
      if (!it.name) it.name = it.src.name || (it.src.path || '').split(/[\\/]/).pop() || 'Footage';
      out.push(it);
      continue;
    }
    if (type !== 4) continue;
    const cd = kid(k, 'cdta');
    if (!cd) continue;
    const q = V(cd),
      base = q.getUint32(8) || 1,
      per = q.getUint32(4) || 1;
    it.kind = 'comp';
    Object.assign(it, {
      w: q.getUint16(0x8c),
      h: q.getUint16(0x8e),
      par: q.getUint32(0x94) ? q.getUint32(0x90) / q.getUint32(0x94) : 1,
      fps: base / per || q.getUint32(0x9c) / 65536,
      dur: ratio(q, 0x2c),
      bg: [q.getUint8(0x34) / 255, q.getUint8(0x35) / 255, q.getUint8(0x36) / 255, 1],
      wa: [ratio(q, 0x1c), q.getUint32(0x24) === 0xffffffff ? ratio(q, 0x2c) : ratio(q, 0x24)],
      mb: !!(q.getUint32(0x88) & 8),
      shutter: q.getUint32(0xac),
      samples: q.getInt32(0xc8),
    });
    it.layers = kids(k, 'Layr').map(layerOf).filter(Boolean);
    const sec = kid(k, 'SecL');
    it.marks = [];
    if (sec) {
      const g = kid(sec, 'tdgp'),
        m = g && group(g).kids.find((x) => x.name === 'ADBE Marker');
      for (const x of m?.keys || []) it.marks.push({ t: x.t, ...x.v });
    }
    out.push(it);
  }
  return out;
}
export function parseAep(buf) {
  const b = new Uint8Array(buf);
  let root;
  if (four(b, 0) === 'RIFX') {
    const n = ((b[4] << 24) | (b[5] << 16) | (b[6] << 8) | b[7]) >>> 0;
    if (four(b, 8) !== 'Egg!') throw new Error('not a project');
    root = { id: 'Egg!', list: true, b, kids: tree(b, 12, Math.min(8 + n, b.length)) };
  } else if (b[0] === 0x3c || b[0] === 0xef) root = fromXml(utf.decode(b));
  else throw new Error('not a project');
  const hd = kid(root, 'head'),
    F = kid(root, 'Fold'),
    defs = {};
  for (const e of kids(kid(root, 'EfdG'), 'EfDf')) {
    const n = kid(e, 'tdmn'),
      s = kid(e, 'sspc');
    if (n && s) defs[cstr(n.b, 0, n.b.length)] = params(kid(s, 'parT'));
  }
  const P = { version: 0, items: F ? items(F, [], '') : [], active: 0, params: defs };
  if (hd && hd.b.length >= 8) {
    const w = V(hd).getUint32(4);
    P.version = ((w >>> 26) & 31) * 8 + ((w >>> 19) & 7);
  }
  const fc = kid(root, 'fcid');
  if (fc && fc.b.length >= 4) P.active = V(fc).getUint32(0);
  for (const it of P.items)
    for (const L of it.layers || [])
      for (const g of L.root.kids)
        if (g.name === 'ADBE Effect Parade')
          for (const f of g.kids) {
            if (f.parT && f.parT.kids.length && !defs[f.name]) defs[f.name] = params(f.parT);
            delete f.parT;
          }
  return P;
}
export { EASE, tree, params };
