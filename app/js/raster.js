// Text and vector shapes: layout, animators, bezier paths, trimming. Draws with Canvas 2D; the renderer uploads the result.
import { clamp, lerp, mod, D2R, hash, css, m4, noise1 } from './util.js';
import { bus, ev, TXT, SHP, ANI } from './model.js';
import { treeScene, drawTree } from './vector.js';

const mc = document.createElement('canvas').getContext('2d');
const hasFilter = 'filter' in mc;
const vals = (defs, p, L, C, lt, pre = '') => {
  const v = {};
  for (const d of defs) if (p[d.k]) v[d.k] = ev(p[d.k], lt, L, C, pre + d.k);
  return v;
};
export const fontStr = (x, size = x.size) =>
  `${x.italic ? 'italic ' : ''}${x.weight} ${size}px "${x.font}", "Noto Sans Arabic", "Segoe UI", sans-serif`;

/* ================= text ================= */
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/,
  STRONG = /[\p{L}]/u,
  PUNCT = /^(.*?[\p{L}\p{N}].*?)([^\p{L}\p{N}\p{M}]+)$/u;
/* Arabic joining: letters that never connect to the next one, and letters that never connect at all. */
const AR = /[\u0620-\u064A\u066E-\u06D3\u06D5\u06FA-\u06FF\u0750-\u077F\u08A0-\u08C7]/,
  RJ =
    /[\u0622-\u0625\u0627\u0629\u062F-\u0632\u0648\u0671-\u0673\u0675-\u0677\u0688-\u0699\u06C0\u06C3-\u06CB\u06CD\u06CF\u06D2\u06D3\u06D5\u06EE\u06EF]/,
  UJ = /[\u0621\u0674]/;
const joinsNext = (c) => AR.test(c) && !RJ.test(c) && !UJ.test(c),
  joinsPrev = (c) => AR.test(c) && !UJ.test(c);
const seg = globalThis.Intl?.Segmenter ? new Intl.Segmenter('ar', { granularity: 'grapheme' }) : null;
const graphemes = (s) => (seg ? [...seg.segment(s)].map((x) => x.segment) : [...s]);

const wmemo = new Map();
function width(font, s, track = 0) {
  const key = font + '\u0001' + s;
  let w = wmemo.get(key);
  if (w === undefined) {
    mc.font = font;
    w = mc.measureText(s).width;
    if (wmemo.size > 6000) wmemo.clear();
    wmemo.set(key, w);
  }
  return w + (track ? track * graphemes(s).length : 0);
}
bus.on('fonts', () => {
  wmemo.clear();
  kmemo.clear();
}); // widths measured with a fallback font are wrong once the real one arrives

export function textVals(L, C, lt) {
  return { ...vals(TXT, L.p, L, C, lt), ...L.tx };
}

/* Split a word into letters that can move on their own. Arabic letters keep the form they have inside the word: each one is drawn
   with a kashida (U+0640) on the sides where it connects, and the drawing step clips the kashida away. */
const KSH = '\u0640';
function letters(word, font, track) {
  if (RTL.test(word)) {
    if (/[A-Za-z0-9]/.test(word)) return null;
    let g = graphemes(word);
    const m = [];
    for (let i = 0; i < g.length; i++) {
      if (g[i][0] === 'ل' && g[i + 1] && /[اأإآ]/.test(g[i + 1][0])) {
        m.push(g[i] + g[i + 1]);
        i++;
      } else m.push(g[i]);
    }
    g = m;
    const last = (s) => (s[0] === 'ل' && /[اأإآ]/.test(s) ? 'ا' : s[0]),
      kw = width(font, KSH),
      out = [];
    let done = 0,
      pre = '';
    g.forEach((s, i) => {
      const jn = i < g.length - 1 && joinsNext(last(s)) && joinsPrev(g[i + 1][0]),
        jp = i > 0 && joinsNext(last(g[i - 1])) && joinsPrev(s[0]);
      pre += s;
      const end = width(font, pre + (jn ? KSH : '')) - (jn ? kw : 0);
      out.push({
        s: (jp ? KSH : '') + s + (jn ? KSH : ''),
        x: done,
        w: Math.max(end - done, 0),
        cut: jn || jp ? { l: jn, r: jp, k: kw } : null,
      });
      done = end;
    });
    const W = width(font, word);
    for (const o of out) o.x = W - o.x - o.w; // measured from the right edge
    return out;
  }
  const g = graphemes(word);
  let pre = '',
    x = 0;
  return g.map((s, i) => {
    pre += s;
    const e = width(font, pre) + track * (i + 1),
      o = { s, x, w: e - x - track };
    x = e;
    return o;
  });
}

