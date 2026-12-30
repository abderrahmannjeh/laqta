// Reads the outline of a layer: text and pictures become editable shapes, or masks that effects and text can follow.
import { S, comp, newLayer, newItem, newMask, addLayer, getVal, commit, bus, MAT, GEO, TR, SEP } from './model.js';
import { bounds } from './render.js';
import { contours, fitLoop, area } from './outline.js';
import { toast } from './widgets.js';
import { copy, css, clamp } from './util.js';
import { T, words } from './text.js';

words({
  traceM: 'Outline to masks',
  traceNo: 'No outline was found in this layer',
  traceOk: 'masks added. They are set to None, so nothing is hidden: use them with Stroke, or let text follow them',
  letter: 'Letter',
  part: 'Part',
});
export const canTrace = (L) => ['text', 'image', 'video', 'solid', 'comp', 'shape'].includes(L.type);

/* The picture as one channel: its transparency, or, when it has none, what stands out from the colour at the edges. */
function channel(p) {
  const n = p.W * p.H,
    a = new Uint8Array(n);
  let solid = 0;
  for (let i = 0; i < n; i++) {
    a[i] = p.px[i * 4 + 3];
    if (a[i] > 250) solid++;
  }
  if (solid < n * 0.985) return { a, level: 127.5 };
  const hist = new Float64Array(256);
  for (let i = 0; i < n; i++) {
    a[i] = p.px[i * 4] * 0.2126 + p.px[i * 4 + 1] * 0.7152 + p.px[i * 4 + 2] * 0.0722;
    hist[a[i]]++;
  }
  let sum = 0,
    best = 0,
    cut = 127,
    wb = 0,
    sb = 0;
  hist.forEach((h, i) => (sum += h * i));
  for (let i = 0; i < 255; i++) {
    wb += hist[i];
    if (!wb || wb === n) continue;
    sb += hist[i] * i;
    const d = sb / wb - (sum - sb) / (n - wb),
      v = wb * (n - wb) * d * d;
    if (v > best) {
      best = v;
      cut = i;
    }
  }
  let light = 0,
    edge = 0;
  for (let x = 0; x < p.W; x++)
    for (const y of [0, p.H - 1]) {
      edge++;
      if (a[y * p.W + x] > cut) light++;
    }
  for (let y = 0; y < p.H; y++)
    for (const x of [0, p.W - 1]) {
      edge++;
      if (a[y * p.W + x] > cut) light++;
    }
  if (light * 2 > edge) {
    for (let i = 0; i < n; i++) a[i] = 255 - a[i];
    cut = 254 - cut;
  }
  return { a, level: cut + 0.5 };
}
/* Pictures have stepped or noisy edges; a light blur lets the outline run smoothly through them. */
function soften(a, W, H, r) {
  const b = new Uint8Array(a.length),
    n = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    const o = y * W;
    let s = 0;
    for (let x = -r; x <= r; x++) s += a[o + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      b[o + x] = s / n;
      s += a[o + Math.min(x + r + 1, W - 1)] - a[o + Math.max(x - r, 0)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += b[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      a[y * W + x] = s / n;
      s += b[Math.min(y + r + 1, H - 1) * W + x] - b[Math.max(y - r, 0) * W + x];
    }
  }
}
const inside = (P, x, y) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i],
      b = P[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};
