// Effects for film: colour looks, camera log, film stock, bars, flares and leaks, and makers of fire, smoke, light, sky and space.
import { n, c, b, e, pt, px, pct, pm, dg, AMT, CEN, ANG, COL, SPEED } from './fxkit.js';
import { LOOKS, LOGS, N, cube, logCube } from './looks.js';

/* Colour cubes are worked out when first used and stay in video memory. */
function cubeOf(G, key, make) {
  G.cubes ||= new Map();
  let t = G.cubes.get(key);
  if (t) return t;
  const gl = G.gl;
  t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_3D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, make());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
    gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
  G.cubes.set(key, t);
  return t;
}
const CUBE = `uniform sampler3D Q; uniform float ex,st,amount; vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 x=texture(Q,clamp(a.rgb*exp2(ex),0.,1.)*${((N - 1) / N).toFixed(6)}+${(0.5 / N).toFixed(6)}).rgb; x=mix(vec3(lum(x)),x,st*.01); return pr(clamp(mix(a.rgb,x,amount*.01),0.,1.),a.a); }`;
const EX = (l = 'Exposure') => n('ex', l, 0, { min: -4, max: 4, step: 0.05, sl: 1 }),
  ST = n('st', 'Saturation', 100, { min: 0, max: 200, unit: '%', sl: 1 }),
  KEEP = (d = false) => b('keep', 'Keep original', d),
  SEED = n('seed', 'Seed', 1, { min: 0, max: 9999, step: 1 }),
  T0 = n('t0', 'Starts at', 0, { min: 0, step: 0.05, unit: 's' });
const HOT = `uniform float thr; vec4 fx(vec2 p){ vec4 a=texture(A,p); float y=max(a.r,max(a.g,a.b)); return vec4(a.rgb*ss(thr-.12,thr+.18,y),a.a); }`;

const FILM = `uniform sampler2D Q; uniform float gr,gs,hal,weave,flk,dust,scr,vig,age,cad;
vec4 fx(vec2 p){ int f=int(floor(T*cad+.001)); vec2 l=toL(p); float D=length(B.zw);
 vec2 w=vec2(pn(vec3(T*1.3,1.7,.3)),pn(vec3(T*1.1,7.3,3.4)))*1.7+(vec2(h1(ivec3(f,1,5)),h1(ivec3(f,2,5)))-.5)*.8; vec2 u=p+w*weave*.00006*D*S/R;
 vec4 a=un(texture(A,u)); vec3 x=a.rgb; if(hal>0.) x=1.-(1.-x)*(1.-min(texture(Q,u).rgb*vec3(1.,.3,.09)*hal*.02,1.));
 float y=lum(x); x=mix(x,(vec3(y)*.4+x*.6)*vec3(1.05,.97,.8)*.87+vec3(.06,.042,.045),age*.01);
 x*=1.+((h1(ivec3(f,9,2))-.5)*.55+pn(vec3(T*3.,.5,9.))*.7)*flk*.006;
 vec2 q=(l-B.xy-B.zw*.5)/(D*.5); x*=mix(1.,1.-.92*ss(.3,1.12,length(q)),vig*.01);
 if(gr>0.){ y=lum(x); vec2 z=l/max(gs,1./S); float fz=float(f)*3.717; vec3 g=vec3(0); for(int i=0;i<3;i++){ vec2 o=z+float(i)*vec2(97.3,41.7); g[i]=pn(vec3(rot(.6)*o,fz))+.7*pn(vec3(rot(-.35)*o*1.87,fz+.5)); } g=mix(vec3(g.r),g,.45); x+=g*gr*.0058*min(1.,gs*S*.85)*(.22+1.5*sqrt(max(y*(1.-y),0.))); }
 if(scr>0.) for(int i=0;i<5;i++){ float z=float(i); ivec3 k=ivec3(int(floor(T*(.8+.31*z)+z*.37)),i,55); if(h1(k)>scr*.011) continue; float x0=B.x+B.z*(h1(k+ivec3(0,0,1))+pn(vec3(T*2.3,z,4.))*.012),v=D*.00045*(.6+h1(k+ivec3(0,0,2))*1.8); float m=smoothstep(v*1.8,v*.3,abs(l.x-x0-pn(vec3(l.y/B.w*3.,T,z))*v*5.))*(.25+.75*smoothstep(-.15,.3,pn(vec3(l.y/B.w*6.,float(f)*.37,z+8.)))); x+=(h1(k+ivec3(0,0,3))<.6?.55:-.5)*m; }
 if(dust>0.){ for(int i=0;i<9;i++){ ivec3 k=ivec3(f,i,77); if(h1(k)>dust*.0062) continue; vec2 o=B.xy+B.zw*vec2(h1(k+ivec3(0,0,1)),h1(k+ivec3(0,0,2))); float r=D*(.0007+.0032*pow(h1(k+ivec3(0,0,3)),4.)); vec2 z=(l-o)/r; z.x*=.6+h1(k+ivec3(0,0,6)); float s=smoothstep(1.15,.75,length(z)+pn(vec3(z*1.4,float(i)))*1.1); x=mix(x,vec3(h1(k+ivec3(0,0,4))<.72?.04:.95),s*.9); }
  ivec3 k=ivec3(f/2,3,91); if(h1(k)<dust*.0042){ vec2 o=B.xy+B.zw*vec2(h1(k+ivec3(0,0,1)),h1(k+ivec3(0,0,2))); float r=D*(.012+.05*h1(k+ivec3(0,0,3))),t=atan(l.y-o.y,l.x-o.x)/(2.*PI)+.5; float s=abs(length(l-o)-r*(1.+.35*pn(vec3(t*7.,1.,float(k.x))))); x=mix(x,vec3(.05),smoothstep(D*.0011,D*.0004,s)*step(fract(t+h1(k+ivec3(0,0,5))),.3+.35*h1(k+ivec3(0,0,7)))*.85); } }
 return pr(clamp(x,0.,1.),a.a); }`;
const STREAK = `uniform vec2 d; vec4 fx(vec2 p){ vec4 s=vec4(0); float w=0.; for(int i=-3;i<=3;i++){ float k=pow(.84,abs(float(i))); s+=texture(A,p+d*float(i))*k; w+=k; } return s/w; }`;
const VORO = `float cells(vec2 q,float t){ vec2 g=floor(q),f=q-g; float m=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); ivec3 k=ivec3(g+o,7); vec2 r=vec2(h1(k),h1(k+ivec3(0,0,31))); r=.5+.46*sin(t*(.6+.5*r.yx)+6.2831*r); vec2 z=o+r-f; m=min(m,dot(z,z)); } return sqrt(m); }`;