export function layout(x) {
  const font = fontStr(x),
    lh = (x.size * x.leading) / 100;
  mc.font = font;
  const fm = mc.measureText('أبجHg'),
    A = fm.fontBoundingBoxAscent ?? x.size * 0.9,
    D = fm.fontBoundingBoxDescent ?? x.size * 0.3;
  const lines = [],
    text = String(x.text ?? '');
  for (const para of text.split('\n')) {
    const first = para.match(/[\p{L}]/u),
      rtl = x.dir === 'auto' ? !!first && RTL.test(first[0]) : x.dir === 'rtl',
      tr = (w) => (RTL.test(w) ? 0 : x.tracking);
    const toks = para
      .split(/(\s+)/)
      .filter((s) => s !== '')
      .map((s) => ({ s, sp: /^\s/.test(s), w: width(font, s, tr(s)) }));
    const rows = [[]];
    let w = 0;
    for (const t of toks) {
      if (x.boxW > 0 && !t.sp && w + t.w > x.boxW && rows[rows.length - 1].some((q) => !q.sp)) {
        rows.push([]);
        w = 0;
      }
      if (t.sp && !rows[rows.length - 1].length && rows.length > 1) continue;
      rows[rows.length - 1].push(t);
      w += t.w;
    }
    for (const r of rows) {
      while (r.length && r[r.length - 1].sp) r.pop();
      lines.push({ t: r, rtl });
    }
  }
  let wi = 0;
  const n = lines.length,
    H = lh * (n - 1) + A + D;
  lines.forEach((l, li) => {
    // Visual order: inside a right-to-left line, runs of left-to-right words keep their own order (and the reverse).
    let prev = l.rtl;
    const it = [];
    for (const t of l.t) {
      if (t.sp) {
        it.push({ ...t });
        continue;
      }
      const r = RTL.test(t.s),
        s = STRONG.test(t.s);
      const dir = r ? true : s ? false : prev === l.rtl ? l.rtl : prev;
      if (r || s) prev = dir;
      it.push({ ...t, r: dir });
    }
    for (let i = 0; i < it.length; i++) {
      const t = it[i];
      if (t.sp || t.r === l.rtl) continue;
      let j = i,
        nx = null;
      while (++j < it.length)
        if (!it[j].sp) {
          nx = it[j];
          break;
        }
      if (!nx || nx.r === l.rtl) {
        const m = t.s.match(PUNCT);
        if (m) {
          const w1 = width(font, m[1], RTL.test(m[1]) ? 0 : x.tracking);
          it.splice(i + 1, 0, { s: m[2], w: t.w - w1, r: l.rtl, glue: true });
          t.s = m[1];
          t.w = w1;
        }
      }
    }
    const runs = [];
    let cur = null;
    it.forEach((t, i) => {
      if (t.sp) {
        const a = it[i - 1],
          b = it[i + 1];
        const inside = a && b && a.r !== l.rtl && b.r !== l.rtl;
        if (inside) cur.items.push(t);
        else runs.push({ items: [t] });
        return;
      }
      if (cur && t.r !== l.rtl && runs[runs.length - 1] === cur && cur.opp) cur.items.push(t);
      else {
        cur = { items: [t], opp: t.r !== l.rtl };
        runs.push(cur);
      }
    });
    const wid = (l.w = l.t.reduce((s, t) => s + t.w, 0)),
      al = x.align;
    l.x =
      x.boxW > 0
        ? al === 'left'
          ? -x.boxW / 2
          : al === 'right'
            ? x.boxW / 2 - wid
            : -wid / 2
        : al === 'left'
          ? 0
          : al === 'right'
            ? -wid
            : -wid / 2;
    l.y = -H / 2 + A + li * lh;
    l.s = l.t.map((t) => t.s).join('');
    l.words = [];
    let p = l.rtl ? l.x + wid : l.x;
    for (const r of runs) {
      const rw = r.items.reduce((s, t) => s + t.w, 0);
      let a = l.rtl ? p - rw : p,
        q = r.opp ? (l.rtl ? a : a + rw) : p;
      const ltr = r.opp ? l.rtl : !l.rtl;
      for (const t of r.items) {
        const left = ltr ? q : q - t.w;
        q += ltr ? t.w : -t.w;
        if (!t.sp) l.words.push({ s: t.s, x: left, w: t.w, rtl: !!t.r, li, wi: t.glue ? wi - 1 : wi++ });
      }
      p += l.rtl ? -rw : rw;
    }
  });
  const x0 = Math.min(0, ...lines.map((l) => l.x)),
    x1 = Math.max(0, ...lines.map((l) => l.x + l.w));
  return {
    font,
    lines,
    A,
    D,
    lh,
    H,
    words: wi,
    box:
      x.boxW > 0
        ? [-x.boxW / 2, -H / 2, x.boxW / 2, H / 2]
        : [
            lines.length ? Math.min(...lines.map((l) => l.x)) : x0,
            -H / 2,
            lines.length ? Math.max(...lines.map((l) => l.x + l.w)) : x1,
            H / 2,
          ],
  };
}

