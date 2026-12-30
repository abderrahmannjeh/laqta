// Drawing what the roto brush and the stabilizer worked out. Their results are stored with the effect; nothing is analysed here.
import { clamp } from './util.js';
import { mat3 } from './cv.js';
import { unpack } from './seg.js';
import { media } from './media.js';
import { asset, srcTime, S, eye3 } from './model.js';

export const frameRate = (L) =>
  L.type === 'video' ? asset(L.src)?.fps || 30 : L.type === 'comp' ? S.P.comps[L.src]?.fps || 30 : 0;
/* The number of the source frame a layer shows at composition time t: cut-outs belong to source frames, so speed changes do not disturb them. */
export const frameAt = (L, C, t) => {
  const f = frameRate(L);
  return f ? Math.floor(srcTime(L, C, t) * f + 0.02) : 0;
};

/* The small mask is fitted to the full picture: around the edge, opacity is explained from colour, which brings back fine detail. */
const FIT = `uniform sampler2D Q; vec4 fx(vec2 p){ vec2 e=1./R; vec3 mi=vec3(0); float mp=0.,n=0.; mat3 cv=mat3(0.); vec3 ip=vec3(0); for(int y=-4;y<=4;y++) for(int x=-4;x<=4;x++){ vec2 u=p+vec2(x,y)*e; vec3 c=texture(A,u).rgb; float m=texture(Q,u).r; mi+=c; mp+=m; ip+=c*m; cv+=outerProduct(c,c); n+=1.; } mi/=n; mp/=n; cv=cv/n-outerProduct(mi,mi); ip=ip/n-mi*mp; float eps=.0012; cv[0][0]+=eps; cv[1][1]+=eps; cv[2][2]+=eps; vec3 a=inverse(cv)*ip; return vec4(a,mp-dot(a,mi)); }`;
const MEAN = `vec4 fx(vec2 p){ vec2 e=1./R; vec4 s=vec4(0); for(int y=-3;y<=3;y++) for(int x=-3;x<=3;x++) s+=texture(A,p+vec2(x,y)*e); return s/49.; }`;
const SHOW = `uniform sampler2D Q,K; uniform float con,shift,fine,view,inv,clean; uniform vec2 px; vec4 fx(vec2 p){ vec4 a=texture(A,p); vec3 c=a.a>1e-3?a.rgb/a.a:vec3(0); vec2 u=(toL(p)-B.xy)/B.zw; float m=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) m+=texture(Q,u+vec2(x,y)*px*.6).r; m/=9.; vec4 k=texture(K,u); float g=clamp(dot(k.rgb,c)+k.a,0.,1.); float near=1.-smoothstep(.0,.5,abs(m-.5)); m=mix(m,g,fine*.01*max(near,step(.02,m)*step(m,.98)*.8)); m=clamp(m+shift*.004,0.,1.); float w=mix(.5,.04,con*.01); m=smoothstep(.5-w,.5+w,m); if(inv>.5) m=1.-m;
  if(view>1.5) return vec4(mix(a.rgb,a.rgb*.35+vec3(.65,.05,.08)*a.a,1.-m),a.a); if(view>.5) return vec4(vec3(m)*a.a,a.a); if(clean>0.){ vec2 d=vec2(dFdx(m),dFdy(m)); vec3 s=vec3(0); float n=0.; for(int i=1;i<=5;i++){ for(int q=0;q<8;q++){ float t=float(q)*.785398; vec2 o=vec2(cos(t),sin(t))*float(i)*px*1.2; float w2=texture(Q,u+o).r; w2*=w2*w2; vec4 z=texture(A,toU((u+o)*B.zw+B.xy)); s+=z.rgb*w2; n+=z.a*w2; } } if(n>.1) c=mix(c,s/n,clean*.01*(1.-smoothstep(.55,1.,m))); return vec4(c*a.a*m,a.a*m); } return a*m; }`;
