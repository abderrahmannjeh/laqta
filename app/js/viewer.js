// The preview: draws the composition, and the handles, paths, masks and tools drawn over it.
import {
  isTree,
  findItem,
  eachItem,
  shiftPos,
  S,
  bus,
  comp,
  layer,
  sel1,
  selLayers,
  setVal,
  getVal,
  getRaw,
  toComp,
  camera,
  eye3,
  placed,
  parentWorld,
  hit,
  visual,
  commit,
  addLayer,
  newLayer,
  newMask,
  raw,
  world,
} from './model.js';
import { bounds } from './render.js';
import { rectPath, ellPath, polyPath, pathSegs } from './raster.js';
import { itemM } from './vector.js';
import { FX } from './effects.js';
import { m4, plane, applyH, invH, clamp, D2R, h, copy } from './util.js';
import { player } from './play.js';
import { tok, toast } from './widgets.js';
import { T, words } from './text.js';

words({
  pickHint: 'Click the picture to pick a colour',
  pointHint: 'Click to place the point',
  penHint: 'Click to add points, drag to curve, click the first point to close',
  maskNeeds: 'Select a layer first to give it a mask',
  prep: 'Preparing the effect…',
  gpuGone: 'The graphics card stopped answering. Save your project, then open Laqta again.',
});

export const view = {
  zoom: 'fit',
  px: 0,
  py: 0,
  res: 'auto',
  guides: false,
  alpha: false,
  asMask: false,
  hold: false,
  lost: false,
};
let R,
  stage,
  cv,
  ov,
  c,
  z = 1,
  ox = 0,
  oy = 0,
  SW = 1,
  SH = 1,
  dirty = false,
  late = 0,
  prep = null,
  snapL = [],
  pen = null,
  vsel = -1,
  picking = null;
const touchy = (e) => (e.pointerType === 'touch' ? 20 : 8);
/* Tools and effects with handles of their own register here: extra.<tool>, extra.over_<effect>, extra.pick_<effect>. */
export const extra = {};
const A = {
  st: (p) => st(p),
  un: (x, y) => un(x, y),
  get c() {
    return c;
  },
  both: (...a) => both(...a),
  ci: (...a) => ci(...a),
  line: (...a) => line(...a),
  z: () => z,
  live: () => live(),
  local: (e) => local(e),
  camera,
  size: () => [SW, SH],
};
export const redraw = () => {
  if (!dirty) {
    dirty = true;
    requestAnimationFrame(paint);
  }
};

export function mountViewer(root, renderer) {
  R = renderer;
  stage = root;
  cv = R.canvas;
  ov = h('canvas.ov');
  stage.append(cv, ov);
  c = ov.getContext('2d');
  new ResizeObserver(() => {
    SW = stage.clientWidth || 1;
    SH = stage.clientHeight || 1;
    redraw();
  }).observe(stage);
  for (const k of [
    'time',
    'edit',
    'change',
    'frame',
    'fonts',
    'select',
    'select2',
    'keys',
    'project',
    'tool',
    'view',
    'theme',
  ])
    bus.on(k, redraw);
  bus.on('tool', () => {
    if (S.tool !== 'pen') endPen();
    stage.dataset.tool = S.tool;
  });
  bus.on('select', () => {
    vsel = -1;
  });
  pointer();
  stage.addEventListener('pointerleave', () => extra.hover?.(null));
  stage.addEventListener('wheel', wheel, { passive: false });
  stage.addEventListener('dblclick', dbl);
  let gone = 0;
  cv.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    view.lost = true;
    clearTimeout(gone);
    gone = setTimeout(() => toast(T('gpuGone'), 'bad'), 9000);
  });
  cv.addEventListener('webglcontextrestored', () => {
    clearTimeout(gone);
    view.lost = false;
    bus.emit('glreset');
    redraw();
  });
  prep = h('div.prep', { role: 'status', hidden: true }, T('prep'));
  stage.append(prep);
}
export const scale = () => z;
extra.scale = scale;
extra.toParent = (C, L) => toParent(C, L);
/* The upright box around a layer as it looks now, in scene pixels. */
extra.box = (C, L) => {
  const F = frame(C, L);
  if (!F.ok) return null;
  const q = F.q.map((p) => un(...p)),
    x = q.map((p) => p[0]),
    y = q.map((p) => p[1]);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
};
export function fit() {
  view.zoom = 'fit';
  view.px = view.py = 0;
  redraw();
  bus.emit('zoom');
}
export function setZoom(v, x = SW / 2, y = SH / 2) {
  const k = clamp(v, 0.02, 32),
    q = k / z;
  view.px = x - SW / 2 - (x - SW / 2 - view.px) * q;
  view.py = y - SH / 2 - (y - SH / 2 - view.py) * q;
  view.zoom = k;
  redraw();
  bus.emit('zoom');
}

function geometry(C) {
  const pad = SW < 640 ? 10 : 26,
    f = Math.min((SW - pad * 2) / C.w, (SH - pad * 2) / C.h);
  z = view.zoom === 'fit' ? Math.max(f, 0.01) : view.zoom;
  if (view.zoom === 'fit') view.px = view.py = 0;
  ox = Math.round((SW - C.w * z) / 2 + view.px);
  oy = Math.round((SH - C.h * z) / 2 + view.py);
}
/* Size of the drawn picture: as many pixels as the screen shows, or the chosen share of the scene's. */
export function previewSize(C, slow = 1) {
  geometry(C);
  let k = view.res === 'auto' ? Math.min(1, z * Math.min(devicePixelRatio || 1, 2)) * slow : +view.res;
  const area = C.w * k * C.h * k;
  if (area > 9e6) k *= Math.sqrt(9e6 / area);
  return [Math.max(2, Math.round(C.w * k)), Math.max(2, Math.round(C.h * k))];
}
function paint() {
  dirty = false;
  if (view.hold || view.lost || !S.P) return;
  const C = comp(),
    dpr = Math.min(devicePixelRatio || 1, 2),
    [W, H] = previewSize(C, player.slow);
  let ok = true;
  if (!extra.kept?.(C, W, H))
    try {
      ok = R.draw(C, S.time, W, H, { playing: player.playing, bg: !view.alpha, soft: true });
    } catch (e) {
      console.error(e);
    }
  if (ok) {
    late = 0;
    prep.hidden = true;
  } else {
    late ||= performance.now();
    if (performance.now() - late > 350) prep.hidden = false;
    setTimeout(redraw, 40);
  }
  Object.assign(cv.style, {
    width: C.w * z + 'px',
    height: C.h * z + 'px',
    transform: `translate(${ox}px,${oy}px)`,
    imageRendering: z > 3 ? 'pixelated' : 'auto',
  });
  cv.classList.toggle('chk', view.alpha || C.bg[3] < 1);
  if (ov.width !== Math.round(SW * dpr) || ov.height !== Math.round(SH * dpr)) {
    ov.width = Math.round(SW * dpr);
    ov.height = Math.round(SH * dpr);
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, SW, SH);
  overlay(C);
  if (ok) bus.emit('painted');
}
const st = (p) => [p[0] * z + ox, p[1] * z + oy]; // composition -> stage
const un = (x, y) => [(x - ox) / z, (y - oy) / z];
const local = (e) => {
  const r = stage.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};