const CODE = 'ABCDEFGHKLMNPRSTUVXYZ0123456789#%&/<>*+=?$';
/* How strongly a range selector acts on unit i of n (0..1). */
function select(a, v, i, n, seed, lt = 0) {
  if (a.wig) {
    const k = clamp(v.wc / 100),
      x = lt * v.wf,
      w = noise1(x, seed) * k + noise1(x + i * 17.31, seed + 7 + i * 13) * (1 - k);
    return select({ ...a, wig: false }, v, i, n, seed) * clamp(w * (1 + 0.7 * (1 - Math.abs(2 * k - 1))), -1, 1);
  }
  if (a.rand) {
    const o = Array.from({ length: n }, (_, k) => [hash(k, seed), k]).sort((p, q) => p[0] - q[0]);
    i = o.findIndex((q) => q[1] === i);
  }
  const s = (Math.min(v.start, v.end) + v.offset) / 100,
    e = (Math.max(v.start, v.end) + v.offset) / 100,
    p = (i + 0.5) / n,
    u = clamp((p - s) / Math.max(e - s, 1e-6));
  /* Springiness: the unit swings past its place and settles, all inside its own share of the range. */
  const sg = v.spring > 0 ? v.spring / 100 : 0,
    sm = (q) => {
      const w = q * q * (3 - 2 * q);
      return sg ? lerp(w, q ** 2.4 * Math.cos((1 - q) * 13.4), sg) : w;
    };
  switch (a.shape) {
    case 'up':
      return sm(u);
    case 'down':
      return 1 - sm(u);
    case 'tri':
      return p < s || p > e ? 0 : sm(1 - Math.abs(u * 2 - 1));
    case 'round':
      return p < s || p > e ? 0 : Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2));
    default:
      return clamp((Math.min(e, (i + 1) / n) - Math.max(s, i / n)) * n);
  }
}

