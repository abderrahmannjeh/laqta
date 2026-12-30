// The compositor: turns a composition at a moment in time into pixels.
//   source -> masks -> effects -> transform (2D, or 3D through the camera) -> motion blur -> track matte -> blend mode
import { GL, PRELUDE } from './gl.js';
import { FX } from './effects.js';
import {
  S,
  ev,
  asset,
  toComp,
  camera,
  srcTime,
  visual,
  rawSize,
  layer as byId,
  probe,
  hasAudio,
  lights,
  world,
  canExtrude,
  hold,
  cutsAt,
  heldAt,
  PIN,
} from './model.js';
import { textScene, drawText, shapeScene, drawShape, pathSegs, trace, trim } from './raster.js';
import { m4, clamp, invH, plane, applyH, css } from './util.js';
import { media } from './media.js';
import { pack, matOf, normalOf, litQuad, shadowQuad, planesOf, stampDepth, VISIBLE } from './light.js';
import { blendTrans } from './trans.js';
import { actorScene, drawActor } from './actor.js';
import { between } from './flow.js';
import { drawSolid, extrude, pose, textured, dropMesh } from './mesh.js';

/* ---------- blend modes: name [ar, fr, en] and B(b, s) on unpremultiplied colours ---------- */
export const BLENDS = {
  normal: ['Normal'],
  darken: ['Darken', 'min(b,s)'],
  multiply: ['Multiply', 'b*s'],
  burn: ['Colour burn', '1.-min(vec3(1),(1.-b)/max(s,1e-4))'],
  lburn: ['Linear burn', 'max(b+s-1.,0.)'],
  lighten: ['Lighten', 'max(b,s)'],
  screen: ['Screen', 'b+s-b*s'],
  dodge: ['Colour dodge', 'min(vec3(1),b/max(1.-s,1e-4))'],
  add: ['Add', 'min(b+s,1.)'],
  overlay: ['Overlay', 'mix(2.*b*s,1.-2.*(1.-b)*(1.-s),step(.5,b))'],
  soft: [
    'Soft light',
    'mix(b-(1.-2.*s)*b*(1.-b),b+(2.*s-1.)*(mix(((16.*b-12.)*b+4.)*b,sqrt(b),step(.25,b))-b),step(.5,s))',
  ],
  hard: ['Hard light', 'mix(2.*b*s,1.-2.*(1.-b)*(1.-s),step(.5,s))'],
  linear: ['Linear light', 'clamp(b+2.*s-1.,0.,1.)'],
  vivid: ['Vivid light', 'mix(1.-min(vec3(1),(1.-b)/max(2.*s,1e-4)),min(vec3(1),b/max(2.-2.*s,1e-4)),step(.5,s))'],
  pin: ['Pin light', 'mix(min(b,2.*s),max(b,2.*s-1.),step(.5,s))'],
  diff: ['Difference', 'abs(b-s)'],
  excl: ['Exclusion', 'b+s-2.*b*s'],
  sub: ['Subtract', 'max(b-s,0.)'],
  div: ['Divide', 'min(b/max(s,1e-4),1.)'],
  hue: ['Hue', 'sl(ss3(s,sa(b)),lu(b))'],
  sat: ['Saturation', 'sl(ss3(b,sa(s)),lu(b))'],
  color: ['Colour', 'sl(s,lu(b))'],
  lum: ['Luminosity', 'sl(b,lu(s))'],
  hardmix: ['Hard mix', 'step(vec3(1),b+s)'],
  dcol: ['Darker colour', 'lu(b)<lu(s)?b:s'],
  lcol: ['Lighter colour', 'lu(b)>lu(s)?b:s'],
  diss: ['Dissolve', '', 'float r=h12(p*vec2(textureSize(P,0))); return r<t.a?vec4(un(t).rgb,1.):a;'],
  danc: [
    'Dancing dissolve',
    '',
    'float r=h12(p*vec2(textureSize(P,0))+fract(seed*7.31)*917.); return r<t.a?vec4(un(t).rgb,1.):a;',
  ],
  sta: ['Stencil alpha', '', 'return a*t.a;'],
  stl: ['Stencil luma', '', 'return a*lu(t.rgb);'],
  sia: ['Silhouette alpha', '', 'return a*(1.-t.a);'],
  sil: ['Silhouette luma', '', 'return a*(1.-lu(t.rgb));'],
  aadd: ['Alpha add', '', 'return vec4(a.rgb+t.rgb*min(1.,(1.-a.a)/max(t.a,1e-4)),min(a.a+t.a,1.));'],
};
const BLEND_FN = `uniform sampler2D P; float lu(vec3 c){ return dot(c,vec3(.3,.59,.11)); } float sa(vec3 c){ return max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)); }
vec3 cl(vec3 c){ float l=lu(c),n=min(c.r,min(c.g,c.b)),x=max(c.r,max(c.g,c.b)); if(n<0.) c=l+(c-l)*l/max(l-n,1e-5); if(x>1.) c=l+(c-l)*(1.-l)/max(x-l,1e-5); return c; }
vec3 sl(vec3 c,float l){ return cl(c+l-lu(c)); } vec3 ss3(vec3 c,float s){ float n=min(c.r,min(c.g,c.b)),x=max(c.r,max(c.g,c.b)); return x>n?(c-n)*s/(x-n):vec3(0); }`;
const blendCode = (m) =>
  BLEND_FN +
  (BLENDS[m][2]
    ? `uniform float seed; float h12(vec2 q){ vec3 k=fract(vec3(q.xyx)*.1031); k+=dot(k,k.yzx+33.33); return fract((k.x+k.y)*k.z); } vec4 fx(vec2 p){ vec4 a=texture(A,p),t=texture(P,p); ${BLENDS[m][2]} }`
    : `vec4 fx(vec2 p){ vec4 a=texture(A,p),t=texture(P,p); vec3 b=un(a).rgb,s=un(t).rgb; vec3 m=clamp(${BLENDS[m][1]},0.,1.); return vec4(t.rgb*(1.-a.a)+t.a*a.a*m+a.rgb*(1.-t.a),t.a+a.a-t.a*a.a); }`);