/* ---------- drawing the overlay ---------- */
const line = (pts, close) => {
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
  if (close) c.closePath();
};
const both = (w = 1.5, col = tok('blue')) => {
  c.lineWidth = w + 1.5;
  c.strokeStyle = 'rgba(0,0,0,.45)';
  c.stroke();
  c.lineWidth = w;
  c.strokeStyle = col;
  c.stroke();
};
const sq = (p, r, fill, col = tok('blue')) => {
  c.beginPath();
  c.rect(p[0] - r, p[1] - r, r * 2, r * 2);
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = 1.5;
  c.strokeStyle = col;
  c.stroke();
};
const ci = (p, r, fill, col = tok('blue')) => {
  c.beginPath();
  c.arc(p[0], p[1], r, 0, 7);
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = 1.5;
  c.strokeStyle = col;
  c.stroke();
};
function overlay(C) {
  extra.under?.(C, A);
  if (view.ratio) {
    const a = st([0, 0]),
      b = st([C.w, C.h]),
      w = b[0] - a[0],
      hh = b[1] - a[1],
      r = view.ratio,
      bw = Math.min(w, hh * r),
      bh = Math.min(hh, w / r),
      x0 = a[0] + (w - bw) / 2,
      y0 = a[1] + (hh - bh) / 2;
    c.fillStyle = 'rgba(0,0,0,.72)';
    if (bw < w - 1) {
      c.fillRect(a[0], a[1], x0 - a[0], hh);
      c.fillRect(x0 + bw, a[1], b[0] - x0 - bw, hh);
    } else if (bh < hh - 1) {
      c.fillRect(a[0], a[1], w, y0 - a[1]);
      c.fillRect(a[0], y0 + bh, w, b[1] - y0 - bh);
    }
    c.strokeStyle = 'rgba(255,255,255,.45)';
    c.lineWidth = 1;
    c.strokeRect(x0, y0, bw, bh);
  }
  if (view.guides) {
    const a = st([0, 0]),
      b = st([C.w, C.h]),
      w = b[0] - a[0],
      hh = b[1] - a[1];
    c.strokeStyle = 'rgba(255,255,255,.5)';
    c.lineWidth = 1;
    for (const k of [0.05, 0.1]) c.strokeRect(a[0] + w * k, a[1] + hh * k, w * (1 - 2 * k), hh * (1 - 2 * k));
    c.strokeStyle = 'rgba(255,255,255,.28)';
    for (const k of [1 / 3, 2 / 3]) {
      line([
        [a[0] + w * k, a[1]],
        [a[0] + w * k, b[1]],
      ]);
      c.stroke();
      line([
        [a[0], a[1] + hh * k],
        [b[0], a[1] + hh * k],
      ]);
      c.stroke();
    }
    line([st([C.w / 2 - 20 / z, C.h / 2]), st([C.w / 2 + 20 / z, C.h / 2])]);
    both(1, '#fff');
    line([st([C.w / 2, C.h / 2 - 20 / z]), st([C.w / 2, C.h / 2 + 20 / z])]);
    both(1, '#fff');
  }
  extra.rulers?.(C, A);
  if (player.playing) return;
  for (const s of snapL) {
    line(s.x !== undefined ? [st([s.x, 0]), st([s.x, C.h])] : [st([0, s.y]), st([C.w, s.y])]);
    c.strokeStyle = tok('red');
    c.lineWidth = 1;
    c.stroke();
  }
  const ls = selLayers(),
    many = ls.length > 1;
  for (const L of ls) if (placed(L)) box(C, L, many);
  rigs(C);
  const L = ls.length === 1 ? ls[0] : null;
  if (L && L.type !== 'audio') {
    if (!extra[S.tool]) motion(C, L);
    if (placed(L)) {
      masks(C, L);
      points(C, L);
    }
  }
  const Lf = sel1(),
    ff = Lf && (Lf.fx.find((f) => f.id === S.fx) || (S.tool === 'pin' && Lf.fx.find((f) => f.type === 'puppet')));
  if (ff && ff.on) extra['over_' + ff.type]?.(C, Lf, ff, A);
  extra[S.tool]?.over?.(C, Lf, A);
  if (pen) path(C, pen.L, pen.path, true);
  if (mk) {
    c.setLineDash([5, 4]);
    const [a, b] = [st(mk.a), st(mk.b)];
    if (S.tool === 'ellipse') {
      c.beginPath();
      c.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, 7);
    } else {
      c.beginPath();
      c.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    }
    both(1.5, '#fff');
    c.setLineDash([]);
  }
}
function frame(C, L) {
  const b = bounds(L, C),
    M = toComp(L, C, S.time),
    H = plane(M),
    g = (x, y) => {
      const p = applyH(H, x, y);
      return p[2] > 0 || !L.d3 ? st(p) : null;
    },
    a = getVal(L, 'anchor');
  let [x0, y0, x1, y1] = b;
  const q = [g(x0, y0), g(x1, y0), g(x1, y1), g(x0, y1)];
  return {
    b,
    M,
    H,
    q,
    ok: q.every(Boolean),
    mid: q.every(Boolean)
      ? [0, 1, 2, 3].map((i) => [(q[i][0] + q[(i + 1) % 4][0]) / 2, (q[i][1] + q[(i + 1) % 4][1]) / 2])
      : [],
    anchor: (() => {
      const p = m4.p(M, a[0], a[1], L.d3 ? a[2] || 0 : 0);
      return st([p[0] / p[3], p[1] / p[3]]);
    })(),
  };
}
function knob(F) {
  const [a, b] = F.q,
    m = F.mid[0],
    d = F.mid[2];
  let v = [m[0] - d[0], m[1] - d[1]];
  const l = Math.hypot(...v);
  v = l > 1 ? [v[0] / l, v[1] / l] : [0, -1];
  return [m[0] + v[0] * 26, m[1] + v[1] * 26];
}
function box(C, L, many) {
  const F = frame(C, L);
  if (!F.ok) return;
  const col = L.lock ? tok('t3') : tok('blue');
  line(F.q, true);
  both(1.5, col);
  if (L.type === 'null') {
    line([F.q[0], F.q[2]]);
    both(1, col);
    line([F.q[1], F.q[3]]);
    both(1, col);
  }
  if (many || L.lock || (S.tool !== 'select' && S.tool !== 'anchor') || editing(L)) return;
  const k = knob(F);
  line([F.mid[0], k]);
  both(1, col);
  ci(k, 5, '#fff', col);
  for (const p of F.q) sq(p, 4.5, '#fff', col);
  for (const p of F.mid) sq(p, 3.2, '#fff', col);
  const a = F.anchor;
  c.beginPath();
  c.arc(a[0], a[1], 5, 0, 7);
  c.moveTo(a[0] - 9, a[1]);
  c.lineTo(a[0] + 9, a[1]);
  c.moveTo(a[0], a[1] - 9);
  c.lineTo(a[0], a[1] + 9);
  both(1.5, tok('red'));
}
/* The path a layer follows, with its keyframes and direction handles. */
const spots = (C, L) => {
  const P = L.p.position,
    pw = parentWorld(L, C, S.time),
    cam = L.d3 ? camera(C, S.time).M : null;
  return (v) => {
    let p = pw ? m4.p(pw, v[0], v[1], L.d3 ? v[2] || 0 : 0) : [v[0], v[1], v[2] || 0, 1];
    if (cam) p = m4.p(cam, p[0], p[1], p[2]);
    return st([p[0] / (cam ? p[3] : 1), p[1] / (cam ? p[3] : 1)]);
  };
};
function motion(C, L) {
  const P = L.p.position;
  if (!P?.k || P.k.length < 2 || (L.type === 'camera' && eye3.mode === 'cam')) return;
  const f = spots(C, L),
    k = P.k,
    a = k[0].t,
    b = k[k.length - 1].t,
    n = Math.min(400, Math.max(2, Math.round((b - a) * C.fps)));
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(f(raw(P, a + ((b - a) * i) / n)));
  line(pts);
  c.lineWidth = 1;
  c.strokeStyle = tok('blue');
  c.stroke();
  c.fillStyle = tok('blue');
  if (n < 240) for (const p of pts) c.fillRect(p[0] - 1.2, p[1] - 1.2, 2.4, 2.4);
  for (const q of k) {
    const p = f(q.v);
    if (S.keys.has(q.id) || q.to || q.ti)
      for (const w of ['to', 'ti'])
        if (q[w]) {
          const e = f(q.v.map((x, i) => x + (q[w][i] || 0)));
          line([p, e]);
          c.strokeStyle = tok('blue');
          c.stroke();
          ci(e, 3.5, '#fff');
        }
    if (k.length < 40 || S.keys.has(q.id)) sq(p, 4, S.keys.has(q.id) ? tok('blue') : '#fff');
  }
}
const vecItem = (L) => (isTree(L) && S.mask && S.mask !== 'path' ? findItem(L.items, S.mask) : null);
export const editing = (L) =>
  S.mask &&
  (S.mask === 'path'
    ? L.type === 'shape' && L.sh.kind === 'path'
    : L.masks.some((m) => m.id === S.mask) || !!vecItem(L));