/* A mask path as a rail for letters: arc length -> point and direction. */
function rail(L, C, lt) {
  const M = L.masks?.find((m) => m.id === L.tx.path);
  if (!M) return null;
  let P = ev(M.p.path, lt, L, C, `mask:${M.id}:path`);
  if (!P?.v || P.v.length < 2) return null;
  if (L.tx.back) P = { c: P.c, v: [...P.v].reverse(), i: [...P.o].reverse(), o: [...P.i].reverse() };
  const p = [],
    n = P.v.length;
  for (let i = 0; i < (P.c ? n : n - 1); i++) {
    const a = P.v[i],
      d = P.v[(i + 1) % n],
      b = [a[0] + P.o[i][0], a[1] + P.o[i][1]],
      c = [d[0] + P.i[(i + 1) % n][0], d[1] + P.i[(i + 1) % n][1]];
    for (let k = p.length ? 1 : 0; k <= 32; k++) {
      const t = k / 32,
        s = 1 - t;
      p.push([
        s * s * s * a[0] + 3 * s * s * t * b[0] + 3 * s * t * t * c[0] + t * t * t * d[0],
        s * s * s * a[1] + 3 * s * s * t * b[1] + 3 * s * t * t * c[1] + t * t * t * d[1],
      ]);
    }
  }
  const D = [0];
  for (let i = 1; i < p.length; i++) D.push(D[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const len = D[D.length - 1];
  if (!(len > 0.01)) return null;
  const dir = (s) => {
      const e = Math.min(4, len / 50),
        a = spot(s - e),
        b = spot(s + e);
      return Math.atan2(b[1] - a[1], b[0] - a[0]);
    },
    spot = (s) => {
      if (P.c) s = ((s % len) + len) % len;
      let lo = 0,
        hi = D.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (D[m] <= s) lo = m;
        else hi = m;
      }
      const u = (s - D[lo]) / Math.max(D[hi] - D[lo], 1e-6);
      return [lerp(p[lo][0], p[hi][0], u), lerp(p[lo][1], p[hi][1], u)];
    };
  return { len, at: (s) => [...spot(s), dir(s)] };
}
/* Everything needed to draw a text layer at one moment: units with their own matrix, colour and opacity. */
export function textScene(L, C, lt) {
  const x = textVals(L, C, lt),
    lay = layout(x),
    an = (L.anim || []).map((a) => ({ a, v: vals(ANI, a.p, L, C, lt, `anim:${a.id}:`) }));
  const way = L.tx.path && rail(L, C, lt),
    fine =
      way || x.arc || an.some((q) => q.a.by === 'char' || q.v.track)
        ? 'char'
        : an.some((q) => q.a.by === 'word')
          ? 'word'
          : 'line',
    U = [];
  for (const [li, l] of lay.lines.entries()) {
    if (fine === 'line') {
      if (l.s)
        U.push({
          s: l.s,
          x: l.x,
          w: l.w,
          y: l.y,
          li,
          rtl: l.rtl,
          track: /[\u0600-\u06FF]/.test(l.s) ? 0 : x.tracking,
          wi: 0,
        });
      continue;
    }
    const ws = [...l.words].sort((a, b) => a.wi - b.wi);
    for (const w of ws) {
      const ls = fine === 'char' ? letters(w.s, lay.font, x.tracking) : null;
      if (ls)
        for (const g of ls)
          U.push({
            s: g.s,
            x: w.x + g.x,
            w: g.w,
            y: l.y,
            li,
            wi: w.wi,
            rtl: w.rtl,
            wx: w.x + w.w / 2,
            track: 0,
            cut: g.cut,
          });
      else
        U.push({
          s: w.s,
          x: w.x,
          w: w.w,
          y: l.y,
          li,
          wi: w.wi,
          rtl: w.rtl,
          wx: w.x + w.w / 2,
          track: w.rtl ? 0 : x.tracking,
        });
    }
  }
  const mid = x.size * 0.32,
    W = Math.max(...lay.lines.map((l) => l.w), 1);
  // Tracking driven by an animator pushes the letters of a line apart around its alignment point.
  for (const { a, v } of an)
    if (v.track) {
      const N = U.length,
        wt = U.map((u, i) => {
          if (u.rtl) return 0;
          const [k, n] = a.by === 'word' ? [u.wi, lay.words] : a.by === 'line' ? [u.li, lay.lines.length] : [i, N];
          return select(a, v, k, Math.max(n, 1), 17, lt);
        });
      lay.lines.forEach((l, li) => {
        const I = U.map((u, i) => i)
          .filter((i) => U[i].li === li)
          .sort((p, q) => U[p].x - U[q].x);
        let s = 0;
        const at = I.map((i) => {
            const o = s;
            s += wt[i] * v.track;
            return o;
          }),
          tot = I.length ? s - wt[I[I.length - 1]] * v.track : 0,
          k = x.align === 'left' ? 0 : x.align === 'right' ? 1 : 0.5;
        I.forEach((i, j) => {
          const d = at[j] - tot * k;
          U[i].x += d;
          if (U[i].wx !== undefined) U[i].wx += d;
        });
      });
    }
  U.forEach((u, i) => {
    u.op = 1;
    u.blur = 0;
    u.fill = x.fill;
    const cx = u.x + u.w / 2,
      cy = u.y - mid;
    let m = m4.id();
    if (way) {
      const l0 = lay.lines[0],
        ln = lay.lines[u.li],
        s =
          (x.align === 'left' ? 0 : x.align === 'right' ? way.len - ln.w : (way.len - ln.w) / 2) + x.pathM + cx - ln.x,
        [px, py, th] = way.at(s),
        up = u.y - l0.y;
      m = L.tx.flat ? m4.t(px - cx, py - l0.y) : m4.mul(m4.t(px, py), m4.mul(m4.rz(th), m4.t(-cx, up - u.y)));
    } else if (x.arc) {
      const R = W / (x.arc * D2R),
        th = (cx - (lay.box[0] + lay.box[2]) / 2) / R;
      const px = (lay.box[0] + lay.box[2]) / 2 + Math.sin(th) * (R - u.y),
        py = R - Math.cos(th) * (R - u.y);
      m = m4.mul(m4.t(px, py), m4.mul(m4.rz(th), m4.t(-cx, -u.y)));
    }
    for (const { a, v } of an) {
      const [k, n] = a.by === 'word' ? [u.wi, lay.words] : a.by === 'line' ? [u.li, lay.lines.length] : [i, U.length],
        w = select(a, v, k, Math.max(n, 1), 17, lt);
      if (!w) continue;
      const ox = a.by === 'word' ? u.wx : a.by === 'line' ? lay.lines[u.li].x + lay.lines[u.li].w / 2 : cx;
      const T = m4.mul(
        m4.t(ox + v.pos[0] * w, cy + v.pos[1] * w),
        m4.mul(
          m4.rz(v.rot * D2R * w),
          m4.mul(m4.s(lerp(1, v.scale[0] / 100, w), lerp(1, v.scale[1] / 100, w)), m4.t(-ox, -cy)),
        ),
      );
      if (
        v.code > 0 &&
        !u.rtl &&
        u.s.trim() &&
        !u.cut &&
        hash(Math.floor(lt * 20) * 31 + i, 11) < (clamp(w) * v.code) / 100
      ) {
        const g = CODE[Math.floor(hash(Math.floor(lt * 20) + i * 97, 5) * CODE.length)];
        mc.font = lay.font;
        u.x += (u.w - mc.measureText(g).width) / 2;
        u.s = g;
      }
      m = m4.mul(T, m);
      u.op *= clamp(lerp(1, v.opacity / 100, w));
      u.blur += v.blur * Math.abs(w);
      if (v.fill[3]) u.fill = u.fill.map((c, j) => (j < 3 ? lerp(c, v.fill[j], w * v.fill[3]) : c));
    }
    u.m = m;
  });
  // Bounds of what will actually be drawn.
  let [x0, y0, x1, y1] = lay.box;
  const pad = x.strokeW + x.size * 0.12;
  if (x.bgC[3] > 0) {
    x0 -= x.bgPad;
    x1 += x.bgPad;
    y0 -= x.bgPad * 0.6;
    y1 += x.bgPad * 0.6;
  }
  let X0 = x0,
    Y0 = y0,
    X1 = x1,
    Y1 = y1;
  if (fine !== 'line' || an.length)
    for (const u of U) {
      if (u.op < 0.002) continue;
      const g = u.blur * 2;
      for (const [qx, qy] of [
        [u.x, u.y - lay.A],
        [u.x + u.w, u.y - lay.A],
        [u.x, u.y + lay.D],
        [u.x + u.w, u.y + lay.D],
      ]) {
        const p = m4.p(u.m, qx, qy);
        X0 = Math.min(X0, p[0] - g);
        Y0 = Math.min(Y0, p[1] - g);
        X1 = Math.max(X1, p[0] + g);
        Y1 = Math.max(Y1, p[1] + g);
      }
    }
  return { x, lay, U, box: [x0, y0, x1, y1], ink: [X0 - pad, Y0 - pad, X1 + pad, Y1 + pad] };
}
/* Clip out the kashida bars beside a letter; `e` leaves a hair of overlap so neighbouring letters meet without a seam. */
function snip(c, u, lay, sw, e) {
  const m = kbox(lay.font),
    top = u.y - m[0] - sw - 1,
    h0 = m[0] + m[1] + 2 * sw + 2,
    far = lay.A * 40;
  c.beginPath();
  c.rect(u.x - far, u.y - far, far * 2 + u.w, far * 2);
  if (u.cut.l) c.rect(u.x - u.cut.k * 2 - sw - e, top, u.cut.k * 2 + sw, h0);
  if (u.cut.r) c.rect(u.x + u.w + e, top, u.cut.k * 2 + sw, h0);
  c.clip('evenodd');
}
const kmemo = new Map();
function kbox(font) {
  let m = kmemo.get(font);
  if (!m) {
    mc.font = font;
    const q = mc.measureText(KSH);
    if (kmemo.size > 300) kmemo.clear();
    kmemo.set(font, (m = [q.actualBoundingBoxAscent, q.actualBoundingBoxDescent]));
  }
  return m;
}
export function drawText(c, Q, s, ox, oy) {
  const { x, lay, U } = Q,
    base = [s, 0, 0, s, -ox * s, -oy * s];
  c.setTransform(...base);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.lineJoin = 'round';
  c.miterLimit = 3;
  if (x.bgC[3] > 0) {
    const [a, b, d, e] = Q.box,
      r = Math.min(x.bgR, (d - a) / 2, (e - b) / 2);
    c.fillStyle = css(x.bgC);
    c.beginPath();
    c.roundRect ? c.roundRect(a, b, d - a, e - b, r) : c.rect(a, b, d - a, e - b);
    c.fill();
  }
  c.font = lay.font;
  const ls = 'letterSpacing' in c;
  const each = (f) => {
    for (const u of U) {
      if (u.op < 0.002) continue;
      const m = u.m;
      c.setTransform(...base);
      c.transform(m[0], m[1], m[4], m[5], m[12], m[13]);
      c.globalAlpha = u.op;
      c.direction = u.rtl ? 'rtl' : 'ltr';
      if (ls) c.letterSpacing = (u.track || 0) + 'px';
      if (hasFilter) c.filter = u.blur > 0.05 ? `blur(${u.blur * s}px)` : 'none';
      if (u.cut) {
        c.save();
        snip(c, u, lay, x.strokeW, 0.6 / s);
        f(u, u.x - (u.cut.l ? u.cut.k : 0));
        c.restore();
      } else f(u, u.x);
    }
    if (hasFilter) c.filter = 'none';
  };
  const line = () => each((u, at) => c.strokeText(u.s, at, u.y)),
    fill = () =>
      each((u, at) => {
        c.fillStyle = css(u.fill);
        c.fillText(u.s, at, u.y);
      });
  c.strokeStyle = css(x.strokeC);
  c.lineWidth = x.over ? x.strokeW : x.strokeW * 2;
  if (x.strokeW > 0 && !x.over) line();
  fill();
  if (x.strokeW > 0 && x.over) line();
  c.globalAlpha = 1;
  if (ls) c.letterSpacing = '0px';
}

/* ================= shapes ================= */
const K = 0.5522847498;
const line = (a, b) => [
  a,
  [lerp(a[0], b[0], 1 / 3), lerp(a[1], b[1], 1 / 3)],
  [lerp(a[0], b[0], 2 / 3), lerp(a[1], b[1], 2 / 3)],
  b,
];
/* Bezier path {c, v, i, o} -> cubic segments. */
export function pathSegs(P) {
  const s = [],
    n = P.v.length;
  if (n < 2) return s;
  for (let k = 0; k < (P.c ? n : n - 1); k++) {
    const a = P.v[k],
      b = P.v[(k + 1) % n],
      o = P.o[k],
      i = P.i[(k + 1) % n];
    s.push([a, [a[0] + o[0], a[1] + o[1]], [b[0] + i[0], b[1] + i[1]], b]);
  }
  return s;
}
function polygon(pts, r) {
  // closed polygon with rounded corners
  const n = pts.length,
    s = [];
  if (r <= 0) {
    for (let i = 0; i < n; i++) s.push(line(pts[i], pts[(i + 1) % n]));
    return s;
  }
  const c = pts.map((p, i) => {
    const a = pts[(i + n - 1) % n],
      b = pts[(i + 1) % n],
      la = Math.hypot(a[0] - p[0], a[1] - p[1]),
      lb = Math.hypot(b[0] - p[0], b[1] - p[1]),
      d = Math.min(r, la / 2, lb / 2);
    return [
      [p[0] + ((a[0] - p[0]) / la) * d, p[1] + ((a[1] - p[1]) / la) * d],
      p,
      [p[0] + ((b[0] - p[0]) / lb) * d, p[1] + ((b[1] - p[1]) / lb) * d],
    ];
  });
  c.forEach(([a, p, b], i) => {
    s.push([a, [lerp(a[0], p[0], K), lerp(a[1], p[1], K)], [lerp(b[0], p[0], K), lerp(b[1], p[1], K)], b]);
    s.push(line(b, c[(i + 1) % n][0]));
  });
  return s;
}
export function shapeSegs(kind, v) {
  if (kind === 'path') return v.path ? { s: pathSegs(v.path), c: v.path.c } : { s: [], c: false };
  const w = v.size[0] / 2,
    h0 = v.size[1] / 2;
  if (kind === 'ellipse') {
    const a = w * K,
      b = h0 * K;
    return {
      c: true,
      s: [
        [
          [0, -h0],
          [a, -h0],
          [w, -b],
          [w, 0],
        ],
        [
          [w, 0],
          [w, b],
          [a, h0],
          [0, h0],
        ],
        [
          [0, h0],
          [-a, h0],
          [-w, b],
          [-w, 0],
        ],
        [
          [-w, 0],
          [-w, -b],
          [-a, -h0],
          [0, -h0],
        ],
      ],
    };
  }
  if (kind === 'rect')
    return {
      c: true,
      s: polygon(
        [
          [-w, -h0],
          [w, -h0],
          [w, h0],
          [-w, h0],
        ],
        Math.min(v.round, Math.abs(w), Math.abs(h0)),
      ),
    };
  if (kind === 'line') return { c: false, s: [line([-w, 0], [w, 0])] };
  const n = Math.max(3, Math.round(v.points)),
    star = kind === 'star',
    pts = [];
  for (let i = 0; i < n * (star ? 2 : 1); i++) {
    const a = (i / (n * (star ? 2 : 1))) * Math.PI * 2 - Math.PI / 2,
      k = star && i % 2 ? v.inner / 100 : 1;
    pts.push([Math.cos(a) * w * k, Math.sin(a) * h0 * k]);
  }
  return { c: true, s: polygon(pts, v.round) };
}
const at = (s, t) => {
  const q = 1 - t;
  return [0, 1].map(
    (k) => q * q * q * s[0][k] + 3 * q * q * t * s[1][k] + 3 * q * t * t * s[2][k] + t * t * t * s[3][k],
  );
};
const cutTo = (s, t) => {
  const L = (a, b) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)],
    a = L(s[0], s[1]),
    b = L(s[1], s[2]),
    c = L(s[2], s[3]),
    d = L(a, b),
    e = L(b, c),
    f = L(d, e);
  return [
    [s[0], a, d, f],
    [f, e, c, s[3]],
  ];
};
const cut = (s, a, b) => {
  let r = b < 1 ? cutTo(s, b)[0] : s;
  return a > 0 ? cutTo(r, a / b)[1] : r;
};
function lengths(s) {
  const l = [0];
  let p = s[0];
  for (let i = 1; i <= 24; i++) {
    const q = at(s, i / 24);
    l.push(l[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]));
    p = q;
  }
  return l;
}
const tAt = (l, d) => {
  let i = 1;
  while (i < 24 && l[i] < d) i++;
  return clamp((i - 1 + (d - l[i - 1]) / (l[i] - l[i - 1] || 1)) / 24);
};
export function trim(P, s, e, off) {
  s = clamp(s / 100);
  e = clamp(e / 100);
  if (s > e) [s, e] = [e, s];
  if (e - s >= 0.99999) return [P];
  if (e - s < 1e-5) return [];
  const ls = P.s.map(lengths),
    total = ls.reduce((a, l) => a + l[24], 0),
    a = mod(s + off / 360, 1),
    b = a + e - s,
    out = [];
  for (const [x, y] of b > 1
    ? [
        [a, 1],
        [0, b - 1],
      ]
    : [[a, b]]) {
    let p = 0;
    const S = [];
    P.s.forEach((g, i) => {
      const n = ls[i][24],
        u = x * total - p,
        w = y * total - p;
      p += n;
      if (w <= 0 || u >= n || !n) return;
      S.push(cut(g, u > 0 ? tAt(ls[i], u) : 0, w < n ? tAt(ls[i], w) : 1));
    });
    if (S.length) out.push({ s: S, c: false });
  }
  if (out.length === 2 && P.c) {
    out[0].s.push(...out[1].s);
    out.pop();
  } // join across the closing point
  return out;
}
export function trace(c, P) {
  if (!P.s.length) return;
  c.moveTo(...P.s[0][0]);
  let q = P.s[0][0];
  for (const g of P.s) {
    if (Math.hypot(g[0][0] - q[0], g[0][1] - q[1]) > 0.01) c.moveTo(...g[0]);
    c.bezierCurveTo(...g[1], ...g[2], ...g[3]);
    q = g[3];
  }
  if (P.c) c.closePath();
}
export function segBox(list) {
  let a = 1e9,
    b = 1e9,
    c = -1e9,
    d = -1e9;
  for (const P of list)
    for (const g of P.s)
      for (const p of g) {
        a = Math.min(a, p[0]);
        b = Math.min(b, p[1]);
        c = Math.max(c, p[0]);
        d = Math.max(d, p[1]);
      }
  return a > c ? [0, 0, 0, 0] : [a, b, c, d];
}

