// The effect library. Each entry declares its parameters once; the panel, keyframes, expressions and shader uniforms all come from it.
//   c category, n name [ar, fr, en], p parameters, f GLSL body of `vec4 fx(vec2 p)` (parameters arrive as uniforms of the same name)
//   pad(v) how far the picture grows (layer units), run(G, F, v, env) for effects that need more than one pass.
import { D2R, clamp, lerp, invH } from './util.js';
import { n, c, b, e, pt, px, pct, pm, dg, AMT, CEN, ANG, COL, SOFT, DONE, EVO, SPEED, EDGE, over } from './fxkit.js';
import { MORE, MORE_FAR, MORE_REACH } from './effects2.js';
import { CINE } from './effects3.js';
import { meshFor, solve, order, drawPuppet } from './puppet.js';
import { paintRun } from './paint.js';
import { rotoRun, stabRun } from './matte.js';

export const CATS = {
  tool: 'Tools and tracking',
  cine: 'Cinema',
  blur: 'Blur & sharpen',
  color: 'Colour correction',
  key: 'Keying',
  distort: 'Distort',
  gen: 'Generate',
  persp: 'Perspective',
  sim: 'Simulation',
  style: 'Stylize',
  layer: 'Layer styles',
  chan: 'Channel & matte',
  trans: 'Transitions',
  time: 'Time & motion',
  audio: 'Audio',
  expr: 'Expression controls',
  plug: 'Plugins',
};
export const FX = {
  /* ---------------- blur ---------------- */
  blur: {
    c: 'blur',
    n: 'Gaussian blur',
    p: [
      n('r', 'Radius', 20, { ...px, max: 1000, slMax: 200, sl: 1 }),
      e('dir', 'Dimensions', ['Both', 'Horizontal', 'Vertical']),
      b('edge', 'Repeat edges'),
    ],
    pad: (v) => (v.edge ? 0 : v.r * 1.6),
    run: (G, F, v) => G.blur(F, v.r * 0.5 * F.s, v.dir),
  },
  dblur: {
    c: 'blur',
    n: 'Directional blur',
    p: [ANG(0), n('len', 'Length', 60, { ...px, max: 2000 })],
    pad: (v) => v.len / 2,
    f: `vec4 fx(vec2 p){ vec2 d=vec2(cos(angle*PI/180.),sin(angle*PI/180.))*len*S/R; vec4 s=vec4(0); float j=h1(ivec3(p*R,1))-.5; for(int i=0;i<40;i++) s+=texture(A,p+d*((float(i)+.5+j)/40.-.5)); return s/40.; }`,
  },
  rblur: {
    c: 'blur',
    n: 'Radial blur',
    p: [e('kind', 'Type', ['Zoom', 'Spin']), AMT(25), CEN],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center; vec4 s=vec4(0); float j=h1(ivec3(p*R,2)); for(int i=0;i<48;i++){ float t=(float(i)+j)/48.; vec2 r=kind<.5?q*(1.-amount*.006*t):rot((t-.5)*amount*.012)*q; s+=texture(A,toU(r+center)); } return s/48.; }`,
  },
  bokeh: {
    c: 'blur',
    n: 'Lens blur',
    p: [n('r', 'Radius', 18, { ...px, max: 200 }), n('hi', 'Highlight boost', 40, pct)],
    pad: (v) => v.r,
    f: `vec4 fx(vec2 p){ vec4 s=vec4(0); float w=0.; for(int i=0;i<110;i++){ float t=float(i)+.5,q=sqrt(t/110.),g=t*2.39996; vec4 k=texture(A,p+vec2(cos(g),sin(g))*q*r*S/R); float m=1.+hi*.12*pow(lum(k.rgb),4.); s+=k*m; w+=m; } return s/w; }`,
  },
  sharpen: {
    c: 'blur',
    n: 'Sharpen',
    p: [n('amt', 'Amount', 80, { min: 0, max: 500, unit: '%' }), n('r', 'Radius', 2, { ...px, max: 50, step: 0.1 })],
    run: (G, F, v) => {
      const q = G.blur(F, v.r * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          `uniform sampler2D Q; uniform float amt; vec4 fx(vec2 p){ vec4 a=texture(A,p),b=texture(Q,p); return vec4(clamp(a.rgb+(a.rgb-b.rgb)*amt*.01,0.,a.a),a.a); }`,
          { Q: q.tex, amt: v.amt },
        );
      G.free(q);
      return o;
    },
  },

  /* ---------------- colour ---------------- */
  grade: {
    c: 'color',
    n: 'Colour grade',
    p: [
      n('temp', 'Temperature', 0, pm),
      n('tint', 'Tint', 0, pm),
      n('expo', 'Exposure', 0, { min: -5, max: 5, step: 0.05, sl: 1 }),
      n('con', 'Contrast', 0, pm),
      n('hi', 'Highlights', 0, pm),
      n('sh', 'Shadows', 0, pm),
      n('wh', 'Whites', 0, pm),
      n('bl', 'Blacks', 0, pm),
      n('sat', 'Saturation', 0, pm),
      n('vib', 'Vibrance', 0, pm),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 x=a.rgb; x*=vec3(1.+temp*.003,1.-tint*.0022,1.-temp*.003); x*=exp2(expo); float l=lum(x); x+=hi*.0035*smoothstep(.35,1.,l)*x*(hi<0.?1.:max(1.3-l,0.)); x+=sh*.0035*(1.-smoothstep(0.,.6,l))*(sh>0.?.5+x:x); x=x*(1.+wh*.003*l)+bl*.0022*(1.-smoothstep(0.,.5,l)); x=(x-.5)*(con>0.?1.+con*.015:1.+con*.008)+.5; x=max(x,0.); l=lum(x); float m=max(x.r,max(x.g,x.b))-min(x.r,min(x.g,x.b)); x=mix(vec3(l),x,(1.+sat*.01)*(1.+vib*.01*(1.-clamp(m*1.4,0.,1.)))); return pr(clamp(x,0.,1.),a.a); }`,
  },
  bc: {
    c: 'color',
    n: 'Brightness & contrast',
    p: [
      n('bri', 'Brightness', 0, { min: -150, max: 150, sl: 1 }),
      n('con', 'Contrast', 0, pm),
      { ...b('old', 'Classic (can clip)'), was: true },
    ],
    f: `float bB(float t){ float b=bri/150.,k=abs(b); return b*t*(1.-t)*.5*(k*(1.65*pow(t,.35)-pow(t,10.))+(1.-k)*(1.96*pow(t,.4)+t*t*t*t)+pow(t,1.25)); } float bC(float x){ float c=con*.01,m1=4.72466*c,m2=-4.68768*c,y1=.247059-.098039*c,y2=.74902+.098039*c; if(x<.247059){ float h=.247059; return m1*x*x*x/(6.*h)+(y1/h-m1*h/6.)*x; } if(x<.74902){ float h=.501961,u=.74902-x,v=x-.247059; return (m1*u*u*u+m2*v*v*v)/(6.*h)+(y1/h-m1*h/6.)*u+(y2/h-m2*h/6.)*v; } float h=.25098,u=1.-x,v=x-.74902; return m2*u*u*u/(6.*h)+(y2/h-m2*h/6.)*u+v/h; }
    float bT(float x){ float l=0.,r=1.; for(int i=0;i<12;i++){ float m=(l+r)*.5; if(m-bB(m)<x) l=m; else r=m; } float t=(l+r)*.5; return bC(t)+bB(t); } vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); if(old>.5){ float k=con<0.?1.+con*.01:1./max(1.-con*.0099,.01); return pr(clamp((a.rgb-.5)*k+.5+bri*.01,0.,1.),a.a); } vec3 x=clamp(a.rgb,0.,1.); return pr(clamp(vec3(bT(x.r),bT(x.g),bT(x.b)),0.,1.),a.a); }`,
  },
  expo: {
    c: 'color',
    n: 'Exposure',
    p: [
      n('stops', 'Stops', 0, { min: -10, max: 10, step: 0.05 }),
      n('off', 'Offset', 0, { min: -1, max: 1, step: 0.01 }),
      n('gam', 'Gamma', 1, { min: 0.1, max: 5, step: 0.01 }),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 x=pow(a.rgb,vec3(2.2))*exp2(stops)+off; return pr(clamp(pow(max(x,0.),vec3(1./(2.2*gam)))*1.,0.,1.),a.a); }`,
  },
  levels: {
    c: 'color',
    n: 'Levels',
    p: [
      e('ch', 'Channel', ['RGB', 'Red', 'Green', 'Blue']),
      n('ib', 'Input black', 0, { min: 0, max: 255, sl: 1 }),
      n('iw', 'Input white', 255, { min: 0, max: 255, sl: 1 }),
      n('gam', 'Gamma', 1, { min: 0.1, max: 9.9, step: 0.01 }),
      n('ob', 'Output black', 0, { min: 0, max: 255, sl: 1 }),
      n('ow', 'Output white', 255, { min: 0, max: 255, sl: 1 }),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 x=pow(clamp((a.rgb-ib/255.)/max((iw-ib)/255.,.002),0.,1.),vec3(1./gam)); x=mix(vec3(ob),vec3(ow),x)/255.; vec3 m=ch<.5?vec3(1):vec3(equal(ivec3(int(ch+.5)),ivec3(1,2,3))); return pr(mix(a.rgb,x,m),a.a); }`,
  },
  curves: {
    c: 'color',
    n: 'Curves',
    p: [
      {
        k: 'curve',
        l: 'Curve',
        t: 'curve',
        d: () => ({
          m: [
            [0, 0],
            [1, 1],
          ],
          r: [
            [0, 0],
            [1, 1],
          ],
          g: [
            [0, 0],
            [1, 1],
          ],
          b: [
            [0, 0],
            [1, 1],
          ],
        }),
      },
    ],
    run: (G, F, v, env) => {
      const T = env.cache('curve' + JSON.stringify(v.curve), () => {
        const [m, r, g, b0] = ['m', 'r', 'g', 'b'].map((k) => curveLUT(v.curve[k])),
          d = new Float32Array(1024);
        for (let i = 0; i < 256; i++) {
          d[i * 4] = m[Math.round(r[i] * 255)];
          d[i * 4 + 1] = m[Math.round(g[i] * 255)];
          d[i * 4 + 2] = m[Math.round(b0[i] * 255)];
          d[i * 4 + 3] = 1;
        }
        return G.data(256, 1, d);
      });
      return G.pass(
        F,
        `uniform sampler2D Q; float q(float x,int k){ x=clamp(x,0.,1.)*255.; float i=floor(x); return mix(texelFetch(Q,ivec2(int(i),0),0)[k],texelFetch(Q,ivec2(min(int(i)+1,255),0),0)[k],x-i); } vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); return pr(vec3(q(a.r,0),q(a.g,1),q(a.b,2)),a.a); }`,
        { Q: T },
      );
    },
  },
  hs: {
    c: 'color',
    n: 'Hue / Saturation',
    p: [n('hue', 'Hue', 0, dg), n('sat', 'Saturation', 0, pm), n('lig', 'Lightness', 0, pm), b('uni', 'Colorize')],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 h=hsl(a.rgb); if(uni>.5) h=vec3(fract(hue/360.),clamp(.5+sat*.005,0.,1.),lum(a.rgb)); else h=vec3(fract(h.x+hue/360.),clamp(h.y*(1.+sat*.01),0.,1.),h.z); vec3 x=unhsl(h); x=lig>0.?mix(x,vec3(1),lig*.01):x*(1.+lig*.01); return pr(x,a.a); }`,
  },
  wheels: {
    c: 'color',
    n: 'Colour wheels',
    p: [
      c('sc', 'Shadows', [0.5, 0.5, 0.5, 1]),
      c('mc', 'Midtones', [0.5, 0.5, 0.5, 1]),
      c('hc', 'Highlights', [0.5, 0.5, 0.5, 1]),
      AMT(60),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); float l=lum(a.rgb),s=1.-smoothstep(0.,.55,l),h=smoothstep(.45,1.,l),m=1.-s-h; vec3 x=a.rgb+amount*.01*((sc.rgb-.5)*s+(mc.rgb-.5)*max(m,0.)+(hc.rgb-.5)*h); return pr(clamp(x,0.,1.),a.a); }`,
  },
  tint: {
    c: 'color',
    n: 'Tint',
    p: [c('ca', 'Map black to', [0.05, 0.07, 0.2, 1]), c('cb', 'Map white to', [1, 0.93, 0.82, 1]), AMT()],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); return pr(mix(a.rgb,mix(ca.rgb,cb.rgb,lum(a.rgb)),amount*.01),a.a); }`,
  },
  tritone: {
    c: 'color',
    n: 'Tritone',
    p: [
      c('ca', 'Shadows', [0.06, 0.08, 0.25, 1]),
      c('cb', 'Midtones', [0.85, 0.27, 0.25, 1]),
      c('cd', 'Highlights', [1, 0.93, 0.78, 1]),
      AMT(),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); float l=lum(a.rgb); vec3 x=l<.5?mix(ca.rgb,cb.rgb,l*2.):mix(cb.rgb,cd.rgb,l*2.-1.); return pr(mix(a.rgb,x,amount*.01),a.a); }`,
  },
  fill: {
    c: 'color',
    n: 'Fill',
    p: [COL([1, 0.33, 0.28, 1]), AMT()],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); return pr(mix(a.rgb,col.rgb,amount*.01),a.a); }`,
  },
  invert: {
    c: 'color',
    n: 'Invert',
    p: [AMT()],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); return pr(mix(a.rgb,1.-a.rgb,amount*.01),a.a); }`,
  },
  leave: {
    c: 'color',
    n: 'Leave colour',
    p: [COL([0.85, 0.12, 0.12, 1]), n('tol', 'Tolerance', 12, pct), SOFT(10), AMT()],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec3 h=hsl(a.rgb),k=hsl(col.rgb); float d=abs(h.x-k.x); d=min(d,1.-d)*2.; float m=smoothstep(tol*.01,(tol+soft)*.01+.001,d); m=max(m,1.-smoothstep(.05,.2,h.y)); return pr(mix(a.rgb,vec3(lum(a.rgb)),m*amount*.01),a.a); }`,
  },
  lut: {
    c: 'color',
    n: 'LUT (.cube)',
    p: [{ k: 'file', l: '.cube file', t: 'asset', kind: 'lut', d: '' }, AMT()],
    run: (G, F, v, env) => {
      const T = v.file && env.lut(v.file);
      return T
        ? G.pass(
            F,
            `uniform sampler3D Q; uniform float amount,N; vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); return pr(mix(a.rgb,texture(Q,clamp(a.rgb,0.,1.)*(N-1.)/N+.5/N).rgb,amount*.01),a.a); }`,
            { Q: T.tex, N: T.n, amount: v.amount },
          )
        : F;
    },
  },

  /* ---------------- keying ---------------- */
  chroma: {
    c: 'key',
    n: 'Chroma key',
    p: [
      COL([0.13, 0.72, 0.25, 1], 'Key colour'),
      n('tol', 'Tolerance', 45, pct),
      SOFT(25),
      n('spill', 'Spill suppression', 80, pct),
      n('shrink', 'Choke', 0, { min: 0, max: 20, step: 0.1, unit: 'px' }),
      e('view', 'View', ['Result', 'Matte']),
    ],
    f: `vec2 cc(vec3 c){ return vec2(dot(c,vec3(-.1687,-.3313,.5)),dot(c,vec3(.5,-.4187,-.0813))); }
    float kA(vec2 p){ vec2 c=cc(un(texture(A,p)).rgb),k=cc(col.rgb); float n=max(length(k),1e-3); k/=n; float m=(dot(c,k)-abs(c.x*k.y-c.y*k.x)*.9)/n,h=1.-tol*.01; return 1.-smoothstep(h-soft*.01-.001,h,m); }
    vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); float k=kA(p); if(shrink>0.) for(int i=0;i<12;i++){ float t=float(i)*.5236; k=min(k,kA(p+vec2(cos(t),sin(t))*shrink*S/R)); } vec3 x=a.rgb; int m=col.g>=col.r&&col.g>=col.b?1:col.b>=col.r?2:0; float o=m==1?max(x.r,x.b):m==2?max(x.r,x.g):max(x.g,x.b); float ex=max(x[m]-o,0.)*spill*.01; x[m]-=ex; x+=ex*.25; return view>.5?vec4(vec3(k),1.)*a.a:pr(x,a.a*k); }`,
  },
  luma: {
    c: 'key',
    n: 'Luma key',
    p: [e('mode', 'Key out', ['Darker', 'Brighter']), n('thr', 'Threshold', 20, pct), SOFT(15)],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); float l=lum(un(a).rgb),k=smoothstep((thr-soft)*.01,(thr+soft)*.01+.001,l); return a*(mode<.5?k:1.-k); }`,
  },

  /* ---------------- distort ---------------- */
  corner: {
    c: 'distort',
    n: 'Corner pin',
    p: [
      pt('p0', 'Upper left', 0, 0),
      pt('p1', 'Upper right', 1, 0),
      pt('p2', 'Lower left', 0, 1),
      pt('p3', 'Lower right', 1, 1),
    ],
    pad: (v, B) =>
      Math.min(
        2000,
        Math.max(
          0,
          ...[v.p0, v.p1, v.p2, v.p3].flatMap((q) => [
            B[0] - q[0],
            q[0] - B[0] - B[2],
            B[1] - q[1],
            q[1] - B[1] - B[3],
          ]),
        ),
      ),
    run: (G, F, v) => {
      const H = invH(unitQuad(v.p0, v.p1, v.p2, v.p3));
      if (!H) return F;
      const m = [H[0], H[3], H[6], H[1], H[4], H[7], H[2], H[5], H[8]];
      return G.pass(
        F,
        `uniform mat3 H; vec4 fx(vec2 p){ vec3 q=H*vec3(toL(p),1.); if(q.z<=0.) return vec4(0); vec2 u=q.xy/q.z,d=min(u,1.-u)/max(fwidth(u),1e-6); return texture(A,toU(B.xy+clamp(u,0.,1.)*B.zw))*clamp(min(d.x,d.y)+.5,0.,1.); }`,
        { H: m },
      );
    },
  },
  bulge: {
    c: 'distort',
    n: 'Bulge / Pinch',
    p: [CEN, n('r', 'Radius', 300, { ...px, max: 5000 }), n('amount', 'Amount', 50, pm)],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center; float d=length(q)/max(r,1.); if(d<1.){ float k=amount*.01; q*=pow(max(d,1e-4),k>0.?k*.9:k*.6); } return tz(toU(q+center)); }`,
  },
  twirl: {
    c: 'distort',
    n: 'Twirl',
    p: [CEN, n('r', 'Radius', 400, { ...px, max: 5000 }), ANG(180)],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center; float d=1.-min(length(q)/max(r,1.),1.); return tz(toU(rot(-angle*PI/180.*d*d)*q+center)); }`,
  },
  wave: {
    c: 'distort',
    n: 'Wave warp',
    p: [
      n('hgt', 'Height', 20, { ...px, max: 1000 }),
      n('wid', 'Width', 200, { min: 1, unit: 'px' }),
      ANG(0),
      SPEED(1),
      n('phase', 'Phase', 0, dg),
      EDGE,
    ],
    pad: (v) => (v.edge ? 0 : Math.abs(v.hgt)),
    f: `vec4 fx(vec2 p){ vec2 q=toL(p),d=vec2(cos(angle*PI/180.),sin(angle*PI/180.)); q+=vec2(-d.y,d.x)*hgt*sin(dot(q,d)/wid*2.*PI+(T*speed+phase/360.)*2.*PI); return edg(toU(q),edge); }`,
  },
  turb: {
    c: 'distort',
    n: 'Turbulent displace',
    p: [
      n('amt', 'Amount', 60, { min: 0, max: 1000, unit: 'px' }),
      n('size', 'Size', 160, { min: 2, max: 3000, unit: 'px' }),
      n('oct', 'Complexity', 2, { min: 1, max: 7, step: 1 }),
      EVO,
      SPEED(0),
      EDGE,
    ],
    pad: (v) => (v.edge ? 0 : v.amt * 0.6),
    f: `vec4 fx(vec2 p){ vec2 q=toL(p); vec3 k=vec3(q/size,evo/360.+T*speed*.5); vec2 d=vec2(fbm(k,oct),fbm(k+vec3(37.2,17.9,5.),oct)); return edg(toU(q+d*amt),edge); }`,
  },
  ripple: {
    c: 'distort',
    n: 'Ripple',
    p: [
      CEN,
      n('amp', 'Amplitude', 18, { ...px, max: 500 }),
      n('wid', 'Wavelength', 90, { min: 1, unit: 'px' }),
      SPEED(1),
      n('r', 'Reach', 900, { min: 1, unit: 'px' }),
    ],
    pad: (v) => v.amp,
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center; float d=length(q); q+=q/max(d,1e-3)*amp*sin((d/wid-T*speed)*2.*PI)*(1.-smoothstep(r*.2,r,d)); return tz(toU(q+center)); }`,
  },
  mirror: {
    c: 'distort',
    n: 'Mirror',
    p: [CEN, ANG(0)],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center,d=vec2(cos(angle*PI/180.),sin(angle*PI/180.)); float k=dot(q,d); if(k>0.) q-=2.*k*d; return tz(toU(q+center)); }`,
  },
  kaleido: {
    c: 'distort',
    n: 'Kaleidoscope',
    p: [
      CEN,
      n('seg', 'Segments', 8, { min: 2, max: 48, step: 1 }),
      ANG(0),
      n('zoom', 'Zoom', 100, { min: 5, max: 1000, unit: '%' }),
    ],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center; float r=length(q)*100./zoom,a=atan(q.y,q.x),w=2.*PI/seg; a=abs(mod(a,w)-w*.5)+angle*PI/180.; return texture(A,toU(abs(mod(vec2(cos(a),sin(a))*r+center-B.xy+B.zw,B.zw*2.)-B.zw)+B.xy)); }`,
  },
  lens: {
    c: 'distort',
    n: 'Lens distortion',
    p: [n('amount', 'Amount', 30, pm), CEN, EDGE],
    f: `vec4 fx(vec2 p){ vec2 q=(toL(p)-center)/(length(B.zw)*.5); float d=dot(q,q),k=amount*.01; q*=1.+k*d+k*k*d*d*.5; return edg(toU(q*length(B.zw)*.5+center),edge); }`,
  },
  polar: {
    c: 'distort',
    n: 'Polar coordinates',
    p: [e('mode', 'Conversion', ['Rect to polar', 'Polar to rect']), AMT()],
    f: `vec4 fx(vec2 p){ vec2 u=(toL(p)-B.xy)/B.zw,q; if(mode<.5){ vec2 d=(u-.5)*B.zw; q=vec2(fract(atan(d.x,-d.y)/(2.*PI)+.5),length(d)/(min(B.z,B.w)*.5)); } else { float a=(u.x-.5)*2.*PI; q=vec2(sin(a),-cos(a))*u.y*.5*min(B.z,B.w)/B.zw+.5; } return tz(toU(mix(u,q,amount*.01)*B.zw+B.xy)); }`,
  },
  disp: {
    c: 'distort',
    n: 'Displacement map',
    p: [
      { k: 'map', l: 'Map layer', t: 'layer', d: '' },
      n('mx', 'Max horizontal', 40, { unit: 'px' }),
      n('my', 'Max vertical', 40, { unit: 'px' }),
    ],
    pad: (v) => Math.max(Math.abs(v.mx), Math.abs(v.my)),
    run: (G, F, v, env) => {
      const m = v.map && env.layer(v.map);
      if (!m) return F;
      const o = G.pass(
        F,
        `uniform sampler2D Q; uniform vec2 m; vec4 fx(vec2 p){ vec2 l=toL(p); vec4 k=texture(Q,(l-B.xy)/B.zw); return tz(toU(l+(k.rg-.5*k.a)*2.*m)); }`,
        { Q: m.tex, m: [v.mx, v.my] },
      );
      G.free(m);
      return o;
    },
  },
  tile: {
    c: 'distort',
    n: 'Motion tile',
    p: [
      n('tw', 'Tile width', 100, { min: 1, max: 400, unit: '%' }),
      n('th', 'Tile height', 100, { min: 1, max: 400, unit: '%' }),
      n('ext', 'Expand output', 0, { min: 0, max: 3000, unit: 'px' }),
      n('ox', 'Offset X', 0, { unit: 'px' }),
      n('oy', 'Offset Y', 0, { unit: 'px' }),
      b('mir', 'Mirror edges', true),
    ],
    pad: (v) => v.ext,
    f: `vec4 fx(vec2 p){ vec2 u=((toL(p)-B.xy-vec2(ox,oy))/B.zw-.5)/(vec2(tw,th)*.01)+.5,i=floor(u); u-=i; if(mir>.5) u=mix(u,1.-u,mod(i,2.)); return texture(A,toU(u*B.zw+B.xy)); }`,
  },
  shake: {
    c: 'distort',
    n: 'Camera shake',
    p: [
      n('amt', 'Amount', 18, { ...px, max: 500 }),
      n('ang', 'Tilt', 0.8, { min: 0, max: 45, step: 0.1, ...dg }),
      n('freq', 'Frequency', 6, { min: 0.1, max: 60, step: 0.1, unit: 'Hz' }),
      b('mir', 'Fill edges', true),
    ],
    f: `vec4 fx(vec2 p){ float t=T*freq; vec2 q=toL(p)-B.xy-B.zw*.5; q=rot(ang*PI/90.*pn(vec3(t,9.3,.5)))*q+amt*2.*vec2(pn(vec3(t,1.7,.5)),pn(vec3(t,5.1,.5))); vec2 u=q/B.zw+.5; if(mir>.5) u=1.-abs(1.-mod(u,2.)); return tz(toU(u*B.zw+B.xy)); }`,
  },

  /* ---------------- generate ---------------- */
  ramp: {
    c: 'gen',
    n: 'Gradient ramp',
    p: [
      e('kind', 'Shape', ['Linear', 'Radial']),
      pt('p0', 'Start point', 0.5, 0),
      c('c0', 'Start colour', [0.1, 0.16, 0.45, 1]),
      pt('p1', 'End point', 0.5, 1),
      c('c1', 'End colour', [0.93, 0.35, 0.3, 1]),
      n('mixo', 'Blend with original', 0, pct),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec2 q=toL(p)-p0,d=p1-p0; float t=kind<.5?dot(q,d)/max(dot(d,d),1.):length(q)/max(length(d),1.); vec3 x=mix(c0.rgb,c1.rgb,clamp(t,0.,1.))+(h1(ivec3(p*R,3))-.5)/255.; return pr(mix(x,a.rgb,mixo*.01),a.a); }`,
  },
  four: {
    c: 'gen',
    n: '4-colour gradient',
    p: [
      pt('p0', 'Point 1', 0.15, 0.15),
      c('c0', 'Colour 1', [0.12, 0.36, 0.82, 1]),
      pt('p1', 'Point 2', 0.85, 0.2),
      c('c1', 'Colour 2', [0.95, 0.9, 0.8, 1]),
      pt('p2', 'Point 3', 0.2, 0.85),
      c('c2', 'Colour 3', [0.9, 0.27, 0.22, 1]),
      pt('p3', 'Point 4', 0.85, 0.85),
      c('c3', 'Colour 4', [0.98, 0.72, 0.3, 1]),
      n('blend', 'Blend', 60, pct),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 l=toL(p); float k=mix(4.,1.1,blend*.01),z=length(B.zw); vec4 w=pow(vec4(distance(l,p0),distance(l,p1),distance(l,p2),distance(l,p3))/z+.02,vec4(-k)); vec3 x=(c0.rgb*w.x+c1.rgb*w.y+c2.rgb*w.z+c3.rgb*w.w)/dot(w,vec4(1)); return pr(x+(h1(ivec3(p*R,3))-.5)/255.,a.a); }`,
  },
  fractal: {
    c: 'gen',
    n: 'Fractal noise',
    p: [
      e('kind', 'Type', ['Soft', 'Turbulent', 'Ridged', 'Smoke']),
      n('con', 'Contrast', 140, { min: 0, max: 1000, unit: '%' }),
      n('bri', 'Brightness', 0, { min: -200, max: 200, unit: '%' }),
      n('size', 'Scale', 260, { min: 2, max: 5000, unit: 'px' }),
      n('sy', 'Vertical stretch', 100, { min: 5, max: 2000, unit: '%' }),
      n('oct', 'Complexity', 5, { min: 1, max: 8, step: 1 }),
      n('ox', 'Offset X', 0, { unit: 'px' }),
      n('oy', 'Offset Y', 0, { unit: 'px' }),
      EVO,
      SPEED(0.4),
      c('c0', 'Dark colour', [0, 0, 0, 1]),
      c('c1', 'Light colour', [1, 1, 1, 1]),
      b('asA', 'Noise as alpha'),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec3 q=vec3((toL(p)-vec2(ox,oy))/size/vec2(1.,sy*.01),evo/360.+T*speed*.5); float v; if(kind<.5) v=fbm(q,oct)+.5; else if(kind<1.5){ v=0.; float w=.6; vec3 k=q; for(int i=0;i<8;i++){ if(float(i)>=oct) break; v+=w*abs(pn(k)); k=k*2.02+7.; w*=.5; } } else if(kind<2.5){ v=0.; float w=.55; vec3 k=q; for(int i=0;i<8;i++){ if(float(i)>=oct) break; float r=1.-abs(pn(k))*1.6; v+=w*r*r*r; k=k*2.02+7.; w*=.5; } } else { vec2 w=vec2(fbm(q+vec3(3.1,1.2,0.),4.),fbm(q+vec3(8.3,2.8,0.),4.)); v=fbm(vec3(q.xy+w*1.9,q.z),oct)+.5; } v=clamp((v-.5)*con*.02+.5+bri*.01,0.,1.); return asA>.5?pr(c1.rgb,a.a*v):pr(mix(c0.rgb,c1.rgb,v),a.a); }`,
  },
  grid: {
    c: 'gen',
    n: 'Grid',
    p: [
      n('size', 'Cell size', 80, { min: 2, unit: 'px' }),
      n('wid', 'Line width', 2, { min: 0.2, step: 0.2, unit: 'px' }),
      COL([1, 1, 1, 1]),
      n('op', 'Opacity', 40, pct),
      e('kind', 'Style', ['Lines', 'Dots', 'Checkerboard']),
      n('ox', 'Offset X', 0, { unit: 'px' }),
      n('oy', 'Offset Y', 0, { unit: 'px' }),
    ],
    f:
      over +
      `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 q=toL(p)-B.xy-B.zw*.5-vec2(ox,oy),g=abs(mod(q+size*.5,size)-size*.5); float m=kind<.5?clamp((wid*.5-min(g.x,g.y))*S+.5,0.,1.):kind<1.5?clamp((wid-length(g))*S+.5,0.,1.):mod(floor(q.x/size)+floor(q.y/size),2.); return over(vec4(col.rgb,1.)*m*op*.01*a.a,a); }`,
  },
  flare: {
    c: 'gen',
    n: 'Lens flare',
    p: [
      pt('center', 'Source', 0.3, 0.3),
      n('bri', 'Brightness', 100, { min: 0, max: 400, unit: '%' }),
      n('size', 'Size', 100, { min: 5, max: 500, unit: '%' }),
      COL([1, 0.82, 0.6, 1]),
    ],
    f: `float g(vec2 q,float r){ return exp(-dot(q,q)/(r*r)); } vec4 fx(vec2 p){ vec4 a=texture(A,p); float z=length(B.zw)*.5*size*.01; vec2 q=(toL(p)-center)/z,m=(B.xy+B.zw*.5-center)/z; float d=length(q),an=atan(q.y,q.x); vec3 x=col.rgb*(g(q,.09)*1.6+.10/(1.+d*26.)*1.4+g(q,.35)*.35); x+=col.rgb*.35*exp(-abs(q.y)*90.)*exp(-abs(q.x)*2.2); x+=col.rgb*.12*pow(abs(sin(an*6.+1.)),18.)*exp(-d*5.); x+=vec3(1.,.5,.3)*.16*ss(.035,0.,abs(d-.34)); for(int i=1;i<7;i++){ float k=float(i); vec2 c=q-m*(.45*k); float r=.045+.03*fract(k*.618)*3.; float s=ss(r,r*.82,length(c)); x+=s*.075*(.6+.4*length(c)/r)*mix(col.rgb,vec3(.4+.6*fract(k*.37),.55,1.-.6*fract(k*.71)),.7); } x*=bri*.01; float al=clamp(max(x.r,max(x.g,x.b)),0.,1.); return vec4(min(a.rgb+x*(1.-a.rgb*.5),1.),max(a.a,al)); }`,
  },
  spectrum: {
    c: 'gen',
    n: 'Audio spectrum',
    p: [
      { k: 'src', l: 'Audio layer', t: 'layer', audio: 1, d: '' },
      e('kind', 'Style', ['Bars', 'Mirrored bars', 'Line', 'Circular']),
      n('bands', 'Bands', 48, { min: 4, max: 256, step: 1 }),
      n('hgt', 'Height', 60, pct),
      n('thick', 'Thickness', 60, pct),
      c('c0', 'Start colour', [0.38, 0.62, 1, 1]),
      c('c1', 'End colour', [1, 0.36, 0.3, 1]),
      b('keep', 'Keep original'),
    ],
    run: (G, F, v, env) => {
      const N = Math.round(v.bands),
        a = env.spectrum(v.src, N),
        d = new Float32Array(N * 4);
      a.forEach((x, i) => (d[i * 4] = x));
      const Q = G.data(N, 1, d),
        o = G.pass(
          F,
          over +
            `uniform sampler2D Q; uniform float kind,bands,hgt,thick,keep; uniform vec4 c0,c1; float v(float i){ return texelFetch(Q,ivec2(int(clamp(i,0.,bands-1.)),0),0).r; }
      vec4 fx(vec2 p){ vec4 a=texture(A,p)*keep; vec2 u=(toL(p)-B.xy)/B.zw; float m=0.,x=u.x,h=hgt*.01; if(kind<2.5){ float i=x*bands,k=floor(i),f=abs(fract(i)-.5)*2.,e=fwidth(i)*2.; if(kind<.5) m=ss(thick*.01+e,thick*.01,f)*step(1.-u.y,max(v(k)*h,.004)); else if(kind<1.5) m=ss(thick*.01+e,thick*.01,f)*step(abs(u.y-.5),max(v(k)*h*.5,.002)); else { float j=i-.5,g=floor(j),t=fract(j); t=t*t*(3.-2.*t); float y=1.-mix(v(g),v(g+1.),t)*h-.02,w=thick*.0004+.001,s=fwidth(u.y)*1.5; m=ss(w+s,w,abs(u.y-y)); } } else { vec2 q=(u-.5)*B.zw/min(B.z,B.w); float an=fract(atan(q.x,-q.y)/(2.*PI)+1.); x=1.-abs(an*2.-1.); float i=x*bands,k=floor(i),f=abs(fract(i)-.5)*2.,r=length(q),e=fwidth(r); m=ss(thick*.01+.1,thick*.01,f)*step(.2,r)*ss(.2+v(k)*h*.3+.004+e,.2+v(k)*h*.3+.004,r); } vec4 k=vec4(mix(c0.rgb,c1.rgb,kind>2.5?1.-abs(x*2.-1.):x),1.)*m; return over(k,a); }`,
          { Q, ...v },
        );
      G.gl.deleteTexture(Q);
      return o;
    },
  },
  particles: {
    c: 'gen',
    n: 'Particles',
    p: [
      pt('pos', 'Emitter position'),
      n('ew', 'Emitter width', 0, { min: 0, unit: 'px' }),
      n('eh', 'Emitter height', 0, { min: 0, unit: 'px' }),
      n('rate', 'Particles per second', 80, { min: 0, max: 5000 }),
      n('life', 'Life', 2.5, { min: 0.05, max: 60, step: 0.05, unit: 's' }),
      n('vel', 'Velocity', 260, { min: 0, max: 5000, unit: 'px/s' }),
      n('dirA', 'Direction', -90, dg),
      n('spread', 'Spread', 60, { min: 0, max: 360, ...dg }),
      n('grav', 'Gravity', 0, { min: -5000, max: 5000, step: 5, unit: 'px/s²' }),
      n('turb', 'Turbulence', 0, { min: 0, max: 1000, unit: 'px' }),
      e('shp', 'Shape', [
        'Soft glow',
        'Disc',
        'Square',
        'Star',
        'Confetti',
        'Ring',
        'Spark',
        'Leaf',
        'Heart',
        'Snowflake',
        'Smoke puff',
        'Petal',
        'Bubble',
      ]),
      n('s0', 'Birth size', 26, { min: 0, max: 1000, unit: 'px' }),
      n('s1', 'Death size', 4, { min: 0, max: 1000, unit: 'px' }),
      c('c0', 'Birth colour', [1, 0.86, 0.55, 1]),
      c('c1', 'Death colour', [1, 0.3, 0.24, 1]),
      n('rnd', 'Randomness', 50, pct),
      n('pre', 'Pre-run', 0, { min: 0, max: 60, step: 0.1, unit: 's' }),
      n('seed', 'Seed', 1, { min: 0, max: 9999, step: 1 }),
      b('add', 'Additive', true),
      { ...b('trail', 'Leave a trail when the emitter moves', true), was: false },
      b('keep', 'Keep original'),
    ],
    run: (G, F, v, env) => {
      const t = env.t + v.pre,
        i0 = Math.max(0, Math.ceil((t - v.life) * v.rate)),
        i1 = Math.floor(t * v.rate),
        N = clamp(i1 - i0 + 1, 0, 30000),
        r = G.rt(F.w, F.h, true),
        gl = G.gl;
      if (v.keep) G.full(r, KEEP, { A: F.tex });
      const o = { ...F, tex: r.tex, rt: r };
      G.free(F);
      if (!N || !v.rate) return o;
      const P = G.prog(PART_VS, PART_FS);
      G.target(r);
      gl.useProgram(P.p);
      G.blend(v.add ? 'glow' : 'over');
      /* Where the emitter was when each particle left it: 33 looks back over one lifetime. */
      const E = env.f?.p.pos,
        mv = v.trail && env.past && E && (E.k?.length > 1 || E.x) ? 1 : 0,
        way = new Float32Array(66);
      if (mv)
        for (let i = 0; i < 33; i++) {
          const q = env.past(env.f, 'pos', env.t - (v.life * i) / 32);
          way[i * 2] = q[0];
          way[i * 2 + 1] = q[1];
        }
      G.uniforms(P, { ...v, t, i0, mv, way, R: [F.w, F.h], O: [F.x, F.y], S: F.s });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N);
      return o;
    },
  },
  rays: {
    c: 'gen',
    n: 'Light rays',
    p: [
      CEN,
      n('len', 'Length', 60, pct),
      n('bri', 'Intensity', 120, { min: 0, max: 1000, unit: '%' }),
      n('thr', 'Threshold', 40, pct),
      COL([1, 0.92, 0.8, 1]),
    ],
    pad: (v) => v.len * 3,
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 q=toL(p)-center; vec3 s=vec3(0); float j=h1(ivec3(p*R,4)); for(int i=0;i<64;i++){ float t=(float(i)+j)/64.; vec4 k=texture(A,toU(center+q*(1.-t*len*.01))); s+=k.rgb*smoothstep(thr*.01,thr*.01+.25,lum(k.rgb))*(1.-t); } s*=col.rgb*bri*.01/26.; float m=clamp(max(s.r,max(s.g,s.b)),0.,1.); return vec4(min(a.rgb+s,1.),max(a.a,m)); }`,
  },

  /* ---------------- stylize ---------------- */
  glow: {
    c: 'style',
    n: 'Glow',
    p: [
      n('thr', 'Threshold', 40, pct),
      n('r', 'Radius', 60, { ...px, max: 1000 }),
      n('amt', 'Intensity', 100, { min: 0, max: 600, unit: '%' }),
      COL([1, 1, 1, 1], 'Tint'),
    ],
    pad: (v) => v.r * 1.8,
    run: (G, F, v) => {
      const s = v.r * 0.5 * F.s,
        k = G.pass(
          F,
          `uniform float thr; uniform vec4 col; vec4 fx(vec2 p){ vec4 a=texture(A,p); float m=max(a.r,max(a.g,a.b)); return a*smoothstep(thr*.01-.05,thr*.01+.2,m)*vec4(col.rgb,1.); }`,
          v,
          { keep: true },
        ),
        b1 = G.blur(k, s * 0.35, 0, { keep: true }),
        b2 = G.blur(k, s, 0),
        o = G.pass(
          F,
          `uniform sampler2D P,Q; uniform float amt; vec4 fx(vec2 p){ vec4 a=texture(A,p),g=(texture(P,p)*.55+texture(Q,p)*.85)*amt*.01; return vec4(1.-(1.-min(a.rgb,1.))*(1.-min(g.rgb,1.)),max(a.a,min(g.a,1.))); }`,
          { P: b1.tex, Q: b2.tex, amt: v.amt },
        );
      G.free(b1);
      G.free(b2);
      return o;
    },
  },
  shadow: {
    c: 'style',
    n: 'Drop shadow',
    p: [
      COL([0, 0, 0, 1]),
      n('op', 'Opacity', 55, pct),
      ANG(90),
      n('dist', 'Distance', 16, { ...px, max: 2000 }),
      n('r', 'Softness', 30, { ...px, max: 500 }),
      b('only', 'Shadow only'),
    ],
    pad: (v) => v.dist + v.r * 1.6,
    run: (G, F, v) => {
      const a = v.angle * D2R,
        d = [(Math.cos(a) * v.dist * F.s) / F.w, (Math.sin(a) * v.dist * F.s) / F.h],
        q = G.blur(F, v.r * 0.5 * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          over +
            `uniform sampler2D Q; uniform vec2 d; uniform float op,only; uniform vec4 col; vec4 fx(vec2 p){ vec2 u=p-d; vec2 k=step(vec2(0),u)*step(u,vec2(1)); vec4 s=vec4(col.rgb,1.)*texture(Q,u).a*op*.01*k.x*k.y; return only>.5?s:over(texture(A,p),s); }`,
          { Q: q.tex, d, ...v },
        );
      G.free(q);
      return o;
    },
  },
  stroke: {
    c: 'style',
    n: 'Outline',
    p: [
      n('wid', 'Width', 8, { min: 0, max: 100, step: 0.5, unit: 'px' }),
      COL([1, 1, 1, 1]),
      n('op', 'Opacity', 100, pct),
      b('only', 'Stroke only'),
      e('at', 'Position', ['Outside', 'Centre', 'Inside']),
    ],
    pad: (v) => v.wid + 2,
    f:
      over +
      `vec4 fx(vec2 p){ vec4 a=texture(A,p); int k=int(at+.5); float r=k==1?wid*.5:wid,m=0.,n=1.; for(int j=1;j<=3;j++) for(int i=0;i<32;i++){ float t=(float(i)+float(j)*.33)*.19635,q=texture(A,p+vec2(cos(t),sin(t))*r*float(j)/3.*S/R).a; m=max(m,q); n=min(n,q); } if(k==0){ vec4 s=vec4(col.rgb,1.)*m*op*.01; return only>.5?s*(1.-a.a):over(a,s); } float g=k==1?max(m-n,0.):max(a.a-n,0.); vec4 s=vec4(col.rgb,1.)*g*op*.01; return only>.5?s:s+a*(1.-s.a); }`,
  },
  long: {
    c: 'style',
    n: 'Long shadow',
    p: [
      ANG(45),
      n('len', 'Length', 200, { ...px, max: 2000 }),
      COL([0.1, 0.1, 0.16, 1]),
      n('op', 'Opacity', 70, pct),
      n('fade', 'Fade', 60, pct),
    ],
    pad: (v) => v.len,
    f:
      over +
      `vec4 fx(vec2 p){ vec4 a=texture(A,p); vec2 d=vec2(cos(angle*PI/180.),sin(angle*PI/180.))*len*S/R; float m=0.; for(int i=1;i<=120;i++){ float t=float(i)/120.; m=max(m,tz(p-d*t).a*(1.-t*fade*.01)); } return over(a,vec4(col.rgb,1.)*m*op*.01); }`,
  },
  mosaic: {
    c: 'style',
    n: 'Mosaic',
    p: [n('size', 'Block size', 24, { min: 1, max: 1000, unit: 'px' })],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-B.xy; q=(floor(q/size)+.5)*size; vec4 s=vec4(0); for(int i=0;i<9;i++) s+=texture(A,toU(q+B.xy+(vec2(i%3,i/3)-1.)*size*.3)); return s/9.; }`,
  },
  edges: {
    c: 'style',
    n: 'Find edges',
    p: [
      n('amt', 'Intensity', 200, { min: 0, max: 1000, unit: '%' }),
      b('inv', 'White ground', true),
      COL([0.08, 0.08, 0.1, 1]),
      n('mixo', 'Blend with original', 0, pct),
    ],
    f: `float g(vec2 p){ return lum(texture(A,p).rgb); } vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec2 e=max(S,1.)/R; float x=g(p+vec2(e.x,-e.y))+2.*g(p+vec2(e.x,0))+g(p+e)-g(p-e)-2.*g(p-vec2(e.x,0))-g(p+vec2(-e.x,e.y)),y=g(p+vec2(-e.x,e.y))+2.*g(p+vec2(0,e.y))+g(p+e)-g(p-e)-2.*g(p-vec2(0,e.y))-g(p+vec2(e.x,-e.y)); float m=clamp(length(vec2(x,y))*amt*.01,0.,1.); vec3 k=inv>.5?mix(vec3(1),col.rgb,m):mix(vec3(0),max(col.rgb,vec3(.9)),m); return pr(mix(k,a.rgb,mixo*.01),a.a); }`,
  },
  posterize: {
    c: 'style',
    n: 'Posterize',
    p: [n('lev', 'Levels', 5, { min: 2, max: 64, step: 1 })],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); return pr(floor(a.rgb*(lev-.001))/(lev-1.),a.a); }`,
  },
  threshold: {
    c: 'style',
    n: 'Threshold',
    p: [n('thr', 'Threshold', 50, pct), SOFT(2)],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); return pr(vec3(smoothstep((thr-soft)*.01-.001,(thr+soft)*.01+.001,lum(a.rgb))),a.a); }`,
  },
  halftone: {
    c: 'style',
    n: 'Halftone',
    p: [
      n('size', 'Dot size', 12, { min: 2, max: 200, unit: 'px' }),
      ANG(45),
      e('mode', 'Colours', ['Picture colours', 'Two colours', 'Shading over the picture']),
      c('c0', 'Ink', [0.08, 0.08, 0.12, 1]),
      c('c1', 'Paper', [0.98, 0.95, 0.88, 1]),
    ],
    f: `vec4 fx(vec2 p){ vec2 q=rot(-angle*PI/180.)*toL(p),i=(floor(q/size)+.5)*size; vec2 u=toU(rot(angle*PI/180.)*i); vec4 k=un(texture(A,u)),a=texture(A,p); if(mode>1.5){ vec3 x=un(a).rgb; float t=sqrt(clamp((.84-lum(k.rgb))*1.12,0.,1.))*.56*size; float m=t<.14*size?0.:clamp((t-length(q-i))*S+.5,0.,1.); return pr(mix(min(x*1.12+.05,1.),x*.62,m),a.a); } float r=sqrt(1.-lum(k.rgb))*.72*size,m=clamp((r-length(q-i))*S+.5,0.,1.); return pr(mode<.5?mix(c1.rgb,k.rgb*.85,m):mix(c1.rgb,c0.rgb,m),a.a); }`,
  },
  grain: {
    c: 'style',
    n: 'Film grain',
    p: [
      AMT(18),
      n('size', 'Grain size', 1.5, { min: 0.5, max: 20, step: 0.1, unit: 'px' }),
      b('mono', 'Monochrome', true),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); ivec3 k=ivec3(floor(toL(p)/size),int(T*60.)); vec3 g=vec3(h1(k),h1(k+ivec3(0,0,911)),h1(k+ivec3(0,0,1777)))-.5; if(mono>.5) g=vec3(g.r+g.g)*.7; return pr(clamp(a.rgb+g*amount*.01*(1.2-lum(a.rgb)*.7),0.,1.),a.a); }`,
  },
  vignette: {
    c: 'style',
    n: 'Vignette',
    p: [AMT(45), n('size', 'Size', 55, pct), SOFT(60), COL([0, 0, 0, 1])],
    f: `vec4 fx(vec2 p){ vec4 a=un(texture(A,p)); vec2 q=((toL(p)-B.xy)/B.zw-.5)*2.; float d=length(q)*.75,m=smoothstep(size*.01,size*.01+soft*.012+.01,d)*amount*.01; return pr(mix(a.rgb,col.rgb,m),a.a); }`,
  },
  rgbs: {
    c: 'style',
    n: 'RGB split',
    p: [n('amt', 'Offset', 8, { ...px, max: 300 }), ANG(0), b('rad', 'From centre'), EDGE],
    pad: (v) => (v.edge ? 0 : v.amt),
    f: `vec4 fx(vec2 p){ vec2 d=vec2(cos(angle*PI/180.),sin(angle*PI/180.)); if(rad>.5) d=((toL(p)-B.xy)/B.zw-.5)*2.; d*=amt*S/R; vec4 r=edg(p-d,edge),g=texture(A,p),b=edg(p+d,edge); return vec4(r.r,g.g,b.b,max(g.a,max(r.a,b.a))); }`,
  },
  glitch: {
    c: 'style',
    n: 'Digital glitch',
    p: [
      AMT(50),
      n('size', 'Block size', 60, { min: 2, max: 1000, unit: 'px' }),
      SPEED(12),
      n('split', 'Colour split', 14, { ...px, max: 200 }),
    ],
    pad: (v) => v.amount * 0.8,
    f: `vec4 fx(vec2 p){ int f=int(floor(T*speed)); vec2 l=toL(p)-B.xy; float a=amount*.01, burst=step(.35,h1(ivec3(f,71,3))); vec2 d=vec2(0); for(int i=0;i<3;i++){ float hh=size*(.4+float(i)*.9); ivec3 k=ivec3(int(floor(l.y/hh)),f+i*17,i); if(h1(k)<a*.45) d.x+=(h1(k+ivec3(0,0,40))-.5)*size*2.2*a; } d*=burst; vec2 s=vec2(split*a*burst*(h1(ivec3(f,5,5))+.4),0.)*S/R, q=p+d*S/R; vec4 r=tz(q+s),g=tz(q),b=tz(q-s); vec4 o=vec4(r.r,g.g,b.b,max(g.a,max(r.a,b.a))); float n0=h1(ivec3(int(l.y/3.),f,9)); o.rgb*=1.-step(.985,n0)*.6*a; return o; }`,
  },
  crt: {
    c: 'style',
    n: 'CRT screen',
    p: [
      n('size', 'Line pitch', 4, { min: 1, max: 60, step: 0.5, unit: 'px' }),
      AMT(35),
      n('curve', 'Curvature', 12, pct),
      n('roll', 'Roll', 20, pct),
      b('dark', 'Black around the screen'),
    ],
    f: `vec4 fx(vec2 p){ vec2 u=(toL(p)-B.xy)/B.zw*2.-1.; u*=1.+curve*.0025*dot(u.yx,u.yx); if(max(abs(u.x),abs(u.y))>1.) return vec4(0,0,0,dark); vec2 l=(u*.5+.5)*B.zw+B.xy; float w=roll*.01*exp(-pow(fract(u.y*.5-T*.35)*6.,2.)); vec4 a=texture(A,toU(l+vec2(w*14.,0.))); float s=.5+.5*cos(l.y/size*2.*PI); vec3 m=.9+.1*cos(l.x/size*2.*PI+vec3(0,2.1,4.2)); a.rgb*=mix(vec3(1),m*(1.-.75*(1.-s)),amount*.01)*(1.+w*.25); if(dark>.5) a.a=1.; return a; }`,
  },
  rough: {
    c: 'style',
    n: 'Roughen edges',
    p: [
      n('amt', 'Border', 14, { ...px, max: 200 }),
      n('size', 'Scale', 22, { min: 1, max: 1000, unit: 'px' }),
      EVO,
      SPEED(0),
    ],
    pad: (v) => 2,
    run: (G, F, v, env) => {
      const q = G.blur(F, v.amt * 0.45 * F.s, 0, { keep: true }),
        o = G.pass(
          F,
          `uniform sampler2D Q; uniform float size,evo,speed; vec4 fx(vec2 p){ vec4 a=texture(A,p); float k=fbm(vec3(toL(p)/size,evo/360.+T*speed),4.)*1.5; float d=texture(Q,p).a; return a*smoothstep(.42,.58,d+k*.6-(1.-d)*.2); }`,
          { Q: q.tex, T: env.t, ...v },
        );
      G.free(q);
      return o;
    },
  },
  toon: {
    c: 'style',
    n: 'Cartoon',
    p: [
      n('r', 'Smoothing', 5, { min: 0, max: 30, unit: 'px' }),
      n('lev', 'Shades', 6, { min: 2, max: 32, step: 1 }),
      n('edge', 'Edges', 60, pct),
    ],
    f: `vec4 fx(vec2 p){ vec4 c0=un(texture(A,p)); vec3 s=vec3(0); float w=0.; for(int i=0;i<60;i++){ float t=float(i)+.5,q=sqrt(t/60.),g=t*2.39996; vec4 k=un(texture(A,p+vec2(cos(g),sin(g))*q*r*S/R)); vec3 d=k.rgb-c0.rgb; float m=exp(-dot(d,d)*24.)*k.a; s+=k.rgb*m; w+=m; } vec3 x=w>0.?s/w:c0.rgb; float l=lum(x),z=(floor(l*lev)+smoothstep(.35,.65,fract(l*lev)))/lev; x*=z/max(l,.02); x=mix(vec3(lum(x)),x,1.25); vec2 e=1.5*S/R; vec3 gx=texture(A,p+vec2(e.x,0)).rgb-texture(A,p-vec2(e.x,0)).rgb,gy=texture(A,p+vec2(0,e.y)).rgb-texture(A,p-vec2(0,e.y)).rgb; x*=1.-smoothstep(.12,.4,length(gx)+length(gy))*edge*.01; return pr(clamp(x,0.,1.),c0.a); }`,
  },

  /* ---------------- made with a tool or a tracker ---------------- */
  puppet: {
    c: 'tool',
    n: 'Puppet',
    tool: 'pin',
    p: [
      n('tri', 'Triangles', 350, { min: 20, max: 3000, step: 10 }),
      n('grow', 'Expansion', 3, { min: 0, max: 200, unit: 'px' }),
      b('show', 'Show mesh'),
    ],
    init: (f) => {
      f.pins = [];
      f.out = null;
    },
    far: 1,
    pad: (v) =>
      Math.max(
        0,
        ...(v.pins || []).filter((q) => q.pos).map((q) => Math.hypot(q.pos[0] - q.rest[0], q.pos[1] - q.rest[1])),
      ) *
        1.35 +
      ((v.pins || []).some((q) => q.kind === 'adv') ? 200 : 0),
    run: (G, F, v, env) => {
      const f = env.f,
        M = f.out && f.pins.length && meshFor(f.out, v.tri, v.grow);
      return M ? drawPuppet(G, F, M, solve(M, v.pins), order(M, v.pins)) : F;
    },
  },
  paint: {
    c: 'tool',
    n: 'Paint',
    tool: 'brush',
    p: [n('start', 'Start', 0, pct), n('end', 'End', 100, pct), b('clear', 'Paint on transparent')],
    init: (f) => {
      f.strokes = [];
    },
    run: paintRun,
  },
  roto: {
    c: 'tool',
    n: 'Roto brush',
    tool: 'roto',
    p: [
      e('view', 'View', ['Result', 'Matte']),
      b('tint', 'Red overlay while painting', true),
      n('fea', 'Feather', 0, { min: 0, max: 100, step: 0.5, unit: 'px' }),
      n('con', 'Edge contrast', 35, pct),
      n('shift', 'Shift edge', 0, pm),
      n('fine', 'Refine edge', 60, pct),
      n('clean', 'Remove edge colour', 0, pct),
      b('inv', 'Invert'),
    ],
    init: (f) => {
      f.strokes = [];
      f.seg = '';
    },
    run: rotoRun,
  },
  stab: {
    c: 'tool',
    n: 'Warp stabilizer',
    p: [
      n('smooth', 'Smoothness', 50, { min: 0, max: 100, unit: '%', sl: 1 }),
      e('still', 'Result', ['Smooth motion', 'No motion']),
      e('frame', 'Borders', ['Crop and scale', 'Leave empty', 'Mirror edges']),
    ],
    init: (f) => {
      f.mo = null;
    },
    far: 1,
    run: stabRun,
  },
  camtrack: {
    c: 'tool',
    n: '3D camera tracker',
    p: [n('dot', 'Point size', 100, { min: 20, max: 400, unit: '%' })],
    init: (f) => {
      f.sol = null;
    },
    run: (G, F) => F,
  },
  planar: {
    c: 'tool',
    n: 'Surface tracker',
    p: [
      pt('p0', 'Upper left', 0.3, 0.3),
      pt('p1', 'Upper right', 0.7, 0.3),
      pt('p2', 'Lower left', 0.3, 0.7),
      pt('p3', 'Lower right', 0.7, 0.7),
    ],
    run: (G, F) => F,
  },

  /* ---------------- transitions ---------------- */
  wipe: {
    c: 'trans',
    n: 'Linear wipe',
    p: [DONE, ANG(0), n('fea', 'Feather', 0, { ...px, max: 2000 })],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-B.xy-B.zw*.5,d=vec2(cos(angle*PI/180.),sin(angle*PI/180.)); float w=abs(d.x)*B.z*.5+abs(d.y)*B.w*.5,f=max(fea,1./S),e=mix(-w-f*.5,w+f*.5,done*.01); return texture(A,p)*clamp((dot(q,d)-e)/f+.5,0.,1.); }`,
  },
  rwipe: {
    c: 'trans',
    n: 'Radial wipe',
    p: [DONE, CEN, ANG(0, 'Start angle'), b('ccw', 'Counter-clockwise')],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center; float a=fract(atan(q.x,-q.y)/(2.*PI)-angle/360.+1.); if(ccw>.5) a=1.-a; float w=1./(2.*PI*max(length(q)*S,1.)); return texture(A,p)*(done<=0.?1.:done>=100.?0.:clamp((a-done*.01)/w+.5,0.,1.)); }`,
  },
  iris: {
    c: 'trans',
    n: 'Iris wipe',
    p: [
      DONE,
      CEN,
      n('sides', 'Sides (0 = circle)', 0, { min: 0, max: 24, step: 1 }),
      n('fea', 'Feather', 0, { ...px, max: 2000 }),
      b('inv', 'Invert'),
    ],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-center; float d=length(q); if(sides>2.5){ float w=PI/sides,a=mod(atan(q.x,-q.y),2.*w)-w; d*=cos(a)/cos(w); } float m=length(max(center-B.xy,B.xy+B.zw-center))*(sides>2.5?1./cos(PI/sides):1.),f=max(fea,1./S),r=mix(m+f,-f,done*.01),k=clamp((r-d)/f+.5,0.,1.); if(inv>.5) k=clamp((d-mix(-f,m+f,done*.01))/f+.5,0.,1.); return texture(A,p)*k; }`,
  },
  blinds: {
    c: 'trans',
    n: 'Venetian blinds',
    p: [
      DONE,
      ANG(0),
      n('wid', 'Width', 80, { min: 1, max: 2000, unit: 'px' }),
      n('fea', 'Feather', 0, { ...px, max: 500 }),
    ],
    f: `vec4 fx(vec2 p){ vec2 q=toL(p)-B.xy; float x=dot(q,vec2(cos(angle*PI/180.),sin(angle*PI/180.))),u=mod(x,wid),f=max(fea,1./S); return texture(A,p)*(done>=100.?0.:done<=0.?1.:clamp((u-mix(-f,wid,done*.01))/f,0.,1.)); }`,
  },
  dissolve: {
    c: 'trans',
    n: 'Noise dissolve',
    p: [
      DONE,
      n('size', 'Scale', 120, { min: 1, max: 3000, unit: 'px' }),
      SOFT(8),
      n('glow', 'Burn edge', 0, pct),
      COL([1, 0.5, 0.15, 1]),
    ],
    f: `vec4 fx(vec2 p){ vec4 a=texture(A,p); float k=clamp(fbm(vec3(toL(p)/size,3.7),5.)*.9+.5,0.,1.),s=soft*.01+.004,e=mix(-s,1.+s,done*.01),m=smoothstep(e-s,e+s,k); vec4 o=a*m; float g=glow*.01*ss(e+s+.12,e,k)*m; o.rgb=mix(o.rgb,col.rgb*o.a,min(g*1.4,1.)); return o; }`,
  },

  /* ---------------- time: handled by the compositor before drawing ---------------- */
  posterT: { c: 'time', n: 'Posterize time', p: [n('fps', 'Frame rate', 12, { min: 1, max: 60, step: 1 })], time: 1 },
  echo: {
    c: 'time',
    n: 'Echo',
    p: [
      n('num', 'Echoes', 6, { min: 1, max: 40, step: 1 }),
      n('delay', 'Delay', 0.05, { min: 0.005, max: 2, step: 0.005, unit: 's' }),
      n('decay', 'Decay', 65, pct),
    ],
    time: 1,
  },
};

