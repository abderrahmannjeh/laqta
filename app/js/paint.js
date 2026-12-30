// Painting on a layer: brush, eraser and clone strokes kept as vectors, so they stay editable and can write themselves on.
import { clamp, css } from './util.js';

/* A stroke: { id, k: 'brush' | 'erase' | 'clone', pts: [x, y, pressure, ...], size, hard, op, col, t0, t1, on (write-on seconds), d: [dx, dy] } in layer units and layer time. */
export const living = (s, t) => (s.t0 === undefined || t >= s.t0 - 1e-6) && (s.t1 === undefined || t < s.t1 - 1e-6);
export function shown(s, t, a = 0, b = 100) {
  let e = b / 100,
    st = a / 100;
  if (s.on > 0) e = Math.min(e, clamp((t - (s.t0 || 0)) / s.on));
  return [Math.min(st, e), Math.max(st, e)];
}

let tmp = null;
/* Draw one stroke as a white mask (or in its colour) on context c. Soft edges are a blurred copy of a thinner line. */
export function strokeOn(c, s, from, to, colour, S, ox, oy, alpha) {
  const w = c.canvas.width,
    h = c.canvas.height,
    P = s.pts,
    n = P.length / 3;
  if (n < 1 || to <= from) return;
  tmp ||= document.createElement('canvas');
  if (tmp.width !== w || tmp.height !== h) {
    tmp.width = w;
    tmp.height = h;
  }
  const x = tmp.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, w, h);
  const len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(P[i * 3] - P[i * 3 - 3], P[i * 3 + 1] - P[i * 3 - 2]));
  const L = len[n - 1],
    a = from * L,
    b = to * L,
    soft = s.size * (1 - s.hard / 100) * 0.32 * S,
    core = (d) => Math.max(s.size * d * (1 - (1 - s.hard / 100) * 0.55), 0.5),
    far = soft > 0.3 ? w * 2 + 50 : 0;
  x.strokeStyle = x.fillStyle = colour;
  x.lineCap = x.lineJoin = 'round';
  if (soft > 0.3) {
    x.shadowColor = colour;
    x.shadowBlur = soft * 2;
    x.shadowOffsetX = far;
  }
  x.setTransform(S, 0, 0, S, -ox * S - far, -oy * S);
  const pt = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
    even = P.every((v, i) => i % 3 !== 2 || Math.abs(v - P[2]) < 0.02);
  if (n === 1 || L < 0.01) {
    const q = pt(0);
    x.beginPath();
    x.arc(q[0], q[1], core(q[2]) / 2, 0, 7);
    x.fill();
  } else {
    const cut = (i, d) => {
        const u = clamp((d - len[i]) / (len[i + 1] - len[i] || 1)),
          p = pt(i),
          q = pt(i + 1);
        return p.map((v, k) => v + (q[k] - v) * u);
      },
      S2 = [];
    for (let i = 0; i < n - 1; i++) {
      if (len[i + 1] < a || len[i] > b) continue;
      if (!S2.length) S2.push(cut(i, Math.max(a, len[i])));
      S2.push(cut(i, Math.min(b, len[i + 1])));
    }
    if (even) {
      x.lineWidth = core(P[2]);
      x.beginPath();
      S2.forEach((p, i) => {
        if (!i) x.moveTo(p[0], p[1]);
        else if (i < S2.length - 1) {
          const q = S2[i + 1];
          x.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
        } else x.lineTo(p[0], p[1]);
      });
      x.stroke();
    } else
      for (let i = 1; i < S2.length; i++) {
        const p = S2[i - 1],
          q = S2[i];
        x.lineWidth = core((p[2] + q[2]) / 2);
        x.beginPath();
        x.moveTo(p[0], p[1]);
        x.lineTo(q[0], q[1]);
        x.stroke();
      }
  }
  x.shadowColor = 'transparent';
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = alpha;
  c.drawImage(tmp, 0, 0);
  c.globalAlpha = 1;
}
const OVER = `uniform sampler2D Q; vec4 fx(vec2 p){ vec4 a=texture(A,p),b=texture(Q,p); return b+a*(1.-b.a); }`,
  ERASE = `uniform sampler2D Q; vec4 fx(vec2 p){ return texture(A,p)*(1.-texture(Q,p).a); }`,
  CLONE = `uniform sampler2D Q; uniform vec2 d; vec4 fx(vec2 p){ float m=texture(Q,p).a; return mix(texture(A,p),tz(p+d*S/R),m); }`;
let cv = null;
export function paintRun(G, F, v, env) {
  const t = env.t,
    list = (env.f.strokes || []).filter((s) => living(s, t));
  let q = v.clear ? G.pass(F, `vec4 fx(vec2 p){ return vec4(0); }`) : F;
  if (!list.length) return q;
  const groups = [];
  list.forEach((s, i) => {
    const g = groups[groups.length - 1],
      live = s.live;
    if (s.k === 'brush' && g && g.k === 'brush' && !live && !g.live) g.s.push(s);
    else groups.push({ k: s.k, s: [s], live });
  });
  for (const g of groups) {
    const parts = g.s.map((s) => [s, ...shown(s, t, v.start, v.end)]),
      key = 'paint' + JSON.stringify([F.w, F.h, F.s, F.x, F.y, parts]),
      tex = env.keep(key, () => {
        cv ||= document.createElement('canvas');
        cv.width = F.w;
        cv.height = F.h;
        const c = cv.getContext('2d');
        c.clearRect(0, 0, F.w, F.h);
        for (const [s, a, b] of parts)
          strokeOn(c, s, a, b, g.k === 'brush' ? css([...s.col.slice(0, 3), 1]) : '#fff', F.s, F.x, F.y, s.op / 100);
        const x = G.texture();
        G.upload(x, cv);
        return { tex: x, px: F.w * F.h };
      }).tex;
    q = G.pass(q, g.k === 'brush' ? OVER : g.k === 'erase' ? ERASE : CLONE, { Q: tex, d: g.s[0].d });
  }
  return q;
}