const RAW = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D A; void main(){ o=texture(A,uv); }`;
export const MATTES = { a: 'Alpha', ai: 'Alpha inverted', l: 'Luma', li: 'Luma inverted' };
const MATTE = `uniform sampler2D Q; uniform float md; vec4 fx(vec2 p){ vec4 q=texture(Q,p); float k=md<1.5?q.a:lum(q.rgb); if(md==1.||md==3.) k=1.-k; return texture(A,p)*k; }`;
const LERP3 = `uniform sampler2D P,Q; vec4 fx(vec2 p){ return mix(texture(A,p),texture(P,p),texture(Q,p).a); }`;
const MASK = `uniform sampler2D Q; uniform float op,inv,md; vec4 fx(vec2 p){ float a=texture(A,p).a,m=texture(Q,p).a; if(inv>.5) m=1.-m; m*=op; float r=md<.5?a+m-a*m:md<1.5?a*(1.-m):md<2.5?a*m:a+m-2.*a*m; return vec4(r); }`;
export const MASKMODES = { add: 'Add', sub: 'Subtract', int: 'Intersect', diff: 'Difference', none: 'None' };

const BUDGET = (navigator.deviceMemory || 8) <= 4 ? 1.4e7 : 3.2e7; // cached pixels kept in video memory
/* Raster scales move in steps of the square root of two, so a slow zoom does not redraw text every frame. */
const step2 = (s) => 2 ** (Math.ceil(Math.log2(Math.max(s, 0.02)) * 2 - 1e-6) / 2);

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.reset();
    this.cv = document.createElement('canvas');
    this.cx = this.cv.getContext('2d');
  }
  reset() {
    this.G = new GL(this.canvas);
    this.cache = new Map();
    this.junk = [];
    this.px = 0;
    this.solids = new Map();
  }

  /* Draw composition C at time t into the canvas, W x H pixels. */
  /* With o.soft the last picture stays while an effect is still being prepared, and the answer is false: ask again soon. */
  draw(C, t, W, H, o = {}) {
    const G = this.G;
    G.deep = !!S.P.deep;
    G.sweep();
    this.trim();
    G.late = 0;
    G.soft = !!o.soft;
    let r;
    try {
      r = this.comp(C, t, W, H, { ...o, bg: o.bg !== false, root: true, path: '' });
    } finally {
      G.soft = false;
    }
    if (G.late) {
      G.put(r);
      return false;
    }
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    G.full(null, RAW, { A: r.tex });
    G.put(r);
    return true;
  }

  comp(C, t, W, H, V) {
    const G = this.G,
      gl = G.gl,
      X = { C, t, W, H, k: W / C.w, V, acc: null, cams: new Map(), guard: new Set() },
      ls = lights(C, t);
    if (ls.length) X.pk = pack(ls);
    X.acc = G.rt(W, H, false);
    const paper = (b) => {
      gl.clearColor(b[0] * b[3], b[1] * b[3], b[2] * b[3], b[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
    };
    G.target(X.acc);
    paper(V.bg && !C.under ? C.bg : [0, 0, 0, 0]);
    const solo = C.layers.some((l) => l.solo),
      held = new Set(cutsAt(C, t).flatMap((l) => [l.a, l.b])),
      list = C.layers
        .filter(
          (l) =>
            ((visual(l) && !held.has(l.id)) || l.type === 'trans') &&
            l.on &&
            (!solo || l.solo || l.type === 'trans') &&
            t >= l.ip - 1e-6 &&
            t < l.op - 1e-6,
        )
        .reverse();
    // Neighbouring 3D layers are painted from far to near; a 2D layer between them starts a new group.
    const out = [];
    let run = [];
    const flush = () => {
      if (!run.length) return;
      if (run.length > 1) {
        const d = new Map(
          run.map((l) => {
            const [w, h] = rawSize(l, C),
              m = toComp(l, C, t, this.cam(X, t));
            return [l, m4.p(m, w / 2, h / 2)[2]];
          }),
        );
        run = run
          .map((l, i) => [l, i])
          .sort((p, q) => d.get(q[0]) - d.get(p[0]) || p[1] - q[1])
          .map((p) => p[0]);
      }
      out.push(run);
      run = [];
    };
    for (const l of list)
      if (l.d3 && l.type !== 'adjust') run.push(l);
      else {
        flush();
        out.push([l]);
      }
    flush();
    const pz = heldAt(C, t),
      low = pz && new Set(C.layers.slice(pz.i + 1));
    for (const g of out) {
      if (pz) X.t = low.has(g[0]) ? pz.t : t;
      const z = (X.z = g.length > 1 ? this.depths(X, g) : null);
      g.forEach((l, i) => {
        if (z) z.i = i;
        this.layer(X, l);
      });
      if (z) {
        G.put(z.r);
        X.z = null;
      }
    }
    X.t = t;
    if (X.cs)
      for (const c of X.cs) {
        G.free(c.F);
        for (const s of c.per || []) G.put(s.r);
      }
    if (V.bg && C.under) {
      const n = G.rt(W, H, false);
      G.target(n);
      paper(C.bg);
      G.full(n, RAW, { A: X.acc.tex }, 'over');
      G.put(X.acc);
      X.acc = n;
    }
    return X.acc; // like After Effects: layers blend among themselves, then sit on the background
  }
  /* 3D layers that reach through each other need a shared depth picture. When their depths do not overlap, painting far to near is already exact. */
  depths(X, g) {
    const { C, t } = X,
      cam = this.cam(X, t);
    let n = 1e12,
      f = -1e12,
      mix = false;
    const R = g.map((l) => {
      const b = bounds(l, C, t),
        M = toComp(l, C, t, cam),
        d = this.isSolid(l, C, t)
          ? l.type === 'model'
            ? [-1, 1].map((k) => k * Math.hypot(b[2], b[3]))
            : [0, ev(l.p.exD, t - l.st, l, C, 'exD')]
          : [0];
      let lo = 1e12,
        hi = -1e12;
      for (const x of [b[0], b[2]])
        for (const y of [b[1], b[3]])
          for (const z of d) {
            const q = m4.p(M, x, y, z)[2];
            lo = Math.min(lo, q);
            hi = Math.max(hi, q);
          }
      n = Math.min(n, lo);
      f = Math.max(f, hi);
      return [lo, hi];
    });
    for (let i = 0; i < R.length && !mix; i++)
      for (let j = i + 1; j < R.length; j++)
        if (R[j][1] > R[i][0] + 0.01 && !(R[i][1] - R[i][0] < 0.01 && R[j][1] - R[j][0] < 0.01)) {
          mix = true;
          break;
        }
    if (!mix) return null;
    const pad = (f - n) * 0.05 + 5;
    f += pad;
    n = cam.ortho ? n - pad : Math.max(n - pad, 1);
    if (f <= n) return null;
    const r = this.G.depth(X.W, X.H);
    return { r, tex: r.tex, n, f, i: 0, e: Math.max(0.02 / (f - n), 1.5e-7) };
  }
  cam(X, t) {
    let c = X.cams.get(t);
    if (!c) X.cams.set(t, (c = camera(X.C, t, X.t)));
    return c;
  }

  layer(X, L) {
    let t = X.t;
    const { C } = X,
      q = L.fx.find((f) => f.on && f.type === 'posterT'),
      e = L.fx.find((f) => f.on && f.type === 'echo');
    if (q) {
      const f = ev(q.p.fps, t - L.st, L, C);
      t = L.st + Math.floor((t - L.st) * f + 1e-6) / f;
    }
    if (L.type === 'adjust') return this.adjust(X, L, t);
    if (L.type === 'trans') return this.cut(X, L, t);
    if (e) {
      const lt = t - L.st,
        n = Math.round(ev(e.p.num, lt, L, C)),
        d = ev(e.p.delay, lt, L, C),
        k = ev(e.p.decay, lt, L, C) / 100;
      for (let i = n; i > 0; i--) if (t - i * d >= L.ip - 1e-6) this.one(X, L, t - i * d, k ** i);
    }
    this.one(X, L, t, 1);
  }

  one(X, L, t, mul) {
    const { C, W, H } = X,
      G = this.G,
      op = clamp(ev(L.p.opacity, t - L.st, L, C, 'opacity') / 100) * mul;
    if (op < 0.0005) return;
    const cam = L.d3 ? this.cam(X, t) : null,
      M = toComp(L, C, t, cam);
    if (L.d3 && this.behind(L, C, t, M)) return;
    const dim = [C.w, C.h],
      matte = L.matte && byId(L.matte.id, C);
    let T = null,
      F = null,
      lit = null;
    if (L.d3 && L.p.mCast && ev(L.p.mCast, t - L.st, L, C, 'mCast') === 2) return;
    if (this.isSolid(L, C, t)) {
      T = this.solid(X, L, t, M, op);
      if (!T) return;
    } else {
      F = this.surface(X, L, t, M, cam);
      if (!F) return;
      if (X.pk && L.d3) lit = this.answer(X, L, t, F, M, cam);
      const mb = this.blurSteps(X, L, t, M, F),
        Z = L.d3 ? X.z : null,
        put = (r, m, o, b, w) =>
          lit || Z ? litQuad(G, r, F, m, lit, dim, o, b, F.col, Z, w) : G.quad(r, F, m, dim, o, b, F.col);
      if (!matte && !mb && L.blend === 'normal') {
        put(X.acc, M, op, 'over');
        G.free(F);
        if (lit?.sh) G.put(lit.sh);
        return;
      }
      const r = G.rt(W, H, true, !!mb || G.deep);
      if (mb) {
        for (const m of mb) put(r, m, op / mb.length, 'add', false);
        if (Z) litQuad(G, r, F, M, null, dim, 0, 'over', F.col, Z);
      } else put(r, M, op, 'over');
      T = { tex: r.tex, rt: r, w: W, h: H, s: X.k, x: 0, y: 0 };
    }
    if (matte) {
      const m = this.alone(X, matte, X.t);
      T = G.pass(T, MATTE, { Q: m.tex, md: ['a', 'ai', 'l', 'li'].indexOf(L.matte.mode) }, { deep: G.deep });
      G.free(m);
    }
    this.blend(X, T, L.blend);
    G.free(T);
    if (F) G.free(F);
    if (lit?.sh) G.put(lit.sh);
  }

  /* The bare picture of one layer, W x H pixels, top row first: what the trackers and the roto brush look at. */
  picture(C, L, t, W, H, o = {}) {
    const G = this.G,
      gl = G.gl,
      q = o.pad || 0,
      b = bounds(L, C, t).map((v, i) => (i < 2 ? v - q : v + q)),
      w = b[2] - b[0],
      h = b[3] - b[1],
      X = { C, t, W, H, k: 1, V: { path: '' }, cams: new Map(), guard: new Set(), full: true },
      deep = G.deep,
      soft = G.soft;
    G.deep = G.soft = false;
    const F = this.surface(X, { ...L, fx: o.fx || [], masks: o.masks || [] }, t, m4.s(W / w, H / h), null),
      r = G.rt(W, H, true, false);
    if (F) {
      G.quad(r, F, m4.t(-b[0], -b[1]), [w, h], 1, 'over', F.col);
      G.free(F);
    }
    const px = new Uint8Array(W * H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    G.put(r);
    G.deep = deep;
    G.soft = soft;
    return { px, W, H, box: b, ok: !!F };
  }

  /* ---------- light ---------- */
  answer(X, L, t, F, M, cam) {
    const { C } = X,
      g = (k) => ev(L.p[k], t - L.st, L, C, k);
    if (!L.p.mLit || !g('mLit')) return null;
    const Wm = world(L, C, t);
    return {
      only: g('mAcc') === 2,
      pk: X.pk,
      ...matOf(g),
      eye: cam.eye,
      nrm: normalOf(Wm),
      Wm,
      sh: X.pk.cast.length && g('mAcc') ? this.shadow(X, L, t, F, M, Wm) : null,
    };
  }
  shadow(X, L, t, F, M, Wm) {
    const cs = this.casters(X, t).filter((c) => c.id !== L.id);
    if (!cs.length) return null;
    const r = this.G.rt(X.W, X.H, true, false);
    X.pk.cast.forEach((l, i) => {
      for (const c of cs) shadowQuad(this.G, r, F, M, Wm, [X.C.w, X.C.h], c.per ? c.per[i] : c, l, i);
    });
    return r;
  }
  /* Everything that throws a shadow. A flat layer is looked up directly; a solid object is first pictured from the light, which gives its exact outline. */
  casters(X, t) {
    if (X.cs) return X.cs;
    const { C } = X,
      G = this.G,
      solo = C.layers.some((l) => l.solo);
    X.cs = [];
    for (const l of C.layers) {
      if (
        !visual(l) ||
        !l.d3 ||
        l.type === 'adjust' ||
        !l.on ||
        (solo && !l.solo) ||
        t < l.ip - 1e-6 ||
        t >= l.op - 1e-6 ||
        !l.p.mCast
      )
        continue;
      const g = (k) => ev(l.p[k], t - l.st, l, C, k);
      if (!g('mCast')) continue;
      const op = clamp(g('opacity') / 100) * (1 - g('mTrn') / 100);
      if (op < 0.01) continue;
      const W0 = world(l, C, t);
      if (this.isSolid(l, C, t)) {
        const Q = this.parts(X, l, t, 1);
        if (!Q) continue;
        const N = 640;
        X.cs.push({
          id: l.id,
          per: X.pk.cast.map((s) => {
            const c = m4.p(W0, 0, 0, Q.mid || 0).slice(0, 3),
              par = s.kind === 'parallel',
              f = par ? s.dir : norm([c[0] - s.pos[0], c[1] - s.pos[1], c[2] - s.pos[2]]),
              up = Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0],
              r = norm(cross(up, f)),
              d = cross(f, r),
              rad = Q.rad * Math.max(Math.hypot(W0[0], W0[1], W0[2]), Math.hypot(W0[4], W0[5], W0[6])) * 1.05,
              D = par ? rad * 4 : Math.max(Math.hypot(c[0] - s.pos[0], c[1] - s.pos[1], c[2] - s.pos[2]), rad * 1.2),
              e = c.map((x, i) => x - f[i] * D),
              z = N / 2 / (par ? rad : rad / Math.sqrt(Math.max(1 - (rad / D) ** 2, 0.05)) / D),
              o = (v) => -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]),
              k = N / 2,
              cam = par
                ? {
                    M: [
                      r[0] * z,
                      d[0] * z,
                      f[0],
                      0,
                      r[1] * z,
                      d[1] * z,
                      f[1],
                      0,
                      r[2] * z,
                      d[2] * z,
                      f[2],
                      0,
                      o(r) * z + k,
                      o(d) * z + k,
                      o(f),
                      1,
                    ],
                    eye: e,
                    ortho: 1,
                  }
                : {
                    M: [
                      z * r[0] + k * f[0],
                      z * d[0] + k * f[0],
                      f[0],
                      f[0],
                      z * r[1] + k * f[1],
                      z * d[1] + k * f[1],
                      f[1],
                      f[1],
                      z * r[2] + k * f[2],
                      z * d[2] + k * f[2],
                      f[2],
                      f[2],
                      z * o(r) + k * o(f),
                      z * o(d) + k * o(f),
                      o(f),
                      o(f),
                    ],
                    eye: e,
                  },
              p = drawSolid(G, N, N, [N, N], cam, Q.list, { refl: 0, m0: [1, 1, 0, 1], m1: [0, 0, 0, 0] }),
              u = par ? 1 / z : D / z;
            return (
              p && {
                r: p,
                F: { tex: p.tex, x: 0, y: 0, w: N, h: N, s: 1 },
                op,
                planes: planesOf([
                  r[0] * u,
                  r[1] * u,
                  r[2] * u,
                  0,
                  d[0] * u,
                  d[1] * u,
                  d[2] * u,
                  0,
                  f[0],
                  f[1],
                  f[2],
                  0,
                  ...c.map((x, i) => x - (r[i] + d[i]) * u * k),
                  1,
                ]),
              }
            );
          }),
        });
        const last = X.cs[X.cs.length - 1];
        if (last.per.some((p) => !p)) {
          last.per.forEach((p) => p && G.put(p.r));
          X.cs.pop();
        }
        continue;
      }
      const b = bounds(l, C, t),
        k = Math.min(1, 1024 / Math.max(b[2] - b[0], b[3] - b[1], 1)) / X.k;
      X.full = true;
      const F = this.surface(X, l, t, m4.s(k, k), null);
      X.full = false;
      if (F) X.cs.push({ id: l.id, F, op, planes: planesOf(W0) });
    }
    return X.cs;
  }

  /* ---------- solid objects: extruded layers and models ---------- */
  isSolid(L, C, t) {
    return L.type === 'model' || (L.d3 && L.p.exD && canExtrude(L) && ev(L.p.exD, t - L.st, L, C, 'exD') > 0.01);
  }
  parts(X, L, t, sc) {
    const G = this.G,
      { C } = X,
      lt = t - L.st,
      g = (k) => ev(L.p[k], lt, L, C, k),
      W = world(L, C, t);
    if (L.type === 'model') {
      const q = media.get(L.src),
        Mo = q.model;
      if (!Mo) return null;
      pose(Mo, Math.max(0, (lt * (L.speed ?? 100)) / 100), L.clip || 0);
      const F = m4.mul(W, Mo.fit);
      return {
        list: Mo.prims.map((p) => ({
          geo: p.geo,
          W: m4.mul(F, p.N),
          box: p.geo.skin ? skinBox(p.geo) : p.box,
          mat: textured(G, p.mat),
        })),
        refl: g('exR') / 100,
        rad: Math.hypot(...Mo.half),
      };
    }
    const depth = g('exD'),
      bev = g('exB'),
      side = g('exC'),
      max = 1600;
    let s = 1,
      key,
      draw,
      box;
    if (L.type === 'text' || L.type === 'shape') {
      const text = L.type === 'text',
        Q = text ? textScene(L, C, lt) : shapeScene(L, C, lt);
      if (!text && !Q.T.length) return null;
      box = Q.ink;
      key = JSON.stringify(text ? [Q.x, Q.U, media.fontsRev] : [Q.v, Q.sh]);
      draw = (c, ox, oy) => (text ? drawText : drawShape)(c, Q, s, ox, oy);
    } else {
      const [w, h] = rawSize(L, C);
      box = [0, 0, w, h];
      const b = L.type === 'image' && media.get(L.src).bmp;
      if (L.type === 'image' && !b) return null;
      key = L.type === 'image' ? L.src : JSON.stringify([w, h, L.color]);
      draw = (c, ox, oy) => {
        c.setTransform(s, 0, 0, s, -ox * s, -oy * s);
        if (b) c.drawImage(b, 0, 0, w, h);
        else {
          c.fillStyle = css(L.color);
          c.fillRect(0, 0, w, h);
        }
      };
    }
    const big = Math.max(box[2] - box[0], box[3] - box[1], 1);
    s = Math.min(step2(sc) * 1.5, max / big, 6);
    key = L.id + '|' + key + '|' + s.toFixed(3) + '|' + depth + '|' + bev;
    let q = this.solids.get(key);
    if (!q) {
      const p = 3,
        ox = box[0] - p / s,
        oy = box[1] - p / s,
        cv = document.createElement('canvas'),
        up = (src) => {
          const x = G.texture();
          G.upload(x, src, true);
          return x;
        };
      cv.width = Math.ceil((box[2] - box[0]) * s + p * 2);
      cv.height = Math.ceil((box[3] - box[1]) * s + p * 2);
      draw(cv.getContext('2d', { willReadFrequently: true }), ox, oy);
      q = extrude(cv, s, ox, oy, depth, bev);
      q.full = up(cv);
      if (q.bump) q.nm = up(q.bump);
      q.bump = null;
      this.solids.set(key, q);
      if (this.solids.size > 24) {
        const [k, o] = this.solids.entries().next().value;
        this.solids.delete(k);
        dropMesh(G, [o.wall, o.front, o.back]);
        G.gl.deleteTexture(o.full);
        if (o.nm) G.gl.deleteTexture(o.nm);
      }
    } else {
      this.solids.delete(key);
      this.solids.set(key, q);
    }
    const ax = [0, 4].map((i) => {
        const v = [W[i], W[i + 1], W[i + 2]],
          l = Math.hypot(...v) || 1;
        return v.map((x) => x / l);
      }),
      fm = { mode: 0, A: q.full, NM: q.nm, Bx: ax[0], By: ax[1] },
      list = [
        { geo: q.front, mat: fm },
        { geo: q.back, mat: fm },
      ];
    if (q.wall.idx.length) list.unshift({ geo: q.wall, mat: { mode: 1, A: q.full, side } });
    for (const p of list) {
      p.W = W;
      p.box = q.box;
    }
    return {
      list,
      refl: g('exR') / 100,
      mid: depth / 2,
      rad:
        Math.hypot(q.box[3] - q.box[0], q.box[4] - q.box[1], depth) / 2 +
        Math.hypot((q.box[0] + q.box[3]) / 2, (q.box[1] + q.box[4]) / 2),
      plate: {
        tex: G.white,
        x: q.box[0],
        y: q.box[1],
        w: 1,
        h: 1,
        s: 1,
        gw: q.box[3] - q.box[0],
        gh: q.box[4] - q.box[1],
        soft: true,
      },
    };
  }
  /* Remove the parts of a solid object that lie behind something already drawn in its group, and record its depth for what follows. */
  hide(X, r, stamp) {
    const G = this.G,
      dz = r.dz;
    r.dz = null;
    const T = G.pass(
      { tex: r.tex, rt: r, w: X.W, h: X.H, s: X.k, x: 0, y: 0 },
      VISIBLE,
      { D: dz.tex, E: X.z.tex },
      { deep: false },
    );
    if (stamp) stampDepth(G, T.rt, dz.tex, X.z);
    G.put(dz);
    return T;
  }
  solid(X, L, t, M, op) {
    const { C, W, H } = X,
      G = this.G,
      w = Math.abs(M[15]) || 1,
      sc = clamp(Math.max(Math.hypot(M[0], M[1]), Math.hypot(M[4], M[5])) / w, 0.02, 20) * X.k,
      once = (q) => {
        const cam = this.cam(X, q),
          Q = this.parts(X, L, q, sc);
        if (!Q) return null;
        const g = (k) => ev(L.p[k], q - L.st, L, C, k),
          lit = X.pk && g('mLit'),
          m = lit && Q.plate ? this.answer(X, L, q, Q.plate, toComp(L, C, q, cam), cam) : null,
          r = drawSolid(G, W, H, [C.w, C.h], cam, Q.list, {
            refl: Q.refl,
            pk: lit ? X.pk : null,
            sh: m?.sh,
            z: X.z,
            ...matOf(g),
          });
        if (m?.sh) G.put(m.sh);
        return r;
      };
    const b = bounds(L, C, t),
      mb = L.mb && this.blurSteps(X, L, t, M, { x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1], s: 1 }),
      d = (C.mb?.angle ?? 180) / 360 / C.fps,
      n = mb ? Math.min(mb.length, 10) : 1,
      K = `uniform float k; vec4 fx(vec2 p){ return texture(A,p)*k; }`;
    let T = null;
    if (n > 1) {
      const acc = G.rt(W, H, true, true);
      for (let i = 0; i < n; i++) {
        const r = once(t + ((i + 0.5) / n - 0.5) * d);
        if (!r) continue;
        if (r.dz) {
          const q = this.hide(X, r, i === n >> 1);
          G.full(acc, PRELUDE + K + 'void main(){ o_=fx(uv); }', { A: q.tex, k: op / n }, 'add');
          G.free(q);
          continue;
        }
        G.full(acc, PRELUDE + K + 'void main(){ o_=fx(uv); }', { A: r.tex, k: op / n }, 'add');
        G.put(r);
      }
      T = { tex: acc.tex, rt: acc, w: W, h: H, s: X.k, x: 0, y: 0 };
    } else {
      const r = once(t);
      if (!r) return null;
      T = r.dz ? this.hide(X, r, true) : { tex: r.tex, rt: r, w: W, h: H, s: X.k, x: 0, y: 0 };
      if (op < 0.999) T = G.pass(T, K, { k: op });
    }
    const cam = this.cam(X, t);
    if (cam.aperture > 0) {
      const z = m4.p(M, 0, 0)[3],
        r = Math.min((cam.aperture * Math.abs(z - cam.focus)) / Math.max(z, 1), 300);
      if (r > 0.5) T = G.blur(T, r * 0.5 * X.k);
    }
    return T;
  }
  blend(X, T, mode) {
    const G = this.G;
    if (mode === 'normal' || !BLENDS[mode]) {
      G.full(X.acc, RAW, { A: T.tex }, 'over');
      return;
    }
    const n = G.rt(X.W, X.H, false);
    G.full(n, PRELUDE + blendCode(mode) + 'void main(){ o_=fx(uv); }', {
      A: X.acc.tex,
      P: T.tex,
      ...(BLENDS[mode][2] ? { seed: X.t || 0 } : 0),
    });
    G.put(X.acc);
    X.acc = n;
  }

  /* A transition: both clips are drawn whole, each on its own, and mixed. */
  cut(X, L, t) {
    const { C, W, H } = X,
      G = this.G,
      lt = t - L.st,
      v = Object.fromEntries(Object.keys(L.p).map((k) => [k, ev(L.p[k], lt, L, C, k)])),
      u = L.hand ? v.done / 100 : clamp((t - L.ip + 0.5 / C.fps) / Math.max(L.op - L.ip, 1e-6));
    const side = (id) => {
      const l = id && byId(id, C),
        Y = { ...X, acc: G.rt(W, H, true), z: null, cams: new Map() };
      if (l && l.on && visual(l) && l.type !== 'adjust' && !X.guard.has(l.id)) {
        X.guard.add(l.id);
        Y.t = hold(l, C, t);
        this.layer(Y, l);
        X.guard.delete(l.id);
      }
      return { tex: Y.acc.tex, rt: Y.acc, w: W, h: H, s: X.k, x: 0, y: 0, bx: 0, by: 0, bw: C.w, bh: C.h };
    };
    const F = blendTrans(G, side(L.a), side(L.b), L.kind, v, u, L.ease, C, { t: lt });
    G.full(X.acc, RAW, { A: F.tex }, 'over');
    G.free(F);
  }
  /* Matrices to average for motion blur, or null when the layer is still. */
  blurSteps(X, L, t, M, F) {
    if (!L.mb) return null;
    const { C } = X,
      d = (C.mb?.angle ?? 180) / 360 / C.fps,
      at = (q) => toComp(L, C, q, L.d3 ? this.cam(X, q) : null),
      a = at(t - d / 2),
      b = at(t + d / 2),
      w = F.gw ?? F.w / F.s,
      h = F.gh ?? F.h / F.s;
    let far = 0;
    for (const [x, y] of [
      [F.x, F.y],
      [F.x + w, F.y],
      [F.x, F.y + h],
      [F.x + w, F.y + h],
    ]) {
      const p = m4.p(a, x, y),
        q = m4.p(b, x, y);
      far = Math.max(far, Math.hypot(p[0] / p[3] - q[0] / q[3], p[1] / p[3] - q[1] / q[3]) * X.k);
    }
    if (far < 0.7) return null;
    const n = clamp(Math.ceil(far / 2), 4, C.mb?.n ?? 12);
    return Array.from({ length: n }, (_, i) => at(t + ((i + 0.5) / n - 0.5) * d));
  }

  adjust(X, L, t) {
    const { C, W, H } = X,
      G = this.G,
      op = clamp(ev(L.p.opacity, t - L.st, L, C, 'opacity') / 100);
    if (op < 0.0005) return;
    const base = { w: W, h: H, s: X.k, x: 0, y: 0, bx: 0, by: 0, bw: C.w, bh: C.h };
    let F = this.effects(X, L, t, G.copy({ ...base, tex: X.acc.tex }), this.fxList(L, C, t - L.st));
    if (L.blend !== 'normal' && BLENDS[L.blend]) {
      const n = G.rt(W, H, false);
      G.full(n, PRELUDE + blendCode(L.blend) + 'void main(){ o_=fx(uv); }', { A: X.acc.tex, P: F.tex });
      G.free(F);
      F = { ...base, tex: n.tex, rt: n };
    }
    const cv = G.rt(W, H, true);
    let q = { tex: G.white, w: C.w, h: C.h, s: 1, x: 0, y: 0, gw: C.w, gh: C.h };
    const M = toComp(L, C, t, L.d3 ? this.cam(X, t) : null);
    if (L.masks.some((m) => m.mode !== 'none')) {
      const r = G.rt(W, H, false);
      G.full(r, RAW, { A: G.white });
      q = this.masks(X, L, t - L.st, { ...base, tex: r.tex, rt: r });
    }
    G.quad(cv, q, M, [C.w, C.h], op);
    G.free(q);
    let T = { ...base, tex: cv.tex, rt: cv };
    const matte = L.matte && byId(L.matte.id, C);
    if (matte) {
      const m = this.alone(X, matte, t);
      T = G.pass(T, MATTE, { Q: m.tex, md: ['a', 'ai', 'l', 'li'].indexOf(L.matte.mode) });
      G.free(m);
    }
    const n = G.rt(W, H, false);
    G.full(n, PRELUDE + LERP3 + 'void main(){ o_=fx(uv); }', { A: X.acc.tex, P: F.tex, Q: T.tex });
    G.free(F);
    G.free(T);
    G.put(X.acc);
    X.acc = n;
  }

  /* One layer by itself, in composition space: used by track mattes and by effects that read another layer. */
  alone(X, L, t) {
    const G = this.G,
      { C, W, H } = X,
      r = G.rt(W, H, true),
      out = { tex: r.tex, rt: r, w: W, h: H, s: X.k, x: 0, y: 0 };
    if (!visual(L) || L.type === 'adjust' || X.guard.has(L.id) || t < L.ip - 1e-6 || t >= L.op - 1e-6) return out;
    X.guard.add(L.id);
    const cam = L.d3 ? this.cam(X, t) : null,
      M = toComp(L, C, t, cam);
    if (this.isSolid(L, C, t)) {
      const T = this.solid(X, L, t, M, clamp(ev(L.p.opacity, t - L.st, L, C, 'opacity') / 100));
      X.guard.delete(L.id);
      if (T) {
        G.put(r);
        return T;
      }
      return out;
    }
    const F = this.surface(X, L, t, M, cam);
    if (F) {
      G.quad(r, F, M, [C.w, C.h], clamp(ev(L.p.opacity, t - L.st, L, C, 'opacity') / 100), 'over', F.col);
      G.free(F);
    }
    X.guard.delete(L.id);
    return out;
  }

  fxList(L, C, lt) {
    return L.fx
      .filter((f) => f.on && FX[f.type] && !FX[f.type].time && !FX[f.type].audio && !FX[f.type].none)
      .map((f) => {
        const v = {};
        for (const d of FX[f.type].p) v[d.k] = ev(f.p[d.k], lt, L, C, `fx:${f.id}:${d.k}`);
        if (f.pins)
          v.pins = f.pins.map((q) => {
            const o = { kind: q.kind, rest: q.rest, id: q.id };
            for (const d of PIN[q.kind]) o[d.k] = ev(q.p[d.k], lt, L, C, `pin:${q.id}:${d.k}`);
            return o;
          });
        return { F: FX[f.type], v, f };
      });
  }
  effects(X, L, t, F, list) {
    const G = this.G,
      lt = t - L.st,
      env = {
        t: lt,
        L,
        C: X.C,
        at: t,
        cache: (k, f) => this.keep(k, () => ({ tex: f(), px: 256 })).tex,
        keep: (k, f) => this.keep(k, f),
        lut: (id) => media.lut(id, G),
        layer: (id) => {
          const l = byId(id, X.C);
          return l && l !== L ? this.alone(X, l, t) : null;
        },
        spectrum: (id, n) => media.spectrum(byId(id, X.C), X.C, t, n),
        waveform: (id, n, d) => media.waveform(byId(id, X.C), X.C, t, n, d),
        past: (f, k, q) => ev(f.p[k], q, L, X.C, `fx:${f.id}:${k}`),
        masks: () => L.masks.map((m) => ev(m.p.path, lt, L, X.C, `mask:${m.id}:path`)).filter(Boolean),
        geo: { pathSegs, trim, trace },
      };
    for (const { F: E, v, f } of list) {
      env.f = f;
      F = E.run ? E.run(G, F, E.clock ? { ...v, T: lt } : v, env) : G.pass(F, E.code, { ...v, T: lt });
    }
    return F;
  }

  /* True when the whole layer lies behind the camera. */
  behind(L, C, t, M) {
    const [a, b, c, d] = bounds(L, C, t);
    return [
      [a, b],
      [c, b],
      [a, d],
      [c, d],
    ].every(([x, y]) => M[3] * x + M[7] * y + M[15] < 1);
  }
  /* The part of the layer's plane the camera can see, in layer units, or null when that cannot be told. */
  sees(X, L, t, M) {
    const { C } = X,
      ms = [M];
    if (L.mb) {
      const d = (C.mb?.angle ?? 180) / 720 / C.fps;
      for (const q of [t - d, t + d]) ms.push(toComp(L, C, q, L.d3 ? this.cam(X, q) : null));
    }
    let r = [1e9, 1e9, -1e9, -1e9];
    for (const m of ms) {
      const h = invH(plane(m));
      if (!h) return null;
      for (const [x, y] of [
        [0, 0],
        [C.w, 0],
        [C.w, C.h],
        [0, C.h],
      ]) {
        const p = applyH(h, x, y);
        if (!(m[3] * p[0] + m[7] * p[1] + m[15] > 1e-3)) return null;
        r = [Math.min(r[0], p[0]), Math.min(r[1], p[1]), Math.max(r[2], p[0]), Math.max(r[3], p[1])];
      }
    }
    return r;
  }
  /* Shrink a box (layer units) to what is visible plus the reach of the effects, on a coarse grid so caches survive small moves. */
  crop(X, L, t, M, box, list, B, s) {
    if (X.full) return box;
    const big = Math.max(box[2] - box[0], box[3] - box[1]) * s,
      area = (box[2] - box[0]) * (box[3] - box[1]) * s * s;
    if ((big < 2200 && area < X.W * X.H * 1.6) || list.some((e) => e.F.far)) return box;
    const v = this.sees(X, L, t, M);
    if (!v) {
      X.soften = true;
      return box;
    }
    const m = list.reduce((a, e) => a + (e.F.reach?.(e.v) ?? e.F.pad?.(e.v, B) ?? 0), 2 / s),
      g = 96 / s,
      c = [
        Math.max(box[0], Math.floor((v[0] - m) / g) * g),
        Math.max(box[1], Math.floor((v[1] - m) / g) * g),
        Math.min(box[2], Math.ceil((v[2] + m) / g) * g),
        Math.min(box[3], Math.ceil((v[3] + m) / g) * g),
      ];
    return c[2] > c[0] && c[3] > c[1] ? c : null;
  }

  /* The pixels of a layer in its own space, with masks and effects applied. */
  surface(X, L, t, M, cam) {
    const G = this.G,
      { C } = X,
      lt = t - L.st,
      list = this.fxList(L, C, lt),
      masks = L.masks.some((m) => m.mode !== 'none');
    const a = L.p.anchor.k || L.p.anchor.x ? [0, 0] : L.p.anchor.v,
      w = Math.abs(M[3] * a[0] + M[7] * a[1] + M[15]) || 1,
      sc = clamp(Math.max(Math.hypot(M[0], M[1], M[2] * 0.3), Math.hypot(M[4], M[5], M[6] * 0.3)) / w, 0.002, 40) * X.k;
    if (cam && cam.aperture > 0) {
      const z = m4.p(M, a[0], a[1])[3],
        r = Math.min((cam.aperture * Math.abs(z - cam.focus)) / Math.max(z, 1) / (sc / X.k), 300);
      if (r > 0.5) list.push({ F: FX.blur, v: { r, dir: 0, edge: false } });
    }

    if (L.type === 'text' || L.type === 'shape' || L.type === 'actor') {
      const text = L.type === 'text',
        man = L.type === 'actor',
        Q = (text ? textScene : man ? actorScene : shapeScene)(L, C, lt);
      let [x0, y0, x1, y1] = Q.ink;
      if (!(x1 > x0 && y1 > y0) || (!text && !Q.T.length)) return null;
      const B = [Q.box[0], Q.box[1], Q.box[2] - Q.box[0], Q.box[3] - Q.box[1]],
        pad = Math.min(
          list.reduce((s, e) => s + (e.F.pad?.(e.v, B) || 0), 0),
          1500,
        );
      let s = clamp(step2(sc), 0.02, 16);
      const c0 = this.crop(X, L, t, M, [x0 - pad, y0 - pad, x1 + pad, y1 + pad], list, B, s);
      if (!c0) return null;
      [x0, y0, x1, y1] = c0;
      const lim = Math.min(G.max, 4096),
        big = Math.max(x1 - x0, y1 - y0);
      if (big * s > lim - 4) s = (lim - 4) / big;
      const ox = Math.floor(x0 * s - 1) / s,
        oy = Math.floor(y0 * s - 1) / s,
        up = (v) => Math.min(lim, Math.ceil((v * s + 2) / 32) * 32),
        w0 = up(x1 - ox),
        h0 = up(y1 - oy);
      const key =
        L.id +
        s +
        '|' +
        ox +
        '|' +
        oy +
        '|' +
        w0 +
        '|' +
        h0 +
        '|' +
        media.fontsRev +
        JSON.stringify(text ? [Q.x, Q.U] : man ? Q.key : [Q.v, Q.sh]);
      const c = this.keep(key, () => {
        this.cv.width = w0;
        this.cv.height = h0;
        (text ? drawText : man ? drawActor : drawShape)(this.cx, Q, s, ox, oy);
        const tex = G.texture();
        G.upload(tex, this.cv);
        return { tex, px: w0 * h0 };
      });
      let F = { tex: c.tex, w: w0, h: h0, s, x: ox, y: oy, soft: true, bx: B[0], by: B[1], bw: B[2], bh: B[3] };
      if (masks) F = this.masks(X, L, lt, F);
      return this.effects(X, L, t, F, list);
    }

    const [bw, bh] = rawSize(L, C);
    let F = { tex: G.white, w: bw, h: bh, s: 1, x: 0, y: 0, gw: bw, gh: bh },
      max = 2;
    if (L.type === 'solid') F.col = [...L.color.slice(0, 3), 1];
    else if (L.type === 'comp') {
      const K = S.P.comps[L.src];
      if (!K || X.V.depth > 12) return null;
      const k = Math.min(step2(sc), 2, G.max / Math.max(K.w, K.h)),
        st = clamp(srcTime(L, C, t), 0, Math.max(K.dur - 1e-4, 0));
      if (srcTime(L, C, t) < -1e-6 || srcTime(L, C, t) >= K.dur) return null;
      const r = this.comp(K, st, Math.max(1, Math.round(K.w * k)), Math.max(1, Math.round(K.h * k)), {
        ...X.V,
        bg: false,
        root: false,
        depth: (X.V.depth || 0) + 1,
        path: X.V.path + L.id + '/',
      });
      F = { ...F, tex: r.tex, rt: r, w: r.w, h: r.h, s: r.w / K.w };
      max = r.w / K.w;
    } else if (L.type === 'image' || L.type === 'video') {
      const m = L.type === 'image' ? media.image(L.src, G) : media.video(X.V.path + L.id, L, C, t, G, X.V);
      if (!m) return null;
      F = { ...F, tex: m.tex, w: m.w, h: m.h, s: m.w / bw };
      max = Math.max(m.w / bw, 0.05);
      if (m.next)
        F =
          (m.pair && between(G, this, F, m.next, m.mix, m.pair)) ||
          G.pass(
            F,
            `uniform sampler2D Q; uniform float k; vec4 fx(vec2 p){ return mix(texture(A,p),texture(Q,p),k); }`,
            { Q: m.next, k: m.mix },
          );
    }
    if (!list.length && !masks) return F;

    const B = [0, 0, bw, bh],
      pad = Math.min(
        list.reduce((s, e) => s + (e.F.pad?.(e.v, B) || 0), 0),
        1500,
      );
    let s = Math.min(step2(sc), max);
    X.soften = false;
    const c = this.crop(X, L, t, M, [-pad, -pad, bw + pad, bh + pad], list, B, s);
    if (!c) {
      G.free(F);
      return null;
    }
    const big = Math.max(c[2] - c[0], c[3] - c[1]);
    if (big * s > G.max) s = G.max / big;
    if (X.soften) s = Math.min(s, Math.sqrt(3e6 / ((c[2] - c[0]) * (c[3] - c[1])))); // passing through the camera plane: too close to be sharp anyway
    const cut = c[0] > -pad || c[1] > -pad || c[2] < bw + pad || c[3] < bh + pad,
      px = (v) => (cut ? Math.min(G.max, Math.ceil((v * s) / 96) * 96) : Math.ceil(v * s)); // cropped surfaces come in a few sizes only, so targets are reused
    const r = G.rt(px(c[2] - c[0]), px(c[3] - c[1]), true);
    G.quad(r, F, m4.t(-c[0], -c[1]), [r.w / s, r.h / s], 1, 'over', F.col);
    G.free(F);
    F = { tex: r.tex, rt: r, w: r.w, h: r.h, s, x: c[0], y: c[1], soft: pad > 0 || cut, bx: 0, by: 0, bw, bh };
    if (masks) F = this.masks(X, L, lt, F);
    return this.effects(X, L, t, F, list);
  }

  masks(X, L, lt, F) {
    const G = this.G,
      { C } = X,
      list = L.masks
        .filter((m) => m.mode !== 'none')
        .map((m) => ({
          m,
          v: Object.fromEntries(
            ['path', 'feather', 'expand', 'opacity'].map((k) => [k, ev(m.p[k], lt, L, C, `mask:${m.id}:${k}`)]),
          ),
        }));
    const c = this.keep(
      'mask' + L.id + JSON.stringify([F.w, F.h, F.s, F.x, F.y, list.map((q) => [q.m.mode, q.m.inv, q.v])]),
      () => {
        let A = { ...F, rt: null, tex: null };
        const first = G.rt(F.w, F.h, true, false);
        if (list[0].m.mode === 'sub' || list[0].m.mode === 'int') G.full(first, RAW, { A: G.white });
        A.tex = first.tex;
        A.rt = first;
        for (const { m, v } of list) {
          this.cv.width = F.w;
          this.cv.height = F.h;
          const c = this.cx;
          c.setTransform(F.s, 0, 0, F.s, -F.x * F.s, -F.y * F.s);
          c.fillStyle = c.strokeStyle = '#fff';
          c.lineJoin = 'round';
          c.beginPath();
          if (v.path) trace(c, { s: pathSegs({ ...v.path, c: true }), c: true });
          c.fill();
          if (v.expand) {
            c.lineWidth = Math.abs(v.expand) * 2;
            if (v.expand < 0) c.globalCompositeOperation = 'destination-out';
            c.stroke();
            c.globalCompositeOperation = 'source-over';
          }
          const tex = G.texture();
          G.upload(tex, this.cv);
          let Q = { ...F, rt: null, tex };
          if (v.feather > 0) Q = G.blur(Q, v.feather * 0.42 * F.s, 0, { keep: true });
          A = G.pass(
            A,
            MASK,
            { Q: Q.tex, op: v.opacity / 100, inv: m.inv ? 1 : 0, md: ['add', 'sub', 'int', 'diff'].indexOf(m.mode) },
            { deep: false },
          );
          G.free(Q);
          G.gl.deleteTexture(tex);
        }
        return { tex: A.tex, rt: A.rt, px: F.w * F.h };
      },
    );
    return G.pass(F, `uniform sampler2D Q; vec4 fx(vec2 p){ return texture(A,p)*texture(Q,p).a; }`, { Q: c.tex });
  }

  /* ---------- texture cache (least recently used goes first) ---------- */
  keep(key, make) {
    let c = this.cache.get(key);
    if (c) {
      this.cache.delete(key);
      this.cache.set(key, c);
      c.f = this.G.frame;
      return c;
    }
    const n = this.G.late;
    c = make();
    c.f = this.G.frame;
    if (this.G.late > n) {
      this.junk.push(c);
      return c;
    }
    this.cache.set(key, c);
    this.px += c.px;
    return c;
  }
  trim() {
    for (const c of this.junk.splice(0)) c.rt ? this.G.put(c.rt) : this.G.gl.deleteTexture(c.tex);
    for (const [k, c] of this.cache) {
      if (this.px < BUDGET && this.cache.size < 300) break;
      if (c.f >= this.G.frame - 1) break;
      this.cache.delete(k);
      this.px -= c.px;
      c.rt ? this.G.put(c.rt) : this.G.gl.deleteTexture(c.tex);
    }
  }
}

/* Bounds of a layer in its own space, for selection boxes, hit tests and new effects. */
export function bounds(L, C, t = S.time) {
  if (L.type === 'text') return textScene(L, C, t - L.st).box;
  if (L.type === 'shape') return shapeScene(L, C, t - L.st).box;
  if (L.type === 'actor') return actorScene(L, C, t - L.st).box;
  if (L.type === 'null') return [-50, -50, 50, 50];
  if (L.type === 'model') {
    const h = media.get(L.src).model?.half || [100, 100];
    return [-h[0], -h[1], h[0], h[1]];
  }
  const [w, h] = rawSize(L, C);
  return [0, 0, w, h];
}
const norm = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((x) => x / l);
  },
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function skinBox(g) {
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < g.pos.length; i += 9)
    for (let k = 0; k < 3; k++) {
      const v = g.pos[i + k];
      if (v < b[k]) b[k] = v;
      if (v > b[k + 3]) b[k + 3] = v;
    }
  return b;
}
probe.size = (L, C) => bounds(L, C);
probe.travel = (L, C, t) => {
  const s = ev(L.p.scale, t - L.st, L, C, 'scale');
  return (actorScene(L, C, Math.max(t, L.ip) - L.st).x * s[0]) / 100;
};
probe.audio = (L, t, C) => media.level(L || C?.layers.find(hasAudio), t);
