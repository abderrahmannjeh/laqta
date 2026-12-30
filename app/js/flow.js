// Smooth slow motion: follow every point from one frame to the next, then draw the moments in between.
// Coarse to fine: a wide search on a tiny picture, then at each size neighbours lend their best guess, a least-squares step sharpens it (Lucas, Kanade), and trusted places fill in the doubtful ones.
const HEAD = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D A,B,F; uniform vec2 px;
`;
const SHRINK =
  HEAD +
  `void main(){ vec4 s=vec4(0); for(int y=0;y<4;y++) for(int x=0;x<4;x++) s+=texture(A,uv+(vec2(x,y)-1.5)*px*.25); s/=16.; o=vec4(dot(s.rgb,vec3(.3,.59,.11)),(s.r-s.b)*.5+.5,(s.g-(s.r+s.b)*.5)*.5+.5,1); }`;
const HALF =
  HEAD +
  `void main(){ o=(texture(A,uv+px*vec2(-.25,-.25))+texture(A,uv+px*vec2(.25,-.25))+texture(A,uv+px*vec2(-.25,.25))+texture(A,uv+px*vec2(.25,.25)))*.25; }`;
/* How badly two small patches differ, in light and colour. */
const COST = `float cost(vec2 f){ float s=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 q=uv+vec2(x,y)*px*1.5; vec3 d=abs(texture(A,q).rgb-texture(B,q+f).rgb); s+=min(d.x+(d.y+d.z)*.8,.6); } vec2 e=uv+f; s+=.02*length(f/px)/40.; if(e.x<0.||e.y<0.||e.x>1.||e.y>1.) s+=.5; return s; }`;
const SEARCH =
  HEAD +
  COST +
  `void main(){ vec2 b=vec2(0); float m=cost(b)-.02; for(int y=-4;y<=4;y++) for(int x=-4;x<=4;x++){ vec2 f=vec2(x,y)*px; float c=cost(f); if(c<m){ m=c; b=f; } } o=vec4(b,1,1); }`;
const LEND =
  HEAD +
  COST +
  `uniform float st; void main(){ vec2 b=texture(F,uv).xy; float m=cost(b)-.004; const vec2 K[8]=vec2[8](vec2(-1,0),vec2(1,0),vec2(0,-1),vec2(0,1),vec2(-1,-1),vec2(1,-1),vec2(-1,1),vec2(1,1)); for(int i=0;i<8;i++){ vec2 f=texture(F,uv+K[i]*px*st).xy; float c=cost(f); if(c<m){ m=c; b=f; } } o=vec4(b,1,1); }`;
const STEP =
  HEAD +
  `void main(){ vec2 f=texture(F,uv).xy; vec3 c=texture(A,uv).rgb; float a=0.,b=0.,d=0.,e=0.,g=0.,er=0.,sm=0.; for(int y=-3;y<=3;y++) for(int x=-3;x<=3;x++){ vec2 w=vec2(x,y),q=uv+w*px; vec3 s=texture(A,q).rgb; float l=texture(A,q-vec2(px.x,0)).r,r=texture(A,q+vec2(px.x,0)).r,u=texture(A,q-vec2(0,px.y)).r,v=texture(A,q+vec2(0,px.y)).r,t=texture(B,q+f).r-s.r,ix=(r-l)*.5,iy=(v-u)*.5; vec3 k=s-c; float m=exp(-dot(w,w)/10.)*(.06+.94*exp(-dot(k,k)*90.))/(1.+t*t*90.); a+=m*ix*ix; b+=m*ix*iy; d+=m*iy*iy; e+=m*ix*t; g+=m*iy*t; float n=exp(-dot(w,w)/5.); er+=n*min(abs(t),.4); sm+=n; }
  a+=6e-4; d+=6e-4; float D=a*d-b*b; vec2 z=-vec2(d*e-b*g,a*g-b*e)/D; float tr=a+d,tru=tr*.5-sqrt(max(tr*tr*.25-D,0.)); o=vec4(f+clamp(z,-1.5,1.5)*px,clamp((tru-6e-4)*260.,.004,1.)*exp(-pow(er/sm*22.,2.))+1e-4,1); }`;
const CALM =
  HEAD +
  `void main(){ vec3 c=texture(A,uv).rgb; vec4 s=vec4(0); float k=0.; for(int y=-3;y<=3;y++) for(int x=-3;x<=3;x++){ vec2 w=vec2(x,y),q=uv+w*px; vec3 d=texture(A,q).rgb-c; vec4 f=texture(F,q); float m=exp(-dot(w,w)/8.)*exp(-dot(d,d)*110.)*f.z; s+=f*m; k+=m; } o=vec4(s.xyz/max(k,1e-6),1); }`;
const PAIR = HEAD + `uniform sampler2D G; void main(){ o=vec4(texture(F,uv).xy,texture(G,uv).xy); }`;
/* The picture at moment k between A and B. Points hidden in one of the two frames are taken from the other. */
const BETWEEN = `uniform sampler2D Q,FL; uniform float k; uniform vec2 one;
vec2 ab(vec2 p){ return texture(FL,clamp(p,0.,1.)).xy; } vec2 ba(vec2 p){ return texture(FL,clamp(p,0.,1.)).zw; } vec4 sa(vec2 p){ return texture(A,clamp(p,0.,1.)); } vec4 sb(vec2 p){ return texture(Q,clamp(p,0.,1.)); }
float off(vec2 a){ return length(a/one); }
vec4 fx(vec2 p){ vec2 f=ab(p),g=ba(p); for(int i=0;i<4;i++){ f=ab(p-k*f); g=ba(p-(1.-k)*g); } vec2 xa=p-k*f,xb=p-(1.-k)*g; vec4 a1=sa(xa),b1=sb(xa+f),b2=sb(xb),a2=sa(xb+g); vec2 ea=xa+f,eb=xb+g; float inA=step(0.,min(ea.x,ea.y))*step(max(ea.x,ea.y),1.),inB=step(0.,min(eb.x,eb.y))*step(max(eb.x,eb.y),1.);
  float ha=max(ss(1.2,3.5,off(f+ba(ea))),1.-inA),hb=max(ss(1.2,3.5,off(g+ab(eb))),1.-inB),d1=length((a1-b1).rgb),d2=length((a2-b2).rgb); vec4 c1=mix(a1,b1,k*(1.-ha)),c2=mix(b2,a2,(1.-k)*(1.-hb)); float w1=(1.-k)*(1.-ha*.97)*exp(-d1*6.)+1e-4,w2=k*(1.-hb*.97)*exp(-d2*6.)+1e-4; if(ha>.6&&hb>.6){ w1=(1.-k); w2=k; }
  vec4 c=(c1*w1+c2*w2)/(w1+w2); float bad=min(max(ha*.7,ss(.18,.5,d1)),max(hb*.7,ss(.18,.5,d2))); vec4 m=mix(texture(A,p),texture(Q,p),k); return mix(c,m,ss(.75,1.,bad)*ss(.12,.4,length((a1-b2).rgb))); }`;

/* The movement between two frames, both ways, as one small texture. */
function motion(G, A, B, w, h) {
  const big = 480 / Math.max(w, h),
    W = Math.max(16, Math.round(w * Math.min(1, big))),
    H = Math.max(16, Math.round(h * Math.min(1, big))),
    size = [[W, H]];
  while (Math.max(...size[size.length - 1]) > 44) {
    const [a, b] = size[size.length - 1];
    size.push([Math.max(8, Math.round(a / 2)), Math.max(8, Math.round(b / 2))]);
  }
  const run = (fs, s, v) => {
      const r = G.rt(s[0], s[1], false, true);
      G.full(r, fs, { px: [1 / s[0], 1 / s[1]], ...v });
      return r;
    },
    tower = (T) => {
      const t = [run(SHRINK, size[0], { A: T })];
      for (let i = 1; i < size.length; i++) t.push(run(HALF, size[i], { A: t[i - 1].tex }));
      return t;
    };
  const a = tower(A),
    b = tower(B),
    way = (p, q) => {
      let f = null;
      for (let l = size.length - 1; l >= 0; l--) {
        const s = size[l],
          v = { A: p[l].tex, B: q[l].tex },
          go = (fs, o = {}) => {
            const n = run(fs, s, { ...v, F: f?.tex, ...o });
            G.put(f);
            f = n;
          };
        if (!f) go(SEARCH);
        go(LEND, { st: 2 });
        go(LEND, { st: 1 });
        for (let i = 0; i < (l > 1 ? 3 : 2); i++) {
          go(STEP);
          go(CALM);
          go(LEND, { st: i ? 1 : 3 });
        }
      }
      return f;
    };
  const f = way(a, b),
    g = way(b, a),
    o = run(PAIR, size[0], { F: f.tex, G: g.tex });
  for (const r of [...a, ...b, f, g]) G.put(r);
  return o;
}
export function between(G, R, F, next, k, key) {
  if (!G.f16) return null;
  const c = R.keep('flow' + key, () => {
    const rt = motion(G, F.tex, next, F.w, F.h);
    return { rt, tex: rt.tex, px: rt.w * rt.h * 2 };
  });
  return G.pass(F, BETWEEN, { Q: next, FL: c.tex, k, one: [1 / c.rt.w, 1 / c.rt.h] });
}
