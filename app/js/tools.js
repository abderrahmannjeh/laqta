// Tools that work on the selected layer in the picture: puppet pins, brush, clone stamp, eraser, roto brush, and picking solved points.
import {
  S,
  bus,
  comp,
  sel1,
  layer,
  newLayer,
  newFx,
  addLayer,
  commit,
  setVal,
  getVal,
  toComp,
  visual,
  placed,
  PIN,
  newKey,
  eye3,
} from './model.js';
import { bounds } from './render.js';
import { extra, redraw } from './viewer.js';
import { meshFor, solve, outlineOf } from './puppet.js';
import { frameAt } from './matte.js';
import { onion, celAt } from './onion.js';
import { rotoFrame } from './roto.js';
import { plane, applyH, invH, uid, clamp, m4, snapT, css } from './util.js';
import { toast, tok } from './widgets.js';
import { T, words } from './text.js';

words({
  pickLayer: 'Select a layer first',
  cloneSrc: 'Alt-click the place to copy from first',
  pinHint: 'Click the layer to add pins, then drag them. Pins are animated from the start.',
  pinEmpty: 'This layer has nothing visible to bend here',
});
export const kit = {
  size: 40,
  hard: 80,
  op: 100,
  col: [1, 0.36, 0.3, 1],
  dur: 'all',
  frames: 12,
  cel: 2,
  onion: true,
  on: 1,
  pin: 'pos',
  bg: false,
  src: null,
  off: null,
  sel: null,
};
export const PAINT = ['brush', 'stamp', 'eraser'];
let R = null,
  hover = null;
export const mountTools = (r) => {
  R = r;
};
const H = (L) => plane(toComp(L, comp(), S.time)),
  near = (a, b, r) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= r;
export const fxOf = (L, type) =>
  L?.fx.find((f) => f.type === type && f.id === S.fx) || L?.fx.find((f) => f.type === type);
const pick = () => {
  const L = sel1();
  if (L && visual(L) && L.type !== 'adjust' && L.type !== 'model' && !L.lock) return L;
  toast(T('pickLayer'));
  return null;
};

/* ---------- puppet ---------- */
export const pinsAt = (L, f, t = S.time) =>
  f.pins.map((q) => {
    const o = { id: q.id, kind: q.kind, rest: q.rest };
    for (const d of PIN[q.kind]) o[d.k] = getVal(L, `pin:${q.id}:${d.k}`, t);
    return o;
  });
