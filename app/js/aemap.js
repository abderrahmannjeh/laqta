// Turns a parsed After Effects project into Laqta scenes: layers, keyframes, masks, shapes, text, cameras, lights, layer styles and the effects that have a counterpart.
import { S, newLayer, newComp, newItem, newMask, newAnim, newFx, zoom0 } from './model.js';
import { FX } from './effects.js';
import { parseAep, EASE } from './aep.js';
import { compile } from './expr.js';
import { textScene } from './raster.js';
import { media, kindOf, FONTS, WEIGHTS } from './media.js';
import { m4, D2R, uid, clamp, copy } from './util.js';

const kid = (G, ...n) => {
    let q = G;
    for (const k of n) {
      q = q?.kids?.find((x) => x.name === k);
      if (!q) return null;
    }
    return q;
  },
  one = (P, d) => (P ? (P.keys ? (P.keys[0]?.v?.[0] ?? P.keys[0]?.v ?? d) : (P.val?.[0] ?? d)) : d);
const LIN = [
    [1 / 3, 1 / 3],
    [2 / 3, 2 / 3],
  ],
  num = (x) => (Number.isFinite(x) ? x : 0);

/* ---------- keyframes ---------- */
const at3 = (a, b, c, d, u) => {
  const s = 1 - u;
  return a.map((_, i) => s * s * s * a[i] + 3 * s * s * u * b[i] + 3 * s * u * u * c[i] + u * u * u * d[i]);
};
function arc(k, n, mul) {
  const m = (v) => v.map((x, i) => x * (mul[i] || 1)),
    a = m(k.v),
    d = m(n.v),
    b = a.map((x, i) => x + (k.to?.[i] || 0) * (mul[i] || 1)),
    c = d.map((x, i) => x + (n.ti?.[i] || 0) * (mul[i] || 1));
  let L = 0,
    p = a;
  for (let i = 1; i <= 60; i++) {
    const q = at3(a, b, c, d, i / 60);
    L += Math.hypot(...q.map((x, j) => x - p[j]));
    p = q;
  }
  return L;
}
/* conv maps a stored value to Laqta's; st is the layer's time stretch (1 = none). Easing is carried over as curve handles. */
export function track(P, conv = (v) => v, st = 1, wrap = null, notes = null) {
  const out = { v: null };
  if (P.expr) {
    const x = wrap ? wrap(P.expr) : P.expr;
    if (x) {
      out.x = x;
      if (P.off) out.xoff = true;
      else if (compile(x).err) {
        out.xoff = true;
        notes?.expr.push(P.name);
      }
    }
  }
  if (!P.keys || !P.keys.length) {
    out.v = conv(P.val);
    return out;
  }
  let K = P.keys.map((k) => ({ ...k }));
  const sp = !!(P.flags & 8),
    solo = !!(P.flags & 2),
    N = K.length,
    mul = P.mult || [1, 1, 1];
  if (sp)
    K.forEach((k, i) => {
      if (!k.sauto) return;
      const a = K[i - 1]?.v || k.v,
        b = K[i + 1]?.v || k.v;
      k.to = k.v.map((_, j) => (b[j] - a[j]) / 6);
      k.ti = k.to.map((x) => -x);
    });
  const span = K.map((k, i) => {
    const n = K[i + 1];
    if (!n) return null;
    const dt = n.t - k.t;
    return { dt, D: sp ? arc(k, n, mul) : solo ? (P.color ? Math.hypot(...n.v.map((x, j) => x - k.v[j])) : dt) : null };
  });
  const ease = (k, i, side, dim) => {
    const s = span[side === 'o' ? i : i - 1];
    if (k.auto) {
      const a = K[i - 1],
        b = K[i + 1];
      if (!a || !b) {
        const n = side === 'o' ? b : a;
        return n ? [solo ? s.D / s.dt : (n.v[dim] - k.v[dim]) / (n.t - k.t), EASE] : [0, EASE];
      }
      return [solo ? (span[i - 1].D + span[i].D) / (b.t - a.t) : (b.v[dim] - a.v[dim]) / (b.t - a.t), EASE];
    }
    return side === 'o'
      ? [k.os?.[solo ? 0 : dim] ?? 0, k.oi?.[solo ? 0 : dim] ?? EASE]
      : [k.is?.[solo ? 0 : dim] ?? 0, k.ii?.[solo ? 0 : dim] ?? EASE];
  };
  const R = [];
  K.forEach((k, i) => {
    const q = { id: uid(), t: k.t * Math.abs(st), v: conv(k.v), o: [...LIN[0]], i: [...LIN[1]] },
      n = K[i + 1];
    if (sp && k.to && Math.hypot(...k.to) > 1e-6) q.to = conv.dir ? conv.dir(k.to) : [...k.to];
    if (sp && k.ti && Math.hypot(...k.ti) > 1e-6) q.ti = conv.dir ? conv.dir(k.ti) : [...k.ti];
    R.push(q);
    if (!n) return;
    if (k.out === 3 || (sp && n.in === 3)) {
      q.h = 1;
      return;
    }
    if (k.out === 1 && n.in === 1 && !k.auto && !n.auto) return;
    let dim = 0;
    if (!solo && Array.isArray(k.v))
      k.v.forEach((x, j) => {
        if (Math.abs(n.v[j] - x) > Math.abs(n.v[dim] - k.v[dim])) dim = j;
      });
    const s = span[i],
      D = solo ? s.D : n.v[dim] - k.v[dim];
    let [so, io] = k.out === 1 && !k.auto ? [D / s.dt, EASE] : ease(k, i, 'o', dim),
      [si, ii] = n.in === 1 && !n.auto ? [D / s.dt, EASE] : ease(n, i + 1, 'i', dim);
    io = clamp(num(io), 0.0001, 1);
    ii = clamp(num(ii), 0.0001, 1);
    if (Math.abs(D) < 1e-9) {
      const dv = Math.max(Math.abs(so * io), Math.abs(si * ii)) * s.dt;
      if (!solo && dv > 1e-3 && Array.isArray(k.v)) {
        q.bow = [so, io, si, ii, s.dt, dim];
      }
      return;
    }
    q.o = [io, (io * so * s.dt) / D];
    q.next = [1 - ii, 1 - (ii * si * s.dt) / D];
  });
  for (let i = 0; i < R.length; i++) {
    const q = R[i],
      n = R[i + 1];
    if (q.next && n) n.i = q.next;
    delete q.next;
  }
  // A segment that starts and ends on the same value but still moves (handles only) is written out as a few extra keys.
  const F = [];
  R.forEach((q, i) => {
    F.push(q);
    if (!q.bow) return;
    const [so, io, si, ii, dt, dim] = q.bow,
      k = K[i],
      a = Math.abs(st);
    delete q.bow;
    const M = 8;
    for (let j = 1; j < M; j++) {
      const u = j / M,
        tt = 3 * (1 - u) * (1 - u) * u * io * dt + 3 * (1 - u) * u * u * (dt - ii * dt) + u * u * u * dt,
        y = 3 * (1 - u) * (1 - u) * u * io * so * dt + 3 * (1 - u) * u * u * (-ii * si * dt),
        v = [...k.v];
      v[dim] += y;
      F.push({ id: uid(), t: (k.t + tt) * a, v: conv(v), o: [...LIN[0]], i: [...LIN[1]] });
    }
  });
  if (st < 0) {
    for (const q of F) q.t = -q.t;
    F.reverse();
    F.forEach((q) => {
      [q.o, q.i] = [
        [1 - q.i[0], 1 - q.i[1]],
        [1 - q.o[0], 1 - q.o[1]],
      ];
      [q.to, q.ti] = [q.ti, q.to];
      if (!q.to) delete q.to;
      if (!q.ti) delete q.ti;
    });
  }
  out.v = F[0].v;
  out.k = F;
  if (F.length === 1) {
    delete out.k;
  }
  return out;
}
const n1 = (m = 1, a = 0) => Object.assign((v) => num((Array.isArray(v) ? v[0] : v) * m + a), { m, a }),
  rgba = (v) => [v[1] / 255, v[2] / 255, v[3] / 255, 1].map((x) => clamp(num(x))),
  xy = (v) => [num(v[0]), num(v[1])],
  xyz = (v) => [num(v[0]), num(v[1]), num(v[2] || 0)],
  bool = (v) => !!(Array.isArray(v) ? v[0] : v),
  path = (v) => (v && v.v ? copy(v) : { c: true, v: [], i: [], o: [] });

