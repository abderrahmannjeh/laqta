// The second half of the effect library: channel work, layer styles, perspective, simulation, more colour, distortion, generators and wipes.
import { n, c, b, e, pt, px, pct, pm, dg, AMT, CEN, ANG, COL, SOFT, DONE, EVO, SPEED, EDGE, over } from './fxkit.js';
import { D2R, clamp } from './util.js';
import { drawPuppet } from './puppet.js';
import { AUDIO } from './audiofx.js';

const lay = (k, l) => ({ k, l, t: 'layer', d: '' }),
  ALPHA = n('op', 'Opacity', 75, pct);
/* Forward warping: a fine grid is moved point by point. move(u, v) gets 0..1 across the layer and answers in layer units. */
const grids = new Map();
function bend(G, F, nx, ny, move) {
  const B = [F.bx ?? F.x, F.by ?? F.y, F.bw ?? F.w / F.s, F.bh ?? F.h / F.s],
    key = [nx, ny, ...B].join();
  let g = grids.get(key);
  if (!g) {
    const v = new Float32Array((nx + 1) * (ny + 1) * 2),
      T = new Uint16Array(nx * ny * 6);
    let i = 0;
    for (let y = 0; y <= ny; y++)
      for (let x = 0; x <= nx; x++) {
        v[i++] = B[0] + (B[2] * x) / nx;
        v[i++] = B[1] + (B[3] * y) / ny;
      }
    i = 0;
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const a = y * (nx + 1) + x;
        T.set([a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1], i);
        i += 6;
      }
    if (grids.size > 12) grids.clear();
    grids.set(key, (g = { v, T }));
  }
  const V = new Float32Array(g.v.length);
  let i = 0;
  for (let y = 0; y <= ny; y++)
    for (let x = 0; x <= nx; x++) {
      const p = move(x / nx, y / ny, B);
      V[i++] = p[0];
      V[i++] = p[1];
    }
  const o = drawPuppet(G, F, g, V, g.T);
  G.free(F);
  return o;
}
const WARPS = [
  'Arc',
  'Arc lower',
  'Arc upper',
  'Arch',
  'Bulge',
  'Shell',
  'Flag',
  'Wave',
  'Fish',
  'Rise',
  'Fisheye',
  'Inflate',
  'Squeeze',
  'Twist',
];
const H = Math.PI / 2,
  warp = [
    (x, y, k, a) => {
      const t = k * H;
      if (Math.abs(t) < 1e-3) return [x, y];
      const R = a / t,
        u = -y;
      return [((R + u) * Math.sin(x * t)) / a, -((R + u) * Math.cos(x * t) - R) - (R * (1 - Math.cos(t))) / 2];
    },
    (x, y, k) => [x, y + (k * (1 - x * x) * (y + 1)) / 2],
    (x, y, k) => [x, y - (k * (1 - x * x) * (1 - y)) / 2],
    (x, y, k) => [x, y - k * (Math.cos(x * H) - 0.5)],
    (x, y, k) => [x, y * (1 + k * Math.cos(x * H))],
    (x, y, k) => [x * (1 + ((k * (y + 1)) / 2) * 0.8), y + k * (1 - x * x) * (y + 1) * 0.25],
    (x, y, k) => [x, y + k * 0.6 * Math.sin(x * Math.PI)],
    (x, y, k) => [x, y + k * 0.7 * Math.sin(x * Math.PI) * (1 - y * y)],
    (x, y, k) => [x, y * (1 + k * 0.8 * Math.sin((x * 0.5 + 0.5) * 5.4))],
    (x, y, k) => [x, y - k * 0.7 * Math.sin(x * H)],
    (x, y, k) => {
      const r = x * x + y * y,
        s = r < 1 ? 1 + k * 0.7 * (1 - r) : 1;
      return [x * s, y * s];
    },
    (x, y, k) => [x * (1 + k * 0.45 * (1 - y * y)), y * (1 + k * 0.45 * (1 - x * x))],
    (x, y, k) => [x * (1 - k * 0.5 * (1 - y * y)), y * (1 + k * 0.4 * (1 - x * x))],
    (x, y, k) => {
      const r = Math.min(Math.hypot(x, y), 1),
        t = k * Math.PI * (1 - r) ** 1.3,
        q = Math.cos(t),
        s = Math.sin(t);
      return [x * q - y * s, x * s + y * q];
    },
  ];
const HGT = `uniform sampler2D Q; `;
const BEV = `float hh(vec2 p){ return texture(Q,p).a; }`;
const PERS = `vec3 rx(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(v.x,v.y*c-v.z*s,v.y*s+v.z*c); } vec3 ry(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(v.x*c+v.z*s,v.y,-v.x*s+v.z*c); } vec3 rz(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(v.x*c-v.y*s,v.x*s+v.y*c,v.z); }
vec3 inv3(vec3 v){ return rz(ry(rx(v,-rotx*PI/180.),-roty*PI/180.),-rotz*PI/180.); } vec3 fwd3(vec3 v){ return rx(ry(rz(v,rotz*PI/180.),roty*PI/180.),rotx*PI/180.); }`;
const R3 = [n('rotx', 'X rotation', 0, dg), n('roty', 'Y rotation', 0, dg), n('rotz', 'Z rotation', 0, dg)];

/* Pieces that fly apart: every piece is one instance, its place a pure function of time. */
const SHARD_VS = `#version 300 es
in vec2 a; out vec2 uv; out float li,fa; uniform vec2 R,O,cell,focus; uniform vec4 B; uniform float S,t,force,grav,spin,rnd,kind,wavev,fade,nx;
uint hu(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; } float r(int i,int k){ return float(hu(uint(i)*2654435761u+uint(k)*0x9e3779b9u))/4294967295.; }
void main(){ int id=gl_InstanceID,q=kind>.5?id/2:id; vec2 g=vec2(float(q%int(nx)),float(q/int(nx))); vec2 k=a; if(kind>.5){ bool up=id%2==0; k=up?vec2(min(a.x+a.y*0.,1.)*(1.-a.y*step(.5,a.x)),a.y):vec2(1.-a.x*(1.-a.y*step(.5,a.x)),1.-a.y); if(!up) k=vec2(1.)-vec2(a.x*(1.-a.y*step(.5,a.x)),a.y); } vec2 off=kind<.5&&mod(g.y,2.)>.5?vec2(-.5,0.):vec2(0);
  vec2 rest=B.xy+(g+off+k)*cell,c=B.xy+(g+off+(kind>.5?(id%2==0?vec2(.33):vec2(.67)):vec2(.5)))*cell; float d=length(c-focus),s=max(t-d/max(wavev,1.),0.); vec2 dir=(c-focus)/max(d,1.); float pw=force*(1.-rnd*.8*r(id,1)); vec3 v=vec3(dir*pw*(.4+.6*r(id,2)),-pw*(.2+.9*r(id,3))); v.xy+=pw*rnd*.6*(vec2(r(id,4),r(id,5))-.5);
  vec3 p=vec3(rest-c,0.); float an=spin*s*(.3+r(id,6)); vec3 ax=normalize(vec3(r(id,7)-.5,r(id,8)-.5,r(id,9)*.6-.3)+1e-4); p=p*cos(an)+cross(ax,p)*sin(an)+ax*dot(ax,p)*(1.-cos(an)); vec3 nn=vec3(0,0,1); nn=nn*cos(an)+cross(ax,nn)*sin(an)+ax*ax.z*(1.-cos(an)); li=s>0.?.45+.55*abs(nn.z)+.25*max(dot(nn,normalize(vec3(-.4,-.6,.7))),0.):1.;
  vec3 w=vec3(c,0.)+p+v*s+vec3(0.,.5*grav*s*s,0.); float D=max(B.z,B.w)*1.6,z=D+w.z; fa=fade>0.?1.-smoothstep(fade*.5,fade,s):1.; vec2 m=B.xy+B.zw*.5; vec2 l=m+(w.xy-m)*D/max(z,1.); uv=(rest-O)*S/R; vec2 y=(l-O)*S/R; gl_Position=vec4((y*2.-1.),0.,1.); if(z<D*.04) gl_Position=vec4(2,2,0,1); }`;
const SHARD_FS = `#version 300 es
precision highp float; in vec2 uv; in float li,fa; out vec4 o; uniform sampler2D A; void main(){ vec2 e=step(vec2(0),uv)*step(uv,vec2(1)); vec4 c=texture(A,uv)*e.x*e.y; o=vec4(c.rgb*min(li,1.25),c.a)*fa; }`;
const CARD_VS = `#version 300 es
in vec2 a; out vec2 uv; out float bk,li; uniform vec2 R,O; uniform vec4 B; uniform float S,nx,ny,done,axis,ord,rnd,seed,turn;
float r(vec2 g){ uint x=uint(g.x)*73856093u^uint(g.y)*19349663u^uint(seed)*83492791u; x^=x>>16; x*=0x7feb352du; x^=x>>15; return float(x)/4294967295.; }
void main(){ vec2 g=vec2(float(gl_InstanceID%int(nx)),float(gl_InstanceID/int(nx))),N=vec2(nx,ny),cs=B.zw/N,c=B.xy+(g+.5)*cs; vec2 u=(g+.5)/N; float w=ord<.5?u.x:ord<1.5?1.-u.x:ord<2.5?u.y:ord<3.5?1.-u.y:ord<4.5?(u.x+u.y)*.5:length(u-.5)*1.4142; w=mix(w,r(g),rnd*.01); float k=clamp((done*.01*1.6-w*.6)/1.,0.,1.); k=k*k*(3.-2.*k); float an=k*PI_*turn; vec3 p=vec3((a-.5)*cs,0.); float C=cos(an),s=sin(an); p=axis<.5?vec3(p.x*C,p.y,-p.x*s):vec3(p.x,p.y*C,-p.y*s); bk=C<0.?1.:0.; li=1.-.45*abs(s); float D=max(B.z,B.w)*1.8; vec2 m=B.xy+B.zw*.5,l=m+(c+p.xy-m)*D/(D+p.z); vec2 q=a; if(C<0.){ if(axis<.5) q.x=1.-q.x; else q.y=1.-q.y; } uv=(B.xy+(g+q)*cs-O)*S/R; vec2 y=(l-O)*S/R; gl_Position=vec4(y*2.-1.,0.,1.); }`.replace(
  'PI_',
  '3.14159265',
);
const CARD_FS = `#version 300 es
precision highp float; in vec2 uv; in float bk,li; out vec4 o; uniform sampler2D A,Q; uniform float has; uniform vec4 qb; void main(){ if(bk>.5){ if(has<.5) discard; o=texture(Q,uv*qb.zw+qb.xy); } else o=texture(A,uv); o.rgb*=li; }`;
function pieces(G, F, vs, fs, N, u) {
  const r = G.rt(F.w, F.h, true),
    gl = G.gl,
    P = G.prog(vs, fs);
  G.target(r);
  gl.useProgram(P.p);
  G.blend('over');
  G.uniforms(P, {
    A: F.tex,
    R: [F.w, F.h],
    O: [F.x, F.y],
    S: F.s,
    B: [F.bx ?? F.x, F.by ?? F.y, F.bw ?? F.w / F.s, F.bh ?? F.h / F.s],
    ...u,
  });
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N);
  const o = { ...F, tex: r.tex, rt: r };
  G.free(F);
  return o;
}
/* Another layer, stretched over this one. */
const other = (G, F, id, env, f) => {
    const m = id && env.layer(id);
    if (!m) return F;
    const o = f(m);
    G.free(m);
    return o;
  },
  OV = `vec4 ot(vec2 p){ return texture(Q,(toL(p)-B.xy)/B.zw); }`;