export const meshOf = (f) => f.out && meshFor(f.out, f.p.tri.v, f.p.grow.v);
/* Read the layer's outline from the picture as it is now. */
export function readOutline(L, f) {
  const C = comp(),
    b = bounds(L, C),
    w = b[2] - b[0],
    h = b[3] - b[1],
    k = Math.min(1, 700 / Math.max(w, h)),
    W = Math.max(8, Math.round(w * k)),
    HH = Math.max(8, Math.round(h * k)),
    p = R.picture(C, L, S.time, W, HH, { masks: L.masks }),
    a = new Uint8Array(W * HH);
  for (let i = 0; i < a.length; i++) a[i] = p.px[i * 4 + 3];
  f.out = outlineOf(a, W, HH, W / w, b[0], b[1]);
  return f.out.length > 0;
}
/* A place on the bent layer -> the same place on the flat one. */
function unbend(M, V, q) {
  const { T: tr, v } = M;
  for (let i = tr.length - 3; i >= 0; i -= 3) {
    const a = tr[i] * 2,
      b = tr[i + 1] * 2,
      c = tr[i + 2] * 2,
      d = (V[b + 1] - V[c + 1]) * (V[a] - V[c]) + (V[c] - V[b]) * (V[a + 1] - V[c + 1]);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((V[b + 1] - V[c + 1]) * (q[0] - V[c]) + (V[c] - V[b]) * (q[1] - V[c + 1])) / d,
      w = ((V[c + 1] - V[a + 1]) * (q[0] - V[c]) + (V[a] - V[c]) * (q[1] - V[c + 1])) / d,
      z = 1 - u - w;
    if (u >= -0.001 && w >= -0.001 && z >= -0.001)
      return [u * v[a] + w * v[b] + z * v[c], u * v[a + 1] + w * v[b + 1] + z * v[c + 1]];
  }
  return null;
}
extra.pin = {
  down(C, e, p, x, y, A) {
    const L = pick();
    if (!L) return null;
    let f = fxOf(L, 'puppet');
    const M = H(L),
      inv = invH(M);
    if (!inv) return null;
    const q = applyH(inv, x, y);
    if (f) {
      const ps = pinsAt(L, f);
      for (const i of ps.keys()) {
        const o = ps[ps.length - 1 - i];
        if (!near(A.st(applyH(M, ...o.pos)), p, e.pointerType === 'touch' ? 22 : 10)) continue;
        S.fx = f.id;
        kit.sel = o.id;
        bus.emit('select2');
        if (e.altKey) {
          f.pins = f.pins.filter((z) => z.id !== o.id);
          kit.sel = null;
          commit();
          return null;
        }
        let done = false;
        return {
          move(ev, n) {
            if (!done && Math.hypot(n[0] - p[0], n[1] - p[1]) < 3) return;
            done = true;
            const w = applyH(inv, ...A.un(...n));
            setVal(L, `pin:${o.id}:pos`, [w[0], w[1]]);
            A.live();
          },
          end() {
            if (done) commit();
          },
        };
      }
    }
    const fresh = !f;
    if (fresh) {
      f = newFx('puppet', L, C);
      if (!readOutline(L, f)) {
        toast(T('pinEmpty'), 'bad');
        return null;
      }
    }
    const Me = meshOf(f),
      V = f.pins.length ? solve(Me, pinsAt(L, f)) : Me?.v,
      r = Me && unbend(Me, V, q);
    if (!r) return null;
    if (fresh) {
      L.fx.unshift(f);
      toast(T('pinHint'));
    }
    const o = {
      id: uid(),
      kind: kit.pin,
      name: `${{ pos: 'Pin', adv: 'Bend', starch: 'Starch', over: 'Overlap' }[kit.pin]} ${f.pins.length + 1}`,
      rest: r.map((v) => +v.toFixed(2)),
      p: {},
    };
    for (const d of PIN[kit.pin])
      o.p[d.k] = { v: d.k === 'pos' ? [q[0], q[1]] : d.k === 'ext' ? Math.round(Me.h * 3) : d.d };
    o.p.pos.k = [newKey(snapT(S.time, C.fps) - L.st, [q[0], q[1]], PIN.pos[0])];
    f.pins.push(o);
    S.fx = f.id;
    kit.sel = o.id;
    commit();
    let done = false;
    return {
      move(ev, n) {
        if (!done && Math.hypot(n[0] - p[0], n[1] - p[1]) < 5) return;
        done = true;
        const w = applyH(inv, ...A.un(...n));
        setVal(L, `pin:${o.id}:pos`, [w[0], w[1]]);
        A.live();
      },
      end() {
        if (done) commit();
      },
    };
  },
};
/* Shown while the puppet effect is selected, whatever the tool. */
extra.over_puppet = (C, L, f, A) => {
  const M = H(L),
    g = (p) => A.st(applyH(M, p[0], p[1])),
    ps = pinsAt(L, f),
    c = A.c;
  if (f.p.show.v && f.out) {
    const Me = meshOf(f),
      V = solve(Me, ps);
    c.beginPath();
    for (let i = 0; i < Me.T.length; i += 3) {
      const q = [0, 1, 2].map((k) => g([V[Me.T[i + k] * 2], V[Me.T[i + k] * 2 + 1]]));
      c.moveTo(...q[0]);
      c.lineTo(...q[1]);
      c.lineTo(...q[2]);
      c.closePath();
    }
    c.lineWidth = 0.7;
    c.strokeStyle = 'rgba(255,211,77,.7)';
    c.stroke();
  }
  for (const o of ps) {
    const col = { pos: '#ffd34d', adv: '#ff9f45', starch: '#ff6b60', over: '#7db4ff' }[o.kind];
    A.ci(g(o.pos), o.id === kit.sel ? 6.5 : 5, o.id === kit.sel ? col : '#1b1b1d', col);
  }
};