/* ---------- fonts ---------- */
const WT = [
  ['thin', 100],
  ['hairline', 100],
  ['extralight', 200],
  ['ultralight', 200],
  ['light', 300],
  ['regular', 400],
  ['book', 400],
  ['roman', 400],
  ['medium', 500],
  ['semibold', 600],
  ['demibold', 600],
  ['demi', 600],
  ['extrabold', 800],
  ['ultrabold', 800],
  ['heavy', 800],
  ['black', 900],
  ['bold', 700],
];
export function fontOf(ps) {
  let [fam, st = ''] = String(ps || 'Inter').split('-');
  if (!st) {
    const m = fam.match(/^(.*?)(MT|PSMT|PS)$/);
    if (m) fam = m[1];
  }
  const s = st.toLowerCase().replace(/mt$|ps$/, ''),
    it = /italic|oblique|(?:^|[a-z])it$/.test(s),
    w = (WT.find(([k]) => s.replace(/italic|oblique/, '').startsWith(k)) ||
      WT.find(([k]) => s.includes(k)) || [0, 400])[1];
  const nice = fam
      .replace(/(PS)?MT$/, '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/([a-zA-Z])(\d)/g, '$1 $2')
      .replace(/_/g, ' ')
      .trim(),
    known = FONTS.find(
      (f) =>
        f.replace(/ /g, '').toLowerCase() === fam.toLowerCase() ||
        f.replace(/ /g, '').toLowerCase() === nice.replace(/ /g, '').toLowerCase(),
    );
  return { font: known || nice, weight: w, italic: it, known: !!known };
}

/* ---------- effects: AE name -> [Laqta effect, { key: [parameter number or name, conversion] }, options] ---------- */
const pc = 'pc',
  col = 'col',
  pt = 'pt',
  en = (d = 1) => ['en', d],
  dir = n1(1, -90),
  lyr = 'layer',
  map =
    (o, d = 0) =>
    (v) =>
      o[Math.round(Array.isArray(v) ? v[0] : v)] ?? d,
  neg = n1(-1),
  x100 = n1(100),
  done = { done: [1, pc] };
export const FXMAP = {
  'ADBE Gaussian Blur 2': ['blur', { r: [1, n1(0.6)], dir: [2, ...en()], edge: [3, bool] }],
  'ADBE Gaussian Blur': ['blur', { r: [1, n1(0.6)], dir: [2, ...en()] }],
  'ADBE Fast Blur': ['blur', { r: [1, n1(0.6)], dir: [2, ...en()], edge: [3, bool] }],
  'ADBE Box Blur': ['blur', { r: [1, n1(2)], dir: [3, ...en()], edge: [4, bool] }],
  'ADBE Box Blur2': ['blur', { r: [1, n1(2)], dir: [3, ...en()], edge: [4, bool] }],
  'ADBE Motion Blur': ['dblur', { angle: [1, dir], len: [2, n1(2)] }],
  'ADBE Radial Blur': ['rblur', { amount: [1, n1()], center: [2, pt], kind: [3, map({ 1: 1, 2: 0 })] }],
  'ADBE Camera Lens Blur': ['bokeh', { r: [1, n1()] }],
  'ADBE Sharpen': ['sharpen', { amt: [1, n1(2)] }, { r: 1 }],
  'ADBE Unsharp Mask': ['sharpen', { amt: [1, n1()], r: [2, n1()] }],
  'ADBE Unsharp Mask2': ['sharpen', { amt: [1, n1()], r: [2, n1()] }],
  'ADBE Bilateral': ['bilat', { r: [1, n1()], thr: [2, n1(3)] }],
  'ADBE Smart Blur': ['bilat', { r: [1, n1(2)], thr: [2, n1()] }],
  'ADBE Channel Blur': ['chblur', { rr: [1, n1()], gg: [2, n1()], bb: [3, n1()], aa: [4, n1()] }],
  'ADBE Compound Blur': ['compblur', { map: [1, lyr], r: [2, n1()], inv: [4, bool] }],
  'ADBE Brightness & Contrast 2': ['bc', { bri: [1, n1()], con: [2, n1()], old: [3, bool] }],
  'ADBE Brightness & Contrast': ['bc', { bri: [1, n1(1 / 2.55)], con: [2, n1()] }, { old: true }],
  'ADBE Exposure2': ['expo', { stops: [3, n1()], off: [4, n1()], gam: [5, n1()] }],
  'ADBE Exposure': ['expo', { stops: [3, n1()], off: [4, n1()], gam: [5, n1()] }],
  'ADBE Tint': ['tint', { ca: [1, col], cb: [2, col], amount: [3, pc] }],
  'ADBE Tritone': ['tritone', { cd: [1, col], cb: [2, col], ca: [3, col], amount: [4, n1(-1, 100)] }],
  'ADBE Fill': ['fill', { col: [2, col], amount: [5, pc] }],
  'ADBE Invert': ['invert', { amount: [2, n1(-1, 100)] }],
  'ADBE Leave Color': ['leave', { amount: [1, pc], col: [2, col], tol: [3, pc], soft: [4, pc] }],
  'ADBE Vibrance': ['vib', { vb: [1, n1()], sat: [2, n1()] }],
  'ADBE Black&White': [
    'bw',
    {
      re: [1, n1()],
      ye: [2, n1()],
      gr: [3, n1()],
      cy: [4, n1()],
      bl: [5, n1()],
      ma: [6, n1()],
      tn: [7, bool],
      col: [8, col],
    },
  ],
  'ADBE CHANNEL MIXER': [
    'mixer',
    {
      rr: [1, n1()],
      rg: [2, n1()],
      rb: [3, n1()],
      gr: [5, n1()],
      gg: [6, n1()],
      gb: [7, n1()],
      br: [9, n1()],
      bg: [10, n1()],
      bb: [11, n1()],
      mono: [13, bool],
    },
  ],
  'ADBE Color Balance 2': [
    'balance',
    {
      sr: [1, n1()],
      sg: [2, n1()],
      sb: [3, n1()],
      mr: [4, n1()],
      mg: [5, n1()],
      mb: [6, n1()],
      hr: [7, n1()],
      hg: [8, n1()],
      hb: [9, n1()],
      keep: [10, bool],
    },
  ],
  'ADBE Color Balance (HLS)': ['hs', { hue: [1, n1()], lig: [2, n1()], sat: [3, n1()] }],
  'ADBE Gamma_Pedestal_Gain2': [
    'gpg',
    {
      rm: ['Red Gamma', n1()],
      rp: ['Red Pedestal', n1()],
      rn: ['Red Gain', n1()],
      gm: ['Green Gamma', n1()],
      gp: ['Green Pedestal', n1()],
      gn: ['Green Gain', n1()],
      bm: ['Blue Gamma', n1()],
      bp: ['Blue Pedestal', n1()],
      bn: ['Blue Gain', n1()],
    },
  ],
  'ADBE Photo Filter': ['photof', { col: [2, col], dens: [3, n1()], keep: [4, bool] }, { kind: 5 }],
  'ADBE PhotoFilterPS': ['photof', { col: [2, col], dens: [3, n1()], keep: [4, bool] }, { kind: 5 }],
  'ADBE ShadowHighlight': ['shhi', { sh: [2, n1()], hi: [3, n1()], r: [8, n1()], cc: [11, n1()] }],
  'ADBE Change To Color': [
    'toCol',
    { c0: [1, col], c1: [2, col], hu0: [5, pc], li0: [6, pc], sa0: [7, pc], soft: [8, pc] },
  ],
  'APC Colorama': ['colorama', { ph: [8, n1()], cyc: [38, n1()] }],
  'ADBE AutoLevels': ['autolev', { clipB: [3, n1()], clipW: [4, n1()], orig: [5, n1()] }],
  'ADBE AutoContrast': ['autolev', { clipB: [3, n1()], clipW: [4, n1()], orig: [5, n1()] }, { mode: 0 }],
  'ADBE AutoColor': ['autolev', { clipB: [3, n1()], clipW: [4, n1()], orig: [6, n1()] }],
  'ADBE Lumetri': [
    'grade',
    {
      temp: ['Temperature', n1(0.5)],
      tint: ['Tint', n1(0.5)],
      sat: ['Saturation', n1(1, -100)],
      expo: ['Exposure', n1()],
      con: ['Contrast', n1()],
      hi: ['Highlights', n1()],
      sh: ['Shadows', n1()],
      wh: ['Whites', n1()],
      bl: ['Blacks', n1()],
      vib: ['Vibrance', n1()],
    },
  ],
  'ADBE Color Key': ['ckey', { col: [1, col], tol: [2, n1(1 / 2.55)], soft: [4, n1(2)] }],
  'ADBE Linear Color Key2': [
    'ckey',
    { col: [3, col], tol: [5, pc], soft: [6, pc], inv: [7, map({ 1: false, 2: true }, false)] },
  ],
  'ADBE Luma Key': ['luma', { mode: [1, map({ 1: 1, 2: 0, 3: 1, 4: 0 })], thr: [2, n1(1 / 2.55)], soft: [5, n1(4)] }],
  'Keylight 906': ['chroma', { col: ['Screen Colour', col] }],
  'ADBE Difference Matte2': ['dmatte', { map: [2, lyr], tol: [4, pc], soft: [5, pc], r: [6, n1()] }],
  'ADBE Spill Suppressor': ['spill', { col: [1, col], amount: [3, n1()] }],
  'ADBE Spill2': ['spill', { col: [3, col], amount: ['Suppression', n1()] }],
  'ADBE Color Range': ['chroma', {}],
  'ADBE Shift Channels': ['shiftch', { ta: [1, ...en()], tr: [2, ...en()], tg: [3, ...en()], tb: [4, ...en()] }],
  'ADBE Set Matte3': ['setmatte', { map: [1, lyr], use: [2, map({ 1: 2, 2: 3, 3: 4, 4: 0, 5: 1 })], inv: [3, bool] }],
  'ADBE Set Matte2': ['setmatte', { map: [1, lyr], use: [2, map({ 1: 2, 2: 3, 3: 4, 4: 0, 5: 1 })], inv: [3, bool] }],
  'ADBE Blend': [
    'blendl',
    {
      map: [1, lyr],
      mode: [2, map({ 1: 0, 2: 8, 3: 8, 4: 6, 5: 7 })],
      amount: [3, (v) => 100 - (Array.isArray(v) ? v[0] : v) * 100],
    },
  ],
  'ADBE Minimax': [
    'minimax',
    { op: [1, map({ 1: 1, 2: 0, 3: 1, 4: 0 })], r: [2, n1()], ch: [3, map({ 1: 2, 2: 0, 6: 1 })] },
  ],
  'ADBE Simple Choker': ['choke', { amt: [2, n1()] }, { r: 1 }],
  'ADBE Matte Choker': ['choke', { amt: [2, n1(0.08)], r: [1, n1()] }],
  'ADBE Unmult': ['unmult', { low: ['Black Level', n1()] }],
  'ADBE Solid Composite': ['solidc', { col: [2, col], op: [3, n1()] }],
  'ADBE Remove Color Matting': ['unmult', {}],
  'ADBE Corner Pin': ['corner', { p0: [1, pt], p1: [2, pt], p2: [3, pt], p3: [4, pt] }],
  'ADBE Bulge': ['bulge', { r: [1, n1()], center: [3, pt], amount: [4, n1(60)] }],
  'ADBE Spherize': ['bulge', { r: [1, n1()], center: [2, pt] }, { amount: 70 }],
  'ADBE Twirl': ['twirl', { angle: [1, n1()], r: [2, 'maxpc'], center: [3, pt] }],
  'ADBE Wave Warp': ['wave', { hgt: [2, n1()], wid: [3, n1()], angle: [4, dir], speed: [5, neg], phase: [7, neg] }],
  'ADBE Turbulent Displace': ['turb', { amt: [2, n1(1.6)], size: [3, n1(1.6)], oct: [5, n1()], evo: [6, n1()] }],
  'ADBE Ripple': ['ripple', { r: [1, 'maxpc'], center: [2, pt], speed: [4, n1()], wid: [5, n1()], amp: [6, n1()] }],
  'ADBE Mirror': ['mirror', { center: [1, pt], angle: [2, n1()] }],
  'ADBE Optics Compensation': ['lens', { amount: [1, n1(0.8)], center: [4, pt] }],
  'ADBE Polar Coordinates': ['polar', { amount: [1, pc], mode: [2, ...en()] }],
  'ADBE Displacement Map': ['disp', { map: [1, lyr], mx: [3, n1()], my: [5, n1()] }],
  'ADBE Tile': ['tile', { tw: [2, n1()], th: [3, n1()], ext: [4, 'extent'], mir: [6, bool] }],
  'ADBE WRPMESH': [
    'warp',
    {
      kind: [
        1,
        map({ 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 5, 8: 6, 9: 7, 10: 8, 11: 9, 12: 10, 13: 11, 14: 13, 15: 12 }),
      ],
      bendA: [3, n1()],
      hd: [4, n1()],
      vd: [5, n1()],
    },
  ],
  'ADBE BEZMESH': [
    'bezwarp',
    {
      a0: [1, pt],
      a1: [2, pt],
      a2: [3, pt],
      a3: [4, pt],
      r1: [5, pt],
      r2: [6, pt],
      d3: [7, pt],
      d2: [8, pt],
      d1: [9, pt],
      d0: [10, pt],
      l2: [11, pt],
      l1: [12, pt],
    },
  ],
  'ADBE Offset': ['offset', { ox: [1, 'offx'], oy: [1, 'offy'], orig: [2, pc] }],
  'ADBE Magnify': [
    'magnify',
    { shape: [10, ...en()], center: [1, pt], mag: [3, n1()], size: [2, n1()], fea: [4, n1()] },
  ],
  'ADBE Geometry2': [
    'xform',
    {
      anc: [1, pt],
      pos: [2, pt],
      sy: [3, n1()],
      sx: [4, n1()],
      skew: [5, n1()],
      sax: [6, n1()],
      rota: [7, n1()],
      op: [8, n1()],
    },
  ],
  'ADBE Geometry': [
    'xform',
    {
      anc: [1, pt],
      pos: [2, pt],
      sy: [3, n1()],
      sx: [4, n1()],
      skew: [5, n1()],
      sax: [6, n1()],
      rota: [7, n1()],
      op: [8, n1()],
    },
  ],
  'ADBE Ramp': ['ramp', { p0: [1, pt], c0: [2, col], p1: [3, pt], c1: [4, col], kind: [5, ...en()], mixo: [7, pc] }],
  'ADBE 4ColorGradient': [
    'four',
    {
      p0: [1, pt],
      c0: [2, col],
      p1: [3, pt],
      c1: [4, col],
      p2: [5, pt],
      c2: [6, col],
      p3: [7, pt],
      c3: [8, col],
      blend: [9, n1(0.6)],
    },
  ],
  'ADBE Fractal Noise': [
    'fractal',
    { con: [4, n1(1.3)], bri: [5, n1()], size: [10, n1(2.2)], sy: [12, n1()], oct: [15, n1()], evo: [23, n1()] },
  ],
  'ADBE AIF Perlin Noise 3D': [
    'fractal',
    { con: [4, n1(1.3)], bri: [5, n1()], size: [10, n1(2.2)], sy: [12, n1()], oct: [15, n1()], evo: [20, n1()] },
  ],
  'ADBE Grid': ['grid', { size: [4, n1()], wid: [6, n1()], col: [12, col], op: [13, n1()] }, { kind: 0 }],
  'ADBE Checkerboard': ['grid', { size: [4, n1()], col: [10, col], op: [11, n1()] }, { kind: 2 }],
  'ADBE Lens Flare': ['flare', { center: [1, pt], bri: [2, n1()] }],
  'ADBE Circle': [
    'circle',
    {
      center: [1, pt],
      r: [2, n1()],
      edge: [4, 'ring'],
      fea: [6, n1()],
      inv: [9, bool],
      col: [10, col],
      op: [11, n1()],
    },
  ],
  'ADBE Cell Pattern': [
    'cell',
    {
      kind: [1, map({ 1: 0, 2: 1, 3: 2, 4: 2, 5: 4, 7: 3, 8: 1, 9: 2, 10: 2, 11: 4, 12: 1, 13: 5 })],
      inv: [2, bool],
      con: [3, n1()],
      disp: [5, pc],
      size: [6, n1(1.5)],
      evo: [13, n1()],
    },
  ],
  'ADBE Laser': [
    'beam',
    {
      p0: [1, pt],
      p1: [2, pt],
      len: [3, pc],
      tm: [4, pc],
      w0: [5, n1()],
      w1: [6, n1()],
      soft: [7, pc],
      c0: [8, col],
      c1: [9, col],
      keep: [11, bool],
    },
  ],
  'ADBE Lightning 2': [
    'bolt',
    {
      p0: [2, pt],
      p1: [3, pt],
      evo: [4, n1(36)],
      wid: [6, n1(2)],
      cc: [8, col],
      gl: [11, n1()],
      col: [13, col],
      tur: [16, n1(50)],
      fork: [17, pc],
      keep: [20, bool],
    },
    { speed: 0 },
  ],
  'ADBE Lightning': [
    'bolt',
    { p0: [1, pt], p1: [2, pt], tur: [4, n1(5)], wid: [16, n1(0.6)], gl: [16, n1(3)], col: [19, col], cc: [20, col] },
  ],
  'APC Radio Waves': [
    'rwaves',
    {
      center: [4, pt],
      sides: [
        8,
        (v) => {
          const n = Array.isArray(v) ? v[0] : v;
          return n > 30 ? 0 : n;
        },
      ],
      freq: [34, n1()],
      exps: [36, n1(40)],
      spinr: [44, n1(57)],
      life: [56, n1()],
      col: [46, col],
      w0: [50, n1()],
      w1: [52, n1()],
    },
  ],
  'ADBE AudSpect': ['spectrum', { src: [1, lyr], bands: [8, n1()], c0: [14, col], c1: [15, col], keep: [23, bool] }],
  'ADBE AudWave': [
    'wform',
    { src: [1, lyr], num: [5, n1()], dur: [7, n1()], wid: [9, n1()], c0: [12, col], c1: [13, col], keep: [16, bool] },
  ],
  'ADBE Stroke': [
    'strokep',
    {
      allm: [10, bool],
      col: [2, col],
      wid: [3, n1()],
      hard: [4, pc],
      op: [5, pc],
      start: [8, n1()],
      end: [9, n1()],
      style: [7, ...en()],
    },
  ],
  'ADBE Glo2': ['glow', { thr: [2, pc], r: [3, n1()], amt: [4, x100] }],
  'ADBE Drop Shadow': [
    'shadow',
    { col: [1, col], op: [2, pc], angle: [3, dir], dist: [4, n1()], r: [5, n1()], only: [6, bool] },
  ],
  'ADBE Mosaic': ['mosaic', { size: [1, 'blocks'] }],
  'ADBE Find Edges': ['edges', { inv: [1, (v) => !bool(v)], mixo: [2, pc] }],
  'ADBE Posterize': ['posterize', { lev: [1, n1()] }],
  'ADBE Threshold': ['threshold', { thr: [1, n1(1 / 2.55)] }],
  'ADBE Threshold2': ['threshold', { thr: [1, x100] }],
  'ADBE Roughen Edges': ['rough', { amt: [2, n1(1.4)], size: [5, n1(0.3)], evo: [9, n1()] }],
  'ADBE Cartoonify': ['toon', { r: [2, n1(0.6)], lev: [5, n1()] }],
  'ADBE Noise': ['noise', { amount: [1, pc], colr: [2, bool], unif: [3, bool] }],
  'ADBE Noise2': ['noise', { amount: [1, pc], colr: [2, bool], unif: [3, bool] }],
  'ADBE Noise HLS2': ['noise', { amount: [3, n1()] }, { colr: false }],
  'ADBE Noise HLS Auto2': ['noise', { amount: [3, n1()] }, { colr: false }],
  'ADBE PS Median': ['median', { r: [1, n1()] }],
  'ADBE Median': ['median', { r: [1, n1()] }],
  'ADBE Dust & Scratches': ['median', { r: [1, n1()] }],
  'ADBE Emboss': ['emboss', { angle: [1, dir], rel: [2, n1()], con: [3, n1()], orig: [4, pc] }],
  'ADBE Color Emboss': ['emboss', { angle: [1, dir], rel: [2, n1()], con: [3, n1()], orig: [4, pc] }, { colr: true }],
  'ADBE Scatter': ['scatter', { amt: [1, n1()], dir: [2, ...en()], rnd: [3, bool] }],
  'ADBE Strobe': ['strobe', { col: [1, col], orig: [2, pc], per: [4, n1()], mode: [6, ...en()] }],
  'ADBE Texturize': ['texz', { map: [1, lyr], angle: [2, dir], con: [3, x100] }],
  'ADBE Brush Strokes': ['oil', { r: [2, n1(3)], orig: [7, pc] }],
  'ADBE Bevel Alpha': ['bevel', { r: [1, n1(2)], angle: [2, dir], hc: [3, col], ho: [4, pc], so: [4, pc] }],
  'ADBE Bevel Edges': ['bevelE', { wid: [1, 'maxfr'], angle: [2, dir], col: [3, col], bri: [4, pc] }],
  'ADBE Radial Shadow': [
    'radsh',
    { col: [1, col], op: [2, pc], src: [3, pt], dist: [4, n1()], r: [5, n1()], only: [8, bool] },
  ],
  'APC Shatter': ['shatter', { num: [10, n1()], focus: [24, pt] }, { t0: 0 }],
  'APC CardWipeCam': [
    'cardw',
    { done: [2, pc], back: [6, lyr], ny: [10, n1()], nx: [12, n1()], rnd: [24, x100], seed: [26, n1()] },
  ],
  'ADBE Linear Wipe': ['wipe', { ...done, angle: [2, dir], fea: [3, n1()] }],
  'ADBE Radial Wipe': [
    'rwipe',
    { ...done, angle: [2, n1()], center: [3, pt], ccw: [4, map({ 1: false, 2: true }, false)] },
  ],
  'ADBE IRIS_WIPE': ['iris', { center: [1, pt], sides: [2, n1()], fea: [7, n1()], done: [3, 'outer'] }],
  'ADBE Venetian Blinds': ['blinds', { ...done, angle: [2, dir], wid: [3, n1()], fea: [4, n1()] }],
  'ADBE Gradient Wipe': ['gradw', { ...done, soft: [2, pc], map: [3, lyr], inv: [5, bool] }],
  'ADBE Block Dissolve': [
    'blockd',
    { ...done, bw0: [2, (v) => Math.max(1, n1()(v))], bh0: [3, (v) => Math.max(1, n1()(v))] },
  ],
  'ADBE Posterize Time': ['posterT', { fps: [1, n1()] }],
  'ADBE Echo': ['echo', { delay: [1, (v) => Math.max(0.005, Math.abs(n1()(v)))], num: [2, n1()], decay: [4, x100] }],
  'ADBE SubspaceStabilizer': ['stab', { still: [19, ...en()], smooth: [20, n1()] }],
  'ADBE 3D Tracker': ['camtrack', {}],
  'ADBE Slider Control': ['xSlider', { val: [1, n1()] }],
  'ADBE Angle Control': ['xAngle', { val: [1, n1()] }],
  'ADBE Checkbox Control': ['xCheck', { val: [1, bool] }],
  'ADBE Color Control': ['xColor', { val: [1, col] }],
  'ADBE Point Control': ['xPoint', { val: [1, pt] }],
  'ADBE Point3D Control': ['xPoint3', { val: [1, 'pt3'] }],
  'ADBE Layer Control': ['xLayer', { val: [1, lyr] }],
  'ADBE Aud BT': ['aTone', { bas: [1, n1(0.2)], tre: [2, n1(0.2)] }],
  'ADBE Aud HiLo': ['aPass', { kind: [1, ...en()], freq: [2, n1()], dry: [3, n1()], wet: [4, n1()] }],
  'ADBE Aud Delay': ['aDelay', { time: [1, n1()], fb: [3, n1()], dry: [4, n1()], wet: [5, n1()] }],
  'ADBE Aud Reverb': ['aVerb', { time: [1, n1(6)], damp: [4, n1()], dry: [5, n1()], wet: [6, n1()] }],
  'ADBE Aud_Flange': [
    'aFlange',
    { sep: [1, n1()], num: [2, n1()], rate: [3, n1()], dep: [4, n1()], dry: [8, n1()], wet: [9, n1()] },
  ],
  'ADBE Aud Modulator': ['aMod', { rate: [2, n1()], dep: [4, n1()] }],
  'ADBE Aud Stereo Mixer': ['aStereo', { left: [1, n1()], right: [2, n1()] }],
  'ADBE Aud Tone': [
    'aGen',
    { kind: [1, map({ 1: 0, 2: 2, 3: 3, 4: 1 })], freq: [2, n1()], lev: [7, n1()] },
    { keep: false },
  ],
  'ADBE Aud Compressor': [
    'aComp',
    { thr: [1, n1()], ratio: [2, n1()], att: [4, n1()], rel: [5, n1()], gain: [7, n1()] },
  ],
  'ADBE Aud Distortion': ['aDrive', { drive: [2, n1()] }],
  'ADBE Param EQ': [
    'aEQ',
    { f1: [3, n1()], g1: [5, n1(0.3)], f2: [7, n1()], g2: [9, n1(0.3)], f3: [11, n1()], g3: [13, n1(0.3)] },
  ],
  'CC Radial Fast Blur': ['rblur', { center: ['Center', pt], amount: ['Amount', n1()] }, { kind: 0 }],
  'CC Radial Blur': ['rblur', { center: ['Center', pt], amount: ['Amount', n1()] }],
  'CC Light Rays': ['rays', { center: ['Center', pt], bri: ['Intensity', n1()] }],
  'CC Light Burst 2.5': ['rays', { center: ['Center', pt], bri: ['Intensity', n1()], len: ['Ray Length', n1()] }],
  'CC Toner': ['tritone', { cd: ['Highlights', col], cb: ['Midtones', col], ca: ['Shadows', col] }],
  'CS Vignette': ['vignette', { amount: ['Amount', n1()], size: ['Angle of View', n1(0.7)] }],
  'CC Vignette': ['vignette', { amount: ['Amount', n1()] }],
  'CC Lens': ['ball', { center: ['Center', pt], size: ['Size', 'halfpc'] }],
  'CC RepeTile': ['tile', { ext: ['Expand Right', n1()] }],
  'CC Rainfall': ['rain', { size: ['Size', n1()], wind: ['Wind', n1(0.02)], op: ['Opacity', n1()] }],
  'CC Snowfall': ['snow', { size: ['Size', n1(2)], op: ['Opacity', n1()] }],
  'CC Sphere': [
    'sphere',
    {
      r: ['Radius', n1()],
      center: ['Offset', pt],
      rotx: ['Rotation X', n1()],
      roty: ['Rotation Y', n1()],
      rotz: ['Rotation Z', n1()],
    },
  ],
  'CC Cylinder': [
    'cylin',
    { r: ['Radius (%)', n1()], rotx: ['Rotation X', n1()], roty: ['Rotation Y', n1()], rotz: ['Rotation Z', n1()] },
  ],
  'CC Star Burst': ['stars', {}],
  'CC Ball Action': ['balls', { size: ['Grid Spacing', n1(3)], scat: ['Scatter', n1()] }],
  'CC HexTile': ['hex', { size: ['Radius', n1()] }],
  'CC Light Sweep': [
    'sweep',
    {
      center: ['Center', pt],
      angle: ['Direction', n1()],
      wid: ['Width', n1()],
      bri: ['Sweep Intensity', n1()],
      edge: ['Edge Intensity', n1()],
    },
  ],
  'CC Page Turn': ['pagec', {}],
  'CC Glass': ['glass', { r: ['Softness', n1()], hgt: ['Height', n1()], disp: ['Displacement', n1()] }],
  'CC Spotlight': ['spotl', { p0: ['From', pt], p1: ['To', pt], cone: ['Cone Angle', n1()] }],
  'CC Kaleida': ['kaleido', { center: ['Center', pt] }],
  'CC Line Sweep': ['linesw', { done: ['Completion', pc] }],
  'CC Grid Wipe': ['gridw', { done: ['Completion', pc], center: ['Center', pt] }],
  'CC Jaws': ['jaws', { done: ['Completion', pc] }],
  'CC Radial ScaleWipe': ['rscale', { done: ['Completion', pc], center: ['Center', pt] }],
  'CC Twister': ['twist', { done: ['Completion', pc] }],
  'CC Composite': null,
  'ADBE Force CPU GPU': null,
};

/* ---------- the translation ---------- */
export async function fromAep(buf, name, o = {}) {
  const A = parseAep(buf),
    rep = { name, scenes: 0, layers: 0, missing: [], skipped: new Map(), expr: [], notes: new Set() },
    comps = {},
    ids = new Map(),
    files = new Map(),
    by = new Map(A.items.map((i) => [i.id, i])),
    skip = (n) => rep.skipped.set(n, (rep.skipped.get(n) || 0) + 1);
  for (const it of A.items)
    if (it.kind === 'comp') {
      const C = newComp({
        name: it.name || 'Comp',
        w: Math.max(1, it.w),
        h: Math.max(1, it.h),
        fps: Math.round(it.fps * 1000) / 1000 || 25,
        dur: Math.max(it.dur, 1 / (it.fps || 25)),
        bg: it.bg,
        under: true,
        mb: { angle: it.shutter || 180, n: clamp(it.samples || 16, 2, 64) },
        markers: it.marks.map((m) => ({ t: m.t, l: m.text })),
      });
      if (it.wa[0] > 0.001 || it.wa[1] < it.dur - 0.001) C.wa = [it.wa[0], Math.min(it.wa[1], it.dur)];
      ids.set(it.id, C.id);
      comps[C.id] = C;
      if (Math.abs(it.par - 1) > 0.01) rep.notes.add('par');
    }
  // Footage: the project only names the files, so each one becomes a placeholder until the file itself is supplied.
  for (const it of A.items)
    if (it.kind === 'file' && !it.src.solid && it.src.code) {
      const q = it.src,
        fn = (q.path || it.name).split(/[\\/]/).pop(),
        seq = q.seq > 0,
        k = seq ? 'seq' : kindOf({ name: fn, type: '' }),
        F = {
          id: uid(),
          kind: k && !['font', 'lut', 'matte'].includes(k) ? k : q.w ? (q.fps ? 'video' : 'image') : 'audio',
          name: seq ? `${q.prefix || fn}${q.ext || ''}` : fn,
          size: 0,
          mime: '',
          w: q.w || undefined,
          h: q.h || undefined,
          dur: q.dur || undefined,
          fps: q.fps || undefined,
          audio: q.audio || undefined,
          need: {
            path: q.path,
            folder: q.folder,
            up: q.up,
            prefix: q.prefix,
            ext: q.ext,
            first: q.first,
            last: q.last,
          },
        };
      if (F.kind === 'audio' && q.w) F.kind = 'video';
      S.P.assets[F.id] = F;
      files.set(it.id, F);
      if (q.layer) rep.notes.add('psd');
    }
  const fonts = new Map();
  for (const it of A.items)
    for (const L of it.layers || [])
      if (L.type === 'text') {
        const T = kid(L.root, 'ADBE Text Properties', 'ADBE Text Document');
        for (const d of [...(T?.keys || []).map((k) => k.v), T?.val])
          if (d?.font) {
            const f = fontOf(d.font);
            fonts.set(d.font, f);
          }
      }
  await Promise.all(
    [...fonts.values()].map((f) =>
      Promise.race([
        media.font(f.font, f.known ? near(f.font, f.weight) : f.weight),
        new Promise((r) => setTimeout(r, 6000)),
      ]),
    ),
  );
  for (const [k, f] of fonts) if (!f.known) ((rep.fonts ||= new Set()).add(f.font), void k);
  for (const it of A.items)
    if (it.kind === 'comp') {
      const C = comps[ids.get(it.id)],
        lid = new Map(),
        X = { it, C, A, lid, rep, skip, by, ids, files, fonts, comps };
      for (const q of it.layers) lid.set(q.id, uid());
      for (const q of it.layers) {
        const L = one1(q, X);
        if (L) {
          L.id = lid.get(q.id);
          C.layers.push(L);
          rep.layers++;
        }
      }
      links(it, X);
      rep.scenes++;
    }
  for (const F of files.values()) rep.missing.push(F);
  const nested = new Set(
      Object.values(comps).flatMap((C) => C.layers.filter((l) => l.type === 'comp').map((l) => l.src)),
    ),
    top = Object.values(comps).filter((C) => !nested.has(C.id)),
    act = comps[ids.get(A.active)];
  rep.main = (
    act || (top.length ? top : Object.values(comps)).slice().sort((a, b) => b.layers.length - a.layers.length)[0]
  )?.id;
  void o;
  return { comps, rep, version: A.version };
}
export const near = (f, w) =>
  (WEIGHTS[f] || '400;700')
    .split(';')
    .map(Number)
    .reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a));