const boxOf = (P) => {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (const [x, y] of P) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
};
/* Separate pieces with their holes: [{ paths, col, box }] in the layer's own units. */
function pieces(L, R) {
  const C = comp(),
    txt = L.type === 'text',
    Q = txt ? { ...L, p: { ...L.p, strokeW: { v: 0 }, bgC: { v: [0, 0, 0, 0] } } } : L,
    b0 = bounds(Q, C),
    crisp = txt || L.type === 'shape',
    pad = txt ? Math.ceil(getVal(L, 'size') * 0.45) : L.type === 'shape' ? 2 : 0,
    w = b0[2] - b0[0] + pad * 2,
    h = b0[3] - b0[1] + pad * 2,
    k = Math.min(3400 / Math.max(w, h), Math.sqrt(9e6 / (w * h)), crisp ? 10 : 2),
    W = Math.max(8, Math.round(w * k)),
    H = Math.max(8, Math.round(h * k)),
    p = R.picture(C, Q, S.time, W, H, { pad, masks: txt ? [] : L.masks });
  if (!p.ok) return [];
  const { a, level } = channel(p);
  if (!crisp) for (let i = 0; i < 2; i++) soften(a, W, H, Math.max(1, Math.round(k)));
  const ls = contours(a, W, H, level)
    .map((P) => ({ P, s: area(P) }))
    .filter((q) => Math.abs(q.s) > 9);
  if (!ls.length) return [];
  const sg = Math.sign(ls.reduce((m, q) => (Math.abs(q.s) > Math.abs(m.s) ? q : m)).s),
    out = ls
      .filter((q) => q.s * sg > 0)
      .map((q) => ({ ...q, box: boxOf(q.P), holes: [] }))
      .sort((x, y) => Math.abs(x.s) - Math.abs(y.s));
  for (const q of ls)
    if (q.s * sg < 0) {
      const [x, y] = q.P[0],
        o = out.find(
          (o) =>
            Math.abs(o.s) > Math.abs(q.s) &&
            x >= o.box[0] &&
            x <= o.box[2] &&
            y >= o.box[1] &&
            y <= o.box[3] &&
            inside(o.P, x, y),
        );
      o?.holes.push(q);
    }
  const at = (P) => {
    const f = fitLoop(P, crisp ? 0.55 : 0.8, crisp ? 50 : 62),
      m = (v) => v.map((z) => [+((z[0] / W) * w + p.box[0]).toFixed(2), +((z[1] / H) * h + p.box[1]).toFixed(2)]),
      d = (v) => v.map((z) => [+((z[0] / W) * w).toFixed(2), +((z[1] / H) * h).toFixed(2)]);
    return { c: true, v: m(f.v), i: d(f.i), o: d(f.o) };
  };
  const hue = (q) => {
    const [x0, y0, x1, y1] = q.box,
      s = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 900))),
      c = [0, 0, 0];
    let n = 0;
    for (let y = Math.ceil(y0); y < y1; y += s)
      for (let x = Math.ceil(x0); x < x1; x += s) {
        const i = y * W + x;
        if (a[i] < level + (255 - level) * 0.3 || p.px[i * 4 + 3] < 250) continue;
        for (let j = 0; j < 3; j++) c[j] += p.px[i * 4 + j];
        n++;
      }
    return n ? c.map((v) => Math.round((v / n / 255) * 1000) / 1000) : null;
  };
  return out
    .sort((x, y) => Math.abs(y.s) - Math.abs(x.s))
    .slice(0, 600)
    .map((q) => ({
      paths: [q.P, ...q.holes.map((z) => z.P)].map(at),
      col: hue(q),
      box: [
        (q.box[0] / W) * w + p.box[0],
        (q.box[1] / H) * h + p.box[1],
        (q.box[2] / W) * w + p.box[0],
        (q.box[3] / H) * h + p.box[1],
      ],
    }));
}
/* Dots and accents go with their letter, letters go line by line in reading order. */
function letters(L, ps) {
  const C = comp(),
    b = bounds(L, C),
    n = Math.max(1, Math.round((b[3] - b[1]) / ((getVal(L, 'size') * getVal(L, 'leading')) / 100))),
    row = (q) => clamp(Math.floor(((q.box[1] + q.box[3]) / 2 - b[1]) / ((b[3] - b[1]) / n)), 0, n - 1),
    txt = String(getVal(L, 'text')),
    rtl = L.tx.dir === 'rtl' || (L.tx.dir !== 'ltr' && /[\u0591-\u08FF\uFB1D-\uFEFC]/.test(txt)),
    got = [];
  for (const q of ps) {
    const r = row(q),
      to = got.find(
        (g) =>
          g.r === r &&
          Math.min(g.box[2], q.box[2]) - Math.max(g.box[0], q.box[0]) >
            0.55 * Math.min(g.box[2] - g.box[0], q.box[2] - q.box[0]) &&
          !L.p.arc?.k &&
          !L.p.arc?.v,
      );
    if (to) {
      to.paths.push(...q.paths);
      to.box = [
        Math.min(to.box[0], q.box[0]),
        Math.min(to.box[1], q.box[1]),
        Math.max(to.box[2], q.box[2]),
        Math.max(to.box[3], q.box[3]),
      ];
    } else got.push({ ...q, r });
  }
  got.sort((x, y) => x.r - y.r || (rtl ? y.box[2] - x.box[2] : x.box[0] - y.box[0]));
  const ch = [...txt.replace(/\s/g, '')];
  got.forEach((q, i) => {
    q.name = !rtl && ch.length === got.length ? ch[i] : `${T('letter')} ${i + 1}`;
  });
  return got;
}
export function traceShapes(L, R) {
  const C = comp(),
    txt = L.type === 'text',
    raw = pieces(L, R);
  if (!raw.length) return toast(T('traceNo'), 'bad');
  const ps = txt ? letters(L, raw) : raw,
    sw = txt ? getVal(L, 'strokeW') : 0,
    sc = txt && getVal(L, 'strokeC');
  const items = ps.map((q, i) => {
    const g = newItem('gr');
    g.name = q.name || `${T('part')} ${i + 1}`;
    const c = [(q.box[0] + q.box[2]) / 2, (q.box[1] + q.box[3]) / 2].map((v) => Math.round(v * 100) / 100);
    g.p.anchor.v = c;
    g.p.pos.v = [...c];
    g.it = q.paths.map((P) => {
      const s = newItem('sh');
      s.p.path.v = P;
      return s;
    });
    const f = newItem('fl', { col: [...(q.col || [1, 1, 1]), 1] });
    g.it.push(f);
    if (sw > 0) {
      const s = newItem('st', {
        col: [...sc.slice(0, 3), 1],
        w: L.tx.over ? sw : sw * 2,
        op: Math.round((sc[3] ?? 1) * 100),
        join: 1,
      });
      L.tx.over ? g.it.splice(-1, 0, s) : g.it.push(s);
    }
    return g;
  });
  const N = newLayer('shape', C, {
    sh: { kind: 'tree' },
    items,
    name: L.name || (txt ? String(getVal(L, 'text')).split('\n')[0].slice(0, 40) : ''),
    ip: L.ip,
    op: L.op,
    st: L.st,
    d3: L.d3,
    parent: L.parent,
    blend: L.blend,
  });
  for (const { k } of [...TR, ...SEP, ...MAT, ...GEO]) if (L.p[k]) N.p[k] = copy(L.p[k]);
  if (L.sep) N.sep = true;
  N.mb = L.mb;
  N.fx = copy(L.fx);
  N.label = L.label;
  addLayer(N, C, C.layers.indexOf(L));
  L.on = false;
  S.sel = [N.id];
  commit();
  bus.emit('select');
  return N;
}
export function traceMasks(L, R) {
  const ps = pieces(L, R)
    .flatMap((q) => q.paths)
    .slice(0, 80);
  if (!ps.length) return toast(T('traceNo'), 'bad');
  for (const P of ps) {
    const m = newMask(P);
    m.mode = 'none';
    L.masks.push(m);
  }
  commit();
  toast(`${ps.length} ${T('traceOk')}`);
}