/* ---------- brush, stamp, eraser ---------- */
const stroke = (kind) => (C, e, p, x, y, A) => {
  let L = sel1();
  if (!L || !visual(L) || L.type === 'adjust' || L.type === 'model' || L.lock) {
    if (kind !== 'brush') return (pick(), null);
    L = addLayer(newLayer('solid', C, { name: 'Paint', w: C.w, h: C.h, color: [1, 1, 1, 1] }), C, 0);
    const f = newFx('paint', L, C);
    f.p.clear.v = true;
    L.fx.push(f);
    S.fx = f.id;
  }
  const inv = invH(H(L));
  if (!inv) return null;
  const at = (n) => {
      const q = applyH(inv, ...A.un(...n));
      return [+q[0].toFixed(1), +q[1].toFixed(1)];
    },
    q = applyH(inv, x, y);
  if (kind === 'clone' && e.altKey) {
    kit.src = [q[0], q[1]];
    kit.off = null;
    kit.srcL = L.id;
    redraw();
    return null;
  }
  if (kind === 'clone' && (!kit.src || kit.srcL !== L.id)) {
    toast(T('cloneSrc'));
    return null;
  }
  let f = fxOf(L, 'paint');
  if (!f) {
    f = newFx('paint', L, C);
    L.fx.push(f);
  }
  S.fx = f.id;
  const lt = snapT(S.time, C.fps) - L.st,
    pr = (ev) => (ev.pointerType === 'pen' ? +clamp(ev.pressure * 1.25, 0.1, 1).toFixed(2) : 1),
    s = { id: uid(), k: kind, pts: [...at(p), pr(e)], size: kit.size, hard: kit.hard, op: kit.op, live: 1 };
  if (kind === 'brush') s.col = kit.col.slice(0, 3);
  if (kind === 'clone') {
    kit.off ||= [kit.src[0] - q[0], kit.src[1] - q[1]];
    s.d = kit.off.map((v) => +v.toFixed(1));
  }
  if (kit.dur !== 'all') {
    s.t0 = lt;
    if (kit.dur === 'frame') s.t1 = lt + 1 / C.fps;
    if (kit.dur === 'some') s.t1 = lt + kit.frames / C.fps;
    if (kit.dur === 'write') s.on = kit.on;
    if (kit.dur === 'cel') [s.t0, s.t1] = celAt(L, C, snapT(S.time, C.fps));
  }
  f.strokes.push(s);
  A.live();
  let lp = p;
  return {
    move(ev, n) {
      for (const w of ev.getCoalescedEvents?.() || []) {
        const r = A.local(w);
        if (Math.hypot(r[0] - lp[0], r[1] - lp[1]) < 2.2) continue;
        lp = r;
        s.pts.push(...at(r), pr(w));
      }
      if (Math.hypot(n[0] - lp[0], n[1] - lp[1]) >= 2.2) {
        lp = n;
        s.pts.push(...at(n), pr(ev));
      }
      A.live();
    },
    end() {
      delete s.live;
      if (s.on && s.pts.length > 3) s.on = +Math.max(kit.on, 1 / C.fps).toFixed(3);
      commit();
    },
  };
};
const ring = (A, L, col = '#fff') => {
  if (!hover) return;
  const c = A.c,
    w = (kit.size / 2) * scaleOf(L) * A.z();
  c.beginPath();
  c.arc(hover[0], hover[1], Math.max(w, 1.5), 0, 7);
  A.both(1.2, col);
};
const scaleOf = (L) => {
  if (!L || !placed(L)) return 1;
  const M = toComp(L, comp(), S.time),
    w = Math.abs(M[15]) || 1;
  return Math.sqrt(Math.abs(M[0] * M[5] - M[1] * M[4])) / w;
};
extra.brush = {
  down: stroke('brush'),
  over: (C, L, A) => {
    onion(C, L, A);
    ring(A, L, css(kit.col));
  },
};
extra.eraser = {
  down: stroke('erase'),
  over: (C, L, A) => {
    onion(C, L, A);
    ring(A, L);
  },
};
extra.stamp = {
  down: stroke('clone'),
  over(C, L, A) {
    ring(A, L);
    if (kit.src && L && kit.srcL === L.id && placed(L)) {
      let q = kit.src;
      if (kit.off && hover) {
        const inv = invH(H(L)),
          w = inv && applyH(inv, ...A.un(...hover));
        if (w) q = [w[0] + kit.off[0], w[1] + kit.off[1]];
      }
      const s = A.st(applyH(H(L), ...q)),
        c = A.c;
      c.beginPath();
      c.moveTo(s[0] - 9, s[1]);
      c.lineTo(s[0] + 9, s[1]);
      c.moveTo(s[0], s[1] - 9);
      c.lineTo(s[0], s[1] + 9);
      A.both(1.5, tok('red'));
    }
  },
};
extra.wheel = (e) => {
  if (!PAINT.includes(S.tool) && S.tool !== 'roto') return false;
  kit.size = Math.round(clamp(kit.size * Math.exp(-(e.deltaY || e.deltaX) * 0.002), 1, 1000));
  bus.emit('kit');
  redraw();
  return true;
};
extra.hover = (p) => {
  hover = p;
  if (PAINT.includes(S.tool) || S.tool === 'roto') redraw();
};