function links(it, X) {
  const { C, lid } = X;
  it.layers.forEach((q, i) => {
    const L = C.layers.find((l) => l.id === lid.get(q.id));
    if (!L) return;
    if (q.parent && C.layers.some((l) => l.id === lid.get(q.parent))) L.parent = lid.get(q.parent);
    if (q.matte) {
      const m = q.newMatte && q.matteId ? it.layers.find((x) => x.id === q.matteId) : it.layers[i - 1],
        M = m && C.layers.find((l) => l.id === lid.get(m.id));
      if (M && L.type !== 'null') L.matte = { id: M.id, mode: ['a', 'ai', 'l', 'li'][q.matte - 1] };
    }
  });
}

function one1(q, X) {
  const { it, C, by, ids, files, rep, skip } = X,
    src = by.get(q.src),
    R = q.root,
    st = q.stretch,
    ab = Math.abs(st);
  let type = q.type,
    o = {},
    size = [0, 0];
  if (type === 'av') {
    if (q.isNull) type = 'null';
    else if (q.adjust) type = 'adjust';
    else if (src?.kind === 'comp') {
      type = 'comp';
      o.src = ids.get(src.id);
    } else if (src?.src?.solid) {
      type = 'solid';
      Object.assign(o, { w: src.src.w, h: src.src.h, color: src.src.solid });
    } else if (files.has(q.src)) {
      const F = files.get(q.src);
      type = F.kind === 'seq' ? 'video' : F.kind;
      o.src = F.id;
      if (!['image', 'video', 'audio'].includes(type)) type = 'image';
    } else if (src?.src) {
      type = 'solid';
      Object.assign(o, { w: src.src.w || 100, h: src.src.h || 100, color: [0.35, 0.35, 0.38, 1] });
    } else return null;
    if (src) size = src.kind === 'comp' ? [src.w, src.h] : [src.src.w, src.src.h];
  } else if (type === 'model') {
    skip('3D model layers');
    return null;
  }
  if (type === 'light') {
    const k = ['parallel', 'spot', 'point', 'ambient'][q.light];
    if (!k) {
      skip('Environment lights');
      return null;
    }
    o.li = {
      kind: k,
      fall:
        ['none', 'smooth', 'square'][one(kid(R, 'ADBE Light Options Group', 'ADBE Light Falloff Type'), 1) - 1] ||
        'none',
      shadows: !!one(kid(R, 'ADBE Light Options Group', 'ADBE Casts Shadows'), 0),
    };
  }
  if (type === 'shape') {
    o.sh = { kind: 'tree' };
    o.items = [];
  }
  const nm = q.name || (type === 'null' || type === 'solid' || type === 'adjust' ? src?.name : '') || '',
    L = newLayer(type, C, { name: nm, label: [0, 0, 8, 7, 6, 9, 5, 2, 1, 2, 3, 4, 5, 6, 7, 8, 9][q.label] ?? 0, ...o });
  L.on = q.on && !q.guide;
  if (type === 'audio') {
    L.on = q.audio;
  } else if (type === 'video' || type === 'comp') {
    if (!q.audio) L.mute = true;
  }
  if (q.guide) rep.notes.add('guide');
  L.solo = q.solo;
  L.lock = q.lock;
  L.mb = q.mb;
  if (type !== 'camera' && type !== 'light') {
    L.d3 = q.d3;
    L.blend = q.blend;
    if (q.orientPath) L.orient = true;
  }
  if (q.blendId === 21) rep.notes.add('stencil');
  if (q.mix) L.fb = q.mix;
  L.st = q.start;
  const a = q.start + q.in * st,
    z = q.start + q.out * st;
  L.ip = Math.max(0, Math.min(a, z));
  L.op = Math.min(C.dur, Math.max(a, z));
  if (L.op <= L.ip) {
    if (Math.max(a, z) <= 0 || Math.min(a, z) >= C.dur) {
      L.on = false;
      L.op = L.ip + 1 / C.fps;
    }
  }
  if (L.speed !== undefined) {
    L.speed = Math.round(1e4 / ab) / 100;
    if (st < 0) L.rev = true;
  }
  const K = (P, conv, w) => track(P, conv, st, w, rep),
    G = kid(R, 'ADBE Transform Group') || { kids: [] },
    T = (n) => kid(G, n),
    set = (k, P, conv, d) => {
      if (P && (P.keys || P.val)) L.p[k] = K(P, conv);
      else if (d !== undefined) L.p[k] = { v: d };
    };
  if (type !== 'audio') {
    const pos = T('ADBE Position'),
      sep = pos && pos.sbits & 0x800,
      dp =
        type === 'camera'
          ? [C.w / 2, C.h / 2, (-C.w * 25) / 36]
          : type === 'light'
            ? [C.w / 2 + C.w * 0.0417, C.h / 2 - C.w * 0.0417, -C.w * 0.347]
            : [C.w / 2, C.h / 2, 0];
    set('position', sep ? null : pos, xyz, dp);
    if (sep) {
      L.sep = true;
      ['px', 'py', 'pz'].forEach((k, i) => {
        const P = T('ADBE Position_' + i);
        L.p[k] = P && (P.keys || P.val) ? K(P, n1()) : { v: dp[i] };
      });
    }
    if (type === 'camera' || type === 'light') rig(L, q, X, T, K, set);
    else {
      const anc = type === 'null' || type === 'text' || type === 'shape' ? [0, 0, 0] : [size[0] / 2, size[1] / 2, 0];
      set('anchor', T('ADBE Anchor Point'), xyz, anc);
      set('scale', T('ADBE Scale'), (v) => [num(v[0]) * 100, num(v[1]) * 100, num(v[2] ?? 1) * 100], [100, 100, 100]);
      set('rotation', T('ADBE Rotate Z'), n1(), 0);
      set('opacity', T('ADBE Opacity'), n1(100), 100);
      if (q.d3) {
        set('rx', T('ADBE Rotate X'), n1(), 0);
        set('ry', T('ADBE Rotate Y'), n1(), 0);
        set('ori', T('ADBE Orientation'), xyz, [0, 0, 0]);
        L.p.ori.arc = 1;
      }
    }
  }
  const M = kid(R, 'ADBE Material Options Group');
  if (M && L.p.mCast && q.d3)
    for (const [k, n, f] of [
      ['mCast', 'ADBE Casts Shadows', n1()],
      ['mAcc', 'ADBE Accepts Shadows', n1()],
      ['mLit', 'ADBE Accepts Lights', bool],
      ['mTrn', 'ADBE Light Transmission', n1()],
      ['mAmb', 'ADBE Ambient Coefficient', n1()],
      ['mDif', 'ADBE Diffuse Coefficient', n1()],
      ['mSpe', 'ADBE Specular Coefficient', n1()],
      ['mShi', 'ADBE Shininess Coefficient', n1()],
      ['mMet', 'ADBE Metal Coefficient', n1()],
    ])
      set(k, kid(M, n), f);
  const E = kid(R, 'ADBE Extrsn Options Group');
  if (E && q.d3 && L.p.exD) {
    set('exD', kid(E, 'ADBE Extrsn Depth'), n1());
    set('exB', kid(E, 'ADBE Bevel Depth'), n1());
  }
  if (type === 'text') words(L, q, X, K);
  if (type === 'shape') L.items = vec(kid(R, 'ADBE Root Vectors Group'), X, K);
  if (L.p.level) {
    const P = kid(R, 'ADBE Audio Group', 'ADBE Audio Levels');
    if (P && (P.keys || P.val)) L.p.level = K(P, (v) => clamp(10 ** (num(v[0]) / 20) * 100, 0, 400));
  }
  const rm = kid(R, 'ADBE Time Remapping');
  if (rm?.keys && L.p.remap) {
    L.remap = true;
    L.p.remap = K(rm, n1());
  }
  if (type !== 'camera' && type !== 'light' && type !== 'audio') {
    masks(L, q, X, K, size);
    if (L.tx?.pathNo) {
      const m = L.masks[L.tx.pathNo - 1];
      if (m) L.tx.path = m.id;
      delete L.tx.pathNo;
    }
    styles(L, q, X, K);
  }
  effects(L, q, X, K, size);
  return L;
}

