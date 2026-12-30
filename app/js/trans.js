// Transitions: pictures A (leaving) and Q (arriving) mixed by one small program per kind. k runs from 0 to 1 with the easing already in it, sp is its speed.
import { FX } from './effects.js';

const HEAD = `uniform sampler2D Q; uniform float k,sp,ang,amt,soft,cnt,seed; uniform vec4 col;
vec4 fa(vec2 p){ return texture(A,p); } vec4 fb(vec2 p){ return texture(Q,p); } vec4 inb(vec2 p){ vec2 e=step(vec2(0),p)*step(p,vec2(1)); return texture(Q,p)*e.x*e.y; }
vec2 AS(){ return vec2(R.x/R.y,1.); } vec2 mir(vec2 p){ return 1.-abs(mod(p,2.)-1.); } vec2 dirv(){ float a=ang*PI/180.; return vec2(cos(a),sin(a)); }
vec2 axis(){ vec2 d=dirv(); return abs(d.x)>=abs(d.y)-1e-4?vec2(d.x<0.?-1.:1.,0.):vec2(0.,d.y<0.?-1.:1.); } bool ins(vec2 p){ return p.x>=0.&&p.x<=1.&&p.y>=0.&&p.y<=1.; } float bump(float x){ return sin(PI*clamp(x,0.,1.)); }
vec4 ov(vec4 a,vec4 b){ return a+b*(1.-a.a); } float edge(float d,float s){ float w=max(s,1.5/R.y); return clamp(.5-d/w,0.,1.); }
vec4 solid(vec3 c,vec4 a,vec4 b){ return vec4(c,1.)*max(a.a,b.a); }\n`;
/* A flat picture standing in space: turned by t about an axis (0 upright, 1 lying), pushed z away. Returns its texture position, or -1. */
const SPACE = `vec3 plate(vec2 p,float t,float y0,float off,float z){ vec2 q=(p-.5)*AS(); vec2 s=AS()*.5; if(y0>.5){ q=q.yx; s=s.yx; } float f=1.9,c=cos(t),n=sin(t); vec3 e=vec3(0.,0.,-f),r=vec3(q,f),N=vec3(n,0.,-c),U=vec3(c,0.,n),C=vec3(0.,0.,z)+N*off; float dn=dot(N,r); if(dn>-1e-4) return vec3(-1.); float h=dot(N,C-e)/dn; vec3 P=e+r*h-C; vec2 u=vec2(dot(P,U),P.y); if(abs(u.x)>s.x||abs(u.y)>s.y) return vec3(-1.); vec2 o=u/s*.5+.5; if(y0>.5) o=o.yx; return vec3(o,-dn/length(r)); }\n`;
const SHAPES = `float star5(vec2 p,float r){ vec2 k1=vec2(.809016994,-.587785252),k2=vec2(-k1.x,k1.y); p.x=abs(p.x); p.y=-p.y; p-=2.*max(dot(k1,p),0.)*k1; p-=2.*max(dot(k2,p),0.)*k2; p.x=abs(p.x); p.y-=r; vec2 ba=.42*vec2(-k1.y,k1.x)-vec2(0,1); float h=clamp(dot(p,ba)/dot(ba,ba),0.,r); return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y); }
float heart(vec2 p){ p.x=abs(p.x); p.y=.52-p.y*1.05; if(p.y+p.x>1.) return sqrt(dot(p-vec2(.25,.75),p-vec2(.25,.75)))-.35355; return sqrt(min(dot(p-vec2(0.,1.),p-vec2(0.,1.)),dot(p-.5*max(p.x+p.y,0.),p-.5*max(p.x+p.y,0.))))*sign(p.x-p.y); }\n`;
const iris = (d, m) =>
  `vec4 tr(vec2 p){ vec2 q=(p-.5)*AS(); float M=${m},s=soft*.6; ${d} vec4 a=fa(p),b=fb(p); vec4 o=mix(a,b,edge(d,s)); float w=amt*.05; return w>0.?mix(o,solid(col.rgb,a,b),edge(abs(d)-w*.5,.0)*ss(0.,.06,k)*ss(1.,.94,k)*col.a):o; }`;

