// Light on 3D layers: the shading shared by flat layers and solid objects, and shadows traced from layer to layer.
import { m4 } from './util.js';

const VS = `#version 300 es
in vec2 a; out vec2 uv; out vec3 wp; out float vd; uniform mat4 M,Wm; uniform vec4 box; uniform vec2 comp,grow;
void main(){ uv=mix(-grow,1.+grow,a); vec4 l=vec4(box.xy+uv*box.zw,0.,1.); wp=(Wm*l).xyz; vec4 p=M*l; vd=p.z; gl_Position=vec4(p.x*2./comp.x-p.w,p.y*2./comp.y-p.w,0.,p.w); }`;

/* lp: position, kind (0 point, 1 spot, 2 parallel, 3 ambient). ld: direction, outer cone. lc: colour, inner cone. lf: falloff kind, radius, distance, shadow channel.
   m0: ambient, diffuse, specular, exponent. m1: metal, transmission. */
export const SHADE = `uniform int nl; uniform vec4 lp[8],ld[8],lc[8],lf[8]; uniform vec4 m0,m1; uniform vec3 eye;
vec3 shade(vec3 base,vec3 P,vec3 n0,vec4 sh){ vec3 V=normalize(eye-P),N=dot(n0,V)<0.?-n0:n0,am=vec3(0),df=vec3(0),sp=vec3(0);
  for(int i=0;i<8;i++){ if(i>=nl) break; vec3 c=lc[i].rgb; if(lp[i].w>2.5){ am+=c*m0.x; continue; }
    vec3 L=lp[i].w>1.5?-ld[i].xyz*1e5:lp[i].xyz-P; float d=max(length(L),1e-4),k=1.; L/=d;
    if(lp[i].w>.5&&lp[i].w<1.5) k*=smoothstep(ld[i].w,max(lc[i].w,ld[i].w+1e-4),dot(-L,ld[i].xyz));
    if(lp[i].w<1.5&&lf[i].x>.5){ if(lf[i].x<1.5) k*=1.-smoothstep(0.,max(lf[i].z,1.),d-lf[i].y); else { float q=min(lf[i].y/d,1.); k*=q*q; } }
    int s=int(lf[i].w+.5)-1; if(s>=0) k*=1.-sh[s];
    float nd=dot(N,L); df+=c*k*(max(nd,0.)+m1.y*max(-nd,0.))*m0.y; if(nd>0.) sp+=c*k*pow(max(dot(N,normalize(L+V)),0.),m0.w)*m0.z; }
  return base*(am+df)+sp*mix(vec3(1),base,m1.x); }`;
const FS = (Z) => `#version 300 es
precision highp float; in vec2 uv; in vec3 wp; in float vd; out vec4 o; uniform vec3 zr; uniform float cutA,lit,only; uniform sampler2D A,SH; uniform float op,aa; uniform vec4 col; uniform vec3 nrm; uniform vec2 res; ${SHADE}
void main(){ vec4 c=texture(A,clamp(uv,0.,1.))*col; vec2 d=min(uv,1.-uv)/max(fwidth(uv),vec2(1e-6)); float e=mix(1.,clamp(min(d.x,d.y)+.5,0.,1.),aa); if(only>.5){ vec4 s=texture(SH,gl_FragCoord.xy/res); c=vec4(0,0,0,(1.-(1.-s.r)*(1.-s.g)*(1.-s.b)*(1.-s.a))*c.a); } else if(lit>.5&&c.a>1e-4) c.rgb=clamp(shade(c.rgb/c.a,wp,nrm,texture(SH,gl_FragCoord.xy/res)),0.,1.)*c.a; o=c*op*e; ${Z ? 'if(o.a<cutA) discard; gl_FragDepth=clamp((vd-zr.x)/(zr.y-zr.x)-zr.z,0.,1.);' : ''} }`,
  FS0 = FS(false),
  FSZ = FS(true);

/* Pack the lights of a scene into uniform arrays. The first four that cast shadows get a channel each. */
export function pack(list) {
  const u = {
      nl: Math.min(list.length, 8),
      lp: new Float32Array(32),
      ld: new Float32Array(32),
      lc: new Float32Array(32),
      lf: new Float32Array(32),
    },
    cast = [];
  list.slice(0, 8).forEach((l, i) => {
    const o = i * 4,
      k = ['point', 'spot', 'parallel', 'ambient'].indexOf(l.kind);
    u.lp.set([...l.pos, k], o);
    u.ld.set([...l.dir, l.out], o);
    u.lc.set([...l.col, l.inn], o);
    let ch = 0;
    if (l.shadows && cast.length < 4) {
      cast.push(l);
      ch = cast.length;
    }
    u.lf.set([l.fall, l.rad, l.dis, ch], o);
  });
  return { u, cast, eye: null };
}
export const matOf = (g) => ({
  m0: [g('mAmb') / 100, g('mDif') / 50, g('mSpe') / 200, 2 ** (2 + g('mShi') * 0.08)],
  m1: [g('mMet') / 100, g('mTrn') / 100, 0, 0],
});
/* World normal of a layer: its x and y axes crossed, so uneven scale is right too. */
export const normalOf = (W) => {
  const a = [W[0], W[1], W[2]],
    b = [W[4], W[5], W[6]],
    n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    l = Math.hypot(...n) || 1;
  return n.map((x) => x / l);
};