export function shapeScene(L, C, lt) {
  if (L.sh.kind === 'tree') return treeScene(L, C, lt);
  const v = vals(SHP, L.p, L, C, lt),
    P = shapeSegs(L.sh.kind, v),
    box = segBox([P]),
    T = trim(P, v.trimS, v.trimE, v.trimO),
    n = Math.round(clamp(v.copies, 1, 300)),
    M = [];
  const sw = L.sh.stroke ? v.strokeW : 0,
    e = (sw / 2) * (L.sh.join === 'miter' ? 3 : 1) + 2;
  let m = m4.id(),
    I = [1e9, 1e9, -1e9, -1e9];
  const step = m4.mul(m4.t(...v.repP), m4.mul(m4.rz(v.repR * D2R), m4.s(v.repS / 100, v.repS / 100)));
  for (let i = 0; i < n; i++) {
    M.push({ m, op: n > 1 ? lerp(1, v.repO / 100, i / (n - 1)) : 1 });
    for (const [x, y] of [
      [box[0] - e, box[1] - e],
      [box[2] + e, box[1] - e],
      [box[0] - e, box[3] + e],
      [box[2] + e, box[3] + e],
    ]) {
      const p = m4.p(m, x, y);
      I = [Math.min(I[0], p[0]), Math.min(I[1], p[1]), Math.max(I[2], p[0]), Math.max(I[3], p[1])];
    }
    m = m4.mul(m, step);
  }
  return { v, sh: L.sh, T, M, box: n > 1 ? I : box, own: box, ink: I };
}
export function drawShape(c, Q, s, ox, oy) {
  if (Q.tree) return drawTree(c, Q, s, ox, oy);
  const { v, sh, T, M, own: b } = Q;
  let paint = null;
  if (sh.fill !== 'none') {
    paint = css(v.fill);
    if (sh.fill !== 'solid') {
      const cx = (b[0] + b[2]) / 2,
        cy = (b[1] + b[3]) / 2,
        w = (b[2] - b[0]) / 2,
        h0 = (b[3] - b[1]) / 2,
        a = v.gradA * D2R,
        l = Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h0;
      paint =
        sh.fill === 'linear'
          ? c.createLinearGradient(
              cx - Math.cos(a) * l,
              cy - Math.sin(a) * l,
              cx + Math.cos(a) * l,
              cy + Math.sin(a) * l,
            )
          : c.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h0, 0.01));
      paint.addColorStop(0, css(v.fill));
      paint.addColorStop(1, css(v.fill2));
    }
  }
  for (let i = M.length - 1; i >= 0; i--) {
    const { m, op } = M[i];
    c.setTransform(s, 0, 0, s, -ox * s, -oy * s);
    c.transform(m[0], m[1], m[4], m[5], m[12], m[13]);
    c.globalAlpha = op;
    c.beginPath();
    for (const P of T) trace(c, P);
    if (paint) {
      c.fillStyle = paint;
      c.fill();
    }
    if (sh.stroke && v.strokeW > 0) {
      c.strokeStyle = css(v.strokeC);
      c.lineWidth = v.strokeW;
      c.lineCap = sh.cap;
      c.lineJoin = sh.join;
      c.setLineDash(v.dash > 0 ? [v.dash, Math.max(v.gap, 0.1)] : []);
      c.lineDashOffset = -v.dashO;
      c.stroke();
      c.setLineDash([]);
    }
  }
  c.globalAlpha = 1;
}
export const rectPath = (x, y, w, h0) => ({
  c: true,
  v: [
    [x, y],
    [x + w, y],
    [x + w, y + h0],
    [x, y + h0],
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
});
export const ellPath = (x, y, w, h0) => {
  const a = w / 2,
    b = h0 / 2,
    cx = x + a,
    cy = y + b,
    p = a * K,
    q = b * K;
  return {
    c: true,
    v: [
      [cx, y],
      [x + w, cy],
      [cx, y + h0],
      [x, cy],
    ],
    i: [
      [-p, 0],
      [0, -q],
      [p, 0],
      [0, q],
    ],
    o: [
      [p, 0],
      [0, q],
      [-p, 0],
      [0, -q],
    ],
  };
};
export const polyPath = (kind, x, y, w, h0, n = 5, inner = 45) => {
  const S = shapeSegs(kind, { size: [w, h0], round: 0, points: n, inner }).s,
    z = S.map(() => [0, 0]);
  return { c: true, v: S.map((g) => [g[0][0] + x + w / 2, g[0][1] + y + h0 / 2]), i: z, o: copyZ(z) };
};
const copyZ = (z) => z.map((p) => [...p]);