/* Every single-pass effect gets its uniform declarations from its parameter list. */
Object.assign(FX, MORE, CINE);
const FAR = new Set(['rblur', 'rays', 'glitch', 'crt', 'spectrum', ...MORE_FAR]); // read pixels from anywhere in the layer
const REACH = {
  sharpen: (v) => v.r * 2,
  toon: (v) => v.r + 2,
  mosaic: (v) => v.size,
  halftone: (v) => v.size * 1.5,
  chroma: (v) => v.shrink,
  edges: () => 2,
  rough: (v) => v.amt * 2,
  ...MORE_REACH,
};
export function ready(id) {
  const F = FX[id];
  F.id = id;
  F.far ||= F.c === 'distort' || FAR.has(id);
  if (REACH[id]) F.reach = REACH[id];
  if (F.f)
    F.code =
      F.p
        .map((d) => `uniform ${d.t === 'c' ? 'vec4' : d.t === 'pt' || d.t === 'v2' ? 'vec2' : 'float'} ${d.k};`)
        .join('') + F.f;
  return F;
}
for (const id in FX) ready(id);

/* Monotone cubic through curve points -> 256 values. */
export function curveLUT(P) {
  const N = P.length,
    x = P.map((p) => p[0]),
    y = P.map((p) => p[1]),
    m = [],
    d = [];
  for (let i = 0; i < N - 1; i++) d[i] = (y[i + 1] - y[i]) / Math.max(x[i + 1] - x[i], 1e-4);
  for (let i = 0; i < N; i++)
    m[i] = i === 0 ? d[0] : i === N - 1 ? d[N - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < N - 1; i++)
    if (d[i] === 0) m[i] = m[i + 1] = 0;
    else {
      const a = m[i] / d[i],
        b0 = m[i + 1] / d[i],
        s = a * a + b0 * b0;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        m[i] = t * a * d[i];
        m[i + 1] = t * b0 * d[i];
      }
    }
  const out = new Float32Array(256);
  for (let q = 0, i = 0; q < 256; q++) {
    const u = q / 255;
    while (i < N - 2 && u > x[i + 1]) i++;
    if (u <= x[0]) {
      out[q] = clamp(y[0]);
      continue;
    }
    if (u >= x[N - 1]) {
      out[q] = clamp(y[N - 1]);
      continue;
    }
    const h0 = x[i + 1] - x[i],
      t = (u - x[i]) / h0,
      t2 = t * t,
      t3 = t2 * t;
    out[q] = clamp(
      y[i] * (2 * t3 - 3 * t2 + 1) +
        m[i] * h0 * (t3 - 2 * t2 + t) +
        y[i + 1] * (3 * t2 - 2 * t3) +
        m[i + 1] * h0 * (t3 - t2),
    );
  }
  return out;
}
/* Homography from the unit square to four points (tl, tr, bl, br), row-major. */
function unitQuad(a, b0, d, c0) {
  const sx = a[0] - b0[0] + c0[0] - d[0],
    sy = a[1] - b0[1] + c0[1] - d[1],
    dx1 = b0[0] - c0[0],
    dy1 = b0[1] - c0[1],
    dx2 = d[0] - c0[0],
    dy2 = d[1] - c0[1],
    z = dx1 * dy2 - dx2 * dy1 || 1e-9,
    g = (sx * dy2 - dx2 * sy) / z,
    h0 = (dx1 * sy - sx * dy1) / z;
  return [
    b0[0] - a[0] + g * b0[0],
    d[0] - a[0] + h0 * d[0],
    a[0],
    b0[1] - a[1] + g * b0[1],
    d[1] - a[1] + h0 * d[1],
    a[1],
    g,
    h0,
    1,
  ];
}