const args = (G, r, F, M, comp) => {
  const w = F.gw ?? F.w / F.s,
    h = F.gh ?? F.h / F.s,
    k = r.w / comp[0] / Math.max(Math.abs(M[3] * (F.x + w / 2) + M[7] * (F.y + h / 2) + M[15]), 1e-6),
    g = (a, b, d) => Math.min(1.5 / Math.max(Math.hypot(a, b) * d * k, 1), 0.5);
  return {
    M,
    box: [F.x, F.y, w, h],
    comp,
    grow: F.soft ? [0, 0] : [g(M[0], M[1], w), g(M[4], M[5], h)],
    aa: F.soft ? 0 : 1,
  };
};
/* q: light (or null), z: the depth shared by a group of 3D layers (or null), write: also record this layer's depth. */
export function litQuad(G, r, F, M, q, comp, op, blend, col = [1, 1, 1, 1], z = null, write = true) {
  const gl = G.gl,
    P = G.prog(VS, z ? FSZ : FS0);
  G.target(r);
  gl.useProgram(P.p);
  G.blend(blend);
  const u = {
    ...args(G, r, F, M, comp),
    ...(q ? q.pk.u : NONE),
    lit: q ? 1 : 0,
    only: q?.only ? 1 : 0,
    m0: q?.m0,
    m1: q?.m1,
    eye: q?.eye,
    nrm: q?.nrm,
    Wm: q?.Wm || ID,
    A: F.tex,
    SH: q?.sh?.tex || G.clear,
    res: [r.w, r.h],
    op,
    col,
    cutA: 1e-4,
    zr: z ? [z.n, z.f, z.i * z.e] : [0, 1, 0],
  };
  if (!z) {
    G.uniforms(P, u);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return;
  }
  G.attach(z.tex);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(false);
  G.uniforms(P, u);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  if (write) {
    gl.depthMask(true);
    gl.colorMask(false, false, false, false);
    G.uniforms(P, { ...u, op: 1, cutA: 0.5 });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.colorMask(true, true, true, true);
  }
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(true);
  G.attach(null);
}
const NONE = {
    nl: 0,
    lp: new Float32Array(32),
    ld: new Float32Array(32),
    lc: new Float32Array(32),
    lf: new Float32Array(32),
  },
  ID = m4.id();
/* Record the depth of a solid object, already drawn on its own, in the shared depth. */
export function stampDepth(G, r, dz, z) {
  const gl = G.gl;
  G.target(r);
  G.attach(z.tex);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(true);
  gl.colorMask(false, false, false, false);
  G.full(r, STAMP, { A: dz }, null, true);
  gl.colorMask(true, true, true, true);
  gl.disable(gl.DEPTH_TEST);
  G.attach(null);
}
const STAMP = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D A; void main(){ float d=texture(A,uv).r; if(d>=1.) discard; gl_FragDepth=d; o=vec4(0); }`;
export const VISIBLE = `uniform sampler2D D,E; vec4 fx(vec2 p){ return texture(A,p)*step(texture(D,p).r,texture(E,p).r+1e-6); }`;

/* Shadow of one layer on another: from each point of the receiver a line is drawn to the light, and the caster is looked up where the line crosses its plane.
   A soft light is a disc, so the look-up spreads over a disc that grows with the distance between the two layers. */
export const TRACE = `uniform sampler2D A; uniform mat4 Ci; uniform vec4 cb,ch; uniform vec3 L; uniform float par,diff,op,inv;
float hidden(vec3 wp){ vec3 to=par>.5?L*1e5:L-wp; vec3 a=(Ci*vec4(wp,1.)).xyz,b=(Ci*vec4(wp+to,1.)).xyz; float t=a.z/(a.z-b.z); if(!(t>1e-5&&t<1.)) return 0.; vec2 q=mix(a.xy,b.xy,t); float r=par>.5?diff*t*1e5/1500.:diff*t; r*=length(vec3(Ci[0].xyz)); float s=0.; int n=r*cb.z<.0?1:r>.5?40:1;
  for(int i=0;i<40;i++){ if(i>=n) break; float f=float(i)+.5,g=f*2.39996; vec2 u=(q+(n>1?sqrt(f/40.)*r*vec2(cos(g),sin(g)):vec2(0))-cb.xy)/cb.zw,e=step(vec2(0),u)*step(u,vec2(1)); s+=texture(A,u).a*e.x*e.y; } return s/float(n)*op; }`;
const FSH = `#version 300 es
precision highp float; in vec2 uv; in vec3 wp; out vec4 o; ${TRACE} void main(){ o=ch*hidden(wp); }`;
export function shadowQuad(G, r, F, M, Wm, comp, caster, light, channel) {
  const gl = G.gl,
    P = G.prog(VS, FSH),
    a = args(G, r, F, M, comp),
    par = light.kind === 'parallel';
  G.target(r);
  gl.useProgram(P.p);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  for (const Ci of caster.planes) {
    G.uniforms(P, {
      ...a,
      Wm,
      A: caster.F.tex,
      Ci,
      cb: [caster.F.x, caster.F.y, caster.F.gw ?? caster.F.w / caster.F.s, caster.F.gh ?? caster.F.h / caster.F.s],
      ch: [0, 1, 2, 3].map((i) => (i === channel ? 1 : 0)),
      L: par ? light.dir.map((x) => -x) : light.pos,
      par: par ? 1 : 0,
      diff: light.diff,
      op: caster.op * light.dark,
    });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
export const planesOf = (W, depth) => {
  const out = [m4.inv(W)];
  if (depth > 0) for (const k of [0.5, 1]) out.push(m4.inv(m4.mul(W, m4.t(0, 0, depth * k))));
  return out.filter(Boolean);
};
