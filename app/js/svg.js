// Reads an SVG drawing into shape-layer contents, so a logo can be taken apart, restyled and animated.
import { newItem } from './model.js';

const NS = 'http://www.w3.org/2000/svg';
/* Path data to cubic curves: [{ c, v, i, o }], handles relative to their points. */
export function pathOf(d) {
  const T = String(d).match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [],
    out = [];
  let k = 0,
    x = 0,
    y = 0,
    sx = 0,
    sy = 0,
    cmd = '',
    P = null,
    lc = null,
    lq = null;
  const flag = () => {
      const t = T[k];
      if ((t && /^[01]\d/.test(t)) || (t && /^[01][.\-+]/.test(t))) {
        T[k] = t.slice(1);
        return +t[0];
      }
      return +T[k++];
    },
    n = () => +T[k++],
    go = (a, b) => {
      P = { c: false, v: [[a, b]], i: [[0, 0]], o: [[0, 0]] };
      out.push(P);
    },
    cur = (a, b, c, e, g, h) => {
      if (!P) go(x, y);
      const m = P.v.length - 1;
      P.o[m] = [a - x, b - y];
      P.v.push([g, h]);
      P.i.push([c - g, e - h]);
      P.o.push([0, 0]);
      x = g;
      y = h;
    },
    line = (a, b) => {
      if (!P) go(x, y);
      P.v.push([a, b]);
      P.i.push([0, 0]);
      P.o.push([0, 0]);
      x = a;
      y = b;
    };
  while (k < T.length) {
    if (/^[a-zA-Z]$/.test(T[k])) cmd = T[k++];
    else if (cmd === 'M') cmd = 'L';
    else if (cmd === 'm') cmd = 'l';
    const r = cmd === cmd.toLowerCase(),
      C = cmd.toUpperCase(),
      ox = r ? x : 0,
      oy = r ? y : 0;
    const at = k;
    if (C === 'M') {
      x = ox + n();
      y = oy + n();
      sx = x;
      sy = y;
      go(x, y);
      lc = lq = null;
    } else if (C === 'Z') {
      if (P) {
        const e = P.v.length - 1;
        if (e > 0 && Math.hypot(P.v[e][0] - P.v[0][0], P.v[e][1] - P.v[0][1]) < 1e-3) {
          P.i[0] = P.i[e];
          P.v.pop();
          P.i.pop();
          P.o.pop();
        }
        P.c = true;
        P = null;
      }
      x = sx;
      y = sy;
      lc = lq = null;
      continue;
    } else if (C === 'L') {
      line(ox + n(), oy + n());
      lc = lq = null;
    } else if (C === 'H') {
      line(ox + n(), y);
      lc = lq = null;
    } else if (C === 'V') {
      line(x, oy + n());
      lc = lq = null;
    } else if (C === 'C') {
      const a = [n(), n(), n(), n(), n(), n()];
      lc = [ox + a[2], oy + a[3]];
      cur(ox + a[0], oy + a[1], lc[0], lc[1], ox + a[4], oy + a[5]);
      lq = null;
    } else if (C === 'S') {
      const q = lc ? [2 * x - lc[0], 2 * y - lc[1]] : [x, y],
        a = [n(), n(), n(), n()];
      lc = [ox + a[0], oy + a[1]];
      cur(q[0], q[1], lc[0], lc[1], ox + a[2], oy + a[3]);
      lq = null;
    } else if (C === 'Q' || C === 'T') {
      const q = C === 'Q' ? [ox + n(), oy + n()] : lq ? [2 * x - lq[0], 2 * y - lq[1]] : [x, y],
        e = [ox + n(), oy + n()];
      cur(
        x + ((q[0] - x) * 2) / 3,
        y + ((q[1] - y) * 2) / 3,
        e[0] + ((q[0] - e[0]) * 2) / 3,
        e[1] + ((q[1] - e[1]) * 2) / 3,
        e[0],
        e[1],
      );
      lq = q;
      lc = null;
    } else if (C === 'A') {
      const rx = Math.abs(n()),
        ry = Math.abs(n()),
        ph = n(),
        la = flag(),
        sw = flag(),
        ex = ox + n(),
        ey = oy + n();
      arc(rx, ry, ph, la, sw, ex, ey);
      lc = lq = null;
    } else break;
    if (k === at && C !== 'Z') break;
  }
  return out.filter((p) => p.v.length > 1);
  function arc(rx, ry, ph, la, sw, ex, ey) {
    const dx = (x - ex) / 2,
      dy = (y - ey) / 2,
      f = (ph * Math.PI) / 180,
      c = Math.cos(f),
      s = Math.sin(f),
      a = c * dx + s * dy,
      b = -s * dx + c * dy;
    if (!rx || !ry || Math.abs(dx) + Math.abs(dy) < 1e-9) return line(ex, ey);
    const l = (a * a) / (rx * rx) + (b * b) / (ry * ry);
    if (l > 1) {
      rx *= Math.sqrt(l);
      ry *= Math.sqrt(l);
    }
    const q =
        Math.sqrt(
          Math.max(0, (rx * rx * ry * ry - rx * rx * b * b - ry * ry * a * a) / (rx * rx * b * b + ry * ry * a * a)),
        ) * (la === sw ? -1 : 1),
      cx1 = (q * rx * b) / ry,
      cy1 = (-q * ry * a) / rx,
      cx = c * cx1 - s * cy1 + (x + ex) / 2,
      cy = s * cx1 + c * cy1 + (y + ey) / 2,
      t0 = Math.atan2((b - cy1) / ry, (a - cx1) / rx);
    let dt = Math.atan2((-b - cy1) / ry, (-a - cx1) / rx) - t0;
    if (sw && dt < 0) dt += 2 * Math.PI;
    if (!sw && dt > 0) dt -= 2 * Math.PI;
    const N = Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-6) || 1,
      d1 = dt / N,
      h = (4 / 3) * Math.tan(d1 / 4),
      pt = (u, v) => [cx + c * rx * u - s * ry * v, cy + s * rx * u + c * ry * v];
    for (let i = 0; i < N; i++) {
      const u = t0 + i * d1,
        w = u + d1,
        p1 = pt(Math.cos(u) - h * Math.sin(u), Math.sin(u) + h * Math.cos(u)),
        p2 = pt(Math.cos(w) + h * Math.sin(w), Math.sin(w) - h * Math.cos(w)),
        e = i === N - 1 ? [ex, ey] : pt(Math.cos(w), Math.sin(w));
      cur(p1[0], p1[1], p2[0], p2[1], e[0], e[1]);
    }
  }
}
const K = 0.5522847498,
  ell = (cx, cy, rx, ry) => [
    {
      c: true,
      v: [
        [cx, cy - ry],
        [cx + rx, cy],
        [cx, cy + ry],
        [cx - rx, cy],
      ],
      i: [
        [-rx * K, 0],
        [0, -ry * K],
        [rx * K, 0],
        [0, ry * K],
      ],
      o: [
        [rx * K, 0],
        [0, ry * K],
        [-rx * K, 0],
        [0, -ry * K],
      ],
    },
  ];