/* From the space of the path being edited to the picture: inside contents a path sits in the space of its group. */
function pathH(L, C) {
  const H = plane(toComp(L, C, S.time)),
    m = vecItem(L) && itemM(L, C, S.time - L.st, S.mask);
  if (!m) return H;
  const [a, b, c0, d, e, f] = m;
  return [0, 1, 2].flatMap((r) => [
    H[r * 3] * a + H[r * 3 + 1] * b,
    H[r * 3] * c0 + H[r * 3 + 1] * d,
    H[r * 3] * e + H[r * 3 + 1] * f + H[r * 3 + 2],
  ]);
}
function masks(C, L) {
  for (const m of L.masks)
    path(C, L, getVal(L, `mask:${m.id}:path`), S.mask === m.id, m.mode === 'none' ? tok('t3') : tok('mask'));
  if (S.mask === 'path' && L.sh?.kind === 'path') path(C, L, getVal(L, 'path'), true);
  if (vecItem(L)) path(C, L, getVal(L, pathKey()), true);
}
function path(C, L, P, live, col = tok('mask')) {
  if (!P) return;
  const H = live ? pathH(L, C) : plane(toComp(L, C, S.time)),
    g = (p) => st(applyH(H, p[0], p[1]));
  c.beginPath();
  pathSegs(P).forEach((s, i) => {
    const q = s.map(g);
    if (!i) c.moveTo(...q[0]);
    c.bezierCurveTo(...q[1], ...q[2], ...q[3]);
  });
  both(1.5, col);
  if (!live) return;
  P.v.forEach((v, i) => {
    const p = g(v);
    for (const w of ['i', 'o'])
      if (Math.hypot(...P[w][i]) > 0.01) {
        const e = g([v[0] + P[w][i][0], v[1] + P[w][i][1]]);
        line([p, e]);
        c.lineWidth = 1;
        c.strokeStyle = col;
        c.stroke();
        ci(e, 3.5, '#fff', col);
      }
    sq(p, 4, i === vsel ? col : '#fff', col);
  });
}
const fxPoints = (L) => {
  const f = L.fx.find((f) => f.id === S.fx);
  return f && f.on ? FX[f.type].p.filter((d) => d.t === 'pt').map((d) => ({ path: `fx:${f.id}:${d.k}`, d })) : [];
};
function points(C, L) {
  const H = plane(toComp(L, C, S.time));
  for (const { path } of fxPoints(L)) {
    const p = st(applyH(H, ...getVal(L, path)));
    c.beginPath();
    c.arc(p[0], p[1], 7, 0, 7);
    c.moveTo(p[0] - 12, p[1]);
    c.lineTo(p[0] + 12, p[1]);
    c.moveTo(p[0], p[1] - 12);
    c.lineTo(p[0], p[1] + 12);
    both(1.5, '#fff');
  }
}
/* Cameras and lights: where they are and where they look. */
const proj = (cam, v) => {
    const p = m4.p(cam.M, v[0], v[1], v[2]);
    return p[3] > 1e-3 ? st([p[0] / p[3], p[1] / p[3]]) : null;
  },
  toW = (L, C, v) => {
    const pw = parentWorld(L, C, S.time);
    return pw ? m4.p(pw, ...v).slice(0, 3) : v;
  };