/* ---------- roto brush ---------- */
let live = null;
extra.roto = {
  down(C, e, p, x, y, A) {
    const L = pick();
    if (!L) return null;
    const inv = invH(H(L));
    if (!inv) return null;
    let f = fxOf(L, 'roto');
    if (!f) {
      f = newFx('roto', L, C);
      L.fx.unshift(f);
    }
    S.fx = f.id;
    const at = (n) => {
        const q = applyH(inv, ...A.un(...n));
        return [+q[0].toFixed(1), +q[1].toFixed(1), 1];
      },
      s = { id: uid(), f: frameAt(L, C, S.time), k: kit.bg !== e.altKey ? 'bg' : 'fg', pts: at(p), size: kit.size };
    live = { L: L.id, s, pts: [p] };
    redraw();
    let lp = p;
    return {
      move(ev, n) {
        if (Math.hypot(n[0] - lp[0], n[1] - lp[1]) < 3) return;
        lp = n;
        s.pts.push(...at(n));
        live.pts.push(n);
        redraw();
      },
      end() {
        live = null;
        f.strokes.push(s);
        bus.emit('change');
        rotoFrame(L, f, R).catch((er) => toast(er.message, 'bad'));
      },
    };
  },
  over(C, L, A) {
    ring(A, L, kit.bg ? '#ff5a4d' : '#59d98c');
    const c = A.c,
      draw = (pts, w, k) => {
        c.beginPath();
        pts.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q)));
        if (pts.length === 1) c.lineTo(pts[0][0] + 0.1, pts[0][1]);
        c.lineCap = c.lineJoin = 'round';
        c.lineWidth = Math.max(w, 2);
        c.strokeStyle = k === 'fg' ? 'rgba(89,217,140,.55)' : 'rgba(255,90,77,.55)';
        c.stroke();
      };
    if (!L || !placed(L)) return;
    const w = scaleOf(L) * A.z(),
      f = fxOf(L, 'roto');
    if (f && !live) {
      const n = frameAt(L, C, S.time),
        M = H(L);
      for (const s of f.strokes)
        if (s.f === n) {
          const q = [];
          for (let i = 0; i < s.pts.length; i += 3) q.push(A.st(applyH(M, s.pts[i], s.pts[i + 1])));
          c.globalAlpha = 0.45;
          draw(q, Math.min(s.size * w * 0.25, 5), s.k);
          c.globalAlpha = 1;
        }
    }
    if (live) draw(live.pts, live.s.size * w, live.s.k);
  },
};

/* ---------- solved points of the camera tracker ---------- */
const solved = (C, L, f, A) => {
  const cam = layer(f.sol.cam, C);
  if (!cam || eye3.mode !== 'cam') return [];
  const M = A.camera(C, S.time).M,
    lt = S.time - L.st,
    out = [];
  f.sol.p.forEach((p, i) => {
    if (lt < p[3] - 0.02 || lt > p[4] + 0.02) return;
    const q = m4.p(M, p[0], p[1], p[2]);
    if (q[3] < 1) return;
    const s = A.st([q[0] / q[3], q[1] / q[3]]);
    if (s[0] > -20 && s[1] > -20 && s[0] < A.size()[0] + 20 && s[1] < A.size()[1] + 20) out.push({ i, s, z: q[3] });
  });
  return out;
};
extra.over_camtrack = (C, L, f, A) => {
  if (!f.sol) return;
  const c = A.c,
    k = getVal(L, `fx:${f.id}:dot`) / 100,
    zs = f.sol.zoom;
  S.pts ||= [];
  for (const q of solved(C, L, f, A)) {
    const on = S.pts.includes(q.i),
      r = clamp((5 * k * zs) / q.z, 2, 14) * (on ? 1.4 : 1),
      hue = clamp((q.z / zs - 0.4) / 1.6) * 230;
    c.beginPath();
    c.moveTo(q.s[0] - r, q.s[1] - r);
    c.lineTo(q.s[0] + r, q.s[1] + r);
    c.moveTo(q.s[0] + r, q.s[1] - r);
    c.lineTo(q.s[0] - r, q.s[1] + r);
    c.lineWidth = on ? 3 : 1.6;
    c.strokeStyle = on ? '#fff' : `hsl(${hue} 90% 60%)`;
    c.stroke();
  }
};
/* Click a point to choose it; with Shift, add or remove one. A click also takes the two nearest neighbours, which gives a surface. */
extra.pick_camtrack = (C, L, f, e, p, A) => {
  if (!f.sol) return false;
  const a = solved(C, L, f, A)
    .map((q) => ({ ...q, d: Math.hypot(q.s[0] - p[0], q.s[1] - p[1]) }))
    .sort((x, y) => x.d - y.d);
  if (!a.length || a[0].d > 16) return false;
  S.pts ||= [];
  if (e.shiftKey) S.pts = S.pts.includes(a[0].i) ? S.pts.filter((i) => i !== a[0].i) : [...S.pts, a[0].i];
  else
    S.pts = a
      .slice(0, 5)
      .filter((q, i) => i < 3 || Math.abs(q.z - a[0].z) < a[0].z * 0.02)
      .slice(0, 4)
      .map((q) => q.i);
  bus.emit('select2');
  redraw();
  return true;
};
export const removePin = () => {
  const L = sel1(),
    f = L && fxOf(L, 'puppet');
  if (!f || !kit.sel || (S.tool !== 'pin' && S.fx !== f.id) || !f.pins.some((q) => q.id === kit.sel)) return false;
  f.pins = f.pins.filter((q) => q.id !== kit.sel);
  kit.sel = null;
  commit();
  return true;
};