const poly = (pts, c) => {
  const n = (pts.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number),
    v = [];
  for (let i = 0; i + 1 < n.length; i += 2) v.push([n[i], n[i + 1]]);
  return v.length > 1 ? [{ c, v, i: v.map(() => [0, 0]), o: v.map(() => [0, 0]) }] : [];
};

export function fromSvg(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'),
    src = doc.documentElement;
  if (src.nodeName.toLowerCase() !== 'svg') throw new Error('svg');
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-99999px;top:0;width:0;height:0;overflow:hidden';
  const svg = document.importNode(src, true);
  for (const e of svg.querySelectorAll('script,foreignObject,image,animate,animateTransform,animateMotion,set'))
    e.remove();
  for (const e of [svg, ...svg.querySelectorAll('*')])
    for (const a of [...e.attributes]) if (/^on/i.test(a.name)) e.removeAttribute(a.name);
  const vb = svg.viewBox?.baseVal,
    px = (v) => {
      const m = /^\s*([\d.]+)(px)?\s*$/.exec(v || '');
      return m ? +m[1] : 0;
    },
    w = vb?.width || px(svg.getAttribute('width')) || 512,
    h = vb?.height || px(svg.getAttribute('height')) || 512;
  svg.setAttribute('width', w);
  svg.setAttribute('height', h);
  host.append(svg);
  document.body.append(host);
  try {
    const inv = svg.getScreenCTM().inverse(),
      items = [],
      used = [...svg.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon,use')].filter(
        (e) => !e.closest('defs,clipPath,mask,symbol,pattern,marker'),
      );
    const colour = (c, o) => {
        const m = /rgba?\(([^)]+)\)/.exec(c);
        if (!m) return null;
        const n = m[1].split(/[\s,/]+/).map(parseFloat);
        return [n[0] / 255, n[1] / 255, n[2] / 255, 1, (n[3] ?? 1) * o];
      },
      len = (e, k, d) => {
        try {
          return e[k].baseVal.value;
        } catch {
          return d;
        }
      };
    const draw = (e, M) => {
      const st = getComputedStyle(e);
      if (st.display === 'none' || st.visibility === 'hidden') return;
      let P = [];
      const t = e.nodeName.toLowerCase();
      if (t === 'use') {
        const id = (e.getAttribute('href') || e.getAttribute('xlink:href') || '').slice(1),
          q = id && svg.querySelector('#' + CSS.escape(id));
        if (!q) return;
        const g = document.createElementNS(NS, 'g'),
          c = q.cloneNode(true);
        c.removeAttribute('id');
        g.append(c);
        g.setAttribute('transform', `translate(${len(e, 'x', 0)},${len(e, 'y', 0)})`);
        e.replaceWith(g);
        if (e.getAttribute('transform'))
          g.setAttribute('transform', e.getAttribute('transform') + ' ' + g.getAttribute('transform'));
        for (const k of ['fill', 'stroke', 'style', 'class'])
          if (e.getAttribute(k)) g.setAttribute(k, e.getAttribute(k));
        for (const z of g.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon')) draw(z, z.getScreenCTM());
        return;
      }
      if (t === 'path') P = pathOf(e.getAttribute('d') || '');
      else if (t === 'circle') {
        const r = len(e, 'r', 0);
        if (r) P = ell(len(e, 'cx', 0), len(e, 'cy', 0), r, r);
      } else if (t === 'ellipse') P = ell(len(e, 'cx', 0), len(e, 'cy', 0), len(e, 'rx', 0), len(e, 'ry', 0));
      else if (t === 'line') P = poly(['x1', 'y1', 'x2', 'y2'].map((k) => len(e, k, 0)).join(' '), false);
      else if (t === 'polyline' || t === 'polygon') P = poly(e.getAttribute('points') || '', t === 'polygon');
      else if (t === 'rect') {
        const x = len(e, 'x', 0),
          y = len(e, 'y', 0),
          a = len(e, 'width', 0),
          b = len(e, 'height', 0);
        let rx = parseFloat(st.rx),
          ry = parseFloat(st.ry);
        if (!Number.isFinite(rx)) rx = Number.isFinite(ry) ? ry : 0;
        if (!Number.isFinite(ry)) ry = rx;
        rx = Math.min(rx, a / 2);
        ry = Math.min(ry, b / 2);
        if (!a || !b) return;
        P = rx
          ? pathOf(
              `M${x + rx} ${y}H${x + a - rx}A${rx} ${ry} 0 0 1 ${x + a} ${y + ry}V${y + b - ry}A${rx} ${ry} 0 0 1 ${x + a - rx} ${y + b}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + b - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`,
            )
          : poly(`${x} ${y} ${x + a} ${y} ${x + a} ${y + b} ${x} ${y + b}`, true);
      }
      if (!P.length) return;
      const m = inv.multiply(M),
        map = (p) => [m.a * p[0] + m.c * p[1] + m.e, m.b * p[0] + m.d * p[1] + m.f],
        vec = (p) => [m.a * p[0] + m.c * p[1], m.b * p[0] + m.d * p[1]],
        sc = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
      let op = 1;
      for (let q = e; q && q !== host; q = q.parentElement) op *= parseFloat(getComputedStyle(q).opacity) || 0;
      const G = newItem('gr');
      G.name = e.id || e.closest('g[id]')?.id || t;
      G.p.op.v = Math.round(op * 1000) / 10;
      G.it = P.map((p) => {
        const it = newItem('sh');
        it.p.path.v = { c: p.c, v: p.v.map(map), i: p.i.map(vec), o: p.o.map(vec) };
        return it;
      });
      const paint = (val, o, solid, gradient) => {
        const u = /url\(["']?#([^"')]+)/.exec(val);
        if (u) {
          const g = svg.querySelector('#' + CSS.escape(u[1])),
            q = g && grad(g, e, o);
          if (q) {
            const it = newItem(gradient);
            Object.assign(it.p, { kind: { v: q.kind }, s: { v: map(q.s) }, e: { v: map(q.e) }, stops: { v: q.stops } });
            return it;
          }
          return null;
        }
        const c = colour(val, o);
        if (!c || c[4] <= 0) return null;
        const it = newItem(solid);
        it.p.col.v = c.slice(0, 4);
        it.p.op.v = Math.round(c[4] * 1000) / 10;
        return it;
      };
      const sw = parseFloat(st.strokeWidth) || 0,
        s = sw > 0 && st.stroke !== 'none' && paint(st.stroke, parseFloat(st.strokeOpacity), 'st', 'gs');
      if (s) {
        s.p.w.v = sw * sc;
        s.p.cap.v = { butt: 0, round: 1, square: 2 }[st.strokeLinecap] ?? 0;
        s.p.join.v = { miter: 0, round: 1, bevel: 2 }[st.strokeLinejoin] ?? 0;
        s.p.ml.v = parseFloat(st.strokeMiterlimit) || 4;
        const d =
          st.strokeDasharray === 'none' ? [] : st.strokeDasharray.split(/[\s,]+/).map((x) => parseFloat(x) * sc);
        if (d.length) {
          s.p.d1.v = d[0];
          s.p.g1.v = d[1] ?? d[0];
          if (d.length > 2) {
            s.p.d2.v = d[2];
            s.p.g2.v = d[3] ?? d[2];
          }
          s.p.do.v = (parseFloat(st.strokeDashoffset) || 0) * sc;
        }
        G.it.push(s);
      }
      const f = st.fill !== 'none' && t !== 'line' && paint(st.fill, parseFloat(st.fillOpacity), 'fl', 'gf');
      if (f) {
        f.p.rule.v = st.fillRule === 'evenodd' ? 1 : 0;
        G.it.push(f);
      }
      if (s || f) items.unshift(G);
    };
    const grad = (g, e, o) => {
      const radial = /radial/i.test(g.nodeName),
        up = (n, k) => {
          for (let q = n, i = 0; q && i < 6; i++) {
            if (q.getAttribute(k) !== null) return q.getAttribute(k);
            const r = (q.getAttribute('href') || q.getAttribute('xlink:href') || '').slice(1);
            q = r && svg.querySelector('#' + CSS.escape(r));
          }
          return null;
        },
        box = up(g, 'gradientUnits') !== 'userSpaceOnUse',
        b = e.getBBox(),
        v = (k, d) => {
          const a = up(g, k);
          if (a === null) return d;
          const n = parseFloat(a);
          return /%$/.test(a.trim()) ? (n / 100) * (box ? 1 : /^(x|cx|fx)/.test(k) ? w : h) : n;
        };
      let own = g;
      for (let i = 0; i < 6 && own && !own.querySelector('stop'); i++) {
        const r = (own.getAttribute('href') || own.getAttribute('xlink:href') || '').slice(1);
        own = r && svg.querySelector('#' + CSS.escape(r));
      }
      const ss = own ? [...own.querySelectorAll('stop')] : [];
      if (!ss.length) return null;
      const stops = ss.map((s) => {
        const q = getComputedStyle(s),
          c = colour(q.stopColor, parseFloat(q.stopOpacity)) || [0, 0, 0, 1, 1],
          a = s.getAttribute('offset') || '0';
        return [Math.min(1, Math.max(0, parseFloat(a) / (/%/.test(a) ? 100 : 1))), c[0], c[1], c[2], c[4] * o];
      });
      for (let i = 1; i < stops.length; i++) stops[i][0] = Math.max(stops[i][0], stops[i - 1][0]);
      if (stops.length === 1) stops.push([1, ...stops[0].slice(1)]);
      let s, z;
      if (radial) {
        const cx = v('cx', box ? 0.5 : w / 2),
          cy = v('cy', box ? 0.5 : h / 2),
          r = v('r', box ? 0.5 : w / 2);
        s = [cx, cy];
        z = [cx + r, cy];
      } else {
        s = [v('x1', 0), v('y1', 0)];
        z = [v('x2', box ? 1 : w), v('y2', 0)];
      }
      const T = g.gradientTransform?.baseVal?.consolidate()?.matrix;
      if (T) [s, z] = [s, z].map((p) => [T.a * p[0] + T.c * p[1] + T.e, T.b * p[0] + T.d * p[1] + T.f]);
      if (box) [s, z] = [s, z].map((p) => [b.x + p[0] * b.width, b.y + p[1] * b.height]);
      return { kind: radial ? 1 : 0, s, e: z, stops };
    };
    for (const e of used) if (e.isConnected) draw(e, e.getScreenCTM());
    return { items, w, h, x: vb?.width ? vb.x : 0, y: vb?.width ? vb.y : 0 };
  } finally {
    host.remove();
  }
}