const KEEP = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D A; void main(){ o=texture(A,uv); }`;
/* Particles are a pure function of time: particle i is born at i/rate, so any frame can be drawn on its own. */
const PART_VS = `#version 300 es
in vec2 a; out vec2 q; out vec4 k; flat out float kd; flat out vec3 sd; uniform vec2 pos,R,O; uniform float S,t,ew,eh,rate,life,vel,dirA,spread,grav,turb,s0,s1,rnd,seed,shp; uniform int i0; uniform float mv; uniform vec2 way[33]; uniform vec4 c0,c1;
uint hu(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }
void main(){ int id=i0+gl_InstanceID; uint h=hu(uint(id)*2654435761u+uint(seed)*97u); float r[8]; for(int i=0;i<8;i++){ h=hu(h+uint(i)*0x9e3779b9u); r[i]=float(h)/4294967295.; }
  float v=rnd*.01,L=life*(1.-v*.7*r[0]),age=t-float(id)/rate,u=age/L; kd=shp; sd=vec3(r[3]*40.,r[5]*40.,age); if(u<0.||u>=1.){ gl_Position=vec4(2,2,0,1); q=vec2(0); k=vec4(0); return; }
  float an=(dirA+spread*(r[1]-.5))*0.017453292; vec2 d=vec2(cos(an),sin(an)),V=d*vel*(1.-v*r[2]); vec2 at=pos; if(mv>.5){ float w=clamp(age/life,0.,1.)*32.; int i=int(w); at=mix(way[i],way[min(i+1,32)],fract(w)); } vec2 p=at+vec2(ew*(r[3]-.5),eh*(r[4]-.5))+V*age+vec2(0.,.5*grav*age*age);
  p+=turb*u*vec2(sin(age*(1.1+r[5]*1.7)+r[6]*6.28)+.5*sin(age*3.1+r[0]*9.),cos(age*(.9+r[6]*1.9)+r[5]*6.28));
  float sz=mix(s0,s1,u)*(1.-v*.75*r[7]),fade=smoothstep(0.,.08,u)*(1.-smoothstep(.55,1.,u)); k=mix(c0,c1,u); k.a*=fade; q=a*2.-1.; vec2 e=q; float w=1.;
  if(shp>5.5&&shp<6.5){ vec2 g=V+vec2(0.,grav*age); float ln=length(g); vec2 f=ln>1.?g/ln:d; e=vec2(q.x*(1.+min(ln*.012,9.)),q.y*.35); e=f*e.x+vec2(-f.y,f.x)*e.y; }
  else if(shp>1.5&&shp<4.5){ float g=r[5]*6.28+age*(r[6]-.5)*(shp>3.5?9.:3.); if(shp>3.5){ e.x*=.5; e.y*=cos(age*(3.+r[7]*7.)+r[4]*6.); if(r[3]<.33) k.rgb=k.rgb.gbr; else if(r[3]<.5) k.rgb=mix(k.rgb,vec3(1),.55); } e=mat2(cos(g),sin(g),-sin(g),cos(g))*e; }
  else if(shp>6.5&&shp<11.5){ float g=r[5]*6.28+age*(r[6]-.5)*(shp>9.5&&shp<10.5?.9:shp<7.5||shp>10.5?3.4:1.6); if(shp<7.5||shp>10.5){ e.y*=.25+.75*abs(cos(age*(1.6+r[7]*2.4)+r[4]*6.)); k.rgb*=mix(.72,1.28,r[4]); } if(shp>7.5&&shp<8.5) g=(r[5]-.5)*.9+sin(age*2.+r[6]*6.)*.25; e=mat2(cos(g),sin(g),-sin(g),cos(g))*e; }
  vec2 l=p+e*sz*.5; vec2 z=(l-O)*S/R; gl_Position=vec4(z*2.-1.,0.,1.); }`;
const PART_FS = `#version 300 es
precision highp float; precision highp int; in vec2 q; in vec4 k; flat in float kd; flat in vec3 sd; out vec4 o; float h(ivec2 p){ uint x=uint(p.x)*0x9e3779b9u^uint(p.y)*0x85ebca6bu; x^=x>>15; x*=0x2c1b3c6du; x^=x>>12; x*=0x297a2d39u; x^=x>>15; return float(x)/4294967295.; } float vn(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); ivec2 c=ivec2(i); return mix(mix(h(c),h(c+ivec2(1,0)),f.x),mix(h(c+ivec2(0,1)),h(c+ivec2(1,1)),f.x),f.y); } float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+7.; a*=.5; } return s; } float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }
void main(){ float d=length(q),w=max(fwidth(d),1e-4),m; if(kd<.5) m=exp(-d*d*4.5)*ss(1.,.7,d); else if(kd<1.5) m=ss(1.,1.-2.*w,d); else if(kd<2.5) m=1.; else if(kd<3.5){ float b=abs(mod(atan(q.x,-q.y)+.62832,1.25664)-.62832)/.62832,r=mix(1.,.4,b); m=ss(r,r-2.*w,d); } else if(kd<4.5) m=1.; else if(kd<5.5) m=ss(1.,1.-2.*w,d)*ss(.72-2.*w,.72,d); else if(kd>6.5&&kd<7.5){ float x=q.x*.5+.5,b=.52*pow(max(sin(3.14159*pow(x,.72)),0.),.8)*(1.+.1*abs(fract(x*7.)-.5)),y=abs(q.y),s=fwidth(q.y); m=ss(b+s,b-s,y); if(x<.1) m=max(m,ss(.05+s,.05-s,y)); vec3 z=k.rgb*(.82+.3*ss(-.4,.5,q.y))*mix(.62,1.,ss(.0,.07,y)); o=vec4(z*m*k.a,m*k.a); return; }
  else if(kd<8.5&&kd>7.5){ vec2 p=vec2(q.x,-q.y)*1.12; p.y+=.12; float e=p.x*p.x+pow(p.y*1.12-sqrt(abs(p.x))*.72,2.),s=fwidth(e); m=ss(.72+s,.72-s,e); }
  else if(kd<9.5&&kd>7.5){ float a=atan(q.y,q.x),z=abs(mod(a+.5236,1.0472)-.5236); vec2 p=d*vec2(cos(z),sin(z)); float s=fwidth(d)*1.2,l=.035; m=ss(l+s,l,p.y)*step(p.x,.95); for(int i=0;i<3;i++){ vec2 b=p-vec2(.34+float(i)*.2,0.); float g=dot(b,vec2(.5,.866)),n=abs(dot(b,vec2(-.866,.5))); m=max(m,ss(l+s,l,n)*step(0.,g)*step(g,.3-float(i)*.07)); } }
  else if(kd<10.5&&kd>7.5){ float n=fb(q*1.7+sd.xy+sd.z*.12),g=fb(q*1.7+sd.xy+sd.z*.12+vec2(-.12,-.2)); m=ss(1.,.15,d+(n-.5)*.9)*ss(.16,.62,n)*ss(1.,.8,d); o=vec4(k.rgb*(.7+(n-g)*3.2+(-q.y-q.x*.6)*.16)*m*k.a,m*k.a); return; }
  else if(kd>11.5){ float s=fwidth(d),c=ss(1.,1.-2.*s,d),a=atan(q.y,q.x); vec2 g=mat2(.76,-.65,.65,.76)*q-vec2(0.,-.62),e=q-vec2(.4,.46); m=(.05+.75*pow(d,7.)+.16*pow(d,2.5))*c+.9*exp(-dot(g*vec2(2.6,8.),g*vec2(2.6,8.)))+.3*exp(-dot(e,e)*34.); vec3 z=mix(k.rgb,.72+.28*cos(a*2.+vec3(0.,2.1,4.2)+sd.x),.55*c*d); o=vec4(min(z*m,1.)*k.a,min(m,1.)*k.a); return; }
  else if(kd>10.5){ float x=q.x*.5+.5,b=.62*sqrt(max(x,0.))*sqrt(max(1.-pow(x,3.2),0.)),y=abs(q.y),s=fwidth(q.y); m=ss(b+s,b-s,y); o=vec4(k.rgb*(.86+.26*x)*m*k.a,m*k.a); return; }
  else m=exp(-dot(q*vec2(1.6,2.2),q*vec2(1.6,2.2)))*1.2; m*=k.a; o=vec4(k.rgb*m,m); }`;