export function grips(C, L) {
  const cam = camera(C, S.time),
    out = [];
  for (const k of ['poi', 'position']) {
    if (
      !L.p[k] ||
      (L.type === 'light' && (L.li.kind === 'ambient' || (k === 'poi' && L.li.kind === 'point'))) ||
      (L.type === 'camera' && k === 'position' && eye3.mode === 'cam')
    )
      continue;
    const w = toW(L, C, getVal(L, k)),
      p = proj(cam, w);
    if (p) out.push({ path: k, p, w });
  }
  return out;
}
const cross = (q, r, col) => {
  c.beginPath();
  c.arc(q[0], q[1], r, 0, 7);
  c.moveTo(q[0] - r - 6, q[1]);
  c.lineTo(q[0] + r + 6, q[1]);
  c.moveTo(q[0], q[1] - r - 6);
  c.lineTo(q[0], q[1] + r + 6);
  both(1.5, col);
};
function rigs(C) {
  for (const L of C.layers) {
    if ((L.type !== 'light' && L.type !== 'camera') || !L.on || S.time < L.ip || S.time >= L.op || L.lock) continue;
    const on = S.sel.includes(L.id),
      g = grips(C, L),
      at = g.find((q) => q.path === 'position'),
      to = g.find((q) => q.path === 'poi'),
      col = on ? tok('red') : tok('t2');
    if (!on && L.type === 'camera' && eye3.mode === 'cam') continue;
    if (L.type === 'camera' && eye3.mode !== 'cam') {
      eye3.off++;
      const real = camera(C, S.time);
      eye3.off--;
      const cam = camera(C, S.time),
        k = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([x, y]) =>
          proj(
            cam,
            real.eye.map((e, i) => e + real.f[i] * real.zoom + (real.r[i] * x * C.w) / 2 + (real.d[i] * y * C.h) / 2),
          ),
        ),
        e = proj(cam, real.eye);
      if (e && k.every(Boolean)) {
        line(k, true);
        both(1, col);
        for (const q of k) {
          line([e, q]);
          both(1, col);
        }
      }
    }
    if (at && to && (on || eye3.mode !== 'cam')) {
      c.setLineDash([4, 4]);
      line([at.p, to.p]);
      both(1, col);
      c.setLineDash([]);
    }
    if (to && on) cross(to.p, 7, col);
    if (at) {
      const [x, y] = at.p;
      if (L.type === 'light') {
        const a = getVal(L, 'lcol');
        ci([x, y], 6, `rgb(${a.slice(0, 3).map((v) => Math.round(v * 255))})`, col);
        c.beginPath();
        for (let i = 0; i < 8; i++) {
          const t = (i * Math.PI) / 4;
          c.moveTo(x + Math.cos(t) * 9, y + Math.sin(t) * 9);
          c.lineTo(x + Math.cos(t) * 13, y + Math.sin(t) * 13);
        }
        both(1.5, col);
      } else ci([x, y], 5, '#fff', col);
    }
  }
}
function gripDrag(C, L, g, p0) {
  const cam = camera(C, S.time),
    depth = m4.p(cam.M, ...g.w)[3],
    k = depth / cam.zoom / z,
    pw = parentWorld(L, C, S.time),
    inv = pw ? m4.inv(pw) : null,
    v0 = [...getRaw(L, g.path)];
  let done = false;
  return {
    move(e, p) {
      const dx = (p[0] - p0[0]) * k,
        dy = (p[1] - p0[1]) * k;
      if (!done && Math.hypot(p[0] - p0[0], p[1] - p0[1]) < 3) return;
      done = true;
      let d = [0, 1, 2].map((i) => cam.r[i] * dx + cam.d[i] * dy);
      if (e.shiftKey && cam.f) d = cam.f.map((f) => -f * dy);
      if (inv) {
        const a = m4.p(inv, ...d),
          b = m4.p(inv, 0, 0, 0);
        d = [0, 1, 2].map((i) => a[i] - b[i]);
      }
      setVal(
        L,
        g.path,
        v0.map((v, i) => Math.round((v + d[i]) * 10) / 10),
      );
      live();
    },
    end() {
      if (done) commit();
    },
  };
}

/* ---------- pointer ---------- */
let mk = null;
const live = () => bus.emit('edit');
function pointer() {
  const ps = new Map();
  let act = null,
    pinch = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    ps.set(e.pointerId, local(e));
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      /* gone */
    }
    if (ps.size === 2) {
      act?.end?.(e, false);
      act = null;
      const [a, b] = [...ps.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      return;
    }
    if (ps.size === 1) act = down(e, local(e));
  });
  stage.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (!ps.has(e.pointerId)) {
      hover(e, p);
      return;
    }
    ps.set(e.pointerId, p);
    if (pinch && ps.size === 2) {
      const [a, b] = [...ps.values()],
        m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      setZoom((pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1])) / Math.max(pinch.d, 1), ...m);
      view.px += m[0] - pinch.m[0];
      view.py += m[1] - pinch.m[1];
      pinch.m = m;
      return;
    }
    act?.move?.(e, p);
  });
  const up = (e) => {
    if (!ps.delete(e.pointerId)) return;
    if (pinch) {
      if (!ps.size) pinch = null;
      return;
    }
    const a = act;
    act = null;
    a?.end?.(e, true);
    snapL = [];
    redraw();
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
}
function hover(e, p) {
  extra.hover?.(p);
  if (player.playing || e.pointerType !== 'mouse') return;
  let cur = '';
  const onG = !picking && extra.over?.(comp(), p, A);
  if (onG) {
    stage.style.cursor = onG;
    return;
  }
  if (picking) cur = 'crosshair';
  else if (S.tool === 'hand') cur = 'grab';
  else if (S.tool !== 'select') cur = 'crosshair';
  else {
    const L = sel1();
    if (L && placed(L) && !L.lock && S.sel.length === 1) {
      const F = frame(comp(), L);
      if (F.ok) {
        const g = grab(F, p, 8);
        cur = g
          ? g.k === 'rot'
            ? 'alias'
            : g.k === 'c'
              ? g.i % 2
                ? 'nesw-resize'
                : 'nwse-resize'
              : g.i % 2
                ? 'ew-resize'
                : 'ns-resize'
          : '';
      }
    }
  }
  stage.style.cursor = cur;
}
const close = (a, b, r) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= r;
function grab(F, p, r) {
  if (close(knob(F), p, r)) return { k: 'rot' };
  for (let i = 0; i < 4; i++) if (close(F.q[i], p, r)) return { k: 'c', i };
  for (let i = 0; i < 4; i++) if (close(F.mid[i], p, r)) return { k: 'e', i };
  return null;
}
const inside = (b, p) => p && p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
function under(C, x, y, sel) {
  const solo = C.layers.some((l) => l.solo),
    ok = (l) =>
      ((visual(l) && l.type !== 'adjust') || l.type === 'null') &&
      l.on &&
      !l.lock &&
      (!solo || l.solo) &&
      S.time >= l.ip &&
      S.time < l.op;
  const ls = C.layers.filter(ok).filter((l) => inside(bounds(l, C), hit(l, C, S.time, x, y)));
  if (sel && ls.some((l) => S.sel.includes(l.id))) return ls.find((l) => S.sel.includes(l.id));
  return ls.find((l) => l.type !== 'solid' || l.w < C.w || l.h < C.h) || ls[0] || null;
}

export function pickColour(f) {
  picking = { colour: f };
  toast(T('pickHint'));
}
export function pickPoint(f) {
  picking = { point: f };
  toast(T('pointHint'));
}
export function selectLayer(id, add) {
  if (add) S.sel = S.sel.includes(id) ? S.sel.filter((i) => i !== id) : [...S.sel, id];
  else S.sel = id ? [id] : [];
  S.fx = S.mask = null;
  S.prop = null;
  bus.emit('select');
}