export const MORE = {
  /* ---------------- blur ---------------- */
  bilat: {
    c: 'blur',
    n: 'Bilateral blur',
    p: [n('r', 'Radius', 12, { ...px, max: 100 }), n('thr', 'Threshold', 12, pct)],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p),s=vec4(0); float w=0.; for(int i=0;i<72;i++){ float t=float(i)+.5,q=sqrt(t/72.),g=t*2.39996; vec4 k=texture(A,p+vec2(cos(g),sin(g))*q*r*S/R); vec4 d=k-a; float m=exp(-dot(d,d)/(2.*thr*thr*1e-4+1e-5))*exp(-q*q*1.4); s+=k*m; w+=m; } return w>0.?s/w:a; }`,
  },
  chblur: {
    c: 'blur',
    n: 'Channel blur',
    p: [
      n('rr', 'Red radius', 0, { ...px, max: 500 }),
      n('gg', 'Green radius', 0, { ...px, max: 500 }),
      n('bb', 'Blue radius', 20, { ...px, max: 500 }),
      n('aa', 'Alpha radius', 0, { ...px, max: 500 }),
    ],
    pad: (v) => Math.max(v.rr, v.gg, v.bb, v.aa) * 1.5,
    run: (G, F, v) => {
      const q = [v.rr, v.gg, v.bb, v.aa].map((r) => (r > 0 ? G.blur(F, r * 0.5 * F.s, 0, { keep: true }) : null)),
        o = G.pass(
          F,
          `uniform sampler2D Q0,Q1,Q2,Q3; vec4 fx(vec2 p){ return vec4(texture(Q0,p).r,texture(Q1,p).g,texture(Q2,p).b,texture(Q3,p).a); }`,
          Object.fromEntries(q.map((x, i) => ['Q' + i, x ? x.tex : F.tex])),
        );
      q.forEach((x) => x && G.free(x));
      return o;
    },
  },
  compblur: {
    c: 'blur',
    n: 'Compound blur',
    p: [lay('map', 'Blur map'), n('r', 'Maximum blur', 40, { ...px, max: 400 }), b('inv', 'Invert map')],
    pad: (v) => v.r,
    run: (G, F, v, env) =>
      other(G, F, v.map, env, (m) =>
        G.pass(
          F,
          `uniform sampler2D Q; uniform float r,inv; ${OV} vec4 fx(vec2 p){ vec4 k=ot(p); float z=lum(k.rgb); if(inv>.5) z=1.-z; z*=r; vec4 s=vec4(0); for(int i=0;i<90;i++){ float t=float(i)+.5,q=sqrt(t/90.),g=t*2.39996; s+=texture(A,p+vec2(cos(g),sin(g))*q*z*S/R); } return s/90.; }`,
          { Q: m.tex, r: v.r, inv: v.inv },
        ),
      ),
  },

  /* ---------------- colour ---------------- */
  autolev: {
    c: 'color',
    n: 'Auto levels',
    p: [
      e('mode', 'Mode', ['Contrast', 'Colour'], 1),
      n('clipB', 'Clip black', 0.1, { min: 0, max: 10, step: 0.1, unit: '%' }),
      n('clipW', 'Clip white', 0.1, { min: 0, max: 10, step: 0.1, unit: '%' }),
      n('orig', 'Blend with original', 0, pct),
    ],
    run: (G, F, v) => {
      const s = G.pass(F, `vec4 fx(vec2 p){ return texture(A,p); }`, {}, { w: 64, h: 36, keep: true, deep: false }),
        d = new Uint8Array(64 * 36 * 4),
        gl = G.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.rt.fb);
      gl.readPixels(0, 0, 64, 36, gl.RGBA, gl.UNSIGNED_BYTE, d);
      G.free(s);
      const h = [0, 1, 2].map(() => new Uint32Array(256));
      let N = 0;
      for (let i = 0; i < d.length; i += 4)
        if (d[i + 3] > 200) {
          N++;
          for (let k = 0; k < 3; k++) h[k][d[i + k]]++;
        }
      const lo = [0, 0, 0],
        hi = [1, 1, 1];
      if (N)
        h.forEach((q, k) => {
          let s = 0,
            i = 0;
          while (i < 255 && (s += q[i]) <= (N * v.clipB) / 100) i++;
          lo[k] = i / 255;
          s = 0;
          i = 255;
          while (i > 0 && (s += q[i]) <= (N * v.clipW) / 100) i--;
          hi[k] = Math.max(i / 255, lo[k] + 0.02);
        });
      if (!v.mode) {
        lo.fill(Math.min(...lo));
        hi.fill(Math.max(...hi));
      }
      return G.pass(
        F,
        `uniform vec3 lo,hi; uniform float orig; vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); return pr(mix(clamp((a.rgb-lo)/(hi-lo),0.,1.),a.rgb,orig*.01),a.a); }`,
        { lo, hi, orig: v.orig },
      );
    },
  },
  bw: {
    c: 'color',
    n: 'Black & white',
    p: [
      n('re', 'Reds', 40, { min: -200, max: 300, sl: 1 }),
      n('ye', 'Yellows', 60, { min: -200, max: 300, sl: 1 }),
      n('gr', 'Greens', 40, { min: -200, max: 300, sl: 1 }),
      n('cy', 'Cyans', 60, { min: -200, max: 300, sl: 1 }),
      n('bl', 'Blues', 20, { min: -200, max: 300, sl: 1 }),
      n('ma', 'Magentas', 80, { min: -200, max: 300, sl: 1 }),
      b('tn', 'Tint'),
      COL([0.9, 0.82, 0.68, 1]),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 x=a.rgb; float mx=max(x.r,max(x.g,x.b)),mn=min(x.r,min(x.g,x.b)),md=x.r+x.g+x.b-mx-mn,k=mn,P,Q; if(mx==x.r){ P=re; Q=x.g>x.b?ye:ma; } else if(mx==x.g){ P=gr; Q=x.r>x.b?ye:cy; } else { P=bl; Q=x.g>x.r?cy:ma; } k+=(mx-md)*P*.01+(md-mn)*Q*.01; vec3 o=vec3(clamp(k,0.,1.)); if(tn>.5) o*=col.rgb/max(lum(col.rgb),.01)*.9; return pr(clamp(o,0.,1.),a.a); }`,
  },
  mixer: {
    c: 'color',
    n: 'Channel mixer',
    p: ['Red', 'Green', 'Blue']
      .flatMap((o, i) =>
        ['r', 'g', 'b'].map((q, j) =>
          n('rgb'[i] + q, `${o} from ${['red', 'green', 'blue'][j]}`, i === j ? 100 : 0, {
            min: -200,
            max: 200,
            unit: '%',
            sl: 1,
          }),
        ),
      )
      .concat(b('mono', 'Monochrome')),
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 x=vec3(dot(a.rgb,vec3(rr,rg,rb)),dot(a.rgb,vec3(gr,gg,gb)),dot(a.rgb,vec3(br,bg,bb)))*.01; if(mono>.5) x=vec3(x.r); return pr(clamp(x,0.,1.),a.a); }`,
  },
  balance: {
    c: 'color',
    n: 'Colour balance',
    p: [
      ['s', 'Shadow'],
      ['m', 'Midtone'],
      ['h', 'Highlight'],
    ]
      .flatMap(([k, l]) =>
        [
          ['r', 'red'],
          ['g', 'green'],
          ['b', 'blue'],
        ].map(([q, w]) => n(k + q, `${l} ${w}`, 0, pm)),
      )
      .concat(b('keep', 'Preserve luminosity', true)),
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); float l=lum(a.rgb); float s=1.-smoothstep(0.,.5,l),h=smoothstep(.5,1.,l),m=1.-s-h; vec3 x=a.rgb+(vec3(sr,sg,sb)*s+vec3(mr,mg,mb)*m+vec3(hr,hg,hb)*h)*.004; x=clamp(x,0.,1.); if(keep>.5) x+=l-lum(x); return pr(clamp(x,0.,1.),a.a); }`,
  },
  vib: {
    c: 'color',
    n: 'Vibrance',
    p: [n('vb', 'Vibrance', 40, pm), n('sat', 'Saturation', 0, pm)],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); float l=lum(a.rgb),m=max(a.r,max(a.g,a.b))-min(a.r,min(a.g,a.b)); float skin=1.-.6*smoothstep(.0,.25,a.r-a.b)*smoothstep(0.,.1,a.r-a.g); return pr(clamp(mix(vec3(l),a.rgb,(1.+sat*.01)*(1.+vb*.012*(1.-m)*skin)),0.,1.),a.a); }`,
  },
  gpg: {
    c: 'color',
    n: 'Gamma, pedestal, gain',
    p: ['Red', 'Green', 'Blue'].flatMap((o) => [
      n(o[0].toLowerCase() + 'm', o + ' gamma', 1, { min: 0.1, max: 5, step: 0.01 }),
      n(o[0].toLowerCase() + 'p', o + ' pedestal', 0, { min: -1, max: 1, step: 0.01 }),
      n(o[0].toLowerCase() + 'n', o + ' gain', 1, { min: 0, max: 5, step: 0.01 }),
    ]),
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 x=pow(clamp(a.rgb,0.,1.),1./vec3(rm,gm,bm))*(vec3(rn,gn,bn)-vec3(rp,gp,bp))+vec3(rp,gp,bp); return pr(clamp(x,0.,1.),a.a); }`,
  },
  photof: {
    c: 'color',
    n: 'Photo filter',
    p: [
      e('kind', 'Filter', ['Warming', 'Cooling', 'Sepia', 'Deep emerald', 'Underwater', 'Custom']),
      COL([1, 0.6, 0.1, 1]),
      n('dens', 'Density', 30, pct),
      b('keep', 'Preserve luminosity', true),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 k=kind<.5?vec3(.93,.54,0.):kind<1.5?vec3(0.,.43,1.):kind<2.5?vec3(.67,.48,.2):kind<3.5?vec3(0.,.55,.4):kind<4.5?vec3(0.,.76,.69):col.rgb; vec3 x=mix(a.rgb,a.rgb*k,dens*.01); if(keep>.5){ float l=lum(x); x*=lum(a.rgb)/max(l,1e-3); } return pr(clamp(x,0.,1.),a.a); }`,
  },
  shhi: {
    c: 'color',
    n: 'Shadow / highlight',
    p: [
      n('sh', 'Shadows', 50, pct),
      n('hi', 'Highlights', 0, pct),
      n('r', 'Radius', 30, { ...px, max: 500 }),
      n('cc', 'Colour correction', 20, pm),
    ],
    run: (G, F, v) => {
      const q = G.blur(F, v.r * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          `uniform sampler2D Q; uniform float sh,hi,cc; vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); float l=lum(un(texture(Q,p)).rgb); float u=1.-smoothstep(0.,.55,l),w=smoothstep(.45,1.,l); vec3 x=a.rgb; x=mix(x,1.-pow(1.-x,vec3(1.+sh*.03)),u); x=mix(x,pow(x,vec3(1.+hi*.02)),w); float m=max(u*sh,w*hi)*.01; x=mix(vec3(lum(x)),x,1.+cc*.01*m); return pr(clamp(x,0.,1.),a.a); }`,
          { Q: q.tex, ...v },
        );
      G.free(q);
      return o;
    },
  },
  selcol: {
    c: 'color',
    n: 'Selective colour',
    p: [
      e('which', 'Colours', [
        'Reds',
        'Yellows',
        'Greens',
        'Cyans',
        'Blues',
        'Magentas',
        'Whites',
        'Neutrals',
        'Blacks',
      ]),
      n('cc', 'Cyan', 0, pm),
      n('mm', 'Magenta', 0, pm),
      n('yy', 'Yellow', 0, pm),
      n('kk', 'Black', 0, pm),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 x=a.rgb; float mx=max(x.r,max(x.g,x.b)),mn=min(x.r,min(x.g,x.b)),md=x.r+x.g+x.b-mx-mn,w; int k=int(which+.5); if(k==0) w=x.r==mx?mx-md:0.; else if(k==2) w=x.g==mx?mx-md:0.; else if(k==4) w=x.b==mx?mx-md:0.; else if(k==1) w=x.b==mn?md-mn:0.; else if(k==3) w=x.r==mn?md-mn:0.; else if(k==5) w=x.g==mn?md-mn:0.; else if(k==6) w=max(mn*2.-1.,0.); else if(k==7) w=1.-abs(mx-.5)-abs(mn-.5); else w=max(1.-mx*2.,0.); vec3 d=-vec3(cc,mm,yy)*.01-kk*.01; return pr(clamp(x+w*d*(d.x+d.y+d.z<0.?x*1.2+.1:1.2-x),0.,1.),a.a); }`,
  },
  toCol: {
    c: 'color',
    n: 'Change to colour',
    p: [
      c('c0', 'From', [0.85, 0.15, 0.12, 1]),
      c('c1', 'To', [0.15, 0.45, 0.9, 1]),
      n('hu0', 'Hue tolerance', 8, pct),
      n('sa0', 'Saturation tolerance', 50, pct),
      n('li0', 'Lightness tolerance', 60, pct),
      SOFT(40),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 h=hsl(a.rgb),f=hsl(c0.rgb),t=hsl(c1.rgb); float d=abs(h.x-f.x); d=min(d,1.-d); float s=soft*.01; float w=1.-smoothstep(hu0*.01*(1.-s),hu0*.01+.002,d); w*=1.-smoothstep(sa0*.01*(1.-s),sa0*.01+.002,abs(h.y-f.y)); w*=1.-smoothstep(li0*.01*(1.-s),li0*.01+.002,abs(h.z-f.z)); vec3 x=unhsl(vec3(fract(h.x-f.x+t.x),clamp(h.y*t.y/max(f.y,.05),0.,1.),clamp(h.z+t.z-f.z,0.,1.))); return pr(mix(a.rgb,x,w),a.a); }`,
  },
  colorama: {
    c: 'color',
    n: 'Colorama',
    p: [
      e('src', 'Get phase from', ['Brightness', 'Hue', 'Saturation', 'Red', 'Green', 'Blue', 'Alpha']),
      n('cyc', 'Cycles', 1, { min: 0, max: 50, step: 0.1 }),
      n('ph', 'Phase shift', 0, dg),
      SPEED(0),
      c('k0', 'Colour 1', [0.06, 0.07, 0.25, 1]),
      c('k1', 'Colour 2', [0.85, 0.2, 0.35, 1]),
      c('k2', 'Colour 3', [1, 0.75, 0.25, 1]),
      c('k3', 'Colour 4', [0.95, 1, 0.9, 1]),
      n('orig', 'Blend with original', 0, pct),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 h=hsl(a.rgb); int s=int(src+.5); float v=s==0?lum(a.rgb):s==1?h.x:s==2?h.y:s==3?a.r:s==4?a.g:s==5?a.b:a.a; v=v*cyc+ph/360.+T*speed; float f=abs(mod(v,2.)-1.); f=(1.-f)*3.; vec3 x=f<1.?mix(k0.rgb,k1.rgb,f):f<2.?mix(k1.rgb,k2.rgb,f-1.):mix(k2.rgb,k3.rgb,min(f-2.,1.)); return pr(mix(x,a.rgb,orig*.01),a.a); }`,
  },

  /* ---------------- keying ---------------- */
  ckey: {
    c: 'key',
    n: 'Colour key',
    p: [COL([0.9, 0.9, 0.9, 1], 'Key colour'), n('tol', 'Tolerance', 15, pct), SOFT(8), b('inv', 'Invert')],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); float d=distance(un(a).rgb,col.rgb)/1.732; float k=smoothstep(tol*.01,(tol+soft)*.01+.001,d); return a*(inv>.5?1.-k:k); }`,
  },
  dmatte: {
    c: 'key',
    n: 'Difference matte',
    p: [
      lay('map', 'Difference layer'),
      n('tol', 'Tolerance', 12, pct),
      SOFT(10),
      n('r', 'Blur before difference', 0, { ...px, max: 50 }),
    ],
    run: (G, F, v, env) =>
      other(G, F, v.map, env, (m) => {
        const q = v.r > 0 ? G.blur(F, v.r * 0.5 * F.s, 0, { keep: true }) : null,
          w = v.r > 0 ? G.blur(m, v.r * 0.5 * m.s, 0, { keep: true }) : null,
          o = G.pass(
            F,
            `uniform sampler2D Q,P; uniform float tol,soft; ${OV} vec4 fx(vec2 p){ vec4 a=texture(P,p),k=ot(p); float d=length(a.rgb-k.rgb)/1.732; return texture(A,p)*smoothstep(tol*.01,(tol+soft)*.01+.001,d); }`,
            { Q: (w || m).tex, P: q ? q.tex : F.tex, tol: v.tol, soft: v.soft },
          );
        if (q) G.free(q);
        if (w) G.free(w);
        return o;
      }),
  },
  spill: {
    c: 'key',
    n: 'Spill suppressor',
    p: [COL([0.13, 0.72, 0.25, 1], 'Colour to remove'), n('amount', 'Suppression', 100, pct)],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 x=a.rgb; int m=col.g>=col.r&&col.g>=col.b?1:col.b>=col.r?2:0; float o=m==1?max(x.r,x.b):m==2?max(x.r,x.g):max(x.g,x.b),q=max(x[m]-o,0.)*amount*.01; x[m]-=q; x+=q*vec3(.3,.3,.3); return pr(x,a.a); }`,
  },

  /* ---------------- channel and matte ---------------- */
  shiftch: {
    c: 'chan',
    n: 'Shift channels',
    p: [
      ['ta', 'Alpha from', 0],
      ['tr', 'Red from', 1],
      ['tg', 'Green from', 2],
      ['tb', 'Blue from', 3],
    ].map(([k, l, d]) =>
      e(
        k,
        l,
        ['Alpha', 'Red', 'Green', 'Blue', 'Luminance', 'Hue', 'Lightness', 'Saturation', 'Full on', 'Full off'],
        d,
      ),
    ),
    f: `float ch(vec4 a,vec3 h,float k){ int i=int(k+.5); return i==0?a.a:i==1?a.r:i==2?a.g:i==3?a.b:i==4?lum(a.rgb):i==5?h.x:i==6?h.z:i==7?h.y:i==8?1.:0.; } vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 h=hsl(a.rgb); return pr(vec3(ch(a,h,tr),ch(a,h,tg),ch(a,h,tb)),ch(a,h,ta)); }`,
  },
  setmatte: {
    c: 'chan',
    n: 'Set matte',
    p: [
      lay('map', 'Take matte from'),
      e('use', 'Use for matte', ['Alpha', 'Luminance', 'Red', 'Green', 'Blue']),
      b('inv', 'Invert matte'),
    ],
    run: (G, F, v, env) =>
      other(G, F, v.map, env, (m) =>
        G.pass(
          F,
          `uniform sampler2D Q; uniform float use,inv; ${OV} vec4 fx(vec2 p){ vec4 k=ot(p); int i=int(use+.5); float z=i==0?k.a:i==1?lum(k.rgb):i==2?k.r:i==3?k.g:k.b; return texture(A,p)*(inv>.5?1.-z:z); }`,
          { Q: m.tex, ...v },
        ),
      ),
  },
  blendl: {
    c: 'chan',
    n: 'Blend with layer',
    p: [
      lay('map', 'Layer'),
      e('mode', 'Mode', [
        'Crossfade',
        'Multiply',
        'Screen',
        'Overlay',
        'Add',
        'Difference',
        'Darken only',
        'Lighten only',
        'Colour only',
      ]),
      n('amount', 'Blend', 50, pct),
    ],
    run: (G, F, v, env) =>
      other(G, F, v.map, env, (m) =>
        G.pass(
          F,
          `uniform sampler2D Q; uniform float mode,amount; ${OV} vec4 fx(vec2 p){ vec4 a=un(texture(A,p)),k=un(ot(p)); int i=int(mode+.5); vec3 x=a.rgb,y=k.rgb,z=i==0?y:i==1?x*y:i==2?x+y-x*y:i==3?mix(2.*x*y,1.-2.*(1.-x)*(1.-y),step(.5,x)):i==4?min(x+y,1.):i==5?abs(x-y):i==6?min(x,y):i==7?max(x,y):unhsl(vec3(hsl(y).xy,hsl(x).z)); float q=amount*.01; return i==0?pr(mix(x,y,q),mix(a.a,k.a,q)):pr(mix(x,z,q*k.a),a.a); }`,
          { Q: m.tex, ...v },
        ),
      ),
  },
  minimax: {
    c: 'chan',
    n: 'Minimax',
    p: [
      e('op', 'Operation', ['Maximum', 'Minimum']),
      n('r', 'Radius', 4, { ...px, max: 60, step: 0.5 }),
      e('ch', 'Channels', ['Colour and alpha', 'Alpha only', 'Colour only']),
    ],
    pad: (v) => (v.op ? 0 : v.r),
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p),m=a; for(int j=1;j<=4;j++) for(int i=0;i<24;i++){ float t=(float(i)+float(j)*.5)*.261799; vec4 k=texture(A,p+vec2(cos(t),sin(t))*r*float(j)/4.*S/R); m=op<.5?max(m,k):min(m,k); } if(ch>1.5) return vec4(min(m.rgb,a.a),a.a); if(ch>.5) return a.a>1e-3?vec4(a.rgb/a.a*m.a,m.a):vec4(m.rgb,m.a); return m; }`,
  },
  choke: {
    c: 'chan',
    n: 'Matte choker',
    p: [
      n('amt', 'Choke', 4, { min: -100, max: 100, step: 0.5, unit: 'px' }),
      n('r', 'Edge softness', 2, { ...px, max: 100, step: 0.5 }),
    ],
    pad: (v) => Math.max(0, -v.amt) + v.r,
    run: (G, F, v) => {
      const s = Math.max(Math.abs(v.amt) * 0.9, v.r * 0.5, 0.5),
        q = G.blur(F, s * F.s, 0, { keep: true }),
        k = v.amt / s,
        o = G.pass(
          F,
          `uniform sampler2D Q; uniform float z,w; vec4 fx(vec2 p){ vec4 a=texture(A,p),b=texture(Q,p); float m=smoothstep(z-w,z+w,b.a); vec3 x=a.a>.02?a.rgb/a.a:b.a>.002?b.rgb/b.a:vec3(0); return vec4(x*m,m); }`,
          {
            Q: q.tex,
            z: clamp(0.5 + 0.5 * Math.tanh(k * 0.85), 0.02, 0.98),
            w: clamp((v.r / s) * 0.3 + 0.02, 0.02, 0.45),
          },
        );
      G.free(q);
      return o;
    },
  },
  unmult: {
    c: 'chan',
    n: 'Remove black',
    p: [n('amount', 'Amount', 100, pct), n('low', 'Threshold', 0, pct)],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec3 x=un(a).rgb; float m=max(x.r,max(x.g,x.b)); m=clamp((m-low*.01)/max(1.-low*.01,.01),0.,1.); float k=mix(1.,m,amount*.01); return pr(clamp(x/max(m,1e-3),0.,1.)*mix(1.,1.,k),a.a*k); }`,
  },
  solidc: {
    c: 'chan',
    n: 'Solid composite',
    p: [COL([1, 1, 1, 1]), ALPHA],
    f:
      over +
      `vec4 fx(vec2 p){ vec2 l=(toL(p)-B.xy)/B.zw,q=step(vec2(0),l)*step(l,vec2(1)); return over(texture(A,p),vec4(col.rgb,1.)*op*.01*q.x*q.y); }`,
  },
  invA: {
    c: 'chan',
    n: 'Invert alpha',
    p: [COL([1, 1, 1, 1])],
    f: `vec4 fx(vec2 p){ vec2 l=(toL(p)-B.xy)/B.zw,q=step(vec2(0),l)*step(l,vec2(1)); return vec4(col.rgb,1.)*(1.-texture(A,p).a)*q.x*q.y; }`,
  },

  /* ---------------- distort ---------------- */
  warp: {
    c: 'distort',
    n: 'Warp',
    p: [
      e('kind', 'Style', WARPS),
      n('bendA', 'Bend', 50, { min: -100, max: 100, unit: '%', sl: 1 }),
      n('hd', 'Horizontal distortion', 0, pm),
      n('vd', 'Vertical distortion', 0, pm),
    ],
    pad: (v, B) => Math.max(B[2], B[3]) * (Math.abs(v.bendA) + Math.abs(v.hd) + Math.abs(v.vd)) * 0.006,
    run: (G, F, v) =>
      bend(G, F, 48, 32, (x, y, B) => {
        const a = B[2] / B[3];
        let [u, w] = warp[Math.round(v.kind)](x * 2 - 1, y * 2 - 1, v.bendA / 100, a);
        const h = v.hd / 100,
          q = v.vd / 100;
        w *= 1 + h * u * 0.9;
        u *= 1 + q * w * 0.9;
        return [B[0] + ((u + 1) / 2) * B[2], B[1] + ((w + 1) / 2) * B[3]];
      }),
  },
  bezwarp: {
    c: 'distort',
    n: 'Bezier warp',
    p: [
      pt('a0', 'Top left', 0, 0),
      pt('a1', 'Top left tangent', 0.33, 0),
      pt('a2', 'Top right tangent', 0.67, 0),
      pt('a3', 'Top right', 1, 0),
      pt('r1', 'Right top tangent', 1, 0.33),
      pt('r2', 'Right bottom tangent', 1, 0.67),
      pt('d3', 'Bottom right', 1, 1),
      pt('d2', 'Bottom right tangent', 0.67, 1),
      pt('d1', 'Bottom left tangent', 0.33, 1),
      pt('d0', 'Bottom left', 0, 1),
      pt('l2', 'Left bottom tangent', 0, 0.67),
      pt('l1', 'Left top tangent', 0, 0.33),
    ],
    pad: (v, B) =>
      Math.min(
        2000,
        Math.max(
          0,
          ...Object.values(v)
            .filter(Array.isArray)
            .flatMap((q) => [B[0] - q[0], q[0] - B[0] - B[2], B[1] - q[1], q[1] - B[1] - B[3]]),
        ),
      ),
    run: (G, F, v) =>
      bend(G, F, 40, 40, (x, y) => {
        const bz = (a, b0, c0, d, t) => {
            const s = 1 - t;
            return [0, 1].map(
              (k) => s * s * s * a[k] + 3 * s * s * t * b0[k] + 3 * s * t * t * c0[k] + t * t * t * d[k],
            );
          },
          t = bz(v.a0, v.a1, v.a2, v.a3, x),
          d = bz(v.d0, v.d1, v.d2, v.d3, x),
          l = bz(v.a0, v.l1, v.l2, v.d0, y),
          r = bz(v.a3, v.r1, v.r2, v.d3, y);
        return [0, 1].map(
          (k) =>
            (1 - y) * t[k] +
            y * d[k] +
            (1 - x) * l[k] +
            x * r[k] -
            ((1 - x) * (1 - y) * v.a0[k] + x * (1 - y) * v.a3[k] + (1 - x) * y * v.d0[k] + x * y * v.d3[k]),
        );
      }),
  },
  offset: {
    c: 'distort',
    n: 'Offset',
    p: [
      n('ox', 'Shift X', 200, { unit: 'px' }),
      n('oy', 'Shift Y', 0, { unit: 'px' }),
      n('orig', 'Blend with original', 0, pct),
    ],
    f: `vec4 fx(vec2 p){ vec2 l=mod(toL(p)-B.xy-vec2(ox,oy),B.zw); return mix(texture(A,toU(l+B.xy)),texture(A,p),orig*.01); }`,
  },
  magnify: {
    c: 'distort',
    n: 'Magnify',
    p: [
      e('shape', 'Shape', ['Circle', 'Square']),
      CEN,
      n('mag', 'Magnification', 200, { min: 100, max: 2000, unit: '%' }),
      n('size', 'Size', 150, { min: 1, max: 4000, unit: 'px' }),
      n('fea', 'Feather', 0, { ...px, max: 500 }),
      n('edge', 'Ring', 0, { ...px, max: 60 }),
      COL([1, 1, 1, 1], 'Ring colour'),
    ],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center; float d=shape<.5?length(q):max(abs(q.x),abs(q.y)),f=max(fea,1.2/S),m=clamp((size-d)/f+.5,0.,1.); vec4 o=mix(texture(A,p),tz(toU(center+q*100./mag)),m); if(edge>0.){ float k=clamp((edge*.5-abs(d-size))*S+.5,0.,1.); o=mix(o,vec4(col.rgb,1.),k); } return o; }`,
  },
  xform: {
    c: 'distort',
    n: 'Transform',
    p: [
      pt('anc', 'Anchor point'),
      pt('pos', 'Position'),
      n('sx', 'Scale width', 100, { unit: '%' }),
      n('sy', 'Scale height', 100, { unit: '%' }),
      n('skew', 'Skew', 0, { min: -85, max: 85, ...dg }),
      n('sax', 'Skew axis', 0, dg),
      n('rota', 'Rotation', 0, dg),
      n('op', 'Opacity', 100, pct),
    ],
    pad: (v, B) =>
      Math.min(
        1500,
        Math.hypot(v.pos[0] - v.anc[0], v.pos[1] - v.anc[1]) +
          Math.max(B[2], B[3]) *
            (Math.max(Math.abs(v.sx), Math.abs(v.sy), 100) / 100 -
              1 +
              Math.abs(Math.sin(v.rota * D2R)) * 0.5 +
              Math.abs(Math.tan(v.skew * D2R)) * 0.5),
      ),
    f: `vec4 fx(vec2 p){ vec2 q=rot(-rota*PI/180.)*(toL(p)-pos); float a=sax*PI/180.; q=rot(-a)*q; q.x+=q.y*tan(skew*PI/180.); q=rot(a)*q; q/=vec2(abs(sx)<.01?.01:sx,abs(sy)<.01?.01:sy)*.01; return tz(toU(q+anc))*op*.01; }`,
  },
  pagec: {
    c: 'distort',
    n: 'Page turn',
    p: [
      DONE,
      ANG(-35, 'Fold direction'),
      n('r', 'Fold radius', 60, { min: 1, max: 1000, unit: 'px' }),
      c('bk', 'Back of the page', [0.93, 0.91, 0.86, 1]),
      n('bop', 'Back opacity', 88, pct),
      n('lit', 'Light', 60, pct),
    ],
    f:
      over +
      `float ip(vec2 l){ vec2 q=step(B.xy,l)*step(l,B.xy+B.zw); return q.x*q.y; }
    vec4 fx(vec2 p){ vec2 l=toL(p),d=vec2(cos(angle*PI/180.),sin(angle*PI/180.)),m=B.xy+B.zw*.5; float w=abs(d.x)*B.z*.5+abs(d.y)*B.w*.5,s=dot(l-m,d),s0=mix(w+r,-w-r*3.2,done*.01),x=s-s0; vec4 o=vec4(0); if(x<=0.) o=texture(A,p); else if(x<r){ float t=asin(x/r)*r; vec2 q=l+d*(s0+t-s); o=ip(q)*texture(A,toU(q)); o.rgb*=1.-lit*.006*pow(x/r,2.); } float t=x<0.?PI*r-x:x<r?r*(PI-asin(x/r)):-1.; if(t>0.){ vec2 q=l+d*(s0+t-s); vec4 k=texture(A,toU(q))*ip(q); float g=x<0.?1.-lit*.0035*exp(x/r*.8):mix(.72,1.12,sqrt(max(1.-pow(x/r,2.),0.)))*(1.-lit*.002)+lit*.0012; vec4 u=vec4(mix(k.rgb,bk.rgb*k.a,bop*.01)*g,k.a); float sh=x<0.?0.:0.; o=over(u,o*(1.-sh)); }
      if(x<=0.){ vec2 q=l+d*(s0+PI*r-x-s); if(ip(q)<.5){ float z=0.; for(int i=1;i<=8;i++){ vec2 y=q-d*float(i)*r*.09+vec2(-d.y,d.x)*0.; z=max(z,ip(y)*(1.-float(i)/9.)); } o.rgb*=1.-z*lit*.005; } } return o; }`,
  },
  split: {
    c: 'distort',
    n: 'Split',
    p: [pt('p0', 'Point A', 0.15, 0.5), pt('p1', 'Point B', 0.85, 0.5), n('amt', 'Opening', 80, { ...px, max: 2000 })],
    f: `vec4 fx(vec2 p){ vec2 l=toL(p),d=p1-p0; float L=max(length(d),1.); d/=L; vec2 k=vec2(-d.y,d.x),q=l-p0; float x=dot(q,d)/L,y=dot(q,k); if(x<=0.||x>=1.) return texture(A,p); float h=amt*.5*sin(x*PI); if(abs(y)<h) return vec4(0); float z=max(amt*2.5,1.),a=abs(y)-h; float s=a/(1.+0.)-h*0.; float o=sign(y)*max(0.,mix(0.,abs(y),smoothstep(0.,z,abs(y)-h))); o=sign(y)*(abs(y)-h*exp(-(abs(y)-h)/z*2.)); return tz(toU(p0+d*x*L+k*o)); }`,
  },
  griddle: {
    c: 'distort',
    n: 'Griddler',
    p: [
      n('hs', 'Horizontal scale', 100, { unit: '%' }),
      n('vs', 'Vertical scale', 100, { unit: '%' }),
      n('size', 'Tile size', 80, { min: 4, max: 2000, unit: 'px' }),
      n('rota', 'Rotation', 20, dg),
      b('cut', 'Cut tiles'),
    ],
    f: `vec4 fx(vec2 p){ vec2 l=toL(p)-B.xy,i=(floor(l/size)+.5)*size,q=rot(-rota*PI/180.)*(l-i)/(vec2(hs,vs)*.01); if(cut>.5&&max(abs(q.x),abs(q.y))>size*.5) return vec4(0); return tz(toU(B.xy+i+q)); }`,
  },
  ball: {
    c: 'distort',
    n: 'Glass ball',
    p: [
      CEN,
      n('size', 'Size', 220, { min: 1, max: 4000, unit: 'px' }),
      n('conv', 'Convergence', 70, pct),
      n('hi', 'Highlight', 50, pct),
      b('only', 'Ball only', true),
    ],
    f: `vec4 fx(vec2 p){ vec2 q=(toL(p)-center)/size; float d=length(q); if(d>=1.) return only>.5?vec4(0):texture(A,p); float z=sqrt(1.-d*d),k=mix(1.,z,conv*.01); vec2 u=q*(1.+(1.-k)*2.2); vec4 a=texture(A,toU(center+u*size)); vec3 N=vec3(q,-z); float s=pow(max(dot(N,normalize(vec3(-.5,-.6,-.7))),0.),40.)*hi*.012; a.rgb=a.rgb*(.75+.25*z)+s*a.a; float e=clamp((1.-d)*size*S,0.,1.); return only>.5?a*e:mix(texture(A,p),a,e); }`,
  },

  /* ---------------- generate ---------------- */
  bolt: {
    c: 'gen',
    n: 'Lightning',
    p: [
      pt('p0', 'Start', 0.2, 0.15),
      pt('p1', 'End', 0.75, 0.85),
      n('tur', 'Turbulence', 50, pct),
      n('fork', 'Forking', 50, pct),
      n('wid', 'Core width', 4, { min: 0.2, max: 60, step: 0.2, unit: 'px' }),
      n('gl', 'Glow radius', 40, { ...px, max: 500 }),
      c('cc', 'Core colour', [1, 1, 1, 1]),
      COL([0.42, 0.58, 1, 1], 'Glow colour'),
      EVO,
      SPEED(6),
      b('keep', 'Keep original', true),
    ],
    f: `float seg(vec2 q,vec2 a,vec2 b,float z,float e,out float t){ vec2 d=b-a; float L=max(length(d),1.); d/=L; vec2 n=vec2(-d.y,d.x),r=q-a; t=clamp(dot(r,d)/L,0.,1.); float w=min(t,1.-t)*4.; w=min(w,1.); float o=(fbm(vec3(t*L/140.,z,e),5.)*1.7+fbm(vec3(t*L/38.,z+9.,e*1.7),3.)*.35)*L*.28*tur*.01*w; vec2 k=a+d*t*L+n*o; float s=abs(dot(q-k,n)); return length(vec2(s*.82,dot(r,d)-t*L)); }
    vec2 on(vec2 a,vec2 b,float t,float z,float e){ vec2 d=b-a; float L=max(length(d),1.); d/=L; float w=min(min(t,1.-t)*4.,1.); float o=(fbm(vec3(t*L/140.,z,e),5.)*1.7+fbm(vec3(t*L/38.,z+9.,e*1.7),3.)*.35)*L*.28*tur*.01*w; return a+d*t*L+vec2(-d.y,d.x)*o; }
    vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 l=toL(p); float e=evo/360.*4.+T*speed*.5,t,d=seg(l,p0,p1,1.3,e,t),i=wid/max(d,wid*.35)*.5*smoothstep(wid*3.+gl*.2,0.,d),g=exp(-d/max(gl*.45,.5)); for(int k=0;k<5;k++){ float q=float(k); if(q*20.>=fork) break; float s=.15+.16*q+.1*pn(vec3(q*3.7,e*.3,2.)); vec2 o=on(p0,p1,s,1.3,e),b=o+rot((mod(q,2.)*2.-1.)*(.5+.3*pn(vec3(q,e*.4,7.))))*(p1-p0)*(.42-.05*q); float t2,d2=seg(l,o,b,5.1+q*2.7,e,t2),f=1.-t2; i=max(i,wid*.6*f/max(d2,wid*.3)*.5*smoothstep(wid*2.,0.,d2)); g=max(g,exp(-d2/max(gl*.28*f+.5,.5))*.7*f); } vec3 x=col.rgb*g+cc.rgb*clamp(i,0.,1.); float m=clamp(max(x.r,max(x.g,x.b)),0.,1.); return vec4(min(a.rgb+x*(1.-a.rgb*.4),1.),max(a.a,m)); }`,
  },
  beam: {
    c: 'gen',
    n: 'Beam',
    p: [
      pt('p0', 'Start', 0.1, 0.5),
      pt('p1', 'End', 0.9, 0.5),
      n('len', 'Length', 35, pct),
      n('tm', 'Position', 50, pct),
      n('w0', 'Start thickness', 4, { min: 0, max: 500, unit: 'px' }),
      n('w1', 'End thickness', 16, { min: 0, max: 500, unit: 'px' }),
      SOFT(50),
      c('c0', 'Inside colour', [1, 1, 0.85, 1]),
      c('c1', 'Outside colour', [1, 0.25, 0.2, 1]),
      b('keep', 'Keep original', true),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 l=toL(p),d=p1-p0; float h=tm*.01*(1.+len*.01),s=clamp(h-len*.01,0.,1.); h=clamp(h,0.,1.); if(h<=s) return a; vec2 q0=p0+d*s,q1=p0+d*h,e=q1-q0; float t=clamp(dot(l-q0,e)/max(dot(e,e),1.),0.,1.),w=mix(w0,w1,t)*.5,k=length(l-q0-e*t),f=max(w*soft*.01,.7/S),m=clamp((w-k)/f+.5,0.,1.); vec3 x=mix(c1.rgb,c0.rgb,smoothstep(.1,.9,1.-k/max(w,.01))); vec4 o=vec4(x,1.)*m; return o+a*(1.-o.a); }`,
  },
  cell: {
    c: 'gen',
    n: 'Cell pattern',
    p: [
      e('kind', 'Pattern', ['Bubbles', 'Crystals', 'Plates', 'Pillow', 'Mosaic', 'Tubes']),
      b('inv', 'Invert'),
      n('con', 'Contrast', 100, { min: 0, max: 600, unit: '%' }),
      n('disp', 'Disperse', 100, pct),
      n('size', 'Size', 90, { min: 2, max: 2000, unit: 'px' }),
      EVO,
      SPEED(0.3),
      c('c0', 'Dark colour', [0, 0, 0, 1]),
      c('c1', 'Light colour', [1, 1, 1, 1]),
    ],
    f: `vec2 hp(ivec2 i,float z){ float a=h1(ivec3(i,1)),b=h1(ivec3(i,2)); return .5+.5*disp*.01*sin(z*2.*PI+6.2831*vec2(a,b)*3.+vec2(0,1.3)); } vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 q=toL(p)/size,i=floor(q),f=q-i; float z=evo/360.+T*speed*.3,d1=9.,d2=9.; ivec2 id=ivec2(0); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 g=ivec2(i)+ivec2(x,y); float d=length(vec2(x,y)+hp(g,z)-f); if(d<d1){ d2=d1; d1=d; id=g; } else if(d<d2) d2=d; } int k=int(kind+.5); float v=k==0?1.-d1:k==1?d2-d1:k==2?smoothstep(.02,.1,d2-d1):k==3?(1.-d1*d1)*smoothstep(0.,.2,d2-d1):k==4?h1(ivec3(id,5)):abs(sin((d2-d1)*9.)); v=clamp((v-.5)*con*.01+.5,0.,1.); if(inv>.5) v=1.-v; return pr(mix(c0.rgb,c1.rgb,v),a.a); }`,
  },
  circle: {
    c: 'gen',
    n: 'Circle',
    p: [
      CEN,
      n('r', 'Radius', 160, { min: 0, max: 6000, unit: 'px' }),
      n('edge', 'Thickness (0 = filled)', 0, { min: 0, max: 3000, unit: 'px' }),
      n('fea', 'Feather', 0, { ...px, max: 1000 }),
      COL([1, 1, 1, 1]),
      n('op', 'Opacity', 100, pct),
      b('inv', 'Invert'),
      e('mode', 'Blending', ['Normal', 'Stencil', 'None']),
    ],
    f:
      over +
      `vec4 fx(vec2 p){ vec4 a=texture(A,p); float d=length(toL(p)-center),f=max(fea,1.1/S); d=edge>0.?abs(d-r)-edge*.5:d-r; float m=clamp(.5-d/f,0.,1.); if(inv>.5) m=1.-m; m*=op*.01; vec4 k=vec4(col.rgb,1.)*m; return mode<.5?over(k,a):mode<1.5?a*m:k; }`,
  },
  rwaves: {
    c: 'gen',
    n: 'Radio waves',
    p: [
      CEN,
      n('freq', 'Frequency', 1.5, { min: 0.05, max: 60, step: 0.05, unit: 'Hz' }),
      n('exps', 'Expansion', 260, { min: 0, max: 5000, unit: 'px/s' }),
      n('life', 'Lifespan', 3, { min: 0.1, max: 60, step: 0.1, unit: 's' }),
      n('sides', 'Sides (0 = circle)', 0, { min: 0, max: 40, step: 1 }),
      n('spinr', 'Spin', 0, { ...dg }),
      n('w0', 'Start width', 10, { min: 0, max: 500, unit: 'px' }),
      n('w1', 'End width', 2, { min: 0, max: 500, unit: 'px' }),
      COL([0.4, 0.75, 1, 1]),
      b('keep', 'Keep original', true),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 q=toL(p)-center; float o=0.; for(int i=0;i<60;i++){ float b=(floor(T*freq)-float(i))/freq,g=T-b; if(b<-1e-4||g>life) break; float u=g/life; vec2 r=rot(-spinr*PI/180.*g)*q; float d=length(r); if(sides>2.5){ float w=PI/sides,k=mod(atan(r.x,-r.y),2.*w)-w; d*=cos(k)/cos(w); } float w=mix(w0,w1,u)*.5; o=max(o,clamp((w-abs(d-g*exps))*S+.5,0.,1.)*smoothstep(0.,.06,u)*(1.-smoothstep(.6,1.,u))); } vec4 k=vec4(col.rgb,1.)*o; return k+a*(1.-k.a); }`,
  },
  sweep: {
    c: 'gen',
    n: 'Light sweep',
    p: [
      CEN,
      ANG(-30, 'Direction'),
      n('wid', 'Width', 60, { min: 1, max: 2000, unit: 'px' }),
      n('bri', 'Intensity', 60, { min: 0, max: 400, unit: '%' }),
      n('edge', 'Edge light', 60, pct),
      COL([1, 1, 1, 1]),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 q=toL(p)-center; float d=abs(dot(q,rot(angle*PI/180.)*vec2(1,0)))/wid,k=1.-smoothstep(0.,1.,d); k*=k; vec2 e=1.6*S/R; float g=clamp((a.a*4.-tz(p+vec2(e.x,0)).a-tz(p-vec2(e.x,0)).a-tz(p+vec2(0,e.y)).a-tz(p-vec2(0,e.y)).a)*1.2,0.,1.); vec3 x=a.rgb+col.rgb*k*(bri*.01*.8+g*edge*.02)*a.a; return vec4(min(x,a.a),a.a); }`,
  },
  wform: {
    c: 'gen',
    n: 'Audio waveform',
    p: [
      { k: 'src', l: 'Audio layer', t: 'layer', audio: 1, d: '' },
      e('kind', 'Style', ['Line', 'Filled', 'Dots']),
      n('num', 'Samples', 160, { min: 8, max: 1024, step: 8 }),
      n('dur', 'Duration', 60, { min: 5, max: 2000, unit: 'ms' }),
      n('hgt', 'Height', 60, pct),
      n('wid', 'Thickness', 4, { min: 0.5, max: 100, step: 0.5, unit: 'px' }),
      SOFT(20),
      c('c0', 'Inside colour', [1, 1, 1, 1]),
      c('c1', 'Outside colour', [0.4, 0.7, 1, 1]),
      b('keep', 'Keep original'),
    ],
    run: (G, F, v, env) => {
      const N = Math.round(v.num),
        a = env.waveform(v.src, N, v.dur / 1000),
        d = new Float32Array(N * 4);
      a.forEach((x, i) => (d[i * 4] = x));
      const Q = G.data(N, 1, d),
        o = G.pass(
          F,
          over +
            `uniform sampler2D Q; uniform float kind,num,hgt,wid,soft,keep; uniform vec4 c0,c1; float y(float i){ return .5-texelFetch(Q,ivec2(int(clamp(i,0.,num-1.)),0),0).r*hgt*.005; } vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 u=(toL(p)-B.xy)/B.zw,z=B.zw; float x=u.x*(num-1.),d=1e9; float k0=floor(x)-1.; if(kind>1.5){ for(int i=0;i<4;i++){ float k=k0+float(i); d=min(d,length((u-vec2(k/(num-1.),y(k)))*z)); } } else for(int i=0;i<3;i++){ float k=k0+float(i); vec2 s=vec2(k/(num-1.),y(k))*z,e=vec2((k+1.)/(num-1.),y(k+1.))*z-s,q=u*z-s; d=min(d,length(q-e*clamp(dot(q,e)/max(dot(e,e),1e-4),0.,1.))); } if(kind>.5&&kind<1.5){ float i=floor(x),v=mix(y(i),y(i+1.),x-i); if((u.y-.5)*(v-.5)>0.&&abs(u.y-.5)<abs(v-.5)) d=0.; } float f=max(wid*soft*.01,1./S),m=clamp((wid*.5-d)/f+.5,0.,1.); return over(vec4(mix(c1.rgb,c0.rgb,clamp(1.-d/max(wid*.5,.1),0.,1.)),1.)*m,a); }`,
          { Q, ...v },
        );
      G.gl.deleteTexture(Q);
      return o;
    },
  },
  strokep: {
    c: 'gen',
    n: 'Stroke',
    p: [
      b('allm', 'All masks', true),
      n('mno', 'Mask number', 1, { min: 1, max: 50, step: 1 }),
      COL([1, 1, 1, 1]),
      n('wid', 'Brush size', 8, { min: 0.5, max: 500, step: 0.5, unit: 'px' }),
      n('hard', 'Hardness', 90, pct),
      n('op', 'Opacity', 100, pct),
      n('start', 'Start', 0, pct),
      n('end', 'End', 100, pct),
      n('gap', 'Spacing', 0, { min: 0, max: 1000, unit: '%' }),
      e('style', 'Paint style', ['On original', 'On transparent', 'Reveal original']),
    ],
    run: (G, F, v, env) => {
      const ms = env.masks(),
        use = v.allm ? ms : ms.slice(v.mno - 1, v.mno);
      if (!use.length) return F;
      const t = env.keep('strokep' + JSON.stringify([F.w, F.h, F.s, F.x, F.y, v, use]), () => {
        const cv = document.createElement('canvas');
        cv.width = F.w;
        cv.height = F.h;
        const c0 = cv.getContext('2d'),
          s = F.s,
          soft = (1 - v.hard / 100) * v.wid * 0.5 * s,
          far = soft > 0.3 ? F.w * 2 : 0;
        c0.strokeStyle = c0.shadowColor = '#fff';
        c0.lineWidth = Math.max(v.wid * (1 - (1 - v.hard / 100) * 0.5), 0.5);
        c0.lineCap = c0.lineJoin = 'round';
        if (far) {
          c0.shadowBlur = soft * 1.6;
          c0.shadowOffsetX = far;
        } else c0.shadowColor = 'transparent';
        c0.setTransform(s, 0, 0, s, -F.x * s - far, -F.y * s);
        if (v.gap > 0) c0.setLineDash([0.01, v.wid * (1 + v.gap / 100)]);
        for (const P of use) {
          const g = env.geo,
            list = g.trim({ s: g.pathSegs(P), c: P.c }, v.start, v.end, 0);
          c0.beginPath();
          for (const q of list) g.trace(c0, q);
          c0.stroke();
        }
        const x = G.texture();
        G.upload(x, cv);
        return { tex: x, px: F.w * F.h };
      }).tex;
      return G.pass(
        F,
        over +
          `uniform sampler2D Q; uniform vec4 col; uniform float op,style; vec4 fx(vec2 p){ float m=texture(Q,p).a*op*.01; vec4 a=texture(A,p); return style>1.5?a*m:style>.5?vec4(col.rgb,1.)*m:over(vec4(col.rgb,1.)*m,a); }`,
        { Q: t, col: v.col, op: v.op, style: v.style },
      );
    },
  },

  /* ---------------- perspective ---------------- */
  tilt3: {
    c: 'persp',
    n: '3D turn',
    p: [
      ...R3,
      n('zoom', 'Zoom', 100, { min: 1, max: 1000, unit: '%' }),
      n('lens', 'Perspective', 50, pct),
      CEN,
      b('back', 'Show the back', true),
      EDGE,
    ],
    pad: () => 0,
    tune: { rotx: 18, roty: 38, zoom: 92 },
    f:
      PERS +
      `vec4 fx(vec2 p){ float D=length(B.zw)*(.45+1.9*pow(1.-lens*.0095,2.)); vec2 q=(toL(p)-center)/(zoom*.01); vec3 o=vec3(0,0,-D),d=vec3(q,D),n0=fwd3(vec3(0,0,1)),u=fwd3(vec3(1,0,0)),v=fwd3(vec3(0,1,0)); float k=dot(d,n0); if(abs(k)<1e-5||back<.5&&k<0.) return vec4(0); float t=-dot(o,n0)/k; if(t<=0.) return vec4(0); vec3 h=o+d*t; return edg(toU(vec2(dot(h,u),dot(h,v))+center),edge); }`,
  },
  sphere: {
    c: 'persp',
    n: 'Sphere',
    p: [
      n('r', 'Radius', 220, { min: 1, max: 5000, unit: 'px' }),
      CEN,
      ...R3,
      e('side', 'Render', ['Full', 'Outside', 'Inside']),
      n('lig', 'Light', 80, pct),
      ANG(-60, 'Light direction'),
      n('amb', 'Ambient', 25, pct),
      n('spec', 'Specular', 40, pct),
    ],
    pad: (v) => 0,
    f:
      PERS +
      `vec4 hit(vec3 h,float s){ vec3 q=inv3(h); vec2 u=vec2(fract(atan(q.x,-q.z)/(2.*PI)+.5),acos(clamp(-q.y,-1.,1.))/PI); vec4 t=textureGrad(A,toU(B.xy+u*B.zw),vec2(0),vec2(0)); vec3 L=normalize(vec3(cos(angle*PI/180.),sin(angle*PI/180.),-.75)); vec3 N=h*s; float d=max(dot(N,L),0.); float k=mix(1.,amb*.01+d,lig*.01); vec3 x=t.rgb*k; if(s>0.) x+=t.a*pow(max(reflect(-L,N).z*-1.,0.),24.)*spec*.01*lig*.01; return vec4(min(x,t.a),t.a); }
    vec4 fx(vec2 p){ vec2 q=(toL(p)-center)/r; float d=dot(q,q); if(d>1.02) return vec4(0); float z=sqrt(max(1.-d,0.)),e=clamp((1.-sqrt(d))*r*S+.5,0.,1.); vec4 f=side<1.5?hit(vec3(q,-z),1.):vec4(0),b=side<.5||side>1.5?hit(vec3(q,z),-1.):vec4(0); return (f+b*(1.-f.a))*e; }`,
  },
  cylin: {
    c: 'persp',
    n: 'Cylinder',
    p: [
      n('r', 'Radius', 100, { min: 1, max: 1000, unit: '%' }),
      ...R3,
      e('side', 'Render', ['Full', 'Outside', 'Inside']),
      n('lig', 'Light', 70, pct),
      n('amb', 'Ambient', 35, pct),
    ],
    f:
      PERS +
      `vec4 hit(vec3 o,vec3 d,float t,float rr,float s){ vec3 h=o+d*t; if(abs(h.y)>B.w*.5) return vec4(0); vec2 u=vec2(fract(atan(h.x,-h.z)/(2.*PI)+.5),h.y/B.w+.5); vec4 c=textureGrad(A,toU(B.xy+u*B.zw),vec2(0),vec2(0)); vec3 N=fwd3(normalize(vec3(h.x,0.,h.z)))*s; float k=mix(1.,amb*.01+max(dot(N,normalize(vec3(-.5,-.3,-.8))),0.),lig*.01); return vec4(min(c.rgb*k,c.a),c.a); }
    vec4 fx(vec2 p){ float D=max(B.z,B.w)*2.2,rr=B.z/(2.*PI)*r*.01; vec3 o=inv3(vec3(0,0,-D)),d=inv3(normalize(vec3(toL(p)-B.xy-B.zw*.5,D))); float a=dot(d.xz,d.xz),b=dot(o.xz,d.xz),c=dot(o.xz,o.xz)-rr*rr,q=b*b-a*c; if(q<0.) return vec4(0); q=sqrt(q); vec4 f=side<1.5?hit(o,d,(-b-q)/a,rr,1.):vec4(0),g=side<.5||side>1.5?hit(o,d,(-b+q)/a,rr,-1.):vec4(0); return f+g*(1.-f.a); }`,
  },
  radsh: {
    c: 'persp',
    n: 'Radial shadow',
    p: [
      COL([0, 0, 0, 1], 'Shadow colour'),
      n('op', 'Opacity', 60, pct),
      pt('src', 'Light source', 0.2, 0.1),
      n('dist', 'Projection distance', 12, { min: 0, max: 200, unit: '%' }),
      n('r', 'Softness', 16, { ...px, max: 400 }),
      b('only', 'Shadow only'),
    ],
    pad: (v, B) => Math.max(B[2], B[3]) * v.dist * 0.011 + v.r * 1.6,
    run: (G, F, v) => {
      const q = G.blur(F, v.r * 0.5 * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          over +
            `uniform sampler2D Q; uniform vec4 col; uniform vec2 src; uniform float op,dist,only; vec4 fx(vec2 p){ vec2 u=toU(src+(toL(p)-src)/(1.+dist*.01)),k=step(vec2(0),u)*step(u,vec2(1)); vec4 s=vec4(col.rgb,1.)*texture(Q,u).a*op*.01*k.x*k.y; return only>.5?s:over(texture(A,p),s); }`,
          { Q: q.tex, ...v },
        );
      G.free(q);
      return o;
    },
  },
  spotl: {
    c: 'persp',
    n: 'Spotlight',
    p: [
      pt('p0', 'From', 0.2, -0.1),
      pt('p1', 'To', 0.55, 0.6),
      n('cone', 'Cone angle', 35, { min: 1, max: 170, ...dg }),
      n('fea', 'Feather', 50, pct),
      n('bri', 'Intensity', 110, { min: 0, max: 400, unit: '%' }),
      n('amb', 'Ambient', 15, pct),
      COL([1, 0.95, 0.82, 1]),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 d=p1-p0,l=toL(p); float H0=length(d)*.8+1.,L0=length(vec3(d,H0)); vec3 ax=vec3(d,H0)/L0,v=normalize(vec3(l-p0,H0)); float h=cone*PI/360.,k=acos(clamp(dot(ax,v),-1.,1.)),m=1.-smoothstep(h*(1.-fea*.01),h*1.001,k); vec3 x=a.rgb*(amb*.01+m*bri*.01*col.rgb); return vec4(min(x,a.a),a.a); }`,
  },
  bevelE: {
    c: 'persp',
    n: 'Bevel edges',
    p: [
      n('wid', 'Edge thickness', 24, { min: 0, max: 1000, unit: 'px' }),
      ANG(-60, 'Light angle'),
      n('bri', 'Light intensity', 50, pct),
      COL([1, 1, 1, 1], 'Light colour'),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 l=toL(p)-B.xy,r=B.zw-l; float m=min(min(l.x,l.y),min(r.x,r.y)); if(m>wid) return a; vec2 n0=m==l.x?vec2(-1,0):m==r.x?vec2(1,0):m==l.y?vec2(0,-1):vec2(0,1); float d=dot(n0,vec2(cos(angle*PI/180.),sin(angle*PI/180.)))*bri*.01; vec3 x=d>0.?mix(a.rgb,col.rgb*a.a,d*.8):a.rgb*(1.+d*.85); return vec4(x,a.a); }`,
  },

  /* ---------------- simulation ---------------- */
  shatter: {
    c: 'sim',
    n: 'Shatter',
    p: [
      e('kind', 'Pieces', ['Bricks', 'Triangles'], 1),
      n('num', 'Repetitions', 14, { min: 2, max: 90, step: 1 }),
      n('t0', 'Start time', 0.5, { min: -60, max: 3600, step: 0.05, unit: 's' }),
      pt('focus', 'Force position'),
      n('force', 'Force', 500, { min: 0, max: 10000, step: 10, unit: 'px/s' }),
      n('wavev', 'Shock wave speed', 1500, { min: 50, max: 100000, step: 50, unit: 'px/s' }),
      n('grav', 'Gravity', 900, { min: -10000, max: 10000, step: 10, unit: 'px/s²' }),
      n('spin', 'Tumble', 6, { min: 0, max: 60, step: 0.5 }),
      n('rnd', 'Randomness', 60, pct),
      n('fade', 'Fade after', 0, { min: 0, max: 60, step: 0.1, unit: 's' }),
    ],
    far: 1,
    pad: (v, B) => Math.min(1200, Math.max(B[2], B[3]) * 0.6),
    run: (G, F, v, env) => {
      if (env.t < v.t0) return F;
      const B = [F.bw ?? F.w / F.s, F.bh ?? F.h / F.s],
        nx = Math.round(v.num) + 1,
        cs = B[0] / Math.round(v.num),
        ch = v.kind ? cs : cs * 0.5,
        ny = Math.ceil(B[1] / ch);
      return pieces(G, F, SHARD_VS, SHARD_FS, nx * ny * (v.kind ? 2 : 1), {
        ...v,
        t: env.t - v.t0,
        nx,
        cell: [cs, ch],
        rnd: v.rnd / 100,
      });
    },
  },
  rain: {
    c: 'sim',
    n: 'Rainfall',
    p: [
      n('dens', 'Drops', 60, pct),
      n('size', 'Size', 3, { min: 0.2, max: 40, step: 0.1, unit: 'px' }),
      n('len', 'Length', 60, { min: 2, max: 1000, unit: 'px' }),
      SPEED(1),
      n('wind', 'Wind', 12, { min: -80, max: 80, ...dg }),
      COL([0.85, 0.9, 1, 1]),
      n('op', 'Opacity', 45, pct),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); float o=0.; vec2 l=rot(-wind*PI/180.)*(toL(p)-B.xy); for(int i=0;i<6;i++){ float z=1.+float(i)*.55,w=26.*max(size,.6)/z,h=len*4.5/z; vec2 q=l; q.y-=T*speed*2400./z; q.x+=float(i)*37.7; float c0=floor(q.x/w); q.y+=h1(ivec3(int(c0),i,1))*h; float r=floor(q.y/h); if(h1(ivec3(int(c0),int(r),i))>dens*.01) continue; vec2 f=vec2(q.x/w-c0,q.y/h-r); float x=abs((f.x-.2-.6*h1(ivec3(int(c0),int(r),i+20)))*w),y=(f.y-.1)*h*z/len; float m=clamp((size/z*.5-x)*S+.5,0.,1.)*smoothstep(0.,.9,y)*step(y,1.); o=max(o,m*(1.-float(i)*.12)); } o*=op*.01; return vec4(a.rgb+(col.rgb-a.rgb)*o*max(a.a,0.),a.a); }`,
  },
  snow: {
    c: 'sim',
    n: 'Snowfall',
    p: [
      n('dens', 'Flakes', 60, pct),
      n('size', 'Size', 9, { min: 0.5, max: 100, step: 0.5, unit: 'px' }),
      SPEED(1),
      n('wind', 'Wind', 10, { min: -100, max: 100, unit: '%' }),
      n('wob', 'Wiggle', 50, pct),
      COL([1, 1, 1, 1]),
      n('op', 'Opacity', 85, pct),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); float o=0.; vec2 l=toL(p)-B.xy; for(int i=0;i<8;i++){ float z=1.+float(i)*.4,w=max(size,2.)*8./z; vec2 q=l; q.y-=T*speed*260./z; q.x-=T*speed*wind*2.6/z; q+=vec2(float(i)*131.,float(i)*77.); vec2 g=floor(q/w); ivec3 k=ivec3(g,i); if(h1(k)>dens*.012) continue; vec2 c=.25+.5*vec2(h1(k+ivec3(0,0,31)),h1(k+ivec3(0,0,57))); c.x+=.2*wob*.01*sin(T*(1.+h1(k+ivec3(0,0,9))*2.)+h1(k)*40.); float r=size*.5/z*(.5+.7*h1(k+ivec3(0,0,83))),d=length((q/w-g-c)*w); o=1.-(1.-o)*(1.-exp(-d*d/(r*r)*1.8)*(1.-float(i)*.07)); } o*=op*.01; return vec4(a.rgb+(col.rgb-a.rgb)*o*a.a,a.a); }`,
  },
  stars: {
    c: 'sim',
    n: 'Star burst',
    p: [
      n('dens', 'Density', 50, pct),
      SPEED(1),
      n('size', 'Size', 6, { min: 0.5, max: 100, step: 0.5, unit: 'px' }),
      COL([1, 1, 1, 1]),
      b('own', 'Colours from the layer', true),
      b('keep', 'Keep original'),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 q=(toL(p)-B.xy-B.zw*.5)/length(B.zw)*2.; vec4 o=vec4(0); for(int i=0;i<14;i++){ float z=fract(float(i)/14.-T*speed*.12),s=mix(.06,2.6,z); vec2 g=q*s*9.+float(i)*17.3,c=floor(g); ivec3 k=ivec3(c,i); if(h1(k)>dens*.007) continue; vec2 f=vec2(h1(k+ivec3(0,0,40)),h1(k+ivec3(0,0,80)))*.7+.15; float d=length(g-c-f)/(s*9.)*length(B.zw)*.5,r=size*.35/mix(.25,2.2,z); float m=clamp((r-d)*S+.5,0.,1.)*smoothstep(1.,.75,z)*smoothstep(0.,.05,z); vec3 x=col.rgb; if(own>.5){ vec2 u=(c+f-float(i)*17.3)/(1.3*9.); vec4 t=texture(A,toU(B.xy+(fract(u*.25+.5))*B.zw)); x=un(t).rgb; } o=mix(o,vec4(x,1.),m); } return o+a*(1.-o.a); }`,
  },
  balls: {
    c: 'sim',
    n: 'Ball action',
    p: [
      n('size', 'Grid spacing', 24, { min: 3, max: 400, unit: 'px' }),
      n('fillb', 'Ball size', 95, { min: 5, max: 200, unit: '%' }),
      n('scat', 'Scatter', 0, { ...px, max: 1000 }),
      n('lig', 'Light', 60, pct),
    ],
    pad: (v) => v.scat * 0.6,
    f: `vec4 fx(vec2 p){ vec2 l=toL(p)-B.xy,g=floor(l/size); vec4 o=vec4(0); float zz=-1.; int n0=scat>0.?2:1; for(int y=-n0;y<=n0;y++) for(int x=-n0;x<=n0;x++){ vec2 c=g+vec2(x,y); ivec3 k=ivec3(c,3); vec2 m=(c+.5)*size,j=scat*(vec2(h1(k),h1(k+ivec3(0,0,9)))-.5); j=clamp(j,-size*1.4,size*1.4); vec4 t=texture(A,toU(B.xy+m)); if(t.a<.05) continue; vec2 q=(l-m-j)/(size*.5*fillb*.01); float d=dot(q,q); if(d>1.05) continue; float z=sqrt(max(1.-d,0.))+h1(k+ivec3(0,0,20))*.01; if(z<zz) continue; zz=z; vec3 N=vec3(q,z); float s=.35+.8*max(dot(N,normalize(vec3(-.45,-.6,.7))),0.); vec3 w=t.rgb*mix(1.,s,lig*.01)+t.a*pow(max(dot(N,normalize(vec3(-.35,-.5,.8))),0.),30.)*lig*.006; float e=clamp((1.-sqrt(d))*size*.5*S+.5,0.,1.); o=vec4(min(w,t.a),t.a)*e; } return o; }`,
  },

  /* ---------------- stylize ---------------- */
  oil: {
    c: 'style',
    n: 'Brush strokes',
    p: [n('r', 'Stroke size', 6, { min: 1, max: 40, unit: 'px' }), n('orig', 'Blend with original', 0, pct)],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 e=r*S/R/6.; vec3 best=a.rgb; float bv=1e9; for(int q=0;q<8;q++){ float t0=float(q)*.785398; vec3 m=vec3(0),s=vec3(0); for(int i=0;i<5;i++) for(int j=0;j<5;j++){ float d=(float(i)+.6)*1.25,an=t0+(float(j)-2.)*.19; vec3 k=texture(A,p+vec2(cos(an),sin(an))*d*e).rgb; m+=k; s+=k*k; } m/=25.; s=s/25.-m*m; float v=s.r+s.g+s.b; if(v<bv){ bv=v; best=m; } } return vec4(mix(best,a.rgb,orig*.01),a.a); }`,
  },
  emboss: {
    c: 'style',
    n: 'Emboss',
    p: [
      ANG(-45, 'Direction'),
      n('rel', 'Relief', 2, { min: 0, max: 40, step: 0.1, unit: 'px' }),
      n('con', 'Contrast', 150, { min: 0, max: 1000, unit: '%' }),
      b('colr', 'Keep colours'),
      n('orig', 'Blend with original', 0, pct),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 d=vec2(cos(angle*PI/180.),sin(angle*PI/180.))*rel*S/R; float g=(lum(texture(A,p-d).rgb)-lum(texture(A,p+d).rgb))*con*.01; vec3 x=colr>.5?a.rgb-g*a.a:vec3(.5-g*.7)*a.a; return vec4(mix(clamp(x,0.,a.a),a.rgb,orig*.01),a.a); }`,
  },
  scatter: {
    c: 'style',
    n: 'Scatter',
    p: [
      n('amt', 'Amount', 20, { ...px, max: 1000 }),
      e('dir', 'Grain', ['Both', 'Horizontal', 'Vertical']),
      n('size', 'Grain size', 1, { min: 1, max: 100, unit: 'px' }),
      b('rnd', 'Change every frame'),
    ],
    pad: (v) => v.amt,
    f: `vec4 fx(vec2 p){ ivec3 k=ivec3(floor(toL(p)/size),rnd>.5?int(T*60.):0); vec2 d=(vec2(h1(k),h1(k+ivec3(0,0,777)))-.5)*2.*amt; if(dir>.5) d*=dir<1.5?vec2(1,0):vec2(0,1); return tz(p+d*S/R); }`,
  },
  strobe: {
    c: 'style',
    n: 'Strobe light',
    p: [
      COL([1, 1, 1, 1]),
      n('per', 'Period', 0.25, { min: 0.02, max: 10, step: 0.01, unit: 's' }),
      n('dut', 'Duration', 40, pct),
      e('mode', 'Action', ['Flash colour', 'Make transparent', 'Invert']),
      n('orig', 'Blend with original', 0, pct),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); float on=step(fract(T/per),dut*.01); vec4 x=mode<.5?vec4(col.rgb*a.a,a.a):mode<1.5?vec4(0):vec4(a.a-a.rgb,a.a); return mix(a,mix(x,a,orig*.01),on); }`,
  },
  texz: {
    c: 'style',
    n: 'Texturize',
    p: [
      lay('map', 'Texture layer'),
      ANG(-45, 'Light direction'),
      n('con', 'Texture contrast', 100, { min: 0, max: 600, unit: '%' }),
    ],
    run: (G, F, v, env) =>
      other(G, F, v.map, env, (m) =>
        G.pass(
          F,
          `uniform sampler2D Q; uniform float angle,con; ${OV} vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 d=vec2(cos(angle*PI/180.),sin(angle*PI/180.))*1.2*S/R; float g=(lum(ot(p-d).rgb)-lum(ot(p+d).rgb))*con*.012; return vec4(clamp(a.rgb*(1.-g),0.,a.a),a.a); }`,
          { Q: m.tex, ...v },
        ),
      ),
  },
  glass: {
    c: 'style',
    n: 'Glass',
    p: [
      n('r', 'Softness', 6, { ...px, max: 100 }),
      n('hgt', 'Height', 40, pm),
      n('disp', 'Displacement', 40, { min: -500, max: 500, unit: 'px' }),
      ANG(-50, 'Light direction'),
      n('bri', 'Light', 70, pct),
    ],
    pad: (v) => Math.abs(v.disp) * 0.5,
    run: (G, F, v) => {
      const q = G.blur(F, v.r * 0.5 * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          `uniform sampler2D Q; uniform float hgt,disp,angle,bri; float hh(vec2 p){ return lum(texture(Q,p).rgb); } vec4 fx(vec2 p){ vec2 e=1.5*S/R; vec2 g=vec2(hh(p+vec2(e.x,0))-hh(p-vec2(e.x,0)),hh(p+vec2(0,e.y))-hh(p-vec2(0,e.y))); vec4 a=tz(p-g*disp*3.*S/R); vec3 N=normalize(vec3(-g*hgt*.4,1.)),L=normalize(vec3(cos(angle*PI/180.),sin(angle*PI/180.),.9)); float d=dot(N,L),s=pow(max(dot(reflect(-L,N),vec3(0,0,1)),0.),22.); vec3 x=a.rgb*mix(1.,d*1.35,bri*.01)+a.a*s*bri*.007; return vec4(clamp(x,0.,a.a),a.a); }`,
          { Q: q.tex, ...v },
        );
      G.free(q);
      return o;
    },
  },
  hex: {
    c: 'style',
    n: 'Hex tile',
    p: [
      n('size', 'Radius', 40, { min: 2, max: 1000, unit: 'px' }),
      n('smear', 'Colour from', 100, pct),
      n('gapx', 'Gap', 2, { min: 0, max: 100, unit: 'px' }),
      n('lig', 'Shading', 30, pct),
    ],
    f: `vec4 fx(vec2 p){ vec2 l=toL(p)/size,s=vec2(1.7320508,3.),a=mod(l,s)-s*.5,b=mod(l-s*.5,s)-s*.5,g=dot(a,a)<dot(b,b)?a:b,c=l-g; vec2 q=abs(g); float d=max(q.x,q.x*.5+q.y*.8660254); vec4 t=texture(A,toU(mix(l,c,smear*.01)*size)); float m=clamp((.8660254-d)*size*S-gapx*.5*S+.5,0.,1.); t.rgb*=1.+lig*.01*(dot(g,vec2(-.5,-.7)))*.7; return vec4(clamp(t.rgb,0.,t.a),t.a)*m; }`,
  },
  noise: {
    c: 'style',
    n: 'Noise',
    p: [AMT(20), b('colr', 'Colour noise', true), b('unif', 'Clip', true)],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); ivec3 k=ivec3(p*R,int(T*60.)); vec3 g=vec3(h1(k),h1(k+ivec3(0,0,911)),h1(k+ivec3(0,0,1777)))-.5; if(colr<.5) g=g.rrr; vec3 x=a.rgb+g*amount*.02; return pr(clamp(x,0.,1.),a.a); }`,
  },
  median: {
    c: 'style',
    n: 'Median',
    p: [n('r', 'Radius', 2, { min: 0, max: 20, step: 0.5, unit: 'px' })],
    f: `void s2(inout vec4 a,inout vec4 b){ vec4 t=a; a=min(a,b); b=max(t,b); } vec4 md(vec2 p,vec2 e){ vec4 v[9]; for(int i=0;i<9;i++) v[i]=texture(A,p+vec2(i%3-1,i/3-1)*e); s2(v[1],v[2]); s2(v[4],v[5]); s2(v[7],v[8]); s2(v[0],v[1]); s2(v[3],v[4]); s2(v[6],v[7]); s2(v[1],v[2]); s2(v[4],v[5]); s2(v[7],v[8]); s2(v[0],v[3]); s2(v[5],v[8]); s2(v[4],v[7]); s2(v[3],v[6]); s2(v[1],v[4]); s2(v[2],v[5]); s2(v[4],v[7]); s2(v[4],v[2]); s2(v[6],v[4]); s2(v[4],v[2]); return v[4]; } vec4 fx(vec2 p){ vec2 e=r*.5*S/R; vec4 v[5]; v[0]=md(p,e); v[1]=md(p+vec2(e.x,0),e); v[2]=md(p-vec2(e.x,0),e); v[3]=md(p+vec2(0,e.y),e); v[4]=md(p-vec2(0,e.y),e); s2(v[0],v[1]); s2(v[3],v[4]); s2(v[0],v[3]); s2(v[1],v[4]); s2(v[1],v[2]); s2(v[2],v[3]); s2(v[1],v[2]); return v[2]; }`,
  },

  /* ---------------- layer styles ---------------- */
  ishadow: {
    c: 'layer',
    n: 'Inner shadow',
    p: [
      COL([0, 0, 0, 1]),
      ALPHA,
      ANG(90),
      n('dist', 'Distance', 8, { ...px, max: 500 }),
      n('r', 'Size', 14, { ...px, max: 400 }),
    ],
    run: (G, F, v) => {
      const a = v.angle * D2R,
        d = [(Math.cos(a) * v.dist * F.s) / F.w, (Math.sin(a) * v.dist * F.s) / F.h],
        q = G.blur(F, v.r * 0.5 * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          HGT +
            `uniform vec2 d; uniform float op; uniform vec4 col; vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 u=p-d,k=step(vec2(0),u)*step(u,vec2(1)); float m=(1.-texture(Q,u).a*k.x*k.y)*op*.01; return vec4(mix(a.rgb,col.rgb*a.a,m),a.a); }`,
          { Q: q.tex, d, ...v },
        );
      G.free(q);
      return o;
    },
  },
  oglow: {
    c: 'layer',
    n: 'Outer glow',
    p: [COL([1, 0.92, 0.6, 1]), ALPHA, n('r', 'Size', 24, { ...px, max: 500 }), n('spr', 'Spread', 0, pct)],
    pad: (v) => v.r * 1.8,
    run: (G, F, v) => {
      const q = G.blur(F, v.r * 0.5 * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          over +
            HGT +
            `uniform float op,spr; uniform vec4 col; vec4 fx(vec2 p){ float m=clamp(texture(Q,p).a*1.7/max(1.-spr*.0099,.01),0.,1.)*op*.01; return over(texture(A,p),vec4(col.rgb,1.)*m); }`,
          { Q: q.tex, ...v },
        );
      G.free(q);
      return o;
    },
  },
  iglow: {
    c: 'layer',
    n: 'Inner glow',
    p: [
      COL([1, 0.95, 0.75, 1]),
      ALPHA,
      e('from', 'Source', ['Edge', 'Centre']),
      n('r', 'Size', 18, { ...px, max: 500 }),
    ],
    run: (G, F, v) => {
      const q = G.blur(F, v.r * 0.5 * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          HGT +
            `uniform float op,from; uniform vec4 col; vec4 fx(vec2 p){ vec4 a=texture(A,p); float m=clamp((1.-texture(Q,p).a)*1.8,0.,1.); if(from>.5) m=1.-m; m*=op*.01; return vec4(a.rgb+(col.rgb*a.a-a.rgb*col.rgb)*m,a.a); }`,
          { Q: q.tex, ...v },
        );
      G.free(q);
      return o;
    },
  },
  bevel: {
    c: 'layer',
    n: 'Bevel and emboss',
    p: [
      e('kind', 'Style', ['Inner bevel', 'Outer bevel', 'Emboss']),
      n('dep', 'Depth', 100, { min: 1, max: 1000, unit: '%' }),
      n('r', 'Size', 8, { min: 0.5, max: 250, step: 0.5, unit: 'px' }),
      ANG(-120, 'Light angle'),
      n('alt', 'Altitude', 35, { min: 0, max: 90, ...dg }),
      c('hc', 'Highlight', [1, 1, 1, 1]),
      n('ho', 'Highlight opacity', 75, pct),
      c('sc', 'Shadow', [0, 0, 0, 1]),
      n('so', 'Shadow opacity', 60, pct),
    ],
    pad: (v) => (v.kind ? v.r * 1.5 : 0),
    run: (G, F, v) => {
      const q = G.blur(F, v.r * 0.5 * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          over +
            HGT +
            BEV +
            `uniform float kind,dep,r,angle,alt,ho,so; uniform vec4 hc,sc; vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 e=max(1.,S)/R; vec2 g=vec2(hh(p+vec2(e.x,0))-hh(p-vec2(e.x,0)),hh(p+vec2(0,e.y))-hh(p-vec2(0,e.y)))*R*e*0.+vec2(hh(p+vec2(e.x,0))-hh(p-vec2(e.x,0)),hh(p+vec2(0,e.y))-hh(p-vec2(0,e.y)))*r*S*dep*.012/max(1.,S); float al=alt*PI/180.,an=angle*PI/180.; vec3 L=vec3(cos(an)*cos(al),sin(an)*cos(al),sin(al)),N=normalize(vec3(-g,1.)); float d=dot(N,L)-L.z,m=kind<.5?a.a:kind<1.5?1.-a.a:1.; float h=clamp(d/max(1.-L.z*.5,.2)*1.6,0.,1.)*ho*.01*m,s=clamp(-d/max(L.z,.25)*1.3,0.,1.)*so*.01*m; if(kind<.5) return vec4(mix(mix(a.rgb,sc.rgb*a.a,s),hc.rgb*a.a,h),a.a); vec4 k=over(vec4(hc.rgb,1.)*h,vec4(sc.rgb,1.)*s); return kind<1.5?over(a,k):over(k,a); }`,
          { Q: q.tex, ...v },
        );
      G.free(q);
      return o;
    },
  },
  satin: {
    c: 'layer',
    n: 'Satin',
    p: [
      COL([0, 0, 0, 1]),
      n('op', 'Opacity', 50, pct),
      ANG(19),
      n('dist', 'Distance', 14, { ...px, max: 400 }),
      n('r', 'Size', 18, { ...px, max: 400 }),
      b('inv', 'Invert', true),
    ],
    run: (G, F, v) => {
      const a = v.angle * D2R,
        d = [(Math.cos(a) * v.dist * F.s) / F.w, (Math.sin(a) * v.dist * F.s) / F.h],
        q = G.blur(F, v.r * 0.5 * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          HGT +
            `uniform vec2 d; uniform float op,inv; uniform vec4 col; vec4 fx(vec2 p){ vec4 a=texture(A,p); float m=abs(texture(Q,p+d).a-texture(Q,p-d).a); if(inv>.5) m=1.-m; return vec4(mix(a.rgb,col.rgb*a.a,m*op*.01),a.a); }`,
          { Q: q.tex, d, ...v },
        );
      G.free(q);
      return o;
    },
  },
  gradov: {
    c: 'layer',
    n: 'Gradient overlay',
    p: [
      c('c0', 'Start colour', [0.16, 0.3, 0.85, 1]),
      c('c1', 'End colour', [1, 0.4, 0.55, 1]),
      e('kind', 'Style', ['Linear', 'Radial', 'Angle', 'Reflected']),
      ANG(90),
      n('scl', 'Scale', 100, { min: 10, max: 400, unit: '%' }),
      n('op', 'Opacity', 100, pct),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 q=(toL(p)-B.xy)/B.zw-.5,d=vec2(cos(angle*PI/180.),sin(angle*PI/180.)); float w=abs(d.x)+abs(d.y),t=kind<.5?dot(q,d)/w*100./scl+.5:kind<1.5?length(q)*2.*100./scl:kind<2.5?fract(atan(q.y,q.x)/(2.*PI)-angle/360.):abs(dot(q,d)/w*200./scl); vec3 x=mix(c0.rgb,c1.rgb,clamp(t,0.,1.))+(h1(ivec3(p*R,3))-.5)/255.; return vec4(mix(a.rgb,x*a.a,op*.01),a.a); }`,
  },
  colov: {
    c: 'layer',
    n: 'Colour overlay',
    p: [
      COL([1, 0.3, 0.3, 1]),
      n('op', 'Opacity', 100, pct),
      e('mode', 'Blend mode', ['Normal', 'Multiply', 'Screen', 'Overlay', 'Colour']),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 y=col.rgb,x=a.rgb; int i=int(mode+.5); vec3 z=i==0?y:i==1?x*y:i==2?x+y-x*y:i==3?mix(2.*x*y,1.-2.*(1.-x)*(1.-y),step(.5,x)):unhsl(vec3(hsl(y).xy,hsl(x).z)); return pr(mix(x,z,op*.01),a.a); }`,
  },

  /* ---------------- transitions ---------------- */
  gradw: {
    c: 'trans',
    n: 'Gradient wipe',
    p: [DONE, SOFT(15), lay('map', 'Gradient layer'), b('inv', 'Invert gradient')],
    run: (G, F, v, env) => {
      const m = v.map && env.layer(v.map),
        o = G.pass(
          F,
          `uniform sampler2D Q; uniform float done,soft,has,inv; ${OV} vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 u=(toL(p)-B.xy)/B.zw; float g=has>.5?lum(ot(p).rgb):lum(un(a).rgb); if(inv>.5) g=1.-g; float s=max(soft*.01,.002),t=mix(-s,1.+s,done*.01); return a*smoothstep(t-s,t+s,g); }`,
          { Q: m ? m.tex : F.tex, has: m ? 1 : 0, ...v },
        );
      if (m) G.free(m);
      return o;
    },
  },
  blockd: {
    c: 'trans',
    n: 'Block dissolve',
    p: [
      DONE,
      n('bw0', 'Block width', 24, { min: 1, max: 1000, unit: 'px' }),
      n('bh0', 'Block height', 24, { min: 1, max: 1000, unit: 'px' }),
      n('fea', 'Feather', 0, pct),
    ],
    f: `vec4 fx(vec2 p){ ivec3 k=ivec3(floor((toL(p)-B.xy)/vec2(bw0,bh0)),7); float f=max(fea*.01,.001); return texture(A,p)*(done<=0.?1.:done>=100.?0.:smoothstep(-f,f,h1(k)*(1.+f)-done*.01)); }`,
  },
  cardw: {
    c: 'trans',
    n: 'Card wipe',
    p: [
      DONE,
      n('nx', 'Columns', 12, { min: 1, max: 100, step: 1 }),
      n('ny', 'Rows', 7, { min: 1, max: 100, step: 1 }),
      e('axis', 'Flip axis', ['Vertical', 'Horizontal']),
      e('ord', 'Flip order', [
        'Left to right',
        'Right to left',
        'Top to bottom',
        'Bottom to top',
        'Diagonal',
        'From the centre',
      ]),
      n('rnd', 'Random timing', 0, pct),
      n('seed', 'Seed', 1, { min: 0, max: 9999, step: 1 }),
      lay('back', 'Back layer'),
    ],
    far: 1,
    pad: () => 20,
    run: (G, F, v, env) => {
      const m = v.back && env.layer(v.back),
        B = [F.bx ?? F.x, F.by ?? F.y, F.bw ?? F.w / F.s, F.bh ?? F.h / F.s],
        nx = Math.round(v.nx),
        ny = Math.round(v.ny),
        o = pieces(G, F, CARD_VS, CARD_FS, nx * ny, {
          ...v,
          nx,
          ny,
          turn: 1,
          Q: m ? m.tex : null,
          has: m ? 1 : 0,
          qb: [(F.x - B[0]) / B[2], (F.y - B[1]) / B[3], F.w / F.s / B[2], F.h / F.s / B[3]],
        });
      if (m) G.free(m);
      return o;
    },
  },
  jaws: {
    c: 'trans',
    n: 'Jaws',
    p: [
      DONE,
      ANG(0, 'Direction'),
      n('hgt', 'Height', 60, { ...px, max: 1000 }),
      n('wid', 'Width', 80, { min: 2, max: 2000, unit: 'px' }),
      e('shape', 'Shape', ['Spikes', 'Blocks', 'Waves']),
    ],
    f: `vec4 fx(vec2 p){ vec2 d=vec2(cos(angle*PI/180.),sin(angle*PI/180.)),q=toL(p)-B.xy-B.zw*.5; float w=abs(d.x)*B.z*.5+abs(d.y)*B.w*.5+hgt,x=dot(q,vec2(-d.y,d.x))/wid,f=fract(x),z=shape<.5?abs(f*2.-1.):shape<1.5?step(.5,f):.5+.5*sin(x*2.*PI); float s=dot(q,d),g=done*.01*w,e=(z-.5)*hgt; return texture(A,p)*clamp((abs(s+e)-g)*S+.5,0.,1.); }`,
  },
  gridw: {
    c: 'trans',
    n: 'Grid wipe',
    p: [
      DONE,
      CEN,
      n('size', 'Tiles', 60, { min: 4, max: 1000, unit: 'px' }),
      n('rota', 'Rotation', 45, dg),
      e('shape', 'Shape', ['From centre', 'Doors', 'Rectangle']),
    ],
    f: `vec4 fx(vec2 p){ vec2 q=rot(-rota*PI/180.)*(toL(p)-center),g=(floor(q/size)+.5)*size,f=abs(q-g)/(size*.5); float m=length(B.zw)*.75,d=(shape<.5?length(g):shape<1.5?abs(g.x):max(abs(g.x),abs(g.y)))/m,k=clamp(done*.01*2.2-d*1.2,0.,1.); return texture(A,p)*clamp((max(f.x,f.y)-k)*size*.5*S+step(k,0.),0.,1.)*step(k,.999); }`,
  },
  linesw: {
    c: 'trans',
    n: 'Line sweep',
    p: [
      DONE,
      ANG(0, 'Direction'),
      n('size', 'Thickness', 40, { min: 2, max: 1000, unit: 'px' }),
      n('slant', 'Slant', 60, { min: -400, max: 400, unit: '%' }),
    ],
    f: `vec4 fx(vec2 p){ vec2 d=vec2(cos(angle*PI/180.),sin(angle*PI/180.)),q=toL(p)-B.xy-B.zw*.5; float w=abs(d.x)*B.z*.5+abs(d.y)*B.w*.5,h0=abs(d.y)*B.z*.5+abs(d.x)*B.w*.5,y=dot(q,vec2(-d.y,d.x)),k=floor(y/size)*size/h0*slant*.01*w,s=dot(q,d),m=w*(1.+abs(slant)*.01); return texture(A,p)*clamp((s-k-mix(-m,m,done*.01))*S+.5,0.,1.); }`,
  },
  lightw: {
    c: 'trans',
    n: 'Light wipe',
    p: [
      DONE,
      CEN,
      e('shape', 'Shape', ['Round', 'Doors', 'Square']),
      n('bri', 'Intensity', 120, { min: 0, max: 400, unit: '%' }),
      COL([1, 0.85, 0.55, 1]),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 q=toL(p)-center; float m=length(B.zw)*.8,d=(shape<.5?length(q):shape<1.5?abs(q.x):max(abs(q.x),abs(q.y)))/m,t=done*.0115,k=clamp((d-t)*m*S*.05+.5,0.,1.); float g=exp(-max(d-t,0.)*9.)*bri*.01*smoothstep(0.,.04,t); return vec4(min(a.rgb+col.rgb*g*a.a,a.a),a.a)*k; }`,
  },
  rscale: {
    c: 'trans',
    n: 'Radial scale wipe',
    p: [DONE, CEN, b('inv', 'Reverse')],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center; float m=length(B.zw)*.6,d=length(q)/m,t=done*.01; if(inv>.5) t=1.-t; float r=t*1.25; if(inv<.5){ if(d<r) return done<=0.?texture(A,p):vec4(0); float k=(d-r)/max(1.35-r,.01); return texture(A,toU(center+q/max(d,1e-3)*k*1.35*(d>1.35?d/1.35:1.))); } if(d>r) return vec4(0); return texture(A,toU(center+q/max(d,1e-3)*pow(d/max(r,.001),1.8)*r/1.0)); }`,
  },
  twist: {
    c: 'trans',
    n: 'Twister',
    p: [DONE, lay('back', 'Back side'), n('ax', 'Axis position', 50, pct), b('shade', 'Shading', true)],
    run: (G, F, v, env) => {
      const m = v.back && env.layer(v.back),
        o = G.pass(
          F,
          `uniform sampler2D Q; uniform float done,ax,shade,has; ${OV} vec4 fx(vec2 p){ vec2 u=(toL(p)-B.xy)/B.zw; float t=clamp(done*.01*2.-u.y,0.,1.),an=(t*t*(3.-2.*t))*PI,c0=cos(an),x=(u.x-ax*.01)/(abs(c0)<.002?.002:c0)+ax*.01; if(x<0.||x>1.||u.y<0.||u.y>1.) return vec4(0); vec4 a; if(c0>0.) a=texture(A,toU(B.xy+vec2(x,u.y)*B.zw)); else { if(has<.5) return vec4(0); a=texture(Q,vec2(1.-x,u.y)); } if(shade>.5) a.rgb*=.45+.55*abs(c0); return a; }`,
          { Q: m ? m.tex : null, has: m ? 1 : 0, ...v },
        );
      if (m) G.free(m);
      return o;
    },
  },
  blockl: {
    c: 'trans',
    n: 'Block load',
    p: [
      DONE,
      n('scans', 'Scans', 5, { min: 1, max: 8, step: 1 }),
      n('size', 'Largest block', 160, { min: 4, max: 1000, unit: 'px' }),
    ],
    f: `vec4 fx(vec2 p){ vec2 l=toL(p)-B.xy,u=l/B.zw; float t=done*.01*scans,k=floor(t),f=t-k,z=k+step(floor(u.y*24.)/24.,f)-1.; if(done>=100.) return texture(A,p); if(z<0.) return vec4(0); float s=size/pow(2.,z*log2(size)/scans); return texture(A,s<1.5?p:toU((floor(l/s)+.5)*s+B.xy)); }`,
  },

  /* ---------------- expression controls: they draw nothing ---------------- */
  xSlider: { c: 'expr', n: 'Slider control', p: [n('val', 'Slider', 0, { step: 0.1 })], none: 1 },
  xAngle: { c: 'expr', n: 'Angle control', p: [n('val', 'Angle', 0, dg)], none: 1 },
  xCheck: { c: 'expr', n: 'Checkbox control', p: [b('val', 'Checkbox', true)], none: 1 },
  xColor: { c: 'expr', n: 'Colour control', p: [c('val', 'Colour', [1, 0.3, 0.25, 1])], none: 1 },
  xPoint: { c: 'expr', n: 'Point control', p: [pt('val', 'Point')], none: 1 },
  xPoint3: { c: 'expr', n: '3D point control', p: [{ k: 'val', l: '3D point', t: 'v', z: 1, d: [0, 0, 0] }], none: 1 },
  xLayer: { c: 'expr', n: 'Layer control', p: [lay('val', 'Layer')], none: 1 },
  xMenu: { c: 'expr', n: 'Dropdown menu control', p: [n('val', 'Menu', 1, { min: 1, max: 100, step: 1 })], none: 1 },
  ...AUDIO,
};
for (const k in MORE) if (MORE[k].none) MORE[k].run = (G, F) => F;
export const MORE_FAR = [
  'bolt',
  'beam',
  'rwaves',
  'wform',
  'autolev',
  'compblur',
  'dmatte',
  'setmatte',
  'blendl',
  'texz',
  'sphere',
  'cylin',
  'spotl',
  'bevelE',
  'radsh',
  'stars',
  'snow',
  'rain',
  'shiftch',
  'pagec',
  'gradw',
  'cardw',
  'twist',
  'rscale',
  'blockl',
  'strokep',
  'circle',
  'gradov',
  'jaws',
  'gridw',
  'linesw',
  'lightw',
];
export const MORE_REACH = {
  bilat: (v) => v.r,
  shhi: (v) => v.r * 2,
  minimax: (v) => v.r,
  choke: (v) => Math.abs(v.amt) * 2 + v.r,
  ishadow: (v) => v.dist + v.r * 1.6,
  iglow: (v) => v.r * 1.6,
  satin: (v) => v.dist + v.r * 1.6,
  bevel: (v) => v.r * 2,
  emboss: (v) => v.rel,
  oil: (v) => v.r * 1.5,
  glass: (v) => v.r * 2 + Math.abs(v.disp),
  hex: (v) => v.size * 2,
  balls: (v) => v.size * 3 + v.scat,
  median: (v) => v.r * 2,
  sweep: () => 3,
  blockd: () => 0,
};