/* Cameras and lights: After Effects can aim them by angles; Laqta always aims at a point. */
function rig(L, q, X, T, K, set) {
  const { C } = X,
    cam = L.type === 'camera',
    O = kid(q.root, cam ? 'ADBE Camera Options Group' : 'ADBE Light Options Group'),
    g = (n) => kid(O, n),
    poi = T('ADBE Anchor Point');
  let zoom = zoom0(C);
  if (cam) {
    set('zoom', g('ADBE Camera Zoom'), n1(), (C.w * 25) / 36);
    zoom = L.p.zoom.v;
  }
  const spin = ['ADBE Rotate X', 'ADBE Rotate Y', 'ADBE Orientation'].map(T),
    turned = spin.some((P) => P && (P.keys || (P.val || []).some((x) => Math.abs(x) > 1e-6)));
  if (q.poi && !turned) set('poi', poi, xyz, [C.w / 2, C.h / 2, 0]);
  else if (q.poi) {
    set('poi', poi, xyz, [C.w / 2, C.h / 2, 0]);
    X.rep.notes.add('camrot');
  } else {
    const P = L.p.position,
      rot = [T('ADBE Orientation'), T('ADBE Rotate X'), T('ADBE Rotate Y')],
      ts = [
        ...new Set(
          [P.k, ...rot.map((r) => r?.keys && r.keys.map((k) => ({ t: k.t * Math.abs(q.stretch) })))]
            .filter(Boolean)
            .flatMap((a) => a.map((k) => +k.t.toFixed(5))),
        ),
      ].sort((a, b) => a - b),
      val = (r, t, d) => {
        if (!r) return d;
        const Q = track(r, (v) => (v.length > 1 ? xyz(v) : num(v[0])), q.stretch);
        return Q.k ? interp(Q.k, t) : Q.v;
      };
    const aim = (t) => {
      const o = val(rot[0], t, [0, 0, 0]),
        rx = val(rot[1], t, 0),
        ry = val(rot[2], t, 0),
        p = P.k ? interp(P.k, t) : P.v;
      let m = m4.rx(o[0] * D2R);
      m = m4.mul(m, m4.ry(o[1] * D2R));
      m = m4.mul(m, m4.rz(o[2] * D2R));
      m = m4.mul(m, m4.rx(rx * D2R));
      m = m4.mul(m, m4.ry(ry * D2R));
      const d = m4.p(m, 0, 0, zoom);
      return [0, 1, 2].map((i) => p[i] + d[i]);
    };
    const lead = (t) =>
      [P.k, ...rot.map((r) => r?.keys && track(r, (v) => v, q.stretch).k)]
        .filter(Boolean)
        .map((a) => a.find((k) => Math.abs(k.t - t) < 1e-4))
        .find(Boolean);
    L.p.poi = { v: aim(0) };
    if (ts.length > 1)
      L.p.poi.k = ts.map((t) => {
        const k = lead(t);
        return { id: uid(), t, v: aim(t), o: [...k.o], i: [...k.i], ...(k.h ? { h: 1 } : {}) };
      });
  }
  if (cam) {
    set('rotation', T('ADBE Rotate Z'), n1(), 0);
    const fd = g('ADBE Camera Focus Distance'),
      F = one(fd, zoom);
    set('focus', fd, n1(), zoom);
    if (one(g('ADBE Camera Depth of Field'), 0)) {
      const bl = one(g('ADBE Camera Blur Level'), 100) / 100,
        k = (zoom / Math.max(F, 1) / 2) * bl;
      set('aperture', g('ADBE Camera Aperture'), n1(k), 17.7 * k);
    }
  } else {
    set('inten', g('ADBE Light Intensity'), n1(), 100);
    set('lcol', g('ADBE Light Color'), rgba, [1, 1, 1, 1]);
    set('cone', g('ADBE Light Cone Angle'), n1(), 90);
    set('cfea', g('ADBE Light Cone Feather 2'), n1(), 50);
    set('frad', g('ADBE Light Falloff Start'), n1(), 500);
    set('fdis', g('ADBE Light Falloff Distance'), n1(), 500);
    set('sdark', g('ADBE Light Shadow Darkness'), n1(), 100);
    set('sdiff', g('ADBE Light Shadow Diffusion'), n1(), 0);
  }
}
const interp = (k, t) => {
  if (t <= k[0].t) return k[0].v;
  for (let i = 1; i < k.length; i++)
    if (t <= k[i].t) {
      const u = (t - k[i - 1].t) / Math.max(k[i].t - k[i - 1].t, 1e-9),
        a = k[i - 1].v,
        b = k[i].v;
      return Array.isArray(a) ? a.map((x, j) => x + (b[j] - x) * u) : a + (b - a) * u;
    }
  return k[k.length - 1].v;
};

