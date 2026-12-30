// Thin WebGL2 layer: programs, pooled render targets, textures, full-screen passes, layer quads and blur.
// Everything is premultiplied alpha; texture row 0 is the top of the picture.
//
// A "surface" is what layers and effects hand to each other:
//   { tex, rt?, w, h, s, x, y, bw, bh }  w,h pixels; s pixels per layer unit; x,y layer position of the top-left pixel.

const VS_FULL = `#version 300 es
in vec2 a; out vec2 uv; uniform float flip;
void main(){ uv=a; gl_Position=vec4(a.x*2.-1., flip>.5?1.-a.y*2.:a.y*2.-1., 0., 1.); }`;

const VS_QUAD = `#version 300 es
in vec2 a; out vec2 uv; uniform mat4 M; uniform vec4 box; uniform vec2 comp, grow;
void main(){ uv=mix(-grow,1.+grow,a); vec4 p=M*vec4(box.xy+uv*box.zw,0.,1.); gl_Position=vec4(p.x*2./comp.x-p.w, p.y*2./comp.y-p.w, 0., p.w); }`;

const FS_QUAD = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D A; uniform float op, aa; uniform vec4 col;
void main(){ vec4 c=texture(A,clamp(uv,0.,1.))*col; vec2 d=min(uv,1.-uv)/max(fwidth(uv),vec2(1e-6)); float e=mix(1.,clamp(min(d.x,d.y)+.5,0.,1.),aa); o=c*op*e; }`;

/* Shared by every effect shader. A source, R its size in px, S px per layer unit, O layer origin, B content box, T time. */
export const PRELUDE = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
in vec2 uv; out vec4 o_; uniform sampler2D A; uniform vec2 R,O; uniform float S,T; uniform vec4 B;
const float PI=3.14159265359;
float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
vec4 un(vec4 c){ return c.a>1e-4?vec4(c.rgb/c.a,c.a):vec4(0); }
vec4 pr(vec3 c,float a){ return vec4(max(c,0.)*a,a); }
vec2 toL(vec2 p){ return p*R/S+O; }
vec2 toU(vec2 l){ return (l-O)*S/R; }
vec4 tz(vec2 p){ vec2 e=step(vec2(0),p)*step(p,vec2(1)); return texture(A,p)*e.x*e.y; }
vec4 edg(vec2 p,float m){ return m<.5?tz(p):texture(A,m<1.5?clamp(p,0.,1.):abs(mod(p+1.,2.)-1.)); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
uint hu(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }
float h1(ivec3 p){ return float(hu(uint(p.x)*73856093u^uint(p.y)*19349663u^uint(p.z)*83492791u))/4294967295.; }
float gd(ivec3 i,vec3 f){ uint h=hu(uint(i.x)*73856093u^uint(i.y)*19349663u^uint(i.z)*83492791u)&15u; float u=h<8u?f.x:f.y,v=h<4u?f.y:(h==12u||h==14u)?f.x:f.z; return ((h&1u)==0u?u:-u)+((h&2u)==0u?v:-v); }
float pn(vec3 p){ vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.); ivec3 I=ivec3(i);
  return mix(mix(mix(gd(I,f),gd(I+ivec3(1,0,0),f-vec3(1,0,0)),u.x),mix(gd(I+ivec3(0,1,0),f-vec3(0,1,0)),gd(I+ivec3(1,1,0),f-vec3(1,1,0)),u.x),u.y),
             mix(mix(gd(I+ivec3(0,0,1),f-vec3(0,0,1)),gd(I+ivec3(1,0,1),f-vec3(1,0,1)),u.x),mix(gd(I+ivec3(0,1,1),f-vec3(0,1,1)),gd(I+ivec3(1,1,1),f-vec3(1,1,1)),u.x),u.y),u.z); }
float fbm(vec3 p,float n){ float s=0.,a=.5; for(int i=0;i<8;i++){ if(float(i)>=n) break; s+=a*pn(p); p=p*2.02+vec3(13.1,7.7,3.3); a*=.5; } return s; }
vec3 hsl(vec3 c){ float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),l=(mx+mn)*.5,d=mx-mn; if(d<1e-5) return vec3(0,0,l); float s=l>.5?d/max(2.-mx-mn,1e-5):d/max(mx+mn,1e-5),h=mx==c.r?(c.g-c.b)/d+(c.g<c.b?6.:0.):mx==c.g?(c.b-c.r)/d+2.:(c.r-c.g)/d+4.; return vec3(h/6.,s,l); }
vec3 unhsl(vec3 c){ vec3 k=clamp(abs(mod(c.x*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.); return c.z+c.y*(k-.5)*(1.-abs(2.*c.z-1.)); }
`;