function down(e, p) {
  const C = comp(),
    [x, y] = un(...p),
    L = sel1(),
    r = touchy(e);
  {
    const g = !picking && extra.rule?.(C, p, A);
    if (g) return g;
  }
  if (picking) {
    const q = picking;
    picking = null;
    if (q.point) {
      q.point([x, y]);
      return null;
    }
    const gl = R.G.gl,
      a = new Uint8Array(4),
      kx = cv.width / C.w;
    R.draw(C, S.time, cv.width, cv.height, {});
    gl.readPixels(
      clamp(Math.floor(x * kx), 0, cv.width - 1),
      clamp(cv.height - 1 - Math.floor(y * kx), 0, cv.height - 1),
      1,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      a,
    );
    q.colour([a[0] / 255, a[1] / 255, a[2] / 255, 1]);
    return null;
  }
  if (eye3.mode !== 'cam' && (S.tool === 'hand' || e.button === 1) && !e.shiftKey) {
    const cam = camera(C, S.time),
      c0 = eye3.c || [C.w / 2, C.h / 2, 0],
      k = cam.ortho ? 1 / cam.zoom / z : m4.p(cam.M, ...c0)[3] / cam.zoom / z;
    return {
      move(ev, n) {
        eye3.c = c0.map((v, i) => v - (cam.r[i] * (n[0] - p[0]) + cam.d[i] * (n[1] - p[1])) * k);
        redraw();
      },
      end() {},
    };
  }
  if (S.tool === 'hand' || e.button === 1 || view.space) {
    let q = p;
    if (view.zoom === 'fit') view.zoom = z;
    return {
      move(ev, n) {
        view.px += n[0] - q[0];
        view.py += n[1] - q[1];
        q = n;
        redraw();
      },
      end() {},
    };
  }
  if (S.tool === 'pen') return penDown(C, e, p, x, y);
  if (extra[S.tool]?.down) return extra[S.tool].down(C, e, p, x, y, A);
  {
    const f = L && !L.lock && S.tool === 'select' && L.fx.find((f) => f.id === S.fx && f.on);
    if (f && f.type === 'puppet' && placed(L)) {
      const H = plane(toComp(L, C, S.time));
      if (f.pins.some((q) => close(st(applyH(H, ...getVal(L, `pin:${q.id}:pos`))), p, r + 3)))
        return extra.pin.down(C, e, p, x, y, A);
    }
    if (f && extra['pick_' + f.type]?.(C, L, f, e, p, A)) return null;
  }
  if (['rect', 'ellipse', 'poly', 'star'].includes(S.tool)) return draw(C, L, x, y);
  if (S.tool === 'text') {
    const n = addLayer(newLayer('text', C, { p: { position: [x, y, 0] } }));
    commit();
    S.tool = 'select';
    bus.emit('tool');
    bus.emit('select');
    bus.emit('edittext', n);
    return null;
  }
  for (const l of [L, ...C.layers])
    if (
      l &&
      !l.lock &&
      l.on &&
      (l.type === 'light' || l.type === 'camera') &&
      (l === L || l.type === 'light' || eye3.mode !== 'cam') &&
      S.time >= l.ip &&
      S.time < l.op
    )
      for (const g of grips(C, l))
        if ((g.path === 'position' || l === L) && close(g.p, p, r + 4)) {
          if (l !== L) selectLayer(l.id);
          return gripDrag(C, l, g, p);
        }
  if (L && !L.lock && S.sel.length === 1) {
    if (L.type === 'camera' && eye3.mode === 'cam') return orbit(C, L, e);
    const H = placed(L) ? plane(toComp(L, C, S.time)) : null,
      inv = H && invH(H);
    if (H)
      for (const q of fxPoints(L))
        if (close(st(applyH(H, ...getVal(L, q.path))), p, r + 4))
          return {
            move(ev, n) {
              const v = applyH(inv, ...un(...n));
              setVal(L, q.path, [v[0], v[1]]);
              live();
            },
            end: () => commit(),
          };
    if (editing(L)) {
      const h3 = pathH(L, C),
        i3 = invH(h3),
        g = i3 && vertex(C, L, p, r, h3, i3, e);
      if (g) return g;
    }
    const m = L.p.position?.k?.length > 1 && motionGrab(C, L, p, r, e);
    if (m) return m;
    if (!placed(L)) {
      /* nothing to grab */
    } else if (S.tool === 'anchor') return anchor(C, L, inv);
    if (placed(L) && !editing(L)) {
      const F = frame(C, L);
      if (F.ok) {
        if (e.altKey && close(F.anchor, p, r)) return anchor(C, L, inv);
        const g = grab(F, p, r);
        if (g) return g.k === 'rot' ? rotate(C, L, F, p) : resize(C, L, F, g, inv);
      }
    }
  }
  {
    const g = extra.guide?.(C, p, A);
    if (g) return g;
  }
  const u = under(C, x, y, !e.shiftKey);
  if (!u) {
    if (L?.type === 'camera' && eye3.mode === 'cam') return orbit(C, L, e);
    if (!e.shiftKey && S.sel.length) return { move() {}, end: () => selectLayer(null) };
    return null;
  }
  if (e.shiftKey) {
    selectLayer(u.id, true);
    return null;
  }
  if (!S.sel.includes(u.id)) selectLayer(u.id);
  return move(C, p);
}
/* Drag delta in composition pixels -> delta in the space the position property lives in. */
function toParent(C, L) {
  const pw = parentWorld(L, C, S.time),
    inv = pw ? m4.inv(pw) : null,
    lin = (x, y, w) => {
      if (!inv) return [x, y, w];
      const a = m4.p(inv, x, y, w),
        b = m4.p(inv, 0, 0, 0);
      return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    };
  if (!L.d3) return (dx, dy) => lin(dx, dy, 0);
  const cam = camera(C, S.time),
    a = getVal(L, 'anchor'),
    w = m4.p(toComp(L, C, S.time), a[0], a[1], a[2] || 0)[3],
    k = w / cam.zoom,
    rr = cam.r || [1, 0, 0],
    dd = cam.d || [0, 1, 0];
  return (dx, dy) => lin(...[0, 1, 2].map((i) => rr[i] * dx * k + dd[i] * dy * k));
}
function move(C, p0) {
  const ids = S.sel,
    up = (l) => {
      let q = l.parent && layer(l.parent, C);
      while (q) {
        if (ids.includes(q.id)) return true;
        q = q.parent && layer(q.parent, C);
      }
      return false;
    };
  const ls = selLayers()
    .filter((l) => !l.lock && l.p.position && !up(l))
    .map((L) => ({ L, v: [...getRaw(L, 'position')], f: toParent(C, L) }));
  let done = false;
  const one = ls.length === 1 && !ls[0].L.d3 ? frame(C, ls[0].L) : null;
  const xs = one?.ok
    ? (() => {
        const q = one.q.map((p) => un(...p)),
          a = q.map((p) => p[0]),
          b = q.map((p) => p[1]);
        return {
          x: [Math.min(...a), (Math.min(...a) + Math.max(...a)) / 2, Math.max(...a)],
          y: [Math.min(...b), (Math.min(...b) + Math.max(...b)) / 2, Math.max(...b)],
        };
      })()
    : null;
  return {
    move(e, p) {
      let dx = (p[0] - p0[0]) / z,
        dy = (p[1] - p0[1]) / z;
      if (!done && Math.hypot(p[0] - p0[0], p[1] - p0[1]) < 4) return;
      done = true;
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      snapL = [];
      if (xs && S.snap && !e.ctrlKey && !e.metaKey)
        for (const [ax, w] of [
          ['x', C.w],
          ['y', C.h],
        ]) {
          let b = 7 / z,
            g = null;
          for (const s of xs[ax])
            for (const t of [0, w / 2, w, ...(extra.stops?.(C, ax, s + (ax === 'x' ? dx : dy)) || [])]) {
              const d = t - s - (ax === 'x' ? dx : dy);
              if (Math.abs(d) < b) {
                b = Math.abs(d);
                g = [d, t];
              }
            }
          if (g) {
            if (ax === 'x') dx += g[0];
            else dy += g[0];
            snapL.push({ [ax]: g[1] });
          }
        }
      for (const q of ls) {
        const d = q.f(dx, dy);
        setVal(
          q.L,
          'position',
          q.v.map((v, i) => Math.round((v + (d[i] || 0)) * 100) / 100),
        );
      }
      live();
    },
    end() {
      if (done) commit();
    },
  };
}
function resize(C, L, F, g, inv) {
  const [x0, y0, x1, y1] = F.b,
    H =
      g.k === 'c'
        ? [
            [x0, y0],
            [x1, y0],
            [x1, y1],
            [x0, y1],
          ][g.i]
        : [
            [(x0 + x1) / 2, y0],
            [x1, (y0 + y1) / 2],
            [(x0 + x1) / 2, y1],
            [x0, (y0 + y1) / 2],
          ][g.i],
    a = getVal(L, 'anchor'),
    s = [...getRaw(L, 'scale')],
    d = [H[0] - a[0], H[1] - a[1]];
  if (!inv) return null;
  return {
    move(e, p) {
      const q = applyH(inv, ...un(...p)),
        v = [q[0] - a[0], q[1] - a[1]];
      let fx = Math.abs(d[0]) > 1e-3 ? v[0] / d[0] : 1,
        fy = Math.abs(d[1]) > 1e-3 ? v[1] / d[1] : 1;
      if (g.k === 'c' && !e.shiftKey) fx = fy = (v[0] * d[0] + v[1] * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1);
      if (g.k === 'e') g.i % 2 ? (fy = 1) : (fx = 1);
      const r = (k) => Math.round(k * 10) / 10;
      setVal(L, 'scale', [r(s[0] * fx), r(s[1] * fy), s[2] ?? 100]);
      live();
    },
    end: () => commit(),
  };
}
function rotate(C, L, F, p) {
  const a = F.anchor,
    t0 = Math.atan2(p[1] - a[1], p[0] - a[0]),
    r0 = getRaw(L, 'rotation'),
    M = F.M,
    sg = Math.sign((M[0] * M[5] - M[1] * M[4]) * Math.sign(getVal(L, 'scale')[0] * getVal(L, 'scale')[1] || 1)) || 1;
  let last = t0,
    sum = 0;
  return {
    move(e, q) {
      const t = Math.atan2(q[1] - a[1], q[0] - a[0]);
      let d = t - last;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      sum += d;
      last = t;
      let v = r0 + (sum / D2R) * sg;
      if (e.shiftKey) v = Math.round(v / 15) * 15;
      setVal(L, 'rotation', Math.round(v * 10) / 10);
      live();
    },
    end: () => commit(),
  };
}
function anchor(C, L, inv) {
  if (!inv) return null;
  const M = m4.mul(m4.id(), world(L, C, S.time)),
    pw = parentWorld(L, C, S.time),
    pi = pw ? m4.inv(pw) : m4.id(),
    v0 = getVal(L, 'anchor'),
    p0 = [...getRaw(L, 'position')],
    at = (a) => m4.p(m4.mul(pi, M), a[0], a[1], L.d3 ? a[2] || 0 : 0),
    q0 = at(v0);
  let was = [0, 0, 0];
  return {
    move(e, p) {
      const q = applyH(inv, ...un(...p)),
        a = [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10, v0[2] || 0],
        n = at(a);
      if (L.p.anchor.k) setVal(L, 'anchor', a);
      else L.p.anchor.v = a;
      const d = [0, 1, 2].map((i) => n[i] - q0[i]);
      if ((L.p.position.k || L.sep) && !L.p.anchor.k) {
        shiftPos(
          L,
          d.map((x, i) => x - (was[i] || 0)),
        );
        was = d;
      } else
        setVal(
          L,
          'position',
          p0.map((x, i) => x + d[i]),
        );
      live();
    },
    end() {
      commit();
    },
  };
}
export function centreAnchor(L) {
  if (!placed(L)) return;
  const C = comp(),
    b = bounds(L, C),
    M = world(L, C, S.time),
    pw = parentWorld(L, C, S.time),
    m = m4.mul(pw ? m4.inv(pw) : m4.id(), M),
    a = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 0],
    n = m4.p(m, ...a),
    o = getVal(L, 'anchor'),
    q = m4.p(m, o[0], o[1], o[2] || 0),
    d = [n[0] - q[0], n[1] - q[1], L.d3 ? n[2] - q[2] : 0];
  if (L.p.anchor.k) return;
  L.p.anchor.v = a;
  shiftPos(L, d);
}