/* u: settings that matter for the kind; o: starting values; e: easing; f: program; fx: an existing effect used on the picture that leaves (or arrives). */
export const KINDS = {
  dissolve: { n: 'Cross dissolve', u: '', e: 'linear', f: `vec4 tr(vec2 p){ return mix(fa(p),fb(p),k); }` },
  film: {
    n: 'Film dissolve',
    u: '',
    e: 'linear',
    f: `vec4 tr(vec2 p){ vec4 a=fa(p),b=fb(p); return vec4(pow(mix(pow(max(a.rgb,0.),vec3(2.2)),pow(max(b.rgb,0.),vec3(2.2)),k),vec3(1./2.2)),mix(a.a,b.a,k)); }`,
  },
  through: {
    n: 'Through a colour',
    u: 'col soft',
    o: { soft: 15 },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec4 a=fa(p),b=fb(p); float g=.5-soft*.45; return k<.5?mix(a,solid(col.rgb,a,b),ss(0.,.5-soft*.3,k)):mix(solid(col.rgb,a,b),b,ss(.5+soft*.3,1.,k)); }`,
  },
  flash: {
    n: 'Flash',
    u: 'col amt',
    o: { col: [1, 1, 1, 1], amt: 80 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ vec4 a=fa(p),b=fb(p),c=k<.42?a:b; float g=k<.42?pow(k/.42,3.):exp(-(k-.42)*7.); vec3 x=c.rgb+col.rgb*g*(.4+amt*1.4); return vec4(min(x,1.),max(c.a,min(g,1.))); }`,
  },
  blurd: {
    n: 'Blur',
    u: 'amt',
    o: { amt: 60 },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ float r=bump(k)*amt*.075,j=h1(ivec3(p*R,3))*6.28; vec4 s=vec4(0); float m=ss(.25,.75,k); for(int i=0;i<36;i++){ float z=sqrt((float(i)+.5)/36.),t=float(i)*2.39996+j; vec2 q=p+vec2(cos(t),sin(t))*z*r/AS(); s+=mix(fa(mir(q)),fb(mir(q)),m); } return s/36.; }`,
  },
  cloud: {
    n: 'Clouds',
    u: 'soft amt',
    o: { soft: 35, amt: 50 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ float n=clamp(fbm(vec3(p*AS()*(1.2+amt*4.),seed+k*.6),5.)*1.25+.5,0.,1.),s=.03+soft*.45,m=ss(n-s,n+s,mix(-s,1.+s,k)); return mix(fa(p),fb(p),m); }`,
  },
  burnp: {
    n: 'Burning paper',
    u: 'col amt',
    o: { col: [1, 0.42, 0.08, 1], amt: 50 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ vec2 q=p*AS(); float n=fbm(vec3(q*2.4,seed+3.),6.)*1.05+.5+(length((p-.5)*AS())-.5)*-.22,e=mix(-.12,1.25,k),d=n-e; vec4 a=fa(p),b=fb(p); float c=ss(.12*(.4+amt),0.,d); a.rgb*=1.-c*.93; float g=ss(.045,.0,d)*step(0.,d)+exp(-abs(d)*(60.-amt*30.))*.5; vec4 o=mix(b,a,step(0.,d)); b.rgb*=1.; o.rgb+=col.rgb*g*1.5*step(-.03,d); return vec4(min(o.rgb,1.),o.a); }`,
  },
  pixel: {
    n: 'Pixelate',
    u: 'amt',
    o: { amt: 50 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ float s=max(floor(bump(k)*(.02+amt*.16)*R.y),1.); vec2 g=(floor(p*R/s-.5*fract(R/s))+.5+.5*fract(R/s))*s/R; g=clamp(g,0.,1.); vec4 o=vec4(0); for(int y=0;y<3;y++) for(int x=0;x<3;x++){ vec2 u=clamp(g+(vec2(x,y)-1.)*s/R*.32,0.,1.); o+=mix(fa(u),fb(u),ss(.35,.65,k)); } return o/9.; }`,
  },
  leakt: {
    n: 'Light leak',
    u: 'col amt',
    o: { col: [1, 0.42, 0.1, 1], amt: 70 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ vec2 q=p*AS(); float n=fbm(vec3(q*.9,k*1.3+seed),3.),x=p.x+(p.y-.5)*.3+n*.5-mix(-.45,1.45,k),g=exp(-x*x*7.)*bump(k),h=exp(-x*x*34.)*bump(k); vec4 o=mix(fa(p),fb(p),ss(.24,-.24,x)); vec3 c=(col.rgb*g*1.5+mix(col.rgb,vec3(1.),.72)*h*1.3)*(.35+amt*1.1); return vec4(1.-(1.-min(o.rgb,1.))*exp(-c*1.7),max(o.a,g)); }`,
  },
  filmb: {
    n: 'Film burn',
    u: 'amt',
    o: { amt: 70 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ vec2 q=p*AS(); float t=k*2.2+seed,g=bump(k),n=fbm(vec3(q*1.1-vec2(t*.7,0.),t),4.)*1.3+.35,m=fbm(vec3(q*2.3+vec2(t,t*.4),t*1.7),4.)*.8; float h=clamp((n+m*.5)*g*2.6-(1.-g)*.35,0.,3.)*(.4+amt*.9); vec4 o=mix(fa(p),fb(p),ss(.42,.58,k)); vec3 c=vec3(1.,.16,.02)*ss(0.,.55,h)+vec3(1.,.55,.06)*ss(.35,1.05,h)+vec3(1.,.95,.75)*ss(.9,1.7,h); return vec4(1.-(1.-min(o.rgb,1.))*exp(-c*1.9),max(o.a,min(h,1.))); }`,
  },

  push: {
    n: 'Push',
    u: 'ang',
    e: 'strong',
    f: `vec4 tr(vec2 p){ vec2 d=axis(),q=p-d*k; float c=dot(q,abs(d)); return c<0.||c>1.?fb(q+d):fa(q); }`,
  },
  slide: {
    n: 'Slide over',
    u: 'ang amt',
    o: { amt: 50 },
    e: 'strong',
    f: `vec4 tr(vec2 p){ vec2 d=axis(),q=p-d*(k-1.); vec4 a=fa(clamp(p-d*k*.22,0.,1.)); a.rgb*=1.-k*.45; float c=dot(q,abs(d)),s=dot(d,abs(d))>0.?c-1.:-c; a.rgb*=1.-amt*.75*exp(-max(s,0.)*16.)*step(0.,s); return ins(q)?ov(fb(q),a):a; }`,
  },
  reveal: {
    n: 'Uncover',
    u: 'ang amt',
    o: { amt: 50 },
    e: 'strong',
    f: `vec4 tr(vec2 p){ vec2 d=axis(),q=p-d*k; vec4 b=fb(clamp(p+d*(1.-k)*.22,0.,1.)); b.rgb*=.55+.45*k; float c=dot(q,abs(d)),s=dot(d,abs(d))>0.?-c:c-1.; b.rgb*=1.-amt*.75*exp(-max(s,0.)*16.)*step(0.,s); return ins(q)?ov(fa(q),b):b; }`,
  },
  whip: {
    n: 'Whip pan',
    u: 'ang amt',
    o: { amt: 60 },
    e: 'expo',
    f: `vec4 tr(vec2 p){ vec2 d=axis(); float N=amt>.45?4.:2.,s=k*N,L=min(sp,3.4)*(.05+amt*.22),j=h1(ivec3(p*R,1)); vec4 o=vec4(0); for(int i=0;i<28;i++){ vec2 q=p-d*(s+((float(i)+j)/28.-.5)*L); float t=abs(floor(dot(q,abs(d)))),h=dot(d,abs(d))>0.?t:max(floor(dot(q,abs(d))),0.); o+=h<N*.5+.01-.5*0.&&h<N*.5?fa(mir(q)):fb(mir(q)); } return o/28.; }`,
  },
  zoomi: {
    n: 'Zoom in',
    u: 'amt',
    o: { amt: 60 },
    e: 'expo',
    f: `vec4 tr(vec2 p){ float A0=1.4+amt*1.6,za=exp2(-k*A0),zb=exp2((1.-k)*A0*.75),bl=min(sp,3.)*(.03+amt*.15),j=h1(ivec3(p*R,2)); vec4 o=vec4(0); float m=ss(.36,.64,k); for(int i=0;i<26;i++){ float u=1.-((float(i)+j)/26.-.3)*bl; vec2 q=(p-.5)*u; o+=mix(fa(mir(q*za+.5)),fb(mir(q*zb+.5)),m); } return o/26.; }`,
  },
  zoomo: {
    n: 'Zoom out',
    u: 'amt',
    o: { amt: 60 },
    e: 'expo',
    f: `vec4 tr(vec2 p){ float A0=1.4+amt*1.6,za=exp2(k*A0*.75),zb=exp2(-(1.-k)*A0),bl=min(sp,3.)*(.03+amt*.15),j=h1(ivec3(p*R,2)); vec4 o=vec4(0); float m=ss(.36,.64,k); for(int i=0;i<26;i++){ float u=1.-((float(i)+j)/26.-.7)*bl; vec2 q=(p-.5)*u; o+=mix(fa(mir(q*za+.5)),fb(mir(q*zb+.5)),m); } return o/26.; }`,
  },
  spin: {
    n: 'Spin',
    u: 'amt',
    o: { amt: 60 },
    e: 'expo',
    f: `vec4 tr(vec2 p){ float T0=PI*(.35+amt*1.2),bl=min(sp,3.)*(.04+amt*.2),j=h1(ivec3(p*R,2)); vec2 q=(p-.5)*AS(); vec4 o=vec4(0); float m=ss(.4,.6,k),z=1.-bump(k)*.12; for(int i=0;i<26;i++){ float u=((float(i)+j)/26.-.5)*bl; o+=mix(fa(mir(rot(-k*T0+u)*q*z/AS()+.5)),fb(mir(rot((1.-k)*T0+u)*q*z/AS()+.5)),m); } return o/26.; }`,
  },
  cube: {
    n: 'Cube',
    u: 'ang amt col',
    o: { amt: 50 },
    e: 'strong',
    f:
      SPACE +
      `vec4 tr(vec2 p){ vec2 d=axis(); float y=abs(d.y),s=y>.5?d.y:d.x,h=(y>.5?.5:.5*AS().x),t=-s*k*PI*.5,z=h+bump(k)*(.25+amt*.9); vec4 o=vec4(col.rgb,1.)*col.a; vec3 u=plate(p,t,y,h,z),v=plate(p,t+s*PI*.5,y,h,z); if(u.x>=0.) o=ov(vec4(fa(u.xy).rgb*mix(.35,1.,u.z),fa(u.xy).a),o); if(v.x>=0.) o=ov(vec4(fb(v.xy).rgb*mix(.35,1.,v.z),fb(v.xy).a),o); return o; }`,
  },
  flip: {
    n: 'Flip over',
    u: 'ang amt col',
    o: { amt: 50 },
    e: 'strong',
    f:
      SPACE +
      `vec4 tr(vec2 p){ vec2 d=axis(); float y=abs(d.y),s=y>.5?d.y:d.x,z=bump(k)*(.2+amt*.9),t=-s*k*PI; vec4 o=vec4(col.rgb,1.)*col.a; vec3 u=plate(p,t,y,.0,z),v=plate(p,t+s*PI,y,.0,z); if(u.x>=0.) o=ov(vec4(fa(u.xy).rgb*mix(.3,1.,u.z),fa(u.xy).a),o); if(v.x>=0.) o=ov(vec4(fb(v.xy).rgb*mix(.3,1.,v.z),fb(v.xy).a),o); return o; }`,
  },
  doors: {
    n: 'Opening doors',
    u: 'amt',
    o: { amt: 50 },
    e: 'strong',
    f: `vec4 tr(vec2 p){ float kk=k*1.02,x=(p.x-.5)*2.,s=sign(x),w=abs(x); vec4 b=fb((p-.5)/mix(.86,1.,k)+.5); if(!ins((p-.5)/mix(.86,1.,k)+.5)) b=vec4(0.,0.,0.,b.a); b.rgb*=mix(.35,1.,k); float t=kk*PI*.5,c=cos(t),n=sin(t),f=1.6+(1.-amt)*2.; float X=1.-w; float u=X*f/(c*f-X*n*1.)*1.; u=X/(c+X*n/f*-1.); float dep=1.-u*n/f; if(u>=0.&&u<=1.&&dep>0.05){ float yy=(p.y-.5)*dep+.5; vec2 q=vec2(.5+s*(1.-u)*.5,yy); if(yy>=0.&&yy<=1.){ vec4 a=fa(q); a.rgb*=mix(1.,.35,n*(.4+.6*u)); return ov(a,b); } } return b; }`,
  },

  wipe: {
    n: 'Wipe',
    u: 'ang soft amt col',
    o: { soft: 0, amt: 0 },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec2 d=dirv(),q=(p-.5)*AS(); float m=dot(abs(d),AS()*.5),s=soft*.9,w=amt*.06,x=dot(q,d)-mix(-m-s*.5-w,m+s*.5+w,k); vec4 a=fa(p),b=fb(p),o=mix(a,b,edge(x,s)); return w>0.?mix(o,solid(col.rgb,a,b),edge(abs(x)-w*.5,0.)*col.a):o; }`,
  },
  clock: {
    n: 'Clock',
    u: 'soft',
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec2 q=(p-.5)*AS(); float a=fract(atan(q.x,-q.y)/(2.*PI)+1.),s=soft*.25,w=max(s,.8/(R.y*max(length(q),.01)*3.)); float m=k<=0.?0.:k>=1.?1.:clamp((mix(-w,1.+w,k)-a)/w+.5,0.,1.); return mix(fa(p),fb(p),m); }`,
  },
  circle: {
    n: 'Circle',
    u: 'soft amt col',
    o: { soft: 0, amt: 0 },
    e: 'smooth',
    f: iris('float d=length(q)-mix(-s-.05,M+s,k);', 'length(AS())*.5'),
  },
  circlec: {
    n: 'Closing circle',
    u: 'soft amt col',
    o: { soft: 0, amt: 0 },
    e: 'smooth',
    f: iris('float d=mix(-s-.05,M+s,1.-k)-length(q);', 'length(AS())*.5'),
  },
  diamond: {
    n: 'Diamond',
    u: 'soft amt col',
    o: { soft: 0, amt: 0 },
    e: 'smooth',
    f: iris('float d=(abs(q.x)+abs(q.y))*.7071-mix(-s-.05,M+s,k);', '(AS().x+1.)*.5*.7071'),
  },
  star: {
    n: 'Star',
    u: 'soft amt col',
    o: { soft: 0, amt: 0 },
    e: 'smooth',
    f:
      SHAPES +
      iris(
        'float z=mix(.0001,M,pow(k,1.4)); vec2 u=rot((1.-k)*.7)*q; float d=star5(u,z); if(k<=0.) d=1.; if(k>=1.) d=-1.;',
        '(AS().x+.6)*1.55',
      ),
  },
  heart: {
    n: 'Heart',
    u: 'soft amt col',
    o: { soft: 0, amt: 0 },
    e: 'smooth',
    f:
      SHAPES +
      iris('float z=mix(.0001,M,pow(k,1.5)),d=heart(q/z)*z; if(k<=0.) d=1.; if(k>=1.) d=-1.;', '(AS().x+.7)*1.35'),
  },
  blinds: {
    n: 'Blinds',
    u: 'ang cnt soft',
    o: { cnt: 10, soft: 0, ang: 90 },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec2 d=dirv(),q=(p-.5)*AS(); float l=dot(abs(d),AS()),x=(dot(q,d)/l+.5)*cnt,g=floor(x),f=fract(x),dl=g/cnt*.45,s=soft*.6+.004*cnt,m=clamp((mix(-s,1.+s,clamp((k*1.45-dl),0.,1.))-f)/s+.5,0.,1.); return mix(fa(p),fb(p),m); }`,
  },
  stripes: {
    n: 'Sliding stripes',
    u: 'ang cnt',
    o: { cnt: 8, ang: 0 },
    e: 'strong',
    f: `vec4 tr(vec2 p){ vec2 d=axis(),n=abs(d.yx); float g=floor(dot(p,n)*cnt),s=mod(g,2.)<.5?1.:-1.,dl=h1(ivec3(int(g),int(seed),3))*.35,u=ss(0.,1.,clamp((k*1.35-dl),0.,1.)); vec2 q=p-d*s*u; float c=dot(q,abs(d)); return c<0.||c>1.?fb(q+d*s):fa(q); }`,
  },
  tiles: {
    n: 'Turning tiles',
    u: 'ang cnt soft col',
    o: { cnt: 9, soft: 40 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ vec2 n=vec2(max(floor(cnt*AS().x/1.4),1.),cnt/1.2),g; n=max(floor(n),1.); g=floor(p*n); vec2 c=(g+.5)/n,l=(p-c)*n; float o=dot((c-.5)*AS(),dirv())/dot(abs(dirv()),AS())+.5,dl=mix(o,h1(ivec3(g,int(seed)+4)),soft),u=ss(0.,1.,clamp((k*3.4-dl*2.4),0.,1.)),w=abs(cos(u*PI)); vec4 bg=mix(solid(col.rgb,fa(p),fb(p))*col.a,vec4(0),0.); if(abs(l.x)>w*.5+1e-3) return bg; vec2 q=c+vec2(l.x/max(w,1e-3),l.y)/n; vec4 a=u<.5?fa(q):fb(q); a.rgb*=mix(.45,1.,w); return ov(a,bg); }`,
  },
  hexes: {
    n: 'Hexagons',
    u: 'cnt soft',
    o: { cnt: 9, soft: 30 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ vec2 q=(p-.5)*AS()*cnt,s=vec2(1.,1.7320508); vec4 hc=floor(vec4(q,q-vec2(.5,1.))/s.xyxy)+.5; vec4 h=vec4(q-hc.xy*s,q-(hc.zw+.5)*s); vec4 z=dot(h.xy,h.xy)<dot(h.zw,h.zw)?vec4(h.xy,hc.xy*s):vec4(h.zw,(hc.zw+.5)*s); vec2 a=abs(z.xy); float e=.5-max(a.x,dot(a,s*.5)),dl=mix(length(z.zw)/cnt/(length(AS())*.5),h1(ivec3(z.zw*7.3,int(seed)+2)),soft*.6)*.7,u=clamp((k*1.7-dl)*1.6,0.,1.),m=clamp((u*.56-.5+e)*R.y/cnt+0.,0.,1.); m=clamp((e-(.5-u*.56))*R.y/cnt+.5,0.,1.); return mix(fa(p),fb(p),u>=1.?1.:u<=0.?0.:m); }`,
  },
  checker: {
    n: 'Chessboard',
    u: 'cnt soft',
    o: { cnt: 8, soft: 0 },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec2 n=max(floor(vec2(cnt*AS().x,cnt)),1.),g=floor(p*n),l=fract(p*n); float o=mod(g.x+g.y,2.),u=clamp(k*2.-o,0.,1.),s=soft*.5+.02,m=clamp((mix(-s,1.+s,u)-l.x)/s+.5,0.,1.); return mix(fa(p),fb(p),u>=1.?1.:u<=0.?0.:m); }`,
  },
  dots: {
    n: 'Dots',
    u: 'ang cnt soft',
    o: { cnt: 24, soft: 50, ang: 0 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ vec2 q=rot(.785)*((p-.5)*AS())*cnt,g=floor(q)+.5,c=(rot(-.785)*g)/cnt; float o=dot(c,dirv())/dot(abs(dirv()),AS())+.5,u=clamp((k*(1.+soft)-o*soft),0.,1.),r=u*.78; vec2 z=abs(q-g); float d=length(z)-r; return mix(fa(p),fb(p),u<=0.?0.:clamp(.5-d*R.y/cnt,0.,1.)); }`,
  },
  splits: {
    n: 'Split apart',
    u: 'ang amt',
    o: { amt: 50, ang: 90 },
    e: 'strong',
    f: `vec4 tr(vec2 p){ vec2 d=dirv(),q=(p-.5)*AS(); float x=dot(q,d),m=dot(abs(d),AS()*.5)*1.02,s=x<0.?-1.:1.; vec2 o=p-d*s*k*m/AS(); float y=dot((o-.5)*AS(),d)*s; vec4 b=fb((p-.5)*mix(1.12,1.,k)*1.+.5); b.rgb*=mix(.4,1.,k); float g=k*m-abs(x); b.rgb*=1.-amt*.7*exp(-max(g,0.)*22.)*step(0.,g)*(1.-k*.5); return y>=0.&&ins(o)?ov(fa(o),b):b; }`,
  },
  shutter: {
    n: 'Camera shutter',
    u: 'cnt col',
    o: { cnt: 7, col: [0.02, 0.02, 0.03, 1] },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec2 q=(p-.5)*AS(); float u=abs(1.-2.*k),r=u*u*(length(AS())*.62),t=u*1.25,n=max(cnt,3.),w=PI/n; q=rot(t)*q; float a=atan(q.y,q.x),s=floor(a/(2.*w)+.5),l=a-s*2.*w,d=length(q)*cos(l); vec4 a0=fa(p),b0=fb(p),c=k<.5?a0:b0; float m=clamp((d-r)*R.y+.5,0.,1.); float bl=.72+.38*fract((s+20.)*.37)+.35*ss(.0,.35,l+w)*.5,ln=ss(2.2/R.y,0.,abs(length(q)*sin(l-w*.98)))*step(r,d); vec3 x=col.rgb*(1.+bl*1.4)+.035*bl-ln*.03; return mix(c,vec4(max(x,0.),1.)*max(a0.a,b0.a),u>=.999?0.:m); }`,
  },
  ink: {
    n: 'Ink',
    u: 'soft amt col',
    o: { soft: 10, amt: 60, col: [0.03, 0.03, 0.05, 0.8] },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec2 q=(p-.5)*AS(); float a=atan(q.y,q.x),n=fbm(vec3(q*1.7+vec2(cos(a),sin(a))*.4,seed+k*.9),5.)*(.25+amt*.95)+fbm(vec3(q*6.,seed+5.+k),4.)*.16*amt,d=length(q)-n-mix(-.35,length(AS())*.5+.62,k),s=.01+soft*.5; vec4 x=fa(p),b=fb(p); float m=edge(d,s),r=exp(-abs(d-.012)*(34.-soft*22.))*ss(0.,.05,k)*ss(1.,.9,k); vec4 o=mix(x,b,m); return mix(o,solid(col.rgb,x,b),clamp(r*col.a,0.,1.)); }`,
  },
  brush: {
    n: 'Paint strokes',
    u: 'ang cnt amt',
    o: { cnt: 6, amt: 60, ang: 0 },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec2 d=axis(),q=p*AS(); float y=dot(p,abs(d.yx)),x=dot(p,abs(d)); float w=pn(vec3(x*2.2,y*3.,seed))*.05; float r=(y+w)*cnt,g=floor(r),f=fract(r),s=mod(g,2.)<.5?1.:-1.; if(dot(d,abs(d))<0.) s=-s; float u=clamp(k*1.55-g/cnt*.55,0.,1.)*1.35-.12,X=s>0.?x:1.-x; float br=pn(vec3(x*4.,r*13.,seed+2.))*.14*amt+pn(vec3(x*11.,r*34.,seed+4.))*.06*amt; float e=u-X+br-abs(f-.5)*.12,m=ss(-.012,.012,e)*1.; float gap=ss(.0,.05,.5-abs(f-.5)+pn(vec3(x*7.,g,3.))*.06+(u-X)*.35); return mix(fa(p),fb(p),k>=1.?1.:k<=0.?0.:m*gap); }`,
  },

  glitch: {
    n: 'Glitch',
    u: 'amt',
    o: { amt: 60 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ int f=int(k*20.)+int(seed)*31; float g=pow(bump(k),.6),n=mix(6.,46.,h1(ivec3(f,1,1))); int ln=int(floor(p.y*n)); float r=h1(ivec3(ln,f,2)),on=step(1.-g*.75,h1(ivec3(ln,f,5))); vec2 bk=floor(p*vec2(9.,7.)); float b2=step(1.-g*.32*(.3+amt),h1(ivec3(bk,f+90))); vec2 q=p; q.x+=(r-.5)*on*g*amt*.55; q+=b2*(vec2(h1(ivec3(bk,f+7)),h1(ivec3(bk,f+9)))-.5)*.25*amt; q=mir(q); float sw=step(h1(ivec3(ln+int(bk.x)*17,f,7)),ss(.28,.72,k)),s=g*amt*.035*(.4+r); vec2 e=vec2(s,0.); vec4 a=vec4(fa(q+e).r,fa(q).ga,fa(q-e).b),b=vec4(fb(q+e).r,fb(q).ga,fb(q-e).b); a=vec4(a.r,a.g,a.a,a.b); vec4 A1=vec4(fa(mir(q+e)).r,fa(q).g,fa(mir(q-e)).b,fa(q).a),B1=vec4(fb(mir(q+e)).r,fb(q).g,fb(mir(q-e)).b,fb(q).a),o=mix(A1,B1,sw); o.rgb+=b2*g*.12*amt; o.rgb*=1.-.18*g*step(.5,fract(p.y*R.y*.25)); return o; }`,
  },
  rgbz: {
    n: 'Colour split zoom',
    u: 'amt',
    o: { amt: 60 },
    e: 'expo',
    f: `vec4 tr(vec2 p){ float g=bump(k)*(.15+amt*.7),m=ss(.38,.62,k); vec2 q=p-.5; vec4 o=vec4(0); float j=h1(ivec3(p*R,2)); for(int i=0;i<18;i++){ float u=(float(i)+j)/18.; vec3 z=1.-g*vec3(.55,.35,.15)*u-g*vec3(0.,.12,.24); vec4 a=vec4(fa(mir(q*z.r+.5)).r,fa(mir(q*z.g+.5)).g,fa(mir(q*z.b+.5)).b,fa(mir(q*z.g+.5)).a),b=vec4(fb(mir(q*z.r+.5)).r,fb(mir(q*z.g+.5)).g,fb(mir(q*z.b+.5)).b,fb(mir(q*z.g+.5)).a); o+=mix(a,b,m); } return o/18.; }`,
  },
  tvoff: {
    n: 'Old television',
    u: 'col',
    o: { col: [0.8, 0.9, 1, 1] },
    e: 'linear',
    f: `vec4 tr(vec2 p){ bool one=k<.5; float u=one?k*2.:(1.-k)*2.,v=clamp(u*1.3,0.,1.),h=clamp((u-.68)/.32,0.,1.); vec2 s=vec2(mix(1.,.004,h*h),mix(1.,.006,v*v*(3.-2.*v))),q=(p-.5)/s+.5; vec4 a0=fa(p),b0=fb(p),c=one?fa(clamp(q,0.,1.)):fb(clamp(q,0.,1.)); vec2 d=max(abs(p-.5)-s*.5,0.)*AS(); float gl=exp(-length(d)*mix(400.,26.,v))*v*(1.-h*h*.85); vec3 x=ins(q)?mix(c.rgb,col.rgb*1.25,v*.85):vec3(0.); if(u>=.995) x=vec3(0.); else x+=col.rgb*gl*(ins(q)?.0:.6); return vec4(min(x,1.),1.)*max(a0.a,b0.a); }`,
  },
  ripplet: {
    n: 'Water ripples',
    u: 'amt',
    o: { amt: 50 },
    e: 'linear',
    f: `vec4 tr(vec2 p){ vec2 q=(p-.5)*AS(); float d=length(q),r=k*(length(AS())*.5+.55),x=d-r,w=sin(x*46.)*exp(-x*x*34.)*(.012+amt*.075)*bump(k*.96+.02); vec2 o=q/max(d,1e-3)*w/AS(); vec4 c=mix(fa(mir(p+o)),fb(mir(p+o)),ss(.05,-.2,x)); c.rgb+=c.a*w*3.4; return clamp(c,0.,1.); }`,
  },
  swirlt: {
    n: 'Whirlpool',
    u: 'amt',
    o: { amt: 60 },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec2 q=(p-.5)*AS(); float d=length(q),g=bump(k)*(1.+amt*8.)*exp(-d*1.6); vec2 u=mir(rot(g)*q/AS()+.5); return mix(fa(u),fb(u),ss(.36,.64,k)); }`,
  },
  kaleidt: {
    n: 'Kaleidoscope',
    u: 'cnt',
    o: { cnt: 8 },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec2 q=(p-.5)*AS(); float g=ss(0.,.32,k)*ss(1.,.68,k),n=max(cnt,2.),w=PI/n,a=atan(q.y,q.x)+k*3.,r=length(q); float b=abs(mod(a,2.*w)-w); vec2 z=mix(q,vec2(cos(b),sin(b))*r*(1.-.25*g),g); z=mir(z/AS()+.5); return mix(fa(z),fb(z),ss(.4,.6,k)); }`,
  },
  liquid: {
    n: 'Liquid',
    u: 'ang amt',
    o: { amt: 50 },
    e: 'smooth',
    f: `vec4 tr(vec2 p){ vec2 d=dirv()/AS(); float la=lum(texture(A,p).rgb),lb=lum(texture(Q,p).rgb),n=pn(vec3(p*AS()*2.4,k*2.+seed))*.6; vec4 a=fa(mir(p+d*(lb-.35+n)*k*(.1+amt*.65))),b=fb(mir(p-d*(la-.35+n)*(1.-k)*(.1+amt*.65))); return mix(a,b,ss(.15,.85,k)); }`,
  },
  impact: {
    n: 'Impact',
    u: 'amt col',
    o: { amt: 60, col: [1, 1, 1, 1] },
    e: 'linear',
    f: `vec4 tr(vec2 p){ float u=k-.4,g=u<0.?pow(k/.4,4.)*.5:exp(-u*6.5); int f=int(k*24.)+int(seed)*7; vec2 s=(vec2(h1(ivec3(f,1,3)),h1(ivec3(f,2,3)))-.5)*g*amt*.16; float z=1.-g*amt*(u<0.?.1:.16); vec4 o=vec4(0); float j=h1(ivec3(p*R,4)); for(int i=0;i<14;i++){ float w=1.-(float(i)+j)/14.*g*amt*.22; vec2 q=mir((p-.5)*z*w+.5+s); o+=u<0.?fa(q):fb(q); } o/=14.; float fl=u<0.?0.:exp(-u*16.)*(.35+amt*.8); return vec4(min(o.rgb+col.rgb*fl*col.a,1.),max(o.a,min(fl,1.))); }`,
  },
  roll: {
    n: 'Film roll',
    u: 'ang amt',
    o: { amt: 50, ang: 270 },
    e: 'expo',
    f: `vec4 tr(vec2 p){ vec2 d=axis(),v=abs(d); float P=1.12,N=amt>.4?3.:2.,L=min(sp,3.)*(.03+amt*.12),j=h1(ivec3(p*R,1)); vec4 o=vec4(0); float al=max(fa(p).a,fb(p).a); for(int i=0;i<22;i++){ float s=(k*N+((float(i)+j)/22.-.5)*L*1.)*P; float c=dot(p,v)-dot(d,v)*s; float t=floor((c+.06)/P),l=c-t*P; float n0=abs(t); vec2 q=p*(1.-v)+v*l; if(l<0.||l>1.) o+=vec4(.012,.012,.014,1.)*al; else o+=n0<N*.5?fa(q):fb(q); } return o/22.; }`,
  },

  page: { n: 'Page turn', u: 'ang', fx: 'pagec', o: { ang: 0 }, e: 'smooth', v: (v) => ({ angle: v.ang }) },
  shards: {
    n: 'Shatter',
    u: 'cnt seed',
    fx: 'shatter',
    o: { cnt: 14 },
    e: 'linear',
    time: true,
    v: (v, C) => ({
      num: v.cnt,
      t0: 0,
      force: C.h * 0.75,
      grav: C.h * 1.5,
      wavev: C.w * 2.2,
      fade: 0.9,
      focus: [C.w / 2, C.h / 2],
    }),
  },
  cards: {
    n: 'Turning cards',
    u: 'cnt seed',
    fx: 'cardw',
    o: { cnt: 6 },
    e: 'linear',
    back: true,
    v: (v) => ({ nx: Math.round(v.cnt * 1.6), ny: Math.round(v.cnt), rnd: 30 }),
  },
  teeth: {
    n: 'Jaws',
    u: 'ang amt',
    fx: 'jaws',
    o: { amt: 50, ang: 0 },
    e: 'smooth',
    v: (v) => ({ angle: v.ang, hgt: v.amt * 2 }),
  },
  twistt: { n: 'Twister', u: '', fx: 'twist', e: 'smooth', back: true, v: () => ({}) },
};
/* What the library offers: a kind with its settings, so one kind can appear as "left", "right" and so on. */
export const CARDS = [
  [
    'Classic',
    [
      ['dissolve'],
      ['film'],
      ['through', 'Through black', { col: [0, 0, 0, 1] }],
      ['through', 'Through white', { col: [1, 1, 1, 1] }],
      ['flash'],
      ['blurd', 'Blur'],
      ['cloud'],
      ['wipe'],
      ['wipe', 'Soft wipe', { soft: 35 }],
      ['clock'],
      ['page'],
    ],
  ],
  [
    'Movement',
    [
      ['whip', 'Whip left', { ang: 180 }],
      ['whip', 'Whip right', { ang: 0 }],
      ['whip', 'Whip up', { ang: 270 }],
      ['whip', 'Whip down', { ang: 90 }],
      ['zoomi'],
      ['zoomo'],
      ['spin'],
      ['push', 'Push left', { ang: 180 }],
      ['push', 'Push up', { ang: 270 }],
      ['push', 'Bouncing push', { ang: 180 }, 'bounce'],
      ['slide', 'Slide over', { ang: 180 }],
      ['reveal', 'Uncover', { ang: 180 }],
      ['stripes'],
      ['splits'],
      ['roll'],
      ['impact'],
    ],
  ],
  [
    'Cinema',
    [['leakt'], ['filmb'], ['burnp'], ['shutter'], ['tvoff'], ['ink'], ['brush'], ['rgbz'], ['glitch'], ['liquid']],
  ],
  [
    '3D and shapes',
    [
      ['cube', 'Cube', { ang: 180 }],
      ['flip', 'Flip over', { ang: 180 }],
      ['doors'],
      ['tiles'],
      ['cards'],
      ['shards'],
      ['circle'],
      ['circlec'],
      ['circle', 'Outlined circle', { amt: 55, col: [1, 1, 1, 1] }],
      ['diamond'],
      ['star'],
      ['heart'],
      ['hexes'],
      ['checker'],
      ['blinds'],
      ['dots'],
      ['teeth'],
      ['twistt'],
    ],
  ],
  ['Water and magic', [['ripplet'], ['swirlt'], ['kaleidt'], ['pixel']]],
];
export const EASE = {
  linear: ['Steady', (x) => x],
  smooth: ['Smooth', (x) => x * x * (3 - 2 * x)],
  strong: ['Strong', (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)],
  expo: [
    'Whip',
    (x) =>
      x <= 0
        ? 0
        : x >= 1
          ? 1
          : x < 0.5
            ? (2 ** (16 * x - 8) / 2) * (1 - 2 ** -8 * (1 - 2 * x))
            : 1 - (2 ** (8 - 16 * x) / 2) * (1 - 2 ** -8 * (2 * x - 1)),
  ],
  bounce: [
    'Bounce',
    (x) => {
      x = Math.min(1, x);
      const n = 7.5625,
        d = 2.75;
      if (x < 1 / d) return n * x * x;
      if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
      if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
      return n * (x -= 2.625 / d) * x + 0.984375;
    },
  ],
};
const over = `uniform sampler2D Q; vec4 fx(vec2 p){ vec4 a=texture(A,p); return a+texture(Q,p)*(1.-a.a); }`;
/* v: settings (percent and degrees), u: raw progress 0..1, a and b: surfaces of the size of the scene. Uses up both. */
export function blendTrans(G, a, b, kind, v, u, ease, C, env) {
  const K = KINDS[kind] || KINDS.dissolve,
    e = (EASE[ease] || EASE[K.e] || EASE.smooth)[1],
    k = e(u),
    sp = Math.abs(e(Math.min(1, u + 0.004)) - e(Math.max(0, u - 0.004))) / 0.008;
  if (K.fx) {
    const E = FX[K.fx],
      box = { x: 0, y: 0, w: C.w, h: C.h },
      q = Object.fromEntries(E.p.map((d) => [d.k, typeof d.d === 'function' ? d.d(box, C) : d.d]));
    Object.assign(q, K.v(v, C), { seed: v.seed ?? 1 });
    if ('done' in q) q.done = k * 100;
    if (K.back) q.back = 'b';
    if (k <= 0) {
      G.free(b);
      return a;
    }
    if (k >= 1) {
      G.free(a);
      return b;
    }
    const E2 = { ...env, layer: () => G.copy(b), t: K.time ? k * 1.4 : env.t };
    let F = E.run ? E.run(G, a, K.time ? { ...q, T: k * 1.4 } : q, E2) : G.pass(a, E.code, { ...q, T: k * 1.4 });
    F = G.pass(F, over, { Q: b.tex });
    G.free(b);
    return F;
  }
  const F = G.pass(a, HEAD + K.f + ' vec4 fx(vec2 p){ return tr(p); }', {
    Q: b.tex,
    k,
    sp,
    ang: v.ang,
    amt: v.amt / 100,
    soft: v.soft / 100,
    cnt: Math.max(1, Math.round(v.cnt)),
    seed: v.seed,
    col: v.col,
    T: env.t,
  });
  G.free(b);
  return F;
}