function masks(L, q, X, K, size) {
  const G = kid(q.root, 'ADBE Mask Parade');
  if (!G) return;
  const w = size[0] || 1,
    h = size[1] || 1,
    sc = (v) => {
      const P = path(v);
      for (const k of ['v', 'i', 'o']) P[k] = P[k].map((p) => [p[0] * w, p[1] * h]);
      return P;
    };
  for (const m of G.kids) {
    if (m.name !== 'ADBE Mask Atom') continue;
    const sh = kid(m, 'ADBE Mask Shape'),
      M = newMask(null, {});
    M.name = m.title || '';
    M.inv = !!m.inv;
    M.mode = ['none', 'add', 'sub', 'int', 'add', 'int', 'diff'][m.mode] || 'add';
    M.p.path =
      sh && (sh.keys || sh.val)
        ? K(sh, sc)
        : {
            v: {
              c: true,
              v: [
                [0, 0],
                [w, 0],
                [w, h],
                [0, h],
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
          };
    const f = (k, n, c) => {
      const P = kid(m, n);
      if (P && (P.keys || P.val)) M.p[k] = K(P, c);
    };
    f('feather', 'ADBE Mask Feather', (v) => (num(v[0]) + num(v[1] ?? v[0])) / 2);
    f('opacity', 'ADBE Mask Opacity', n1(100));
    f('expand', 'ADBE Mask Offset', n1());
    L.masks.push(M);
  }
}

/* ---------- shape contents ---------- */
function vec(G, X, K) {
  const out = [];
  if (!G) return out;
  const mk = (t, g, defs, extra) => {
      const q = newItem(t);
      q.name = g.title || '';
      q.on = g.on !== false;
      for (const [k, n, c] of defs) {
        const P = kid(g, ...(Array.isArray(n) ? n : [n]));
        if (P && (P.keys || P.val)) q.p[k] = K(P, c);
      }
      extra?.(q);
      out.push(q);
      return q;
    },
    e1 = n1(1, -1),
    DIR = ['dir', 'ADBE Vector Shape Direction', (v) => (v[0] === 3 ? 1 : 0)],
    W = 'ADBE Vector ',
    S0 = W + 'Stroke ',
    dash = [
      ['d1', [S0 + 'Dashes', S0 + 'Dash 1'], n1()],
      ['g1', [S0 + 'Dashes', S0 + 'Gap 1'], n1()],
      ['d2', [S0 + 'Dashes', S0 + 'Dash 2'], n1()],
      ['g2', [S0 + 'Dashes', S0 + 'Gap 2'], n1()],
      ['do', [S0 + 'Dashes', S0 + 'Offset'], n1()],
    ],
    pen = [
      ['w', S0 + 'Width', n1()],
      ['cap', S0 + 'Line Cap', e1],
      ['join', S0 + 'Line Join', e1],
      ['ml', S0 + 'Miter Limit', n1()],
      ...dash,
    ],
    grad = [
      ['kind', W + 'Grad Type', e1],
      ['s', W + 'Grad Start Pt', xy],
      ['e', W + 'Grad End Pt', xy],
      ['hl', W + 'Grad HiLite Length', n1()],
      ['ha', W + 'Grad HiLite Angle', n1()],
      [
        'stops',
        W + 'Grad Colors',
        (v) =>
          v?.length
            ? copy(v)
            : [
                [0, 1, 1, 1, 1],
                [1, 0, 0, 0, 1],
              ],
      ],
    ];
  for (const g of G.kids)
    switch (g.name) {
      case 'ADBE Vector Group': {
        const q = mk('gr', g, []),
          t = kid(g, 'ADBE Vector Transform Group') || { kids: [] };
        for (const [k, n, c] of [
          ['anchor', 'Anchor', xy],
          ['pos', 'Position', xy],
          ['scale', 'Scale', xy],
          ['skew', 'Skew', n1()],
          ['skax', 'Skew Axis', n1()],
          ['rot', 'Rotation', n1()],
          ['op', 'Group Opacity', n1()],
        ]) {
          const P = kid(t, W + n);
          if (P && (P.keys || P.val)) q.p[k] = K(P, c);
        }
        q.it = vec(kid(g, 'ADBE Vectors Group'), X, K);
        break;
      }
      case W + 'Shape - Rect':
        mk(
          'rc',
          g,
          [['size', W + 'Rect Size', xy], ['pos', W + 'Rect Position', xy], ['round', W + 'Rect Roundness', n1()], DIR],
          (q) => {
            if (!kid(g, W + 'Rect Size')) q.p.size.v = [100, 100];
          },
        );
        break;
      case W + 'Shape - Ellipse':
        mk('el', g, [['size', W + 'Ellipse Size', xy], ['pos', W + 'Ellipse Position', xy], DIR], (q) => {
          if (!kid(g, W + 'Ellipse Size')) q.p.size.v = [100, 100];
        });
        break;
      case W + 'Shape - Star':
        mk(
          'sr',
          g,
          [
            ['kind', W + 'Star Type', e1],
            ['pts', W + 'Star Points', n1()],
            ['pos', W + 'Star Position', xy],
            ['rot', W + 'Star Rotation', n1()],
            ['ir', W + 'Star Inner Radius', n1()],
            ['or', W + 'Star Outer Radius', n1()],
            ['is', W + 'Star Inner Roundess', n1()],
            ['os', W + 'Star Outer Roundess', n1()],
            DIR,
          ],
          (q) => {
            if (!kid(g, W + 'Star Outer Radius')) q.p.or.v = 100;
            if (!kid(g, W + 'Star Inner Radius')) q.p.ir.v = 50;
          },
        );
        break;
      case W + 'Shape - Group':
        mk('sh', g, [['path', W + 'Shape', path]]);
        break;
      case W + 'Graphic - Fill':
        mk(
          'fl',
          g,
          [
            ['col', W + 'Fill Color', rgba],
            ['op', W + 'Fill Opacity', n1()],
            ['rule', W + 'Fill Rule', e1],
          ],
          (q) => {
            if (!kid(g, W + 'Fill Color')) q.p.col.v = [1, 0, 0, 1];
          },
        );
        break;
      case W + 'Graphic - Stroke':
        mk('st', g, [['col', S0 + 'Color', rgba], ['op', S0 + 'Opacity', n1()], ...pen], (q) => pend(q, g));
        break;
      case W + 'Graphic - G-Fill':
        mk('gf', g, [...grad, ['op', W + 'Fill Opacity', n1()], ['rule', W + 'Fill Rule', e1]], (q) => gdef(q, g));
        break;
      case W + 'Graphic - G-Stroke':
        mk('gs', g, [...grad, ['op', S0 + 'Opacity', n1()], ...pen], (q) => {
          pend(q, g);
          gdef(q, g);
        });
        break;
      case W + 'Filter - Merge':
        mk('mm', g, [['mode', W + 'Merge Type', e1]]);
        break;
      case W + 'Filter - Offset':
        mk(
          'op',
          g,
          [
            ['amt', W + 'Offset Amount', n1()],
            ['join', W + 'Offset Line Join', e1],
            ['ml', W + 'Offset Miter Limit', n1()],
          ],
          (q) => {
            if (!kid(g, W + 'Offset Line Join')) q.p.join.v = 0;
          },
        );
        break;
      case W + 'Filter - PB':
        mk('pb', g, [['amt', W + 'PuckerBloat Amount', n1()]], (q) => {
          if (!kid(g, W + 'PuckerBloat Amount')) q.p.amt.v = 0;
        });
        break;
      case W + 'Filter - RC':
        mk('rd', g, [['r', W + 'RoundCorner Radius', n1()]]);
        break;
      case W + 'Filter - Trim':
        mk('tm', g, [
          ['s', W + 'Trim Start', n1()],
          ['e', W + 'Trim End', n1()],
          ['o', W + 'Trim Offset', n1()],
          ['mode', W + 'Trim Type', e1],
        ]);
        break;
      case W + 'Filter - Twist':
        mk('tw', g, [
          ['ang', W + 'Twist Angle', n1()],
          ['center', W + 'Twist Center', xy],
        ]);
        break;
      case W + 'Filter - Roughen':
        mk('wp', g, [
          ['size', W + 'Roughen Size', n1()],
          ['det', W + 'Roughen Detail', n1()],
          ['pt', W + 'Roughen Points', e1],
          ['freq', W + 'Temporal Freq', n1()],
          ['cor', W + 'Correlation', n1()],
          ['ph', W + 'Temporal Phase', n1()],
          ['seed', W + 'Random Seed', n1()],
        ]);
        break;
      case W + 'Filter - Zigzag':
        mk('zz', g, [
          ['size', W + 'Zigzag Size', n1()],
          ['rid', W + 'Zigzag Detail', n1()],
          ['pt', W + 'Zigzag Points', e1],
        ]);
        break;
      case W + 'Filter - Repeater': {
        const R = W + 'Repeater ',
          t = R + 'Transform';
        mk('rp', g, [
          ['num', R + 'Copies', n1()],
          ['off', R + 'Offset', n1()],
          ['ord', R + 'Order', e1],
          ['anchor', [t, R + 'Anchor'], xy],
          ['pos', [t, R + 'Position'], xy],
          ['scale', [t, R + 'Scale'], xy],
          ['rot', [t, R + 'Rotation'], n1()],
          ['so', [t, R + 'Opacity 1'], n1()],
          ['eo', [t, R + 'Opacity 2'], n1()],
        ]);
        break;
      }
      case W + 'Filter - Wiggler':
        X.skip('Wiggle Transform');
        break;
      default:
        if (/^ADBE Vector/.test(g.name) && g.kids?.length > 1) X.skip(g.title || g.name);
    }
  return out;
}
const pend = (q, g) => {
    const S0 = 'ADBE Vector Stroke ';
    if (!kid(g, S0 + 'Width')) q.p.w.v = 2;
    if (!kid(g, S0 + 'Line Cap')) q.p.cap.v = 0;
    if (!kid(g, S0 + 'Line Join')) q.p.join.v = 0;
    const D = kid(g, S0 + 'Dashes');
    if (D && kid(D, S0 + 'Dash 1') && !kid(D, S0 + 'Gap 1')) q.p.g1 = copy(q.p.d1);
  },
  gdef = (q, g) => {
    if (!kid(g, 'ADBE Vector Grad Start Pt')) q.p.s.v = [0, 0];
    if (!kid(g, 'ADBE Vector Grad End Pt')) q.p.e.v = [100, 0];
    if (!kid(g, 'ADBE Vector Grad Colors'))
      q.p.stops.v = [
        [0, 1, 1, 1, 1],
        [1, 0, 0, 0, 1],
      ];
  };

/* ---------- text ---------- */
function words(L, q, X, K) {
  const { C, fonts, rep } = X,
    G = kid(q.root, 'ADBE Text Properties'),
    D = kid(G, 'ADBE Text Document');
  if (!D) return;
  const docs = (D.keys ? D.keys.map((k) => k.v) : [D.val]).filter(Boolean),
    d = docs[0];
  if (!d) return;
  const f = fonts.get(d.font) || fontOf(d.font),
    al = ['left', 'right', 'center', 'left', 'right', 'center', 'left'][d.just] || 'left',
    T = (v) => (v.caps === 2 ? v.text.toUpperCase() : v.text);
  L.tx = {
    font: f.font,
    weight: f.known
      ? near(f.font, d.bold ? Math.max(f.weight, 700) : f.weight)
      : d.bold
        ? Math.max(f.weight, 700)
        : f.weight,
    italic: f.italic || d.italic,
    align: al,
    dir: d.rtl ? 'rtl' : 'auto',
    over: d.over,
  };
  const vary = (k, fn) => {
    if (D.keys && docs.some((x) => JSON.stringify(fn(x)) !== JSON.stringify(fn(d))))
      L.p[k] = K({ ...D, flags: 0, expr: '', keys: D.keys.map((y) => ({ ...y, in: 3, out: 3, v: y.v })) }, fn);
    else L.p[k] = { v: fn(d) };
  };
  vary('text', T);
  if (D.expr) {
    L.p.text.x = D.expr;
    if (D.off || compile(D.expr).err) {
      L.p.text.xoff = true;
      if (!D.off) rep.expr.push('Source Text');
    }
  }
  vary('size', (v) => v.size * v.sy);
  vary('fill', (v) => (v.fill ? [...v.fill.slice(0, 3), 1] : [0, 0, 0, 0]));
  vary('strokeC', (v) => (v.stroke ? [...v.stroke.slice(0, 3), 1] : [0, 0, 0, 1]));
  vary('strokeW', (v) => (v.stroke ? v.strokeW : 0));
  vary('tracking', (v) => (v.track / 1000) * v.size);
  vary('leading', (v) => (v.autoLead ? 120 : clamp((v.lead / v.size) * 100, 20, 400)));
  if (d.box) L.p.boxW.v = d.box[2] - d.box[0];
  if (docs.some((x) => x.runs)) rep.notes.add('runs');
  const an = kid(G, 'ADBE Text Animators');
  for (const a of an?.kids || []) {
    if (a.name !== 'ADBE Text Animator') continue;
    const Ss = kid(a, 'ADBE Text Selectors'),
      s = Ss?.kids.find((x) => x.name === 'ADBE Text Selector'),
      adv = kid(s, 'ADBE Text Range Advanced'),
      P = kid(a, 'ADBE Text Animator Properties'),
      N = newAnim({ name: a.title || '' });
    const wg = Ss?.kids.find((x) => x.name === 'ADBE Text Wiggly Selector');
    if (Ss?.kids.some((x) => !/Text Selector$|Wiggly Selector$/.test(x.name))) X.skip('Expression text selectors');
    const pick = (g, n) => {
        const p = kid(g, n);
        return p && (p.keys || p.val) ? p : null;
      },
      put = (k, g, n, c) => {
        const p = pick(g, n);
        if (p) N.p[k] = K(p, c);
        return !!p;
      };
    if (s) {
      const idx = one(kid(adv, 'ADBE Text Range Units'), 1) === 2;
      if (idx) {
        const len = Math.max(1, [...String(L.p.text.v)].length);
        put('start', s, 'ADBE Text Index Start', n1(100 / len));
        put('end', s, 'ADBE Text Index End', n1(100 / len));
        put('offset', s, 'ADBE Text Index Offset', n1(100 / len));
      } else {
        put('start', s, 'ADBE Text Percent Start', n1());
        put('end', s, 'ADBE Text Percent End', n1());
        put('offset', s, 'ADBE Text Percent Offset', n1());
      }
    }
    if (wg) {
      N.wig = true;
      const wp = (k, l) => {
        const p = wg.kids.find((x) => l.test(x.name));
        if (p && (p.keys || p.val)) N.p[k] = K(p, n1());
      };
      wp('wf', /Temporal Freq/);
      wp('wc', /Correlation/);
    }
    N.by =
      ['char', 'char', 'char', 'word', 'line'][
        one(kid(adv, 'ADBE Text Range Type2') || wg?.kids.find((x) => /Range Type2/.test(x.name)), 1)
      ] || 'char';
    N.shape =
      ['square', 'square', 'up', 'down', 'tri', 'round', 'tri'][one(kid(adv, 'ADBE Text Range Shape'), 1)] || 'square';
    N.rand = !!one(kid(adv, 'ADBE Text Randomize Order'), 0);
    let any = false;
    const pr = (k, n, c) => {
      any = put(k, P, n, c) || any;
    };
    pr('pos', 'ADBE Text Position 3D', xy);
    pr('scale', 'ADBE Text Scale 3D', xy);
    pr('rot', 'ADBE Text Rotation', n1());
    pr('opacity', 'ADBE Text Opacity', n1());
    pr('blur', 'ADBE Text Blur', n1());
    pr('track', 'ADBE Text Tracking Amount', n1(d.size / 1000));
    pr('fill', 'ADBE Text Fill Color', rgba);
    for (const x of P?.kids || [])
      if (
        !/Position 3D|Scale 3D|Text Rotation$|Text Opacity|Text Blur|Tracking Amount|Text Fill Color|Anchor Point 3D|Track Type/.test(
          x.name,
        ) &&
        (x.keys || x.val?.some((v) => v))
      )
        X.skip('Text animator: ' + x.name.replace('ADBE Text ', ''));
    if (any) L.anim.push(N);
  }
  const po = kid(G, 'ADBE Text Path Options'),
    pt0 = kid(po, 'ADBE Text Path'),
    pm = one(pt0, 0) || pt0?.mask || 0;
  if (pm) {
    L.tx.pathNo = pm;
    if (one(kid(po, 'ADBE Text Reverse Path'), 0)) L.tx.back = true;
    if (!one(kid(po, 'ADBE Text Perpendicular To Path'), 1)) L.tx.flat = true;
    const fm = kid(po, al === 'right' ? 'ADBE Text Last Margin' : 'ADBE Text First Margin');
    if (fm && (fm.keys || fm.val)) L.p.pathM = K(fm, n1(al === 'right' ? -1 : 1));
  }
  hang(L, C, d.box, d.shift);
}
/* After Effects hangs text from its first baseline (or from the top of its box); Laqta centres it, so the anchor moves by the difference. */
export function hang(L, C, box, shift = 0) {
  const keep = L.p.text.x;
  delete L.p.text.x;
  const Q = textScene({ ...L, anim: [], st: 0 }, C, 0);
  if (keep !== undefined) L.p.text.x = keep;
  const l0 = Q.lay.lines[0];
  const dx = box ? -(box[0] + box[2]) / 2 : 0,
    dy = box ? -Q.lay.H / 2 - box[1] : (l0 ? l0.y : 0) + shift,
    A = L.p.anchor,
    mv = (v) => [v[0] + dx, v[1] + dy, v[2] || 0];
  if (A.k) for (const k of A.k) k.v = mv(k.v);
  A.v = mv(A.v);
}

/* ---------- layer styles ---------- */
function styles(L, q, X, K) {
  const G = kid(q.root, 'ADBE Layer Styles');
  if (!G || !G.on) return;
  const glob = one(kid(G, 'ADBE Blend Options Group', 'ADBE Global Angle2'), 120),
    W = n1(),
    P1 = n1();
  const add = (n, type, defs, extra) => {
      const g = kid(G, n + '/enabled');
      if (!g || !g.on || !g.kids.length) return;
      const f = newFx(type, L, X.C);
      for (const [k, m, c] of defs) {
        const P = kid(g, n + '/' + m);
        if (P && (P.keys || P.val)) f.p[k] = K(P, c);
      }
      extra?.(f, (m) => kid(g, n + '/' + m));
      L.fx.push(f);
    },
    ang = n1(-1, 180),
    dirOf = (f, g) => {
      const own = one(g('useGlobalAngle'), 0) ? glob : one(g('localLightingAngle'), 120);
      f.p.angle = { v: 180 - own };
    };
  add(
    'innerShadow',
    'ishadow',
    [
      ['col', 'color', rgba],
      ['op', 'opacity', P1],
      ['dist', 'distance', W],
      ['r', 'blur', W],
    ],
    dirOf,
  );
  add('innerGlow', 'iglow', [
    ['col', 'color', rgba],
    ['op', 'opacity', P1],
    ['r', 'blur', W],
    ['from', 'innerGlowSource', (v) => (v[0] === 1 ? 1 : 0)],
  ]);
  add('chromeFX', 'satin', [
    ['col', 'color', rgba],
    ['op', 'opacity', P1],
    ['angle', 'localLightingAngle', ang],
    ['dist', 'distance', W],
    ['r', 'blur', W],
    ['inv', 'invert', bool],
  ]);
  add('solidFill', 'colov', [
    ['col', 'color', rgba],
    ['op', 'opacity', P1],
  ]);
  add(
    'gradientFill',
    'gradov',
    [
      ['op', 'opacity', P1],
      ['angle', 'angle', n1(-1)],
      ['scl', 'scale', W],
      ['kind', 'type', (v) => ({ 1: 0, 2: 1, 3: 2, 4: 3 })[v[0]] ?? 0],
    ],
    (f, g) => {
      const s = g('gradient'),
        v = s && (s.keys ? s.keys[0].v : s.val);
      let a = v?.[0]?.slice(1) || [0, 0, 0, 1],
        b = v?.[v.length - 1]?.slice(1) || [1, 1, 1, 1];
      if (one(g('reverse'), 0)) [a, b] = [b, a];
      f.p.c0 = { v: a };
      f.p.c1 = { v: b };
    },
  );
  add(
    'bevelEmboss',
    'bevel',
    [
      ['dep', 'strengthRatio', W],
      ['r', 'blur', W],
      ['alt', 'localLightingAltitude', W],
      ['hc', 'highlightColor', rgba],
      ['ho', 'highlightOpacity', P1],
      ['sc', 'shadowColor', rgba],
      ['so', 'shadowOpacity', P1],
      ['kind', 'bevelStyle', (v) => ({ 1: 1, 2: 0 })[v[0]] ?? 2],
    ],
    (f, g) => {
      const own = one(g('useGlobalAngle'), 0) ? glob : one(g('localLightingAngle'), 120);
      f.p.angle = { v: -own };
    },
  );
  add('frameFX', 'stroke', [
    ['col', 'color', rgba],
    ['wid', 'size', W],
    ['op', 'opacity', P1],
    ['at', 'style', (v) => ({ 1: 0, 2: 2, 3: 1 })[v[0]] ?? 0],
  ]);
  add('outerGlow', 'oglow', [
    ['col', 'color', rgba],
    ['op', 'opacity', P1],
    ['r', 'blur', W],
    ['spr', 'chokeMatte', W],
  ]);
  add(
    'dropShadow',
    'shadow',
    [
      ['col', 'color', rgba],
      ['op', 'opacity', P1],
      ['dist', 'distance', W],
      ['r', 'blur', W],
    ],
    dirOf,
  );
  if (kid(G, 'patternFill/enabled')?.on && kid(G, 'patternFill/enabled').kids.length) X.skip('Pattern Overlay');
}

/* ---------- effects ---------- */
function effects(L, q, X, K, size) {
  const G = kid(q.root, 'ADBE Effect Parade');
  if (!G) return;
  const { C, A, rep, lid, skip } = X,
    w = size[0] || C.w,
    h = size[1] || C.h,
    uses = JSON.stringify(
      X.it.layers.map((l) =>
        (function f(g) {
          return (g.kids || []).map((k) => (k.kids ? f(k) : k.expr || ''));
        })(l.root),
      ),
    ).includes('effect('),
    scaled = L.type === 'text' || L.type === 'shape';
  for (const g of G.kids) {
    let n = g.name;
    const show = g.label || n;
    if (/^Pseudo\/@@/.test(n) && g.kids.length <= 3) n = 'menu';
    const D = A.params[g.name] || {},
      Pn = Object.keys(D),
      param = (r) => {
        if (typeof r === 'number') {
          const s = String(r).padStart(4, '0');
          return Pn.find((k) => k.endsWith('-' + s)) || `${g.name}-${s}`;
        }
        return (
          Pn.find((k) => D[k].l.toLowerCase() === r.toLowerCase()) ||
          Pn.find((k) => D[k].l.toLowerCase().startsWith(r.toLowerCase())) ||
          ''
        );
      };
    if (n === 'menu') {
      const k = Pn.find((k) => D[k].t === 7) || g.name + '-0001',
        f = newFx('xMenu', L, C);
      f.name = g.title || show;
      const P = kid(g, k);
      f.p.val = P && (P.keys || P.val) ? K(P, n1()) : { v: D[k]?.d ?? 1 };
      f.on = g.on;
      if (uses) f.al = { 1: 'val', [D[k]?.l || 'Menu']: 'val' };
      L.fx.push(f);
      continue;
    }
    if (special[n]) {
      const made = special[n](L, g, X, K, D, param);
      for (const f of made) {
        f.on = g.on;
        if (g.title) f.name = g.title;
        L.fx.push(f);
      }
      if (made.length) continue;
    }
    const M = FXMAP[n];
    if (M === null) continue;
    if (!M || !FX[M[0]]) {
      skip(show);
      continue;
    }
    const [type, map, fix = {}] = M,
      f = newFx(type, L, C, fix),
      F = FX[type];
    f.on = g.on;
    if (g.title || F.none) f.name = g.title || show;
    const al = {};
    for (const [k, [r, how, arg]] of Object.entries(map)) {
      const id = param(r),
        P = kid(g, id),
        dd = D[id];
      if (uses && dd) {
        al[dd.l] = k;
        if (typeof r === 'number') al[r] = k;
      }
      if (how === 'layer') {
        const t = P?.layer;
        f.p[k] = { v: t && lid.has(t) ? (t === q.id ? '' : lid.get(t)) : '' };
        continue;
      }
      const val =
        P && (P.keys || P.val)
          ? P
          : dd && dd.d !== undefined
            ? {
                name: id,
                flags: 0,
                val: dd.t === 5 ? [255, ...dd.d.slice(0, 3).map((x) => x * 255)] : Array.isArray(dd.d) ? dd.d : [dd.d],
              }
            : null;
      if (!val) continue;
      let c = how,
        wrap = null;
      if (how === 'pc')
        c =
          dd?.pct && dd.hi > dd.lo
            ? n1(100 / (dd.hi - dd.lo), (-100 * dd.lo) / (dd.hi - dd.lo))
            : dd?.hi === 1 && dd.lo === 0
              ? n1(100)
              : n1();
      else if (how === 'col') c = rgba;
      else if (how === 'en') c = (v) => Math.max(0, num(v[0]) - arg);
      else if (how === 'pt') {
        c = (v) => [num(v[0]) * w, num(v[1]) * h];
        c.dir = c;
      } else if (how === 'pt3') c = (v) => [num(v[0]) * w, num(v[1]) * h, num(v[2] || 0) * h];
      else if (how === 'maxpc') c = n1(Math.max(w, h) / 100);
      else if (how === 'maxfr') c = n1(Math.max(w, h));
      else if (how === 'halfpc') c = n1(Math.max(w, h) / 200);
      else if (how === 'blocks') c = (v) => Math.max(1, w / Math.max(num(v[0]), 1));
      else if (how === 'extent') c = (v) => Math.max(0, ((num(v[0]) / 100 - 1) / 2) * w);
      else if (how === 'offx') c = (v) => (num(v[0]) - 0.5) * w;
      else if (how === 'offy') c = (v) => (num(v[1]) - 0.5) * h;
      else if (how === 'ring') {
        const md = one(kid(g, param(3)), 1);
        c = (v) => (md === 1 ? 0 : num(v[0]) * (md === 3 ? 1 : 1));
      } else if (how === 'outer') {
        const m = Math.hypot(w, h) / 2;
        c = (v) => clamp((num(v[0]) / m) * 100, 0, 100);
      }
      // An expression answers in After Effects' units; the same scaling is applied to its result.
      if (val.expr) {
        const u = dd?.pct && dd.hi > dd.lo ? n1() : how === 'pt' || how === 'col' ? null : c;
        if (u && u.m !== undefined && (u.m !== 1 || u.a))
          wrap = (x) => (/[;\n{]/.test(x.trim()) ? (rep.expr.push(show), null) : `(${x.trim()}) * ${u.m} + ${u.a}`);
        else if (u && u.m === undefined && how !== 'pc') wrap = (x) => x;
      }
      f.p[k] = K(val, c, wrap);
    }
    if (type === 'bc' && f.p.old.v === true && n.endsWith('2')) {
      const q = f.p.bri;
      for (const k of [q, ...(q.k || [])]) if (typeof k.v === 'number') k.v /= 2.55;
    }
    if (type === 'xform' && one(kid(g, param(11)), n === 'ADBE Geometry2' ? 1 : 0)) f.p.sx = copy(f.p.sy);
    if (type === 'tile') {
      const c = kid(g, param(1));
      if (c?.val) {
        f.p.ox = { v: (num(c.val[0]) - 0.5) * w };
        f.p.oy = { v: (num(c.val[1]) - 0.5) * h };
      }
    }
    if (type === 'strobe') {
      const du = one(kid(g, param(3)), 0.5),
        pe = Math.max(one(kid(g, param(4)), 1), 0.02);
      f.p.dut = { v: clamp((du / pe) * 100, 0, 100) };
    }
    if (type === 'spectrum') f.p.hgt = { v: clamp((one(kid(g, param(9)), 480) / h) * 25, 2, 100) };
    if (type === 'wform') f.p.hgt = { v: clamp((one(kid(g, param(6)), 120) / h) * 100, 2, 100) };
    if (type === 'strokep') {
      const m = kid(g, param(1));
      f.p.mno = { v: Math.max(1, m?.mask || 1) };
    }
    if (type === 'stab' || type === 'camtrack') rep.notes.add('track');
    if (scaled && Object.values(map).some((m) => m[1] === 'pt')) rep.notes.add('points');
    if (uses && Object.keys(al).length) f.al = al;
    L.fx.push(f);
  }
}
/* Effects whose settings are packed in a block of their own. */
const i32 = (b, o) => (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3],
  f32 = (b, o) => new DataView(b.buffer, b.byteOffset, b.byteLength).getFloat32(o),
  scan = (P, f) =>
    P ? (P.keys ? { ...P, keys: P.keys.map((k) => ({ ...k, v: f(k.v) })) } : { ...P, val: f(P.val) }) : null,
  isB = (v) => v instanceof Uint8Array;
const special = {
  'ADBE HUE SATURATION': (L, g, X, K, D, p) => {
    const f = newFx('hs', L, X.C),
      R = kid(g, p(3)),
      cz = one(kid(g, p(7)), 0);
    if (cz) {
      for (const [k, r, d] of [
        ['hue', 8, 0],
        ['sat', 9, 25],
        ['lig', 10, 0],
      ]) {
        const P = kid(g, p(r));
        f.p[k] = P && (P.keys || P.val) ? K(P, k === 'sat' ? n1(2, -100) : n1()) : { v: k === 'sat' ? d * 2 - 100 : d };
      }
      f.p.uni = { v: true };
      return [f];
    }
    const pick = (i) => scan(R, (b) => (isB(b) && b.length >= 12 ? [i32(b, i * 4)] : [0]));
    if (R) {
      f.p.hue = K(pick(0), n1());
      f.p.sat = K(pick(1), n1());
      f.p.lig = K(pick(2), n1());
    }
    return [f];
  },
  'ADBE CurvesCustom': (L, g, X, K, D, p) => {
    const f = newFx('curves', L, X.C),
      P = kid(g, p(1)),
      dec = (b) => {
        const o = {};
        ['m', 'r', 'g', 'b'].forEach((k, i) => {
          const a = 0x504 + i * 72,
            u = (x) => (b[x] << 8) | b[x + 1],
            n = isB(b) && b.length >= a + 72 ? Math.min(16, i32(b, a + 64)) : 0,
            pts = [];
          for (let j = 0; j < n; j++) pts.push([u(a + j * 4) / 255, u(a + j * 4 + 2) / 255]);
          pts.sort((x, y) => x[0] - y[0]);
          o[k] =
            pts.length > 1
              ? pts
              : [
                  [0, 0],
                  [1, 1],
                ];
        });
        return o;
      };
    if (P) {
      f.p.curve = { v: dec(P.keys ? P.keys[0].v : P.val) };
      if (P.keys?.length > 1) X.rep.notes.add('curvekeys');
    }
    return [f];
  },
  'ADBE Easy Levels2': (L, g, X, K, D, p) => {
    const P = kid(g, p(2)),
      out = [];
    if (!P) return [newFx('levels', L, X.C)];
    for (let c = 0; c < 4; c++) {
      const val = (j) =>
          scan(P, (b) => (isB(b) && b.length >= 108 ? [f32(b, 8 + c * 20 + j * 4)] : [[0, 1, 1, 0, 1][j]])),
        all = [0, 1, 2, 3, 4].map(val),
        same = all.every((q, j) =>
          (q.keys ? q.keys.map((k) => k.v[0]) : [q.val[0]]).every((v) => Math.abs(v - [0, 1, 1, 0, 1][j]) < 1e-4),
        );
      if (same && (c || out.length)) continue;
      if (same && c === 0) {
        continue;
      }
      const f = newFx('levels', L, X.C, { ch: c });
      f.p.ib = K(all[0], n1(255));
      f.p.iw = K(all[1], n1(255));
      f.p.gam = K(all[2], n1());
      f.p.ob = K(all[3], n1(255));
      f.p.ow = K(all[4], n1(255));
      out.push(f);
    }
    return out.length ? out : [newFx('levels', L, X.C)];
  },
  'ADBE Pro Levels2': (L, g, X, K, D, p) => {
    const out = [];
    for (const [c, a] of [
      [0, 4],
      [1, 11],
      [2, 18],
      [3, 25],
    ]) {
      const f = newFx('levels', L, X.C, { ch: c });
      let used = false;
      ['ib', 'iw', 'gam', 'ob', 'ow'].forEach((k, j) => {
        const P = kid(g, p(a + j));
        if (P && (P.keys || P.val)) {
          used = true;
          f.p[k] = K(P, k === 'gam' ? n1() : n1(255));
        }
      });
      if (used) out.push(f);
    }
    return out.length ? out : [newFx('levels', L, X.C)];
  },
  'ADBE SelectiveColor': (L, g, X, K, D, p) => {
    const out = [];
    for (let c = 0; c < 9; c++) {
      const f = newFx('selcol', L, X.C, { which: c });
      let used = false;
      ['cc', 'mm', 'yy', 'kk'].forEach((k, j) => {
        const P = kid(g, p(3 + c * 6 + j));
        if (P && (P.keys || P.val?.some((v) => v))) {
          used = true;
          f.p[k] = K(P, n1());
        }
      });
      if (used) out.push(f);
    }
    return out;
  },
};
special['ADBE Easy Levels'] = special['ADBE Easy Levels2'];
special['ADBE Pro Levels'] = special['ADBE Pro Levels2'];