/* Dragging with a camera selected orbits it; with Shift it slides. */
function orbit(C, L, e0) {
  const e = [...getRaw(L, 'position')],
    t = [...getRaw(L, 'poi')],
    cam = camera(C, S.time),
    v = e.map((x, i) => x - t[i]),
    rad = Math.hypot(...v),
    yaw = Math.atan2(v[0], -v[2]),
    pit = Math.asin(clamp(v[1] / rad, -1, 1));
  let q = local(e0),
    d = [0, 0],
    done = false;
  return {
    move(ev, p) {
      d = [p[0] - q[0], p[1] - q[1]];
      if (!done && Math.hypot(...d) < 3) return;
      done = true;
      if (ev.shiftKey) {
        const k = rad / cam.zoom / z,
          m = [0, 1, 2].map((i) => -(cam.r[i] * d[0] + cam.d[i] * d[1]) * k);
        setVal(
          L,
          'position',
          e.map((x, i) => x + m[i]),
        );
        setVal(
          L,
          'poi',
          t.map((x, i) => x + m[i]),
        );
      } else {
        const Y = yaw - d[0] * 0.006,
          X = clamp(pit - d[1] * 0.006, -1.5, 1.5);
        setVal(
          L,
          'position',
          [
            t[0] + rad * Math.cos(X) * Math.sin(Y),
            t[1] + rad * Math.sin(X),
            t[2] - rad * Math.cos(X) * Math.cos(Y),
          ].map((x) => Math.round(x * 10) / 10),
        );
      }
      live();
    },
    end() {
      if (done) commit();
    },
  };
}
function motionGrab(C, L, p, r, e) {
  const f = spots(C, L),
    P = L.p.position,
    conv = toParent(C, L),
    start = p,
    act = (get, set) => {
      const v = get();
      return {
        move(ev, n) {
          const d = conv((n[0] - start[0]) / z, (n[1] - start[1]) / z);
          set(
            v.map((x, i) => x + (d[i] || 0)),
            ev,
          );
          live();
        },
        end: () => commit(),
      };
    };
  for (const k of P.k)
    for (const w of ['to', 'ti'])
      if (k[w] && close(f(k.v.map((x, i) => x + (k[w][i] || 0))), p, r))
        return act(
          () => [...k[w]],
          (v, ev) => {
            k[w] = v;
            const o = w === 'to' ? 'ti' : 'to';
            if (k[o] && !ev.altKey) k[o] = v.map((x) => -x);
          },
        );
  for (const k of P.k)
    if (close(f(k.v), p, r)) {
      S.keys = new Set([k.id]);
      bus.emit('keys');
      if (e.altKey)
        return act(
          () => [0, 0, 0],
          (v) => {
            k.to = v;
            k.ti = v.map((x) => -x);
          },
        );
      if (Math.abs(k.t + L.st - S.time) < 0.5 / C.fps) return null;
      return act(
        () => [...k.v],
        (v) => (k.v = v),
      );
    }
  return null;
}