export function maskTexture(G, env, id, frame) {
  const M = id && media.get(id).matte;
  if (!M) return null;
  let k = frame;
  if (!M.f.has(k)) {
    let b = null;
    for (const q of M.f.keys()) if (b === null || Math.abs(q - k) < Math.abs(b - k)) b = q;
    if (b === null || Math.abs(b - k) > 1) return null;
    k = b;
  }
  return env.keep(`matte${id}:${k}`, () => {
    const m = unpack(M.f.get(k), M.w * M.h),
      d = new Uint8Array(m.length * 4);
    for (let i = 0; i < m.length; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = d[i * 4 + 3] = m[i];
    const gl = G.gl,
      t = G.texture();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, M.w, M.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    return { tex: t, px: m.length, w: M.w, h: M.h };
  });
}
export function rotoRun(G, F, v, env) {
  const f = env.f,
    q = maskTexture(G, env, f.seg, frameAt(env.L, env.C, env.at));
  if (!q) return F;
  const w = q.w,
    h = q.h,
    B = [F.bx ?? F.x, F.by ?? F.y, F.bw ?? F.w / F.s, F.bh ?? F.h / F.s];
  let lo = G.pass(
    F,
    `vec4 fx(vec2 p){ vec2 l=p*B.zw+B.xy; vec2 d=B.zw/vec2(${w}.,${h}.)*.25; vec4 s=vec4(0); for(int i=0;i<4;i++) s+=texture(A,toU(l+d*(vec2(i&1,i>>1)*2.-1.))); s*=.25; return s.a>1e-3?vec4(s.rgb/s.a,1.):vec4(0); }`,
    {},
    { w, h, keep: true, deep: false },
  );
  lo = G.pass(lo, FIT, { Q: q.tex }, { deep: true });
  lo = G.pass(lo, MEAN, {}, { deep: true });
  let Q = { tex: q.tex, w, h, s: w / B[2], x: B[0], y: B[1] },
    own = null;
  if (v.fea > 0) own = Q = G.blur(Q, (v.fea * 0.5 * w) / B[2], 0, { keep: true });
  const o = G.pass(F, SHOW, {
    Q: Q.tex,
    K: lo.tex,
    con: v.con,
    shift: v.shift,
    fine: v.fea > 2 ? v.fine * 0.3 : v.fine,
    view: v.tint && S.tool === 'roto' && !eye3.off ? 2 : v.view,
    inv: v.inv ? 1 : 0,
    clean: v.clean,
    px: [1 / w, 1 / h],
  });
  G.free(lo);
  if (own) G.free(own);
  return o;
}

/* ---------- stabilizer ----------
   f.mo = { t0, fps, w, h, m: [[8 numbers]] }: how the picture moved from each frame to the next, in layer pixels. */
const memo = new Map();
export function steady(mo, smooth, still) {
  const key = mo.id + '|' + smooth + '|' + still;
  let r = memo.get(key);
  if (r) return r;
  if (memo.size > 8) memo.delete(memo.keys().next().value);
  const M = mo.m.map((m) => [...m, 1]),
    n = M.length + 1,
    nm = (m) => m.map((x) => x / m[8]),
    S = [],
    { w, h } = mo;
  if (still) {
    let H = mat3.id();
    S.push(H);
    for (let k = 0; k < n - 1; k++) {
      H = nm(mat3.mul(H, mat3.inv(M[k])));
      S.push(H);
    }
  } else {
    const sg = Math.max(0.01, (smooth / 100) ** 1.5 * mo.fps * 1.6),
      rad = Math.min(Math.ceil(sg * 2.5), Math.round(mo.fps * 4));
    for (let i = 0; i < n; i++) {
      const A = new Array(9).fill(0);
      let W = 0;
      for (const d of [1, -1]) {
        let H = mat3.id();
        for (let k = d > 0 ? 0 : 1; k <= rad; k++) {
          const j = i + d * k;
          if (j < 0 || j >= n) break;
          if (k) H = nm(d > 0 ? mat3.mul(M[j - 1], H) : mat3.mul(mat3.inv(M[j]), H));
          const g = Math.exp((-k * k) / (2 * sg * sg));
          W += g;
          for (let q = 0; q < 9; q++) A[q] += H[q] * g;
        }
      }
      S.push(nm(A.map((x) => x / W)));
    }
  }
  let z = 1;
  const c = [w / 2, h / 2];
  for (const H of S) {
    const I = mat3.inv(H);
    if (!I) continue;
    const ok = (s) =>
      [
        [0, 0],
        [w, 0],
        [0, h],
        [w, h],
      ].every((p) => {
        const q = mat3.ap(I, c[0] + (p[0] - c[0]) / s, c[1] + (p[1] - c[1]) / s);
        return q[0] >= -0.5 && q[1] >= -0.5 && q[0] <= w + 0.5 && q[1] <= h + 0.5;
      });
    if (ok(z)) continue;
    let a = z,
      b = 4;
    for (let k = 0; k < 18; k++) {
      const m = (a + b) / 2;
      ok(m) ? (b = m) : (a = m);
    }
    z = Math.min(b, 4);
  }
  r = { S: S.map((H) => mat3.inv(H) || mat3.id()), z };
  memo.set(key, r);
  return r;
}
const WARP = `uniform mat3 H; uniform float frame; vec4 fx(vec2 p){ vec3 q=H*vec3(toL(p)-B.xy,1.); vec2 l=q.xy/q.z; if(frame>1.5) l=B.zw-abs(B.zw-mod(l,2.*B.zw)); vec2 d=min(l,B.zw-l)*S; float e=frame>1.5?1.:clamp(min(d.x,d.y)+1.,0.,1.); return texture(A,toU(l+B.xy))*e; }`;
export function stabRun(G, F, v, env) {
  const mo = env.f.mo;
  if (!mo) return F;
  const { S: L, z } = steady(mo, v.smooth, v.still),
    x = clamp((env.t - mo.t0) * mo.fps, 0, L.length - 1),
    i = Math.floor(x),
    u = x - i,
    a = L[i],
    b = L[Math.min(i + 1, L.length - 1)];
  let H = a.map((q, k) => (q / a[8]) * (1 - u) + (b[k] / b[8]) * u);
  if (v.frame === 0 && z > 1)
    H = mat3.mul(H, [1 / z, 0, (mo.w / 2) * (1 - 1 / z), 0, 1 / z, (mo.h / 2) * (1 - 1 / z), 0, 0, 1]);
  return G.pass(F, WARP, { H: mat3.T(H), frame: v.frame });
}