export const CINE = {
  look: {
    c: 'cine',
    n: 'Colour look',
    p: [
      e(
        'kind',
        'Look',
        LOOKS.map((l) => l[0]),
      ),
      AMT(100),
      EX('Exposure before'),
      ST,
    ],
    tune: { kind: 1 },
    run: (G, F, v) =>
      G.pass(F, CUBE, {
        ex: v.ex,
        st: v.st,
        amount: v.amount,
        Q: cubeOf(G, 'look' + Math.round(v.kind), () => cube(Math.round(v.kind))),
      }),
  },
  logc: {
    c: 'cine',
    n: 'Camera log to normal',
    p: [e('kind', 'Recorded as', LOGS), EX(), ST, AMT(100)],
    tune: { kind: 6 },
    run: (G, F, v) =>
      G.pass(F, CUBE, {
        ex: 0,
        st: v.st,
        amount: v.amount,
        Q: cubeOf(G, `log${Math.round(v.kind)}|${v.ex.toFixed(2)}`, () => logCube(Math.round(v.kind), v.ex)),
      }),
  },
  film: {
    c: 'cine',
    n: 'Film camera',
    p: [
      n('gr', 'Grain', 35, pct),
      n('gs', 'Grain size', 1.8, { min: 0.5, max: 12, step: 0.1, unit: 'px' }),
      n('hal', 'Halation', 40, pct),
      n('halr', 'Halation size', 40, { ...px, max: 400 }),
      n('weave', 'Gate weave', 25, pct),
      n('flk', 'Flicker', 15, pct),
      n('dust', 'Dust and hairs', 20, pct),
      n('scr', 'Scratches', 0, pct),
      n('vig', 'Vignette', 25, pct),
      n('age', 'Faded colours', 0, pct),
      n('cad', 'Frames per second', 24, { min: 4, max: 60, step: 1 }),
    ],
    tune: { gr: 90, gs: 1, scr: 80, dust: 100, age: 60, vig: 70 },
    far: 1,
    run: (G, F, v) => {
      let h = null;
      if (v.hal > 0)
        h = G.blur(
          G.pass(F, HOT, { thr: 0.72 }, { keep: true, w: Math.ceil(F.w / 2), h: Math.ceil(F.h / 2) }),
          Math.max(v.halr * F.s * 0.22, 0.5),
        );
      const o = G.pass(F, FILM, { ...v, Q: h?.tex, T: v.T });
      G.free(h);
      return o;
    },
    clock: 1,
  },
  bars: {
    c: 'cine',
    n: 'Cinema bars',
    p: [
      e('ratio', 'Picture shape', [
        '2.39:1 scope',
        '2.35:1',
        '2.20:1 (70 mm)',
        '2:1',
        '1.85:1',
        '16:9',
        '4:3 classic',
        '1:1 square',
        '4:5',
        '9:16',
        'My own',
      ]),
      n('own', 'My own ratio', 2.39, { min: 0.2, max: 6, step: 0.01 }),
      n('done', 'Closing', 100, { min: 0, max: 200, unit: '%', sl: 1 }),
      COL([0, 0, 0, 1]),
      n('fea', 'Edge softness', 0, { ...px, max: 400 }),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); float rr=ratio<.5?2.39:ratio<1.5?2.35:ratio<2.5?2.2:ratio<3.5?2.:ratio<4.5?1.85:ratio<5.5?1.77778:ratio<6.5?1.33333:ratio<7.5?1.:ratio<8.5?.8:ratio<9.5?.5625:own,k=done*.01; vec2 q=abs(toL(p)-B.xy-B.zw*.5); bool v=rr>=B.z/B.w; float o=v?B.w*.5:B.z*.5,z=v?B.z/rr*.5:B.w*rr*.5,h=k<=1.?mix(o,z,k):mix(z,0.,k-1.),f=max(fea,1./S),m=k<=0.?0.:k>=2.?1.:clamp(((v?q.y:q.x)-h)/f+.5,0.,1.); return mix(a,vec4(col.rgb,1.),m); }`,
  },
  anam: {
    c: 'cine',
    n: 'Anamorphic streaks',
    p: [
      n('thr', 'Threshold', 80, pct),
      n('len', 'Length', 900, { ...px, max: 5000 }),
      n('amt', 'Intensity', 100, { min: 0, max: 600, unit: '%' }),
      COL([0.35, 0.62, 1, 1]),
      n('own', 'Own colour', 30, pct),
    ],
    tune: { thr: 50, len: 150, amt: 500 },
    far: 1,
    run: (G, F, v) => {
      let q = G.pass(F, HOT, { thr: v.thr / 100 }, { keep: true, w: Math.ceil(F.w / 4), h: Math.ceil(F.h / 2) });
      {
        const w = G.blur(q, Math.max(q.h * 0.035, 1), 0, { keep: true });
        q = G.pass(q, `uniform sampler2D Q; vec4 fx(vec2 p){ return max(texture(A,p)-texture(Q,p)*1.15,0.); }`, {
          Q: w.tex,
        });
        G.free(w);
      }
      const s0 = (v.len * F.s) / 4 / 120 / q.w;
      for (const m of [1, 3, 9, 27]) q = G.pass(q, STREAK, { d: [s0 * m, 0] });
      const o = G.pass(
        F,
        `uniform sampler2D Q; uniform vec4 col; uniform float amt,own; vec4 fx(vec2 p){ vec4 a=texture(A,p),q=texture(Q,p); vec3 x=mix(col.rgb*max(q.r,max(q.g,q.b)),q.rgb,own*.01)*amt*.085; x=1.-exp(-x*1.4); float al=max(a.a,max(x.r,max(x.g,x.b))); return vec4(a.rgb+x*(1.-a.rgb*.6),al); }`,
        { ...v, Q: q.tex },
      );
      G.free(q);
      return o;
    },
  },
  leak: {
    c: 'cine',
    n: 'Light leak',
    p: [e('kind', 'Kind', ['Warm edges', 'Passing light', 'Prism', 'Cool edges']), AMT(90), SPEED(1), SEED],
    tune: { amount: 100 },
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 q=(toL(p)-B.xy)/B.zw; float t=T*speed+seed*7.31,m=fbm(vec3(q*vec2(1.6,1.1),t*.33),3.); vec3 x; if(kind<.5||kind>2.5){ float g1=.55+.45*sin(t*1.3+m*3.),g2=.5+.5*sin(t*.83+2.+m*2.),e1=exp(-pow(max(q.x+m*.45,0.)*3.,1.5)),e2=exp(-pow(max(1.-q.x+m*.4+.1,0.)*3.4,1.5)); vec3 ca=kind<.5?vec3(1.,.3,.05):vec3(.12,.36,1.),cb=kind<.5?vec3(1.,.78,.32):vec3(.55,.9,1.),cc=kind<.5?vec3(1.,.16,.26):vec3(.55,.2,1.); x=ca*e1*g1*1.25+cb*pow(e1,3.)*g1*1.2+cc*e2*g2*.95+cb*pow(e2,4.)*g2*.6; } else if(kind<1.5){ float d=q.x+(q.y-.5)*.35-(fract(t*.21)*2.4-.7)+m*.3; x=vec3(1.,.36,.07)*exp(-d*d*8.)*1.25+vec3(1.,.85,.52)*exp(-d*d*40.); } else { float w=.34,d=q.x*.8+q.y*.4+m*.16-(.6+.32*sin(t*.4)); x=unhsl(vec3(clamp(d/w+.5,0.,1.)*.8,.95,.55))*exp(-d*d/(w*w)*3.)*1.15; } x*=amount*.01; vec3 z=1.-(1.-min(a.rgb,1.))*exp(-x*1.25); return vec4(z,max(a.a,max(z.r,max(z.g,z.b))*step(.001,amount))); }`,
  },
  vhs: {
    c: 'cine',
    n: 'Video tape',
    p: [
      AMT(80),
      n('bleed', 'Colour bleed', 60, pct),
      n('trk', 'Tracking error', 40, pct),
      n('jit', 'Shaking lines', 40, pct),
      n('nse', 'Noise', 40, pct),
    ],
    tune: { amount: 100, bleed: 100, trk: 100, jit: 100 },
    far: 1,
    f: `vec3 yiq(vec3 x){ return vec3(dot(x,vec3(.299,.587,.114)),dot(x,vec3(.596,-.274,-.322)),dot(x,vec3(.211,-.523,.312))); } vec4 fx(vec2 p){ int f=int(T*30.); float k=amount*.01; vec2 l=(toL(p)-B.xy)/B.zw; int ln=int(l.y*262.); float j=((h1(ivec3(ln,f,3))-.5)*.0035+pn(vec3(l.y*5.,T*2.4,1.))*.007)*jit*.02,hs=smoothstep(.968,.99,l.y); j+=hs*(.035+.06*h1(ivec3(ln,f,9))); float bc=fract(T*.11+.3)*1.3-.15,bn=trk*.01*smoothstep(.07,0.,abs(l.y-bc)); j+=bn*(h1(ivec3(ln,f,21))-.5)*.12; vec2 q=vec2(l.x+j*k,l.y); vec4 a0=texture(A,p); float Y=0.; vec2 C=vec2(0); for(int i=0;i<5;i++) Y+=yiq(texture(A,toU(B.xy+(q+vec2((float(i)-2.)*.0011*k,0.))*B.zw)).rgb).x*.2; for(int i=0;i<14;i++) C+=yiq(texture(A,toU(B.xy+(q-vec2((float(i)-3.)*.0016*bleed*.02*k,0.))*B.zw)).rgb).yz/14.; Y+=(yiq(texture(A,toU(B.xy+q*B.zw)).rgb).x-Y)*.8*(1.-k*.6); float g=h1(ivec3(l*vec2(520.,262.),f))-.5; Y+=g*nse*.0028*k; C+=(vec2(h1(ivec3(l*vec2(90.,130.),f+7)),h1(ivec3(l*vec2(90.,130.),f+19)))-.5)*nse*.0022*k; if(h1(ivec3(ln,f,40))<.006*nse*.02*k&&fract(l.x*3.+h1(ivec3(ln,f,41)))<.22) Y+=.5; Y+=bn*.35*k*step(.5,h1(ivec3(l*vec2(120.,262.),f+3))); Y=mix(Y,Y*.86+.065,k); C*=1.+.12*k; vec3 x=vec3(Y+.956*C.x+.621*C.y,Y-.272*C.x-.647*C.y,Y-1.106*C.x+1.703*C.y); x*=1.-.1*k*step(.5,fract(l.y*262.)); return vec4(mix(a0.rgb,clamp(x,0.,1.)*a0.a,step(.001,k)),a0.a); }`,
  },
  tilt: {
    c: 'cine',
    n: 'Tilt-shift',
    p: [
      pt('pos', 'Sharp line', 0.5, 0.55),
      ANG(0),
      n('wid', 'Sharp width', 160, { ...px, max: 4000 }),
      n('fea', 'Falloff', 420, { min: 1, max: 4000, unit: 'px' }),
      n('r', 'Blur', 26, { ...px, max: 200 }),
      n('st', 'Saturation', 125, { min: 0, max: 200, unit: '%', sl: 1 }),
    ],
    tune: { wid: 12, fea: 34, r: 7 },
    far: 1,
    run: (G, F, v) => {
      const q = G.blur(F, Math.max(v.r * F.s * 0.22, 0.3), 0, { keep: true }),
        o = G.pass(
          F,
          `uniform sampler2D Q; uniform vec2 pos; uniform float angle,wid,fea,r,st; vec4 fx(vec2 p){ vec2 q=toL(p)-pos; float d=abs(dot(q,vec2(-sin(angle*PI/180.),cos(angle*PI/180.)))),k=r*ss(wid*.5,wid*.5+fea,d); vec4 s=vec4(0); float j=h1(ivec3(p*R,3))*6.28; for(int i=0;i<44;i++){ float z=sqrt((float(i)+.5)/44.),t=float(i)*2.39996+j; vec2 u=p+vec2(cos(t),sin(t))*z*k*S/R; s+=mix(texture(A,u),texture(Q,u),clamp(k*S*.12,0.,.9)); } s/=44.; vec4 a=un(s); return pr(clamp(mix(vec3(lum(a.rgb)),a.rgb,st*.01),0.,1.),a.a); }`,
          { ...v, Q: q.tex },
        );
      G.free(q);
      return o;
    },
  },
  shock: {
    c: 'cine',
    n: 'Shockwave',
    p: [
      CEN,
      T0,
      n('spd', 'Speed', 1500, { min: 1, max: 20000, unit: 'px/s' }),
      n('wid', 'Width', 170, { min: 1, max: 3000, unit: 'px' }),
      n('amt', 'Strength', 90, { min: -2000, max: 2000, unit: 'px' }),
      n('fri', 'Colour fringe', 35, pct),
      n('life', 'Lasts', 1.1, { min: 0.05, max: 20, step: 0.05, unit: 's' }),
    ],
    tune: { t0: 0, spd: 26, wid: 14, amt: 16, life: 6 },
    far: 1,
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center; float a=T-t0; if(a<0.||a>life) return texture(A,p); float u=a/life,d=length(q),r=a*spd*(1.-.4*u),x=(d-r)/wid,w=exp(-x*x*2.6)*(1.-u)*(1.-u*.3); vec2 z=q/max(d,1.)*amt*w; vec4 g=texture(A,toU(center+q-z)),h=texture(A,toU(center+q-z*(1.+fri*.012))),l=texture(A,toU(center+q-z*(1.-fri*.012))); float li=w*.18*smoothstep(-.2,.6,-x); return vec4(vec3(h.r,g.g,l.b)+li*g.a,g.a); }`,
  },

  /* ---------------- fire, smoke, bursts ---------------- */
  fire: {
    c: 'cine',
    n: 'Fire',
    p: [
      pt('pos', 'Base', 0.5, 0.97),
      n('wid', 'Width', 460, { min: 10, max: 9000, unit: 'px' }),
      n('hgt', 'Height', 760, { min: 10, max: 9000, unit: 'px' }),
      n('tur', 'Wildness', 60, pct),
      SPEED(1),
      c('c0', 'Outer colour', [0.72, 0.07, 0.01, 1]),
      c('c1', 'Middle colour', [1, 0.42, 0.04, 1]),
      c('c2', 'Core colour', [1, 0.92, 0.58, 1]),
      SEED,
      KEEP(),
    ],
    tune: { wid: 74, hgt: 88 },
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; float U=min(wid*.5,hgt*.42),t=T*speed+seed*3.17; vec2 z=(toL(p)-pos)*vec2(1.,-1.),s=z/U; float y=z.y/hgt,x=z.x/(wid*.5); if(y<-.12||y>1.35||abs(x)>2.2) return a; float w=tur*.01,sw=pn(vec3(s.x*.45,s.y*.55-t*1.15,t*.45+seed))*(.25+max(y,0.)*2.4)*w; vec2 q=vec2(s.x+sw*.75,s.y); float n1=fbm(vec3(q.x*1.35,q.y*.8-t*1.75,t*.5+seed),4.),n2=fbm(vec3(q.x*3.1+n1*1.5,q.y*1.55-t*2.9,t*.85+seed+7.),4.); float X=abs(x+sw*.35*U/(wid*.5))*(1.+.55*exp(-max(y,0.)*13.)),nar=wid>hgt*1.2?.35:1.15; float h=1.32-1.18*pow(max(y,0.),.72)-pow(X*(1.+max(y,0.)*nar),2.3)*1.25+(n1*2.1+n2*1.25)*(.28+max(y,0.)*1.15)*(.45+w); h-=max(-y,0.)*9.; h*=ss(1.35,.85,y); vec3 k=c0.rgb*ss(.05,.38,h); k=mix(k,c1.rgb,ss(.3,.68,h)); k=mix(k,c2.rgb,ss(.72,1.3,h)); float al=ss(.03,.42,h); return vec4(k*al,al)+a*(1.-al); }`,
  },
  smokec: {
    c: 'cine',
    n: 'Smoke',
    p: [
      pt('pos', 'Source', 0.5, 0.98),
      n('wid', 'Width at the source', 160, { min: 1, max: 5000, unit: 'px' }),
      n('hgt', 'Height', 1000, { min: 10, max: 9000, unit: 'px' }),
      n('spr', 'Spreading', 260, { min: 0, max: 1500, unit: '%' }),
      n('dens', 'Density', 75, pct),
      SPEED(1),
      n('wind', 'Wind', 0, { min: -100, max: 100, unit: '%', sl: 1 }),
      COL([0.62, 0.62, 0.64, 1]),
      ANG(-120, 'Light from'),
      SEED,
      KEEP(),
    ],
    tune: { wid: 18, hgt: 92 },
    f: `float puffs(vec2 q,float t){ float D=0.; for(int i=0;i<26;i++){ float x=float(i)/26.+t*.115,a=fract(x); ivec3 id=ivec3(i,int(floor(x)),int(seed)); float h=h1(id),h2=h1(id+ivec3(0,0,31)),g=1.+spr*.01*pow(a,.85),r=wid*(.42+.3*h2)*g; vec2 c=vec2((h-.5)*wid*(.35+.55*g*a)+wind*.011*hgt*a*a+sin(a*5.+t*.6+h*2.)*wid*.5*a,hgt*pow(a,.86)); float d=length(q-c)/r; if(d<1.){ float w=1.-d*d; D+=w*w*(.75+.5*h2)*ss(0.,.05,a)*ss(1.,.4,a); } } return D; }
vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 z=(toL(p)-pos)*vec2(1.,-1.); float y=z.y/hgt,t=T*speed; if(y<-.12||y>1.35||abs(z.x-wind*.011*hgt*max(y,0.)*y)>wid*(1.4+spr*.016)) return a; float g=1.+spr*.01*pow(clamp(y,0.,1.),.85),yy=max(y,0.); vec2 u=vec2(z.x,z.y-t*hgt*.13)/(wid*(.75+.38*g)); float n0=fbm(vec3(u*1.05,t*.22+seed),5.),n1=fbm(vec3(u*1.05+vec2(5.2,1.3),t*.22+seed),5.),n2=fbm(vec3(u*2.9+vec2(n0,n1)*1.3,t*.3+seed+4.),4.); vec2 q=z+vec2(n0,n1)*wid*(.34+.62*g*min(yy*2.2+.12,1.)); float D=puffs(q,t); if(D<.004) return a; vec2 L=vec2(cos(angle*PI/180.),-sin(angle*PI/180.)); float D1=puffs(q+L*wid*.3*g,t),k=D*(1.+n2*1.5+n0*.7); float al=clamp(1.-exp(-max(k-.05,0.)*dens*.034),0.,1.)*ss(-.03,.03,y+.01); float g0=(D-D1)*.5,li=clamp(.58+.34*g0/(1.+abs(g0))+n2*.72+n0*.36-.12*ss(1.,4.,D),0.,1.25); vec3 c=col.rgb*mix(.34,1.2,li); return vec4(c*al,al)+a*(1.-al); }`,
  },
  burst: {
    c: 'cine',
    n: 'Explosion',
    p: [
      CEN,
      T0,
      n('size', 'Size', 460, { min: 5, max: 6000, unit: 'px' }),
      n('dur', 'Lasts', 1.8, { min: 0.1, max: 20, step: 0.05, unit: 's' }),
      n('smk', 'Smoke', 70, pct),
      n('spk', 'Sparks', 70, pct),
      c('c0', 'Hot colour', [1, 0.93, 0.7, 1]),
      c('c1', 'Fire colour', [1, 0.4, 0.05, 1]),
      c('c2', 'Smoke colour', [0.2, 0.175, 0.165, 1]),
      SEED,
      KEEP(),
    ],
    tune: { t0: 0.75, size: 36, dur: 2 },
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; float g=T-t0,u=g/dur; if(u<0.||u>=1.) return a; vec2 q=(toL(p)-center)/size; q.y+=u*u*.45; float d=length(q),an=atan(q.y,q.x),gr=1.-exp(-u*8.),rr=.16+.96*gr+u*.22; vec2 z=q/rr; float n1=fbm(vec3(rot(.55)*z*1.9+.37,u*1.7+seed*3.1),5.)*.62+fbm(vec3(rot(2.2)*z*2.3+4.6,u*1.7+seed*3.1),4.)*.55,n2=fbm(vec3(rot(1.1)*z*4.3+n1*2.,u*2.6+seed),5.),nn=n1*1.35+n2*.85; float r=length(z)-nn*.62,body=ss(1.02,.66,r); float heat=1.35-u*2.5+nn*1.05-length(z)*.55*(.4+u); vec3 fc=mix(c1.rgb*vec3(.42,.14,.05),c1.rgb,ss(-.12,.62,heat)); fc=mix(fc,mix(c1.rgb,c0.rgb,.55),ss(.42,.8,heat)); fc=mix(fc,c0.rgb,ss(.75,1.3,heat)); fc*=.82+.55*n2; vec3 sc=c2.rgb*(.75+nn*1.4)*(1.+.8*(1.-u)); float hot=ss(-.22,.16,heat); vec3 k=mix(sc,fc,hot); float al=body*mix(smk*.01*ss(1.,.42,u+nn*.25),1.,hot)*ss(1.,.72,u); vec4 o=vec4(k*al,al); float fl=exp(-g*22.)*exp(-d*1.1)*1.5; o=vec4(o.rgb+c0.rgb*fl,max(o.a,min(fl,1.)));
  if(spk>0.){ float s=0.; for(int j=0;j<4;j++){ float m=26.+float(j)*13.,f=an/(2.*PI)*m,ci=floor(f); for(int i=-1;i<=1;i++){ float w=ci+float(i); ivec3 h=ivec3(int(mod(w,m)),j,int(seed)+60); if(h1(h)>spk*.01) continue; float aa=(w+.2+.6*h1(h+ivec3(0,0,1)))/m*2.*PI,v=(.9+1.9*h1(h+ivec3(0,0,2))),lt=.35+.6*h1(h+ivec3(0,0,3)),q0=u/lt; if(q0>1.) continue; float ds=v*(1.-exp(-u*4.2)); vec2 e=vec2(cos(aa),sin(aa))*ds+vec2(0.,u*u*1.5),dir=normalize(vec2(cos(aa),sin(aa))*v*exp(-u*4.2)*4.2+vec2(0.,u*3.)),k2=(toL(p)-center)/size-e; float al2=dot(k2,dir),pr2=length(k2-dir*clamp(al2,-.12*(1.-q0),0.)); float ln=.05+.13*h1(h+ivec3(0,0,8)),tk=clamp(-al2/(ln*(1.-q0)+.004),0.,1.); pr2=length(k2-dir*clamp(al2,-ln*(1.-q0),0.)); s+=exp(-pr2*pr2/(.00001+.00007*(1.-q0)*(1.-tk)))*(1.-q0*q0)*(1.-tk*.75)*(.5+.9*h1(h+ivec3(0,0,5))); } } vec3 sk=mix(c1.rgb,c0.rgb,.55)*min(s,1.6); o=vec4(o.rgb+sk,max(o.a,min(s,1.))); } o.rgb=min(o.rgb,1.2); return o+a*(1.-o.a); }`,
  },
  fworks: {
    c: 'cine',
    n: 'Fireworks',
    p: [
      n('rate', 'Rockets per second', 1.2, { min: 0.1, max: 8, step: 0.1 }),
      n('size', 'Size', 300, { min: 5, max: 4000, unit: 'px' }),
      n('num', 'Sparks', 46, { min: 6, max: 120, step: 1 }),
      n('grav', 'Falling', 40, pct),
      c('c0', 'First colour', [1, 0.55, 0.25, 1]),
      c('c1', 'Second colour', [0.35, 0.75, 1, 1]),
      n('huev', 'Colour variety', 80, pct),
      SEED,
      KEEP(),
    ],
    tune: { size: 30, rate: 2.4 },
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 l=toL(p); vec3 x=vec3(0); float t=T*rate+seed*17.+4.; for(int i=0;i<7;i++){ float id=floor(t)-float(i),g=(t-id)/rate; ivec3 k=ivec3(int(id),3,11); float up=.55,g2=g-up; vec2 o=B.xy+B.zw*vec2(.14+.72*h1(k),.14+.36*h1(k+ivec3(0,0,1))); vec3 cc=mix(c0.rgb,c1.rgb,step(.5,h1(k+ivec3(0,0,2)))); vec3 hh=hsl(cc); hh.x=fract(hh.x+(h1(k+ivec3(0,0,3))-.5)*huev*.01); cc=unhsl(vec3(hh.x,max(hh.y,.6),.62)); if(g2<0.){ float u=1.-pow(1.-g/up,2.); vec2 s=vec2(o.x,mix(B.y+B.w,o.y,u)),q=l-s; float w=size*.012; x+=vec3(1.,.8,.5)*exp(-(q.x*q.x)/(w*w))*step(0.,q.y)*exp(-q.y/(size*.35))*.8; continue; } float life=1.5+h1(k+ivec3(0,0,4))*.7,u=g2/life; if(u>1.) continue; float R0=size*(.75+.5*h1(k+ivec3(0,0,5))),ex=1.-exp(-u*3.6); vec2 q=l-o-vec2(0.,grav*.01*size*1.1*u*u); if(dot(q,q)>R0*R0*1.8) continue; float an=atan(q.y,q.x)/(2.*PI); x+=cc*exp(-g2*16.)*exp(-dot(q,q)/(R0*R0*.12))*1.5; for(int j=0;j<3;j++){ float m=floor(num*(1.-.28*float(j))),f=an*m+float(j)*.4,ci=floor(f); for(int z=0;z<=1;z++){ float w=ci+float(z)-step(fract(f),.5)*0.; ivec3 h=ivec3(int(mod(w,m)),int(id),j+20); float aa=(w-float(j)*.4+.25+.5*h1(h))/m*2.*PI,r=R0*ex*(1.-.3*float(j))*(.82+.3*h1(h+ivec3(0,0,40))); vec2 d=vec2(cos(aa),sin(aa)); float al=dot(q,d),pp=abs(dot(q,vec2(-d.y,d.x))),tl=R0*.32*(1.-u)+2./S,ax=al>r?al-r:max(r-tl-al,0.),tr=al<r?1.-clamp((r-al)/tl,0.,1.):1.,wd=max(size*.0065,.8/S); float tw=u>.55?.45+.55*step(.45,h1(ivec3(h.x,int(T*24.),h.z))):1.; x+=mix(vec3(1),cc,ss(0.,.25,u)*.85+.15*(1.-tr))*exp(-(pp*pp+ax*ax)/(wd*wd))*(.25+.75*tr*tr)*(1.-u*u)*tw*1.5; } } } float al=clamp(max(x.r,max(x.g,x.b)),0.,1.); return vec4(min(x,1.),al)+a*(1.-al); }`,
  },

  /* ---------------- light ---------------- */
  bokehl: {
    c: 'cine',
    n: 'Bokeh lights',
    p: [
      n('dens', 'Lights', 45, pct),
      n('size', 'Size', 130, { min: 2, max: 2000, unit: 'px' }),
      n('vary', 'Size variety', 60, pct),
      SPEED(0.3),
      n('sides', 'Sides (0 = round)', 0, { min: 0, max: 12, step: 1 }),
      c('c0', 'First colour', [1, 0.72, 0.35, 1]),
      c('c1', 'Second colour', [1, 0.32, 0.5, 1]),
      n('tw', 'Twinkle', 50, pct),
      n('op', 'Opacity', 70, pct),
      SEED,
      KEEP(),
    ],
    tune: { size: 24 },
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 l=toL(p)-B.xy; vec3 x=vec3(0); float o=0.; for(int i=0;i<4;i++){ float z=float(i),w=size*(1.25+z*.5); vec2 q=l/w+vec2(z*3.7+seed*1.3,z*9.1); q+=T*speed*.16*vec2(sin(z*2.+.6),cos(z*3.1))*(1.+z*.4); vec2 g=floor(q); for(int y=-1;y<=1;y++) for(int u=-1;u<=1;u++){ vec2 h=g+vec2(u,y); ivec3 k=ivec3(h,i+int(seed)*7); if(h1(k)>dens*.0075) continue; vec2 cc=h+.5+.55*(vec2(h1(k+ivec3(0,0,101)),h1(k+ivec3(0,0,202)))-.5),d=(q-cc)*w; float r=size*.5*(1.-vary*.0085*h1(k+ivec3(0,0,303))),e=length(d); if(sides>2.5){ float s=PI/sides,t=mod(atan(d.y,d.x)+.3,2.*s)-s; e*=cos(t)/cos(s*.6); } float f=max(r*.05,1.2/S),m=clamp((r-e)/f+.5,0.,1.); if(m<=0.) continue; float li=(.5+.5*ss(.55,1.,e/r))*(1.-tw*.008*(.5+.5*sin(T*(.8+2.2*h1(k+ivec3(0,0,404)))+h1(k)*40.))); vec3 cl=mix(c0.rgb,c1.rgb,h1(k+ivec3(0,0,505))); x+=cl*m*li*(.55+.6*h1(k+ivec3(0,0,606))); } } x=1.-exp(-x*op*.015); o=max(x.r,max(x.g,x.b)); return vec4(x,o)+a*(1.-o); }`,
  },
  shafts: {
    c: 'cine',
    n: 'Light shafts',
    p: [
      pt('pos', 'Source', 0.15, -0.15),
      ANG(50, 'Direction'),
      n('spr', 'Spread', 70, { min: 1, max: 360, ...dg }),
      n('len', 'Length', 1700, { min: 10, max: 12000, unit: 'px' }),
      n('num', 'Number of rays', 50, pct),
      n('dus', 'Dust in the light', 40, pct),
      SPEED(0.5),
      COL([1, 0.9, 0.68, 1]),
      n('op', 'Intensity', 80, { min: 0, max: 300, unit: '%' }),
      KEEP(true),
    ],
    tune: { len: 160, op: 130 },
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 q=toL(p)-pos; float d=length(q)/len,an=atan(q.y,q.x)-angle*PI/180.; an=atan(sin(an),cos(an)); float w=ss(spr*PI/360.,spr*PI/360.*.35,abs(an)),f=2.+num*.16,t=T*speed; float r=pn(vec3(an*f,t*.25,3.))*1.1+pn(vec3(an*f*2.7,t*.4,8.))*.75+.42; r=ss(.12,.95,r); float x=w*r*exp(-d*2.1)*(1.-exp(-d*60.)); float du=pn(vec3(toL(p)/90.+vec2(t*.3,t*.12),t*.5)); x*=1.+du*dus*.012; float sp=0.; if(dus>0.){ for(int i=0;i<3;i++){ float z=float(i),c0=26.+z*20.; vec2 u=toL(p)/c0+vec2(t*(.35+z*.1)+z*7.,sin(t*.3+z)*.5+z*3.+t*.12),g=floor(u); ivec3 k=ivec3(g,i+5); if(h1(k)<dus*.0045){ vec2 o=.2+.6*vec2(h1(k+ivec3(0,0,9)),h1(k+ivec3(0,0,17))); float e=length((u-g-o)*c0); sp+=exp(-e*e/(2.+z*2.5))*(.4+.6*sin(t*3.+h1(k)*50.)); } } } x=x*op*.0115+max(sp,0.)*w*exp(-d*1.6)*op*.009; vec3 k=1.-exp(-col.rgb*x*1.5); float o=max(k.r,max(k.g,k.b)); vec4 s=vec4(a.rgb+k*(1.-a.rgb*.55),max(a.a,o)); return s; }`,
  },
  caust: {
    c: 'cine',
    n: 'Water light',
    p: [
      n('size', 'Scale', 210, { min: 5, max: 4000, unit: 'px' }),
      SPEED(1),
      n('shp', 'Sharpness', 55, pct),
      COL([0.62, 0.95, 1, 1]),
      n('op', 'Intensity', 90, { min: 0, max: 300, unit: '%' }),
      KEEP(true),
    ],
    tune: { size: 30, op: 140 },
    f:
      VORO +
      `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 q=(toL(p)-B.xy)/size; float t=T*speed*1.5; q+=vec2(pn(vec3(q*.9,t*.22)),pn(vec3(q*.9+7.,t*.22)))*.55; float k=2.2+shp*.05,c=pow(cells(q,t),k)*1.7+pow(cells(q*1.37+vec2(4.2,t*.07),t*1.13+3.),k)*1.5; c*=.75+.5*pn(vec3(q*.35,t*.1)); vec3 x=1.-exp(-col.rgb*c*op*.014); float o=max(x.r,max(x.g,x.b)); return vec4(a.rgb+x*(1.-a.rgb*.6),max(a.a,o)); }`,
  },
  portal: {
    c: 'cine',
    n: 'Energy ring',
    p: [
      CEN,
      n('r', 'Radius', 300, { min: 1, max: 5000, unit: 'px' }),
      n('wid', 'Width', 40, pct),
      n('tur', 'Turbulence', 50, pct),
      SPEED(1),
      n('fil', 'Inside', 35, pct),
      c('c0', 'Core colour', [1, 0.97, 0.85, 1]),
      COL([1, 0.45, 0.08, 1], 'Glow colour'),
      n('spk', 'Sparks', 50, pct),
      KEEP(),
    ],
    tune: { r: 30 },
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 q=(toL(p)-center)/r; float d=length(q),t=T*speed; if(d>3.2) return a; float an=atan(q.y,q.x),sa=an-t*1.6+d*1.4; vec3 u=vec3(cos(sa)*1.7,sin(sa)*1.7,d*2.6-t*.9); float n1=fbm(u,5.),n2=fbm(u*2.3+n1*1.5+vec3(0,0,t),4.),w=.02+wid*.0016,e=abs(d-1.+(n1*.55+n2*.25)*tur*.011); float core=w*.32/(e+w*.1),gl=pow(w/(e+w*.55),1.35); float x=gl*(.75+n2*1.6)*ss(3.1,1.2,d); vec3 k=col.rgb*x*1.05+c0.rgb*pow(clamp(core,0.,1.6),2.2)*.75; float in0=ss(1.02,.78,d); vec3 sw=col.rgb*(.12+.55*ss(-.1,.45,fbm(vec3(cos(an+d*3.4-t)*1.4*d,sin(an+d*3.4-t)*1.4*d,t*.35),5.)))+c0.rgb*.18*ss(.4,0.,d); k+=sw*in0*fil*.011; if(spk>0.){ for(int j=0;j<3;j++){ float m=34.+float(j)*21.,f=(an-t*(.9+float(j)*.35))/(2.*PI)*m,ci=floor(f); ivec3 h=ivec3(int(mod(ci,m)),j,9); if(h1(h)>spk*.0085) continue; float ph=fract(t*(.6+h1(h+ivec3(0,0,3)))+h1(h+ivec3(0,0,1))),rr=1.+ph*(.35+.6*h1(h+ivec3(0,0,2))),dx=(fract(f)-.5)/m*2.*PI*d,dy=(d-rr); k+=mix(col.rgb,c0.rgb,.6)*exp(-(dx*dx*2600.+dy*dy*420.))*(1.-ph)*1.7; } } k=1.-exp(-k*1.35); float o=clamp(max(max(k.r,max(k.g,k.b)),in0*fil*.0085),0.,1.); return vec4(k,o)+a*(1.-o); }`,
  },

  /* ---------------- sky and space ---------------- */
  clouds: {
    c: 'cine',
    n: 'Sky with clouds',
    p: [
      n('cov', 'Cloud cover', 50, pct),
      n('size', 'Cloud size', 100, { min: 10, max: 1000, unit: '%' }),
      SPEED(1),
      n('hor', 'Horizon', 100, { min: 20, max: 200, unit: '%' }),
      pt('sun', 'Sun', 0.72, 0.3),
      c('c0', 'Sky above', [0.09, 0.3, 0.68, 1]),
      c('c1', 'Sky at the horizon', [0.68, 0.84, 0.96, 1]),
      c('c2', 'Cloud light', [1, 0.98, 0.95, 1]),
      c('c3', 'Cloud shade', [0.5, 0.56, 0.67, 1]),
      SEED,
    ],
    tune: {},
    f: `float cl(vec2 q,float t){ vec2 w=vec2(pn(vec3(q*.5,t*.05+3.)),pn(vec3(q*.5+9.,t*.05)))*.9; return fbm(vec3(q+w,t*.07+seed*2.3),6.); } vec4 fx(vec2 p){ float al=texture(A,p).a; vec2 l=(toL(p)-B.xy)/B.w,s=(sun-B.xy)/B.w; float asp=B.z/B.w,t=T*speed,v=max(hor*.01-l.y,0.)+.055; vec2 q=vec2((l.x-asp*.5)/v*.8,1.15/v)*1.15/(size*.01)+vec2(t*.05,t*.02); float y=clamp(l.y/(hor*.01),0.,1.); vec3 sky=mix(c0.rgb,c1.rgb,pow(y,1.6)); float sd=length(l-s); sky+=c2.rgb*(exp(-sd*sd*260.)*1.1+exp(-sd*3.2)*.28); float n0=cl(q,t),th=.34-cov*.0072,d=ss(th,th+.3,n0); vec2 L=vec2(s.x-l.x,l.y-s.y); L*=.16/sqrt(dot(L,L)+.03); float n1=cl(q+L*vec2(1.,-1.),t),li=clamp(.62+(n0-n1)*2.1-ss(th+.12,th+.62,n0)*.42,0.,1.15); vec3 k=mix(c3.rgb,c2.rgb,li)+c2.rgb*exp(-sd*4.)*(1.-d)*.35; float fade=ss(.055,.2,v); vec3 x=mix(sky,mix(sky,k,.4+.6*ss(.05,.7,v)),d*fade*.97); return vec4(clamp(x,0.,1.)*al,al); }`,
  },
  aurora: {
    c: 'cine',
    n: 'Northern lights',
    p: [
      n('hgt', 'Height', 50, pct),
      n('num', 'Curtains', 3, { min: 1, max: 5, step: 1 }),
      SPEED(1),
      c('c0', 'Lower colour', [0.25, 1, 0.55, 1]),
      c('c1', 'Upper colour', [0.5, 0.25, 1, 1]),
      n('op', 'Intensity', 100, { min: 0, max: 300, unit: '%' }),
      SEED,
      KEEP(true),
    ],
    tune: {},
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 q=(toL(p)-B.xy)/B.w; float t=T*speed*.35; vec3 x=vec3(0); for(int i=0;i<5;i++){ if(float(i)>=num) break; float z=float(i)+seed*3.; float X=q.x+pn(vec3(q.x*1.1+z*5.,t*.45,z))*.5; float base=.78-.11*float(i)+pn(vec3(X*1.2+z*3.1,t*.3,z+2.))*.34+pn(vec3(X*3.4,t*.55,z))*.08,h=base-q.y; float st=pn(vec3(X*15.+z*11.,t*1.3,z))*.6+pn(vec3(X*43.,t*2.1,z+4.))*.4+.5,len=(.14+hgt*.0085)*(.45+.8*st); float g=ss(-.012,.03,h)*exp(-max(h,0.)/len*2.1)*(.35+.95*st)*ss(-.4,.25,pn(vec3(X*.9+z,t*.25,z+9.))); vec3 k=mix(c0.rgb,c1.rgb,ss(.02,len*1.15,h)); x+=k*g*(1.05-.14*float(i)); } x=1.-exp(-x*op*.0135); float o=max(x.r,max(x.g,x.b)); return vec4(a.rgb+x*(1.-a.rgb*.5),max(a.a,o)); }`,
  },
  galaxy: {
    c: 'cine',
    n: 'Space',
    p: [
      n('dens', 'Stars', 55, pct),
      n('neb', 'Nebula', 60, pct),
      n('size', 'Nebula size', 100, { min: 10, max: 1000, unit: '%' }),
      n('ox', 'Drift X', 12, { unit: 'px/s' }),
      n('oy', 'Drift Y', 0, { unit: 'px/s' }),
      c('c0', 'Background', [0.012, 0.014, 0.04, 1]),
      c('c1', 'First colour', [0.5, 0.14, 0.62, 1]),
      c('c2', 'Second colour', [0.07, 0.36, 0.72, 1]),
      n('tw', 'Twinkle', 50, pct),
      SEED,
    ],
    tune: { neb: 85 },
    f: `vec4 fx(vec2 p){ float al=texture(A,p).a; vec2 l=toL(p)-B.xy,dr=vec2(ox,oy)*T; vec3 x=c0.rgb; vec2 q=(l+dr*.25)/B.w/(size*.01)*1.5+seed*3.7; float w=fbm(vec3(q*.8,seed),4.),n0=fbm(vec3(q+w*1.4,2.+seed),6.),n1=fbm(vec3(q*1.6-w,8.+seed),5.); float g=ss(-.2,.55,n0),h=ss(-.15,.5,n1); x+=(c1.rgb*g*g*1.15+c2.rgb*h*h*.95+vec3(1.,.8,.7)*pow(g*h,3.)*.8)*neb*.0105*(.55+.9*ss(-.4,.4,w)); x*=1.-.55*ss(.08,.42,fbm(vec3(q*2.4+w*2.,14.),5.))*neb*.01; for(int i=0;i<5;i++){ float z=float(i),c1_=B.w*(.012+z*.014); vec2 u=(l+dr*(.35+z*.25))/c1_+z*31.7,k0=floor(u); ivec3 k=ivec3(k0,i+3); float r=h1(k); if(r>dens*.0042) continue; float m=pow(h1(k+ivec3(0,0,19)),7.); vec2 o=.5+(vec2(h1(k+ivec3(0,0,7)),h1(k+ivec3(0,0,13)))-.5)*(.74-.4*m),m0=min(o,1.-o); float e=length((u-k0-o)*c1_)*S,s=(.55+2.3*m*(1.+z*.22))*max(S*B.w/1080.,.55); float b0=(exp(-e*e/(s*s))*(.35+.75*m)+m*.25*exp(-e/(s*3.2)))*ss(1.,.3,e/(min(m0.x,m0.y)*c1_*S)); b0*=1.-tw*.007*(.5+.5*sin(T*(2.+5.*h1(k+ivec3(0,0,23)))+r*900.)); x+=mix(vec3(1.,.82,.68),vec3(.72,.84,1.),h1(k+ivec3(0,0,29)))*b0*1.15; } return vec4(clamp(x,0.,1.)*al,al); }`,
  },
  hgrid: {
    c: 'cine',
    n: 'Grid horizon',
    p: [
      n('hor', 'Horizon', 55, pct),
      n('dens', 'Grid size', 100, { min: 10, max: 1000, unit: '%' }),
      n('wid', 'Line width', 100, { min: 10, max: 1000, unit: '%' }),
      SPEED(1),
      c('c0', 'Lines', [1, 0.22, 0.75, 1]),
      c('c1', 'Ground', [0.05, 0.01, 0.13, 1]),
      c('c2', 'Sky', [0.09, 0.02, 0.2, 1]),
      c('c3', 'Horizon glow', [1, 0.42, 0.3, 1]),
      b('sunq', 'Sun', true),
      KEEP(),
    ],
    tune: {},
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 q=(toL(p)-B.xy)/B.w; float asp=B.z/B.w,h=hor*.01,y=q.y-h,X=q.x-asp*.5; vec3 x; float o=1.; if(y>0.){ float z=.34/max(y,.0008); vec2 g=vec2(X*z*2.2,z*1.25+T*speed*1.4)/(dens*.01); vec2 fw=max(fwidth(g),1e-5),d=abs(fract(g-.5)-.5); vec2 w=wid*.01*vec2(.018,.022),m=1.-smoothstep(w,w+fw*1.5,d); m*=clamp(.55/fw,0.,1.); vec2 gl=exp(-d*d*60.)*.28; float f=exp(-z*.075); x=c1.rgb*.7+c0.rgb*(max(m.x,m.y)+gl.x+gl.y)*f+c3.rgb*exp(-y*13.)*.5; } else { x=mix(c2.rgb,c3.rgb,exp(y*7.)*.72); if(keep>.5){ o=exp(y*7.)*.72; x=c3.rgb; } if(sunq>.5){ float R0=.26,cy=h-.2,d=length(vec2(X,q.y-cy)),u=(q.y-cy)/R0; float s=smoothstep(R0+.0015,R0-.0015,d),bn=step(.0,u)*step(fract((h-q.y)*30.),mix(.04,.62,clamp(u,0.,1.))*1.); vec3 sc=mix(vec3(1.,.86,.28),vec3(1.,.16,.5),clamp(u*.5+.55,0.,1.)); float gl=exp(-max(d-R0,0.)*9.)*.35; x+=sc*gl; x=mix(x,sc,s*(1.-bn)); o=max(o,s*(1.-bn)); } } return keep>.5?mix(a,vec4(x,1.),y>0.?1.:o):vec4(x,1.)*a.a; }`,
  },

  /* ---------------- drawn and electronic ---------------- */
  hypers: {
    c: 'cine',
    n: 'Light speed',
    p: [
      CEN,
      n('dens', 'Density', 55, pct),
      n('len', 'Streak length', 55, pct),
      SPEED(1),
      n('twist', 'Swirl', 0, { min: -100, max: 100, unit: '%', sl: 1 }),
      c('c0', 'Star colour', [0.9, 0.96, 1, 1]),
      c('c1', 'Trail colour', [0.16, 0.38, 1, 1]),
      c('bg', 'Space colour', [0.002, 0.006, 0.03, 1]),
      SEED,
      b('keep', 'Keep original', false),
    ],
    tune: {},
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 q=(toL(p)-center)/B.w; float r=length(q),an=atan(q.y,q.x)/6.2831853+.5+twist*.004*log(r+.05); vec3 k=vec3(0); for(int i=0;i<5;i++){ float n=70.+float(i)*46.,x=an*n,id=floor(x),f=fract(x)-.5; for(int j=0;j<2;j++){ ivec3 h=ivec3(int(id),i*7+j,int(seed)); float u=h1(h),v=h1(h+ivec3(91,0,0)),w=h1(h+ivec3(0,53,0)); if(w>.16+dens*.008) continue; float ph=T*speed*(.35+.75*v)+u,z=fract(ph),e=.012+1.35*pow(z,3.2),b=e*(1.-(.2+len*.0072)*ss(.05,.75,z)); float wd=(r*6.2832/n)*.5,px=abs(f)*2.*wd,th=.0009+.0032*z*(.5+v); float m=ss(th*1.8,th*.2,px)*ss(b,mix(b,e,.8),r)*ss(e*1.012,e,r)*ss(0.,.12,z)*ss(1.,.86,z); k+=mix(c1.rgb,c0.rgb,ss(b,e,r)*(.55+.45*v))*m*(1.1+1.3*z); } } k+=c1.rgb*exp(-r*7.)*.35+c0.rgb*exp(-r*26.)*.5; vec3 g=mix(bg.rgb,a.rgb,keep); return vec4(1.-(1.-g)*exp(-k*1.5),keep>.5?max(a.a,clamp(max(k.r,max(k.g,k.b)),0.,1.)):a.a); }`,
  },
  speedl: {
    c: 'cine',
    n: 'Speed lines',
    p: [
      CEN,
      n('num', 'Lines', 130, { min: 6, max: 800, step: 1 }),
      n('inn', 'Clear centre', 45, pct),
      n('vary', 'Variety', 60, pct),
      n('thk', 'Thickness', 55, pct),
      n('fps', 'Redraws per second', 12, { min: 0, max: 60, step: 1 }),
      COL([0, 0, 0, 1]),
      n('op', 'Opacity', 100, pct),
      SEED,
      KEEP(true),
    ],
    tune: { col: [1, 1, 1, 1], num: 70 },
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 q=(toL(p)-center)/(length(B.zw)*.5); float d=length(q),an=(atan(q.y,q.x)/(2.*PI)+.5)*num,o=0.; int f=int(floor(T*fps))+int(seed)*13; for(int j=0;j<2;j++){ float u=an*(1.+float(j)*.63)+float(j)*.5,ci=floor(u),fr=fract(u); ivec3 k=ivec3(int(ci),f,j); if(h1(k)<.32) continue; float s=inn*.0105*(1.-vary*.007*h1(k+ivec3(0,0,3)))+.02,w=(.12+.88*h1(k+ivec3(0,0,6)))*thk*.012*ss(s,s+.75,d)*.5,aa=num*(1.+float(j)*.63)/(2.*PI*max(d*length(B.zw)*.5*S,1.)); o=max(o,clamp((w-abs(fr-.5))/aa+.5,0.,1.)*step(s,d)); } o*=op*.01; return vec4(col.rgb*o,o)+a*(1.-o); }`,
  },
  statc: {
    c: 'cine',
    n: 'TV static',
    p: [
      AMT(100),
      n('size', 'Grain size', 3, { min: 0.5, max: 60, step: 0.5, unit: 'px' }),
      n('roll', 'Rolling bars', 50, pct),
      b('tint', 'Coloured'),
    ],
    tune: { size: 1 },
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 l=(toL(p)-B.xy)/size; int f=int(T*30.); vec2 g=floor(l*vec2(.6,1.)); float r=h1(ivec3(g,f)); vec3 x=tint>.5?vec3(r,h1(ivec3(g,f+500)),h1(ivec3(g,f+900))):vec3(r); x=pow(x,vec3(1.35)); float y=(toL(p).y-B.y)/B.w; x*=.72+.4*sin(y*9.-T*5.+pn(vec3(y*4.,T,2.))*3.)*roll*.01+.16; x+=roll*.0025*step(.93,fract(y*.7-T*.23)); return mix(a,vec4(clamp(x,0.,1.),1.)*a.a,amount*.01); }`,
  },
};