const BLUR = `uniform vec2 dir; uniform float sg; vec4 fx(vec2 p){ vec4 s=texture(A,p); float w=1.; int n=int(ceil(sg*3.)); for(int i=1;i<=24;i+=2){ if(i>n) break; float a=float(i),b=a+1.,wa=exp(-a*a/(2.*sg*sg)),wb=exp(-b*b/(2.*sg*sg)),k=wa+wb; vec2 d=dir*(a*wa+b*wb)/k; s+=(texture(A,p+d)+texture(A,p-d))*k; w+=2.*k; } return s/w; }`;
const COPY = `vec4 fx(vec2 p){ return texture(A,p); }`;

export class GL {
  constructor(canvas) {
    const gl = (this.gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      antialias: false,
      powerPreference: 'high-performance',
    }));
    if (!gl) throw new Error('webgl2');
    this.canvas = canvas;
    this.pool = new Map();
    this.progs = new Map();
    this.frame = 0;
    this.live = 0;
    this.par = gl.getExtension('KHR_parallel_shader_compile');
    this.soon = new Map();
    this.soft = false;
    this.late = 0;
    this.f16 = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('OES_texture_float_linear');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.max = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192);
    this.deep = false;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    gl.disable(gl.DEPTH_TEST);
    this.white = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    this.clear = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /* Windows can take a second or more to prepare a large shader. While `soft` is on nobody waits for that: an empty program
     stands in, `late` counts it, and whoever draws throws that picture away and tries again a moment later. */
  prog(vs, fs, quiet) {
    const key = vs + fs;
    let P = this.progs.get(key);
    if (P) return P;
    const gl = this.gl,
      mk = (t, s) => {
        const o = gl.createShader(t);
        gl.shaderSource(o, s);
        gl.compileShader(o);
        return o;
      };
    let q = this.soon.get(key);
    if (!q) {
      const p = gl.createProgram(),
        v = mk(gl.VERTEX_SHADER, vs),
        f = mk(gl.FRAGMENT_SHADER, fs);
      q = { p, v, f };
      gl.attachShader(p, v);
      gl.attachShader(p, f);
      gl.bindAttribLocation(p, 0, 'a');
      gl.bindAttribLocation(p, 0, 'isf_corner_');
      gl.bindAttribLocation(p, 1, 'nrm3');
      gl.bindAttribLocation(p, 2, 'tex2');
      gl.linkProgram(p);
    }
    if (this.soft && this.par && !gl.getProgramParameter(q.p, this.par.COMPLETION_STATUS_KHR)) {
      this.soon.set(key, q);
      this.late++;
      return (this.none ||= this.empty());
    }
    const { p, v, f } = q;
    this.soon.delete(key);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const msg = gl.getShaderInfoLog(v) || gl.getShaderInfoLog(f) || gl.getProgramInfoLog(p);
      if (!quiet) console.error(msg, fs);
      gl.deleteProgram(p);
      throw new Error('shader: ' + msg);
    }
    const u = {};
    let unit = 0;
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const a = gl.getActiveUniform(p, i),
        nm = a.name.replace('[0]', '');
      u[nm] = {
        l: gl.getUniformLocation(p, a.name),
        t: a.type,
        arr: a.size > 1,
        unit: a.type === gl.SAMPLER_2D || a.type === gl.SAMPLER_3D ? unit++ : -1,
      };
    }
    P = { p, u };
    this.progs.set(key, P);
    return P;
  }
  empty() {
    const s = this.soft;
    this.soft = false;
    const P = this.prog(
      `#version 300 es\nvoid main(){ gl_Position=vec4(2.,2.,0.,1.); }`,
      `#version 300 es\nprecision lowp float; out vec4 o; void main(){ o=vec4(0); }`,
    );
    this.soft = s;
    return P;
  }
  uniforms(P, vals) {
    const gl = this.gl;
    for (const k in P.u) {
      const q = P.u[k];
      let v = vals[k];
      switch (q.t) {
        case gl.SAMPLER_2D:
          gl.activeTexture(gl.TEXTURE0 + q.unit);
          gl.bindTexture(gl.TEXTURE_2D, v || this.white);
          gl.uniform1i(q.l, q.unit);
          break;
        case gl.SAMPLER_3D:
          gl.activeTexture(gl.TEXTURE0 + q.unit);
          gl.bindTexture(gl.TEXTURE_3D, v || null);
          gl.uniform1i(q.l, q.unit);
          break;
        case gl.FLOAT:
          q.arr ? gl.uniform1fv(q.l, v) : gl.uniform1f(q.l, +(v ?? 0));
          break;
        case gl.INT:
        case gl.BOOL:
          gl.uniform1i(q.l, +(v ?? 0));
          break;
        case gl.FLOAT_VEC2:
          q.arr ? gl.uniform2fv(q.l, v) : gl.uniform2f(q.l, v?.[0] ?? 0, v?.[1] ?? 0);
          break;
        case gl.FLOAT_VEC3:
          q.arr ? gl.uniform3fv(q.l, v) : gl.uniform3f(q.l, v?.[0] ?? 0, v?.[1] ?? 0, v?.[2] ?? 0);
          break;
        case gl.FLOAT_VEC4:
          q.arr ? gl.uniform4fv(q.l, v) : gl.uniform4f(q.l, v?.[0] ?? 0, v?.[1] ?? 0, v?.[2] ?? 0, v?.[3] ?? 1);
          break;
        case gl.FLOAT_MAT3:
          gl.uniformMatrix3fv(q.l, false, v);
          break;
        case gl.FLOAT_MAT4:
          gl.uniformMatrix4fv(q.l, false, v);
          break;
      }
    }
  }

  /* ---------- textures and render targets ---------- */
  texture(filter = this.gl.LINEAR) {
    const gl = this.gl,
      t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  upload(tex, src, mip) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (mip) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
  }
  data(w, h0, f32) {
    const gl = this.gl,
      t = this.texture(gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h0, 0, gl.RGBA, gl.FLOAT, f32);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    return t;
  }
  rt(w, h0, clear = true, deep = this.deep) {
    const gl = this.gl;
    w = Math.max(1, Math.min(this.max, Math.round(w)));
    h0 = Math.max(1, Math.min(this.max, Math.round(h0)));
    deep = deep && this.f16;
    const key = `${w}x${h0}${deep ? 'f' : ''}`,
      free = this.pool.get(key);
    let r = free && free.pop();
    if (!r) {
      const tex = this.texture();
      deep
        ? gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h0, 0, gl.RGBA, gl.HALF_FLOAT, null)
        : gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h0, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      r = { tex, fb, w, h: h0, key };
      this.live++;
    }
    if (clear) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    return r;
  }
  put(r) {
    if (!r) return;
    r.used = this.frame;
    let a = this.pool.get(r.key);
    if (!a) this.pool.set(r.key, (a = []));
    a.push(r);
  }
  /* Drop targets nobody has used for a moment, so changing sizes do not pile up in video memory. */
  sweep() {
    const gl = this.gl;
    this.frame++;
    if (this.frame % 8) return;
    for (const [k, a] of this.pool) {
      const keep = a.filter((r) => this.frame - r.used < 16);
      for (const r of a)
        if (!keep.includes(r)) {
          gl.deleteFramebuffer(r.fb);
          gl.deleteTexture(r.tex);
          this.live--;
        }
      keep.length ? this.pool.set(k, keep) : this.pool.delete(k);
    }
  }
  target(r) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, r ? r.fb : null);
    gl.viewport(0, 0, r ? r.w : this.canvas.width, r ? r.h : this.canvas.height);
  }
  blend(m) {
    const gl = this.gl;
    if (!m) {
      gl.disable(gl.BLEND);
      return;
    }
    gl.enable(gl.BLEND);
    m === 'add'
      ? gl.blendFunc(gl.ONE, gl.ONE)
      : m === 'glow'
        ? gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
        : gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /* Depth pictures, shared by the 3D layers of one group. */
  depth(w, h0) {
    const gl = this.gl,
      key = `z${w}x${h0}`,
      free = this.pool.get(key);
    let r = free && free.pop();
    if (!r) {
      const tex = this.texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h0, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
      gl.drawBuffers([gl.NONE]);
      r = { tex, fb, w, h: h0, key };
      this.live++;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    return r;
  }
  attach(tex) {
    const gl = this.gl;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
  }

  /* ---------- drawing ---------- */
  full(r, fs, vals, blend, here) {
    const gl = this.gl,
      P = this.prog(VS_FULL, fs);
    if (!here) this.target(r);
    gl.useProgram(P.p);
    this.blend(blend);
    this.uniforms(P, { flip: r ? 0 : 1, ...vals });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /* Run `vec4 fx(vec2 p)` over a surface. Consumes the input surface unless keep is set. */
  pass(F, code, vals = {}, o = {}) {
    const r = this.rt(o.w || F.w, o.h || F.h, false, o.deep),
      N = { ...F, tex: r.tex, rt: r, w: r.w, h: r.h, s: F.s * (o.w ? r.w / F.w : 1) };
    this.full(r, PRELUDE + code + '\nvoid main(){ o_=fx(uv); }', {
      A: F.tex,
      R: [F.w, F.h],
      O: [F.x, F.y],
      S: F.s,
      B: [F.bx ?? F.x, F.by ?? F.y, F.bw ?? F.w / F.s, F.bh ?? F.h / F.s],
      ...vals,
    });
    if (!o.keep) this.free(F);
    return N;
  }
  free(F) {
    if (F && F.rt) {
      this.put(F.rt);
      F.rt = null;
    }
  }
  /* Draw a surface through a matrix (layer units -> homogeneous composition px), with antialiased edges. */
  quad(r, F, M, comp, op, blend = 'over', col = [1, 1, 1, 1]) {
    const gl = this.gl,
      P = this.prog(VS_QUAD, FS_QUAD),
      w = F.gw ?? F.w / F.s,
      h0 = F.gh ?? F.h / F.s;
    this.target(r);
    gl.useProgram(P.p);
    this.blend(blend);
    const k = r.w / comp[0] / Math.max(Math.abs(M[3] * (F.x + w / 2) + M[7] * (F.y + h0 / 2) + M[15]), 1e-6),
      g = (a, b, d) => Math.min(1.5 / Math.max(Math.hypot(a, b) * d * k, 1), 0.5);
    this.uniforms(P, {
      A: F.tex,
      M,
      box: [F.x, F.y, w, h0],
      comp,
      grow: F.soft ? [0, 0] : [g(M[0], M[1], w), g(M[4], M[5], h0)],
      op,
      aa: F.soft ? 0 : 1,
      col,
    });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /* Gaussian blur of any radius: halve the picture until the kernel is small, blur, scale back. sigma in pixels. */
  blur(F, sigma, dir = 0, o = {}) {
    if (sigma < 0.15) return o.keep ? this.pass(F, COPY, {}, { keep: true }) : F;
    let q = F,
      k = 1,
      keep = o.keep;
    while (sigma / k > 7 && Math.min(q.w, q.h) > 8) {
      const n = this.pass(q, COPY, {}, { w: Math.ceil(q.w / 2), h: Math.ceil(q.h / 2), keep });
      q = n;
      keep = false;
      k *= 2;
    }
    const sx = (sigma * q.w) / F.w,
      sy = (sigma * q.h) / F.h;
    if (dir !== 2) {
      q = this.pass(q, BLUR, { dir: [1 / q.w, 0], sg: sx }, { keep });
      keep = false;
    }
    if (dir !== 1) {
      q = this.pass(q, BLUR, { dir: [0, 1 / q.h], sg: sy }, { keep });
      keep = false;
    }
    if (q.w !== F.w || q.h !== F.h) {
      q = this.pass(q, COPY, {}, { w: F.w, h: F.h });
    }
    q.s = F.s;
    return q;
  }
  copy(F) {
    return this.pass(F, COPY, {}, { keep: true });
  }
}
export { COPY };