/* ---------- bezier paths: masks and pen shapes ---------- */
export const pathKey = () =>
  S.mask === 'path' ? 'path' : sel1() && vecItem(sel1()) ? `vec:${S.mask}:path` : `mask:${S.mask}:path`;
function vertex(C, L, p, r, H, inv, e) {
  const key = pathKey(),
    P = copy(getVal(L, key));
  if (!P) return null;
  const g = (q) => st(applyH(H, ...q)),
    put = () => {
      setVal(L, key, P);
      live();
    };
  for (let i = 0; i < P.v.length; i++)
    for (const w of ['o', 'i'])
      if (Math.hypot(...P[w][i]) > 0.01 && close(g([P.v[i][0] + P[w][i][0], P.v[i][1] + P[w][i][1]]), p, r)) {
        vsel = i;
        return {
          move(ev, n) {
            const q = applyH(inv, ...un(...n)),
              d = [q[0] - P.v[i][0], q[1] - P.v[i][1]],
              o = w === 'o' ? 'i' : 'o';
            P[w][i] = d;
            if (!ev.altKey) {
              const l = Math.hypot(...P[o][i]) || 0,
                k = Math.hypot(...d) || 1;
              P[o][i] = [(-d[0] / k) * l, (-d[1] / k) * l];
            }
            put();
          },
          end: () => commit(),
        };
      }
  for (let i = 0; i < P.v.length; i++)
    if (close(g(P.v[i]), p, r)) {
      vsel = i;
      redraw();
      if (e.altKey)
        return {
          move(ev, n) {
            const q = applyH(inv, ...un(...n)),
              d = [q[0] - P.v[i][0], q[1] - P.v[i][1]];
            P.o[i] = d;
            P.i[i] = [-d[0], -d[1]];
            put();
          },
          end: () => commit(),
        };
      const v = [...P.v[i]];
      let done = false;
      return {
        move(ev, n) {
          const q = applyH(inv, ...un(...n));
          done = true;
          P.v[i] = [q[0], q[1]];
          put();
        },
        end: () => done && commit(),
      };
    }
  // A click on the outline adds a point there; a drag inside moves the whole path.
  const q = applyH(inv, ...un(...p)),
    segs = pathSegs(P);
  let best = null;
  segs.forEach((s, i) => {
    for (let k = 0; k <= 24; k++) {
      const t = k / 24,
        u = 1 - t,
        w = [0, 1].map((a) => u ** 3 * s[0][a] + 3 * u * u * t * s[1][a] + 3 * u * t * t * s[2][a] + t ** 3 * s[3][a]),
        d = Math.hypot(...[0, 1].map((a) => g(w)[a] - p[a]));
      if (d < r && (!best || d < best.d)) best = { d, i, t, w };
    }
  });
  if (best && best.t > 0.02 && best.t < 0.98) {
    const s = segs[best.i],
      t = best.t,
      l = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
      a = l(s[0], s[1]),
      b = l(s[1], s[2]),
      d = l(s[2], s[3]),
      m = l(a, b),
      n = l(b, d),
      f = l(m, n),
      j = (best.i + 1) % P.v.length;
    P.o[best.i] = [a[0] - s[0][0], a[1] - s[0][1]];
    P.i[j] = [d[0] - s[3][0], d[1] - s[3][1]];
    P.v.splice(best.i + 1, 0, f);
    P.i.splice(best.i + 1, 0, [m[0] - f[0], m[1] - f[1]]);
    P.o.splice(best.i + 1, 0, [n[0] - f[0], n[1] - f[1]]);
    vsel = best.i + 1;
    put();
    commit();
    return { move() {}, end() {} };
  }
  const pp = new Path2D();
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  segs.forEach((s, i) => {
    if (!i) pp.moveTo(...s[0]);
    pp.bezierCurveTo(...s[1], ...s[2], ...s[3]);
  });
  const inn = c.isPointInPath(pp, q[0], q[1]);
  c.restore();
  if (!inn) return null;
  const v = P.v.map((x) => [...x]);
  let done = false;
  vsel = -1;
  return {
    move(ev, n) {
      const w = applyH(inv, ...un(...n));
      done = true;
      P.v = v.map((x) => [x[0] + w[0] - q[0], x[1] + w[1] - q[1]]);
      put();
    },
    end: () => done && commit(),
  };
}
export function deleteVertex() {
  const L = sel1();
  if (!L || !editing(L) || vsel < 0) return false;
  const P = copy(getVal(L, pathKey()));
  if (P.v.length <= 2) return false;
  for (const k of ['v', 'i', 'o']) P[k].splice(vsel, 1);
  vsel = -1;
  setVal(L, pathKey(), P);
  commit();
  return true;
}
function dbl(e) {
  const p = local(e),
    C = comp(),
    L = sel1();
  if (pen) return endPen();
  if (S.tool !== 'select') return;
  if (L && editing(L)) {
    const H = pathH(L, C),
      P = copy(getVal(L, pathKey())),
      i = P.v.findIndex((v) => close(st(applyH(H, ...v)), p, 10));
    if (i >= 0) {
      const n = P.v.length,
        a = P.v[(i + n - 1) % n],
        b = P.v[(i + 1) % n];
      if (Math.hypot(...P.o[i]) + Math.hypot(...P.i[i]) > 0.01) {
        P.o[i] = [0, 0];
        P.i[i] = [0, 0];
      } else {
        const d = [(b[0] - a[0]) / 5, (b[1] - a[1]) / 5];
        P.o[i] = d;
        P.i[i] = [-d[0], -d[1]];
      }
      setVal(L, pathKey(), P);
      commit();
    }
    return;
  }
  const u = under(C, ...un(...p), true);
  if (!u) return;
  if (u.type === 'text') bus.emit('edittext', u);
  else if (u.type === 'comp') bus.emit('opencomp', u.src);
  else if (u.type === 'shape' && u.sh.kind === 'path') {
    S.mask = 'path';
    bus.emit('select2');
    redraw();
  } else if (isTree(u)) {
    let q = null;
    eachItem(u.items, (i) => {
      if (i.t === 'sh' && !q) q = i;
    });
    if (q) {
      S.mask = q.id;
      bus.emit('select2');
      redraw();
    }
  }
}
function draw(C, L, x, y) {
  const tool = S.tool;
  mk = { a: [x, y], b: [x, y] };
  return {
    move(e, p) {
      let [u, v] = un(...p);
      if (e.shiftKey) {
        const d = Math.max(Math.abs(u - x), Math.abs(v - y));
        u = x + d * Math.sign(u - x || 1);
        v = y + d * Math.sign(v - y || 1);
      }
      mk.b = [u, v];
      redraw();
    },
    end() {
      let [x0, y0] = mk.a,
        [x1, y1] = mk.b;
      mk = null;
      if (Math.hypot(x1 - x0, y1 - y0) < 6 / z) {
        const s = Math.min(C.w, C.h) * 0.3;
        x0 = x - s / 2;
        y0 = y - s / 2;
        x1 = x + s / 2;
        y1 = y + s / 2;
      }
      if (x0 > x1) [x0, x1] = [x1, x0];
      if (y0 > y1) [y0, y1] = [y1, y0];
      const w = x1 - x0,
        hh = y1 - y0;
      if (view.asMask) {
        if (!L || !visual(L)) {
          toast(T('maskNeeds'));
          return;
        }
        const inv = invH(plane(toComp(L, C, S.time)));
        if (!inv) return;
        const P =
          tool === 'rect'
            ? rectPath(x0, y0, w, hh)
            : tool === 'ellipse'
              ? ellPath(x0, y0, w, hh)
              : polyPath(tool, x0, y0, w, hh, tool === 'poly' ? 6 : 5);
        const q = { c: true, v: P.v.map((v) => applyH(inv, ...v).slice(0, 2)), i: [], o: [] };
        for (const k of ['i', 'o'])
          q[k] = P[k].map((d, i) => {
            const a = applyH(inv, P.v[i][0] + d[0], P.v[i][1] + d[1]);
            return [a[0] - q.v[i][0], a[1] - q.v[i][1]];
          });
        const m = newMask(q);
        L.masks.push(m);
        S.mask = m.id;
      } else {
        const n = addLayer(
          newLayer('shape', C, {
            sh: { kind: tool },
            p: {
              size: [Math.round(w), Math.round(hh)],
              position: [Math.round(x0 + w / 2), Math.round(y0 + hh / 2), 0],
              points: tool === 'poly' ? 6 : 5,
            },
          }),
        );
        S.sel = [n.id];
      }
      S.tool = 'select';
      commit();
      bus.emit('tool');
      bus.emit('select2');
    },
  };
}
function penDown(C, e, p, x, y) {
  if (!pen) {
    const L = sel1();
    if (view.asMask && !(L && visual(L))) {
      toast(T('maskNeeds'));
      return null;
    }
    if (view.asMask) pen = { L, mask: true, path: { c: false, v: [], i: [], o: [] } };
    else {
      const n = newLayer('shape', C, {
        sh: { kind: 'path', fill: 'none', stroke: true },
        p: { path: { c: false, v: [], i: [], o: [] } },
      });
      pen = { L: n, path: n.p.path.v, fresh: true };
      toast(T('penHint'));
    }
  }
  const H = plane(toComp(pen.L, C, S.time)),
    inv = invH(H),
    P = pen.path,
    q = applyH(inv, x, y);
  if (P.v.length > 2 && close(st(applyH(H, ...P.v[0])), p, touchy(e) + 3)) {
    P.c = true;
    return {
      move(ev, n) {
        const w = applyH(inv, ...un(...n));
        P.i[0] = [P.v[0][0] - w[0], P.v[0][1] - w[1]];
        redraw();
      },
      end: endPen,
    };
  }
  const i = P.v.push([q[0], q[1]]) - 1;
  P.i.push([0, 0]);
  P.o.push([0, 0]);
  redraw();
  return {
    move(ev, n) {
      const w = applyH(inv, ...un(...n)),
        d = [w[0] - q[0], w[1] - q[1]];
      if (Math.hypot(...d) * z < 4) return;
      P.o[i] = d;
      P.i[i] = [-d[0], -d[1]];
      redraw();
    },
    end() {},
  };
}
export function endPen() {
  if (!pen) return false;
  const q = pen;
  pen = null;
  if (q.path.v.length < 2) {
    redraw();
    return true;
  }
  if (q.mask) {
    q.path.c = true;
    const m = newMask(q.path);
    q.L.masks.push(m);
    S.mask = m.id;
  } else {
    const L = q.L;
    if (q.path.c) {
      L.sh.fill = 'solid';
      L.sh.stroke = false;
    }
    addLayer(L);
    centreAnchor(L);
    S.mask = 'path';
  }
  S.tool = 'select';
  commit();
  bus.emit('tool');
  bus.emit('select2');
  return true;
}
export const penActive = () => !!pen;
function wheel(e) {
  e.preventDefault();
  if ((e.shiftKey || e.altKey) && extra.wheel?.(e)) return;
  if (eye3.mode !== 'cam' && !e.ctrlKey) {
    eye3.k = clamp(eye3.k * Math.exp(-e.deltaY * 0.0016), 0.005, 40);
    redraw();
    return;
  }
  const L = sel1();
  if (L?.type === 'camera' && !e.ctrlKey) {
    const p = getRaw(L, 'position'),
      t = getRaw(L, 'poi'),
      k = Math.exp(e.deltaY * 0.0012);
    setVal(
      L,
      'position',
      p.map((x, i) => Math.round((t[i] + (x - t[i]) * k) * 10) / 10),
    );
    live();
    clearTimeout(wheel.t);
    wheel.t = setTimeout(commit, 400);
    return;
  }
  setZoom(z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), ...local(e));
}
