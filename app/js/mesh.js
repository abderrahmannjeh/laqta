// Solid objects: layers extruded into depth, and imported 3D models (GLB, glTF, OBJ). Drawn with a depth buffer and multisampling.
import { m4, clamp, lerp } from './util.js';
import { contours, simplify, area, alphaOf } from './outline.js';
import { SHADE } from './light.js';

const VS = `#version 300 es
in vec3 a,nrm3; in vec2 tex2; out vec3 wp,nn; out vec2 uv; out float vd; uniform mat4 VP,Wm; uniform mat3 Nm; uniform vec2 comp,zr; uniform float ort;
void main(){ vec4 w=Wm*vec4(a,1.); wp=w.xyz; nn=Nm*nrm3; uv=tex2; vec4 p=VP*w; vd=p.z; float n=zr.x,f=zr.y; gl_Position=vec4(p.x*2./comp.x-p.w,p.y*2./comp.y-p.w,ort>.5?(2.*p.z-f-n)/(f-n):(p.z*(f+n)-2.*f*n)/(f-n),p.w); }`;
/* mode 0: face cut from the layer's own picture. 1: side wall. 2: model material. */
const FS = `#version 300 es
precision highp float; in vec3 wp,nn; in vec2 uv; in float vd; out vec4 o; uniform vec3 Bx,By; uniform vec2 zz; uniform sampler2D A,SH,MR,NM,EM; uniform float mode,lit,refl,metal,rough,op,hasMR,hasNM,hasEM,cut,flat3; uniform vec4 base,side; uniform vec3 emis; uniform vec2 res; ${SHADE}
vec3 env(vec3 d,float r){ float y=-d.y; vec3 c=mix(mix(vec3(.30,.29,.30),vec3(.07,.07,.08),smoothstep(0.,-1.,y)),mix(vec3(.62,.66,.74),vec3(.93,.96,1.),smoothstep(0.,1.,y)),smoothstep(-.06-r*.6,.06+r*.6,y)); float k=1.-r*.75; c+=vec3(1.)*1.5*k*smoothstep(.55-r*.35,.72+r*.2,dot(d,normalize(vec3(-.55,-.62,-.55)))); c+=vec3(.8,.88,1.)*.7*k*smoothstep(.72-r*.4,.86+r*.12,dot(d,normalize(vec3(.8,-.25,-.4)))); return c; }
void main(){ vec3 N=normalize(nn),V=normalize(eye-wp); if(dot(N,V)<0.) N=-N; vec4 c; float a=1.,m=metal,r=rough; vec3 em=vec3(0),N0=N;
  if(mode<.5){ vec4 t=texture(A,uv); if(t.a<.004) discard; c=vec4(t.rgb/t.a,1.); float w=max(fwidth(t.a),1e-3); a=t.a>.99?1.:clamp((t.a-.5)/w+.5,0.,1.); if(w<.02) a=t.a; if(a<.004) discard; if(hasNM>.5){ vec3 k=texture(NM,uv).xyz*2.-1.; N0=N; N=normalize(Bx*k.x+By*k.y+N0*k.z); } }
  else if(mode<1.5){ vec4 t=texture(A,uv); c=vec4(mix(t.a>.01?t.rgb/t.a:vec3(.5),side.rgb,side.a),1.); }
  else { c=base*texture(A,uv); a=c.a; if(cut>0.){ if(a<cut) discard; a=1.; } c.rgb=pow(max(c.rgb,0.),vec3(1.)); if(hasMR>.5){ vec4 q=texture(MR,uv); r*=q.g; m*=q.b; } if(hasNM>.5){ vec3 dp=dFdx(wp),dq=dFdy(wp); vec2 du=dFdx(uv),dv=dFdy(uv); vec3 T=dp*dv.y-dq*du.y,B=dq*du.x-dp*dv.x; vec3 k=texture(NM,uv).xyz*2.-1.; float l=max(length(T),length(B)); if(l>1e-9) N=normalize(T/l*k.x+B/l*k.y+N*k.z); } em=emis*(hasEM>.5?texture(EM,uv).rgb:vec3(1)); }
  vec3 x; if(lit>.5) x=shade(c.rgb,wp,N,mode<.5?texture(SH,gl_FragCoord.xy/res):vec4(0));
  else if(mode<.5){ vec3 q=normalize(vec3(-.45,-.8,-.4)); x=c.rgb*clamp(1.+(dot(N,q)-dot(N0,q))*.75,.25,1.8); } else { float k=.5+.5*dot(N,normalize(vec3(-.45,-.8,-.4))); x=c.rgb*(mode<1.5?.42+.5*k:.38+.75*k*k); }
  float F=pow(1.-max(dot(N,V),0.),5.); vec3 R=reflect(-V,N),e=env(R,r);
  if(mode>1.5) x=mix(x,c.rgb*e*(lit>.5?.75:1.),m*(1.-.3*r)*max(refl,.35))+e*(1.-m)*(.04+.5*F*(1.-r))*refl*(lit>.5?.7:1.); else x=mix(x,e*mix(vec3(1),c.rgb,.55),refl*(mode<.5?.35:.75))+e*F*refl*.4;
  x=clamp(x+em,0.,1.); float s=mode>1.5?a:sqrt(a); o=vec4(x*s,s)*op; gl_FragDepth=clamp((vd-zz.x)/(zz.y-zz.x),0.,1.); }`;

/* ---------- drawing ---------- */
const vaos = new WeakMap();
function vao(G, P) {
  let v = vaos.get(P);
  if (v && v.G === G) return v;
  const gl = G.gl,
    o = gl.createVertexArray();
  gl.bindVertexArray(o);
  const put = (i, n, d, dyn) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, d, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0);
    return b;
  };
  v = { G, o, p: put(0, 3, P.pos, P.skin), n: put(1, 3, P.nrm, P.skin) };
  if (P.uv) put(2, 2, P.uv);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, P.idx, gl.STATIC_DRAW);
  vaos.set(P, v);
  return v;
}
export function dropMesh(G, parts) {
  for (const P of parts) {
    const v = vaos.get(P);
    if (v && v.G === G) {
      G.gl.deleteVertexArray(v.o);
      vaos.delete(P);
    }
  }
}
function msaa(G, w, h) {
  const k = `${w}x${h}`;
  if (G.ms?.k === k) return G.ms;
  const gl = G.gl;
  if (G.ms) {
    gl.deleteFramebuffer(G.ms.fb);
    gl.deleteRenderbuffer(G.ms.c);
    gl.deleteRenderbuffer(G.ms.d);
  }
  const n = Math.min(gl.getParameter(gl.MAX_SAMPLES), w * h > 4e6 ? 4 : 8),
    c = gl.createRenderbuffer(),
    d = gl.createRenderbuffer(),
    fb = gl.createFramebuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, c);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, w, h);
  gl.bindRenderbuffer(gl.RENDERBUFFER, d);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
  return (G.ms = { k, fb, c, d });
}
const m3 = (m) => {
  const a = [m[0], m[1], m[2]],
    b = [m[4], m[5], m[6]],
    c = [m[8], m[9], m[10]],
    x = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]],
    u = x(b, c),
    v = x(c, a),
    w = x(a, b),
    s = Math.sign(a[0] * u[0] + a[1] * u[1] + a[2] * u[2]) || 1;
  return [...u, ...v, ...w].map((q) => q * s);
};
/* parts: [{ pos, nrm, uv, idx, W (matrix to world), mat }]. Returns a target the size of the picture. */
export function drawSolid(G, W, H, comp, cam, parts, o) {
  const gl = G.gl,
    ms = msaa(G, W, H),
    P = G.prog(VS, FS);
  let n = 1e12,
    f = -1e12;
  for (const p of parts) {
    const m = m4.mul(cam.M, p.W);
    for (let i = 0; i < 8; i++) {
      const q = m4.p(m, p.box[i & 1 ? 3 : 0], p.box[i & 2 ? 4 : 1], p.box[i & 4 ? 5 : 2]);
      n = Math.min(n, q[2]);
      f = Math.max(f, q[2]);
    }
  }
  const pad = Math.max((f - n) * 0.01, 1);
  f += pad;
  n = cam.ortho ? n - pad : Math.max(n - pad, f * 1e-4, 2);
  if (f <= n) return null;
  gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fb);
  gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 0);
  gl.clearDepth(1);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(true);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(P.p);
  const Z = o.z,
    common = {
      zz: Z ? [Z.n, Z.f] : [n, f],
      VP: cam.M,
      comp,
      zr: [n, f],
      ort: cam.ortho ? 1 : 0,
      eye: cam.eye,
      res: [W, H],
      lit: o.pk ? 1 : 0,
      ...(o.pk ? o.pk.u : { nl: 0, lp: ZERO, ld: ZERO, lc: ZERO, lf: ZERO }),
      m0: o.m0,
      m1: o.m1,
      SH: o.sh?.tex || G.clear,
    };
  for (const blended of [false, true])
    for (const p of parts) {
      const t = p.mat;
      if (!!t.blend !== blended) continue;
      const v = vao(G, p.geo || p);
      gl.bindVertexArray(v.o);
      if (p.geo?.dirty) {
        gl.bindBuffer(gl.ARRAY_BUFFER, v.p);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, p.geo.pos);
        gl.bindBuffer(gl.ARRAY_BUFFER, v.n);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, p.geo.nrm);
      }
      if (blended) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
      } else gl.disable(gl.BLEND);
      t.mode < 0.5 ? gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE) : gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      G.uniforms(P, {
        ...common,
        Wm: p.W,
        Nm: m3(p.W),
        refl: o.refl,
        op: 1,
        metal: 0,
        rough: 0.35,
        cut: 0,
        base: [1, 1, 1, 1],
        side: [0, 0, 0, 0],
        hasMR: t.MR ? 1 : 0,
        hasNM: t.NM ? 1 : 0,
        hasEM: t.EM ? 1 : 0,
        ...t,
      });
      const ib = (p.geo || p).idx;
      gl.drawElements(gl.TRIANGLES, ib.length, ib instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, 0);
    }
  gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.bindVertexArray(G.vao);
  const r = G.rt(W, H, true, false);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.fb);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, r.fb);
  gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  if (Z) {
    r.dz = G.depth(W, H);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, r.dz.fb);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return r;
}
const ZERO = new Float32Array(32);

/* ---------- extrusion ---------- */
/* cv: the layer's picture, s pixels per layer unit, (ox, oy) layer position of its corner. Returns the wall plus front and back faces.
   The bevel is a relief on the faces, read from the distance to the outline, so any drawing can have one. */
export function extrude(cv, s, ox, oy, depth, bevel) {
  const w = cv.width,
    h = cv.height,
    al = alphaOf(cv),
    loops = contours(al, w, h)
      .filter((l) => Math.abs(area(l)) > 3)
      .map((l) => simplify(l, 0.3)),
    pos = [],
    nrm = [],
    uv = [],
    idx = [];
  for (const P of loops) {
    const n = P.length,
      E = P.map((p, i) => {
        const q = P[(i + 1) % n],
          dx = q[0] - p[0],
          dy = q[1] - p[1],
          l = Math.hypot(dx, dy) || 1;
        return [dy / l, -dx / l];
      });
    for (let i = 0; i < n; i++) {
      const e = E[i],
        v = pos.length / 3;
      for (const [p, m] of [
        [P[i], joint(E[(i + n - 1) % n], e)],
        [P[(i + 1) % n], joint(E[(i + 1) % n], e)],
      ])
        for (const z of [0, depth]) {
          pos.push(p[0] / s + ox, p[1] / s + oy, z);
          nrm.push(m[0], m[1], 0);
          uv.push((p[0] - m[0] * 1.6) / w, (p[1] - m[1] * 1.6) / h);
        }
      idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    }
  }
  const x1 = ox + w / s,
    y1 = oy + h / s,
    plate = (z, k) => ({
      pos: new Float32Array([ox, oy, z, x1, oy, z, ox, y1, z, x1, y1, z]),
      nrm: new Float32Array([0, 0, k, 0, 0, k, 0, 0, k, 0, 0, k]),
      uv: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
      idx: new Uint16Array([0, 1, 2, 2, 1, 3]),
    });
  return {
    wall: {
      pos: new Float32Array(pos),
      nrm: new Float32Array(nrm),
      uv: new Float32Array(uv),
      idx: new Uint32Array(idx),
    },
    front: plate(0, -1),
    back: plate(depth, 1),
    bump: bevel * s > 0.6 ? relief(al, w, h, bevel * s) : null,
    box: [ox, oy, 0, x1, y1, depth],
  };
}
/* Two edges that meet at a shallow angle share one normal; a corner keeps its own. */
const joint = (a, e) => {
  if (a[0] * e[0] + a[1] * e[1] < 0.8) return e;
  const x = a[0] + e[0],
    y = a[1] + e[1],
    l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};
/* Distance from every solid pixel to the nearest empty one (exact, one axis at a time). */
export function distance(al, w, h, level = 128, rim = 0) {
  // rim: 0 when the outside of the picture counts as empty
  const INF = 1e12,
    d = new Float64Array(w * h),
    n = Math.max(w, h) + 2,
    f = new Float64Array(n),
    z = new Float64Array(n + 1),
    v = new Int32Array(n);
  for (let i = 0; i < d.length; i++) d[i] = al[i] >= level ? INF : 0;
  const line = (at, st, m) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    f[0] = rim;
    for (let q = 0; q < m; q++) f[q + 1] = d[at + q * st];
    f[m + 1] = rim;
    for (let q = 1; q < m + 2; q++) {
      let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 1; q <= m; q++) {
      while (z[k + 1] < q) k++;
      d[at + (q - 1) * st] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
  const o = new Float32Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = d[i] ? Math.sqrt(d[i]) - 0.5 : 0;
  return o;
}
function relief(al, w, h, b) {
  const d = distance(al, w, h);
  for (let i = 0; i < d.length; i++)
    if (al[i] > 0 && al[i] < 255 && d[i] < 1.5) d[i] = Math.max(0, d[i] + al[i] / 255 - 1);
  const t = new Float32Array(d.length);
  for (let k = 0; k < 2; k++) {
    const [a, o] = k ? [t, d] : [d, t];
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        o[i] =
          (a[i] * 4 +
            (a[i - 1] + a[i + 1] + a[i - w] + a[i + w]) * 2 +
            a[i - w - 1] +
            a[i - w + 1] +
            a[i + w - 1] +
            a[i + w + 1]) /
          16;
      }
  }
  const im = new ImageData(w, h),
    o = im.data;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        u = clamp(1 - d[i] / b);
      let gx = 0,
        gy = 0;
      if (u > 0 && x && y && x < w - 1 && y < h - 1) {
        gx = d[i + 1] - d[i - 1];
        gy = d[i + w] - d[i - w];
        const l = Math.hypot(gx, gy) || 1;
        const k = u * u * (3 - 2 * u) * 0.94;
        gx = (-gx / l) * k;
        gy = (-gy / l) * k;
      }
      o[i * 4] = gx * 127 + 128;
      o[i * 4 + 1] = gy * 127 + 128;
      o[i * 4 + 2] = Math.sqrt(Math.max(0, 1 - gx * gx - gy * gy)) * 127 + 128;
      o[i * 4 + 3] = 255;
    }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').putImageData(im, 0, 0);
  return c;
}

/* ---------- models ---------- */
const CT = {
    5120: Int8Array,
    5121: Uint8Array,
    5122: Int16Array,
    5123: Uint16Array,
    5125: Uint32Array,
    5126: Float32Array,
  },
  NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 },
  NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
export async function loadModel(blob, name) {
  const M = /\.obj$/i.test(name) ? parseOBJ(await blob.text()) : await parseGLTF(await blob.arrayBuffer(), name);
  let b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  pose(M, 0);
  for (const p of M.prims) {
    const g = p.geo;
    let q = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < g.pos.length; i += 3)
      for (let k = 0; k < 3; k++) {
        q[k] = Math.min(q[k], g.pos[i + k]);
        q[k + 3] = Math.max(q[k + 3], g.pos[i + k]);
      }
    p.box = q;
    for (let i = 0; i < 8; i++) {
      const v = m4.p(p.N, q[i & 1 ? 3 : 0], q[i & 2 ? 4 : 1], q[i & 4 ? 5 : 2]);
      for (let k = 0; k < 3; k++) {
        b[k] = Math.min(b[k], v[k]);
        b[k + 3] = Math.max(b[k + 3], v[k]);
      }
    }
  }
  if (!M.prims.length || !(b[3] >= b[0])) throw new Error('empty model');
  const size = [b[3] - b[0], b[4] - b[1], b[5] - b[2]],
    k = 600 / Math.max(...size, 1e-9),
    c = [0, 1, 2].map((i) => (b[i] + b[i + 3]) / 2);
  M.fit = m4.mul(m4.s(k, -k, -k), m4.t(-c[0], -c[1], -c[2]));
  M.half = size.map((x) => (x * k) / 2);
  M.dur = Math.max(0, ...M.anims.map((a) => a.dur));
  return M; // glTF is y up and z towards the viewer; scenes here are y down and z away
}
async function parseGLTF(buf, name) {
  let J,
    bin = null;
  const dv = new DataView(buf);
  if (buf.byteLength > 20 && dv.getUint32(0, true) === 0x46546c67) {
    let o = 12;
    while (o + 8 <= buf.byteLength) {
      const n = dv.getUint32(o, true),
        t = dv.getUint32(o + 4, true);
      if (t === 0x4e4f534a) J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o + 8, n)));
      else if (t === 0x004e4942 && !bin) bin = buf.slice(o + 8, o + 8 + n);
      o += 8 + n;
    }
  } else J = JSON.parse(new TextDecoder().decode(buf));
  const need = (J.extensionsRequired || []).filter(
    (x) => !/KHR_(mesh_quantization|texture_transform|materials_|lights_punctual)/.test(x),
  );
  if (need.length) throw new Error('needs ' + need.join(', '));
  const bufs = await Promise.all(
    (J.buffers || []).map(async (b) => {
      if (!b.uri) return bin;
      if (!b.uri.startsWith('data:')) throw new Error('separate .bin files: use a .glb');
      return unb64(b.uri);
    }),
  );
  const acc = (i) => {
    const a = J.accessors[i],
      n = NC[a.type],
      T = CT[a.componentType],
      out = new (
        a.normalized || a.componentType === 5126
          ? Float32Array
          : T === Uint32Array || T === Uint16Array || T === Uint8Array
            ? T
            : Float32Array
      )(a.count * n);
    if (a.bufferView !== undefined) {
      const v = J.bufferViews[a.bufferView],
        B = bufs[v.buffer],
        st = v.byteStride || n * T.BYTES_PER_ELEMENT,
        at = (v.byteOffset || 0) + (a.byteOffset || 0),
        k = a.normalized ? 1 / NORM[a.componentType] : 1;
      if (st === n * T.BYTES_PER_ELEMENT && at % T.BYTES_PER_ELEMENT === 0) {
        const s = new T(B, at, a.count * n);
        if (k === 1) out.set(s);
        else for (let j = 0; j < out.length; j++) out[j] = Math.max(s[j] * k, -1);
      } else
        for (let j = 0; j < a.count; j++) {
          const s = new T(B.slice(at + j * st, at + j * st + n * T.BYTES_PER_ELEMENT));
          for (let c = 0; c < n; c++) out[j * n + c] = Math.max(s[c] * k, a.normalized ? -1 : -Infinity);
        }
    }
    return out;
  };
  const imgs = await Promise.all(
      (J.images || []).map(async (m) => {
        try {
          const v = m.bufferView !== undefined && J.bufferViews[m.bufferView],
            b = v
              ? new Blob([new Uint8Array(bufs[v.buffer], v.byteOffset || 0, v.byteLength)], {
                  type: m.mimeType || 'image/png',
                })
              : m.uri?.startsWith('data:')
                ? new Blob([unb64(m.uri)])
                : null;
          return b && (await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
        } catch {
          return null;
        }
      }),
    ),
    img = (t) =>
      (t && imgs[J.textures?.[t.index]?.source ?? J.textures?.[t.index]?.extensions?.EXT_texture_webp?.source]) || null;
  const mats = (J.materials || []).map((m) => {
      const p = m.pbrMetallicRoughness || {},
        sg = m.extensions?.KHR_materials_pbrSpecularGlossiness;
      return {
        base: gam(p.baseColorFactor || sg?.diffuseFactor || [1, 1, 1, 1]),
        metal: p.metallicFactor ?? (sg ? 0 : 1),
        rough: p.roughnessFactor ?? (sg ? 1 - (sg.glossinessFactor ?? 1) : 1),
        emis: gam(m.emissiveFactor || [0, 0, 0]),
        iA: img(p.baseColorTexture || sg?.diffuseTexture),
        iMR: img(p.metallicRoughnessTexture),
        iNM: img(m.normalTexture),
        iEM: img(m.emissiveTexture),
        cut: m.alphaMode === 'MASK' ? (m.alphaCutoff ?? 0.5) : 0,
        blend: m.alphaMode === 'BLEND',
        mode: 2,
      };
    }),
    plain = { base: [0.8, 0.8, 0.82, 1], metal: 0, rough: 0.6, emis: [0, 0, 0], cut: 0, mode: 2 };
  const nodes = (J.nodes || []).map((n) => ({
      kids: n.children || [],
      mesh: n.mesh,
      skin: n.skin,
      m: n.matrix || null,
      t: n.translation || [0, 0, 0],
      r: n.rotation || [0, 0, 0, 1],
      s: n.scale || [1, 1, 1],
    })),
    roots = J.scenes?.[J.scene ?? 0]?.nodes || nodes.map((_, i) => i),
    prims = [];
  const skins = (J.skins || []).map((k) => ({
    joints: k.joints,
    ibm: k.inverseBindMatrices !== undefined ? acc(k.inverseBindMatrices) : null,
  }));
  nodes.forEach((n, i) => {
    if (n.mesh === undefined) return;
    for (const q of J.meshes[n.mesh].primitives) {
      if ((q.mode ?? 4) !== 4 || q.attributes.POSITION === undefined) continue;
      if (q.extensions?.KHR_draco_mesh_compression) throw new Error('Draco compression');
      const pos = Float32Array.from(acc(q.attributes.POSITION));
      let idx = q.indices !== undefined ? acc(q.indices) : Uint32Array.from({ length: pos.length / 3 }, (_, k) => k);
      if (idx instanceof Uint8Array) idx = Uint16Array.from(idx);
      const geo = {
        pos,
        nrm: q.attributes.NORMAL !== undefined ? Float32Array.from(acc(q.attributes.NORMAL)) : normals(pos, idx),
        uv: q.attributes.TEXCOORD_0 !== undefined ? Float32Array.from(acc(q.attributes.TEXCOORD_0)) : null,
        idx,
      };
      if (n.skin !== undefined && q.attributes.JOINTS_0 !== undefined) {
        geo.skin = skins[n.skin];
        geo.p0 = pos.slice();
        geo.n0 = geo.nrm.slice();
        geo.jt = acc(q.attributes.JOINTS_0);
        geo.wt = acc(q.attributes.WEIGHTS_0);
      }
      prims.push({ geo, node: i, mat: mats[q.material] || plain });
    }
  });
  const anims = (J.animations || []).map((a) => {
    const ch = a.channels
      .filter((c) => c.target.node !== undefined && c.target.path !== 'weights')
      .map((c) => {
        const s = a.samplers[c.sampler];
        return {
          node: c.target.node,
          path: c.target.path[0],
          t: acc(s.input),
          v: Float32Array.from(acc(s.output)),
          k: s.interpolation || 'LINEAR',
        };
      });
    return { name: a.name || '', ch, dur: Math.max(0, ...ch.map((c) => c.t[c.t.length - 1] || 0)) };
  });
  return { prims, nodes, roots, anims };
}
const gam = (c) => c.map((x, i) => (i < 3 ? Math.pow(x, 1 / 2.2) : x)),
  unb64 = (u) => {
    const [h, d] = u.split(/,(.*)/s),
      s = /;base64/.test(h) ? atob(d) : decodeURIComponent(d),
      a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a.buffer;
  };
function normals(p, idx) {
  const n = new Float32Array(p.length);
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3],
      u = [0, 1, 2].map((k) => p[b + k] - p[a + k]),
      v = [0, 1, 2].map((k) => p[c + k] - p[a + k]),
      x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) n[q + k] += x[k];
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l;
    n[i + 1] /= l;
    n[i + 2] /= l;
  }
  return n;
}
/* Without normals in the file: faces that meet gently are smoothed together, sharp edges stay sharp. */
function creased(p, uv, idx) {
  const T = idx.length / 3,
    fn = [],
    by = new Map(),
    key = (i) => `${p[i * 3].toFixed(5)},${p[i * 3 + 1].toFixed(5)},${p[i * 3 + 2].toFixed(5)}`;
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => idx[t * 3 + k] * 3),
      u = [0, 1, 2].map((k) => p[b + k] - p[a + k]),
      v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
    fn.push([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    for (let k = 0; k < 3; k++) {
      const q = key(idx[t * 3 + k]);
      (by.get(q) || by.set(q, []).get(q)).push(t);
    }
  }
  const len = (v) => Math.hypot(...v) || 1,
    P = new Float32Array(T * 9),
    N = new Float32Array(T * 9),
    U = new Float32Array(T * 6);
  for (let t = 0; t < T; t++)
    for (let k = 0; k < 3; k++) {
      const i = idx[t * 3 + k],
        n = [0, 0, 0],
        f = fn[t],
        lf = len(f);
      for (const q of by.get(key(i))) {
        const g = fn[q];
        if ((g[0] * f[0] + g[1] * f[1] + g[2] * f[2]) / (len(g) * lf) > 0.75) for (let c = 0; c < 3; c++) n[c] += g[c];
      }
      const l = len(n),
        o = t * 3 + k;
      for (let c = 0; c < 3; c++) {
        P[o * 3 + c] = p[i * 3 + c];
        N[o * 3 + c] = n[c] / l;
      }
      U[o * 2] = uv[i * 2];
      U[o * 2 + 1] = uv[i * 2 + 1];
    }
  return { pos: P, nrm: N, uv: U, idx: Uint32Array.from({ length: T * 3 }, (_, i) => i) };
}
const trs = (t, r, s) => {
  const [x, y, z, w] = r;
  return [
    (1 - 2 * (y * y + z * z)) * s[0],
    2 * (x * y + z * w) * s[0],
    2 * (x * z - y * w) * s[0],
    0,
    2 * (x * y - z * w) * s[1],
    (1 - 2 * (x * x + z * z)) * s[1],
    2 * (y * z + x * w) * s[1],
    0,
    2 * (x * z + y * w) * s[2],
    2 * (y * z - x * w) * s[2],
    (1 - 2 * (x * x + y * y)) * s[2],
    0,
    t[0],
    t[1],
    t[2],
    1,
  ];
};
function sample(c, t) {
  const T = c.t,
    n = T.length,
    w = c.path === 'r' ? 4 : 3,
    cu = c.k === 'CUBICSPLINE',
    at = (i) => Array.from(c.v.subarray((cu ? i * 3 + 1 : i) * w, (cu ? i * 3 + 1 : i) * w + w));
  if (t <= T[0]) return at(0);
  if (t >= T[n - 1]) return at(n - 1);
  let i = 0;
  while (i < n - 2 && T[i + 1] <= t) i++;
  const d = T[i + 1] - T[i] || 1,
    u = (t - T[i]) / d;
  if (c.k === 'STEP') return at(i);
  let a = at(i),
    b = at(i + 1);
  if (cu) {
    const m0 = c.v.subarray((i * 3 + 2) * w, (i * 3 + 3) * w),
      m1 = c.v.subarray((i * 3 + 3) * w, (i * 3 + 4) * w),
      u2 = u * u,
      u3 = u2 * u;
    a = a.map(
      (x, k) =>
        (2 * u3 - 3 * u2 + 1) * x + (u3 - 2 * u2 + u) * d * m0[k] + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * d * m1[k],
    );
  } else {
    if (w === 4 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) b = b.map((x) => -x);
    a = a.map((x, k) => lerp(x, b[k], u));
  }
  if (w === 4) {
    const l = Math.hypot(...a) || 1;
    a = a.map((x) => x / l);
  }
  return a;
}
/* Put the model's nodes where animation `k` has them at time t. */
export function pose(M, t, k = 0) {
  const key = k + '|' + t;
  if (M.at === key) return;
  M.at = key;
  const A = M.anims[k],
    over = new Map();
  if (A && A.dur) {
    const u = t % A.dur;
    for (const c of A.ch) {
      let o = over.get(c.node);
      if (!o) over.set(c.node, (o = {}));
      o[c.path] = sample(c, u);
    }
  }
  const go = (i, W) => {
    const n = M.nodes[i],
      o = over.get(i);
    n.W = m4.mul(W, n.m && !o ? n.m : trs(o?.t || n.t, o?.r || n.r, o?.s || n.s));
    for (const c of n.kids) go(c, n.W);
  };
  for (const i of M.roots) go(i, m4.id());
  for (const p of M.prims) {
    const g = p.geo;
    p.N = p.node === undefined ? m4.id() : M.nodes[p.node].W || m4.id();
    if (g.skin) {
      skin(g, M.nodes);
      p.N = m4.id();
      g.dirty = true;
    }
  }
}
function skin(g, nodes) {
  const J = g.skin.joints.map((j, i) => {
      const m = nodes[j].W || m4.id();
      return g.skin.ibm ? m4.mul(m, Array.from(g.skin.ibm.subarray(i * 16, i * 16 + 16))) : m;
    }),
    { p0, n0, pos, nrm, jt, wt } = g;
  for (let v = 0, n = p0.length / 3; v < n; v++) {
    let x = 0,
      y = 0,
      z = 0,
      a = 0,
      b = 0,
      c = 0;
    const px = p0[v * 3],
      py = p0[v * 3 + 1],
      pz = p0[v * 3 + 2],
      qx = n0[v * 3],
      qy = n0[v * 3 + 1],
      qz = n0[v * 3 + 2];
    for (let k = 0; k < 4; k++) {
      const w = wt[v * 4 + k];
      if (!w) continue;
      const m = J[jt[v * 4 + k]];
      x += w * (m[0] * px + m[4] * py + m[8] * pz + m[12]);
      y += w * (m[1] * px + m[5] * py + m[9] * pz + m[13]);
      z += w * (m[2] * px + m[6] * py + m[10] * pz + m[14]);
      a += w * (m[0] * qx + m[4] * qy + m[8] * qz);
      b += w * (m[1] * qx + m[5] * qy + m[9] * qz);
      c += w * (m[2] * qx + m[6] * qy + m[10] * qz);
    }
    pos[v * 3] = x;
    pos[v * 3 + 1] = y;
    pos[v * 3 + 2] = z;
    const l = Math.hypot(a, b, c) || 1;
    nrm[v * 3] = a / l;
    nrm[v * 3 + 1] = b / l;
    nrm[v * 3 + 2] = c / l;
  }
}
function parseOBJ(txt) {
  const V = [],
    N = [],
    U = [],
    groups = new Map();
  let cur = null;
  const use = (k) => {
    if (!groups.has(k)) groups.set(k, { m: new Map(), pos: [], nrm: [], uv: [], idx: [] });
    cur = groups.get(k);
  };
  use('');
  for (const l of txt.split(/\r?\n/)) {
    const s = l.trim().split(/\s+/);
    if (s[0] === 'v') V.push(s.slice(1, 4).map(Number));
    else if (s[0] === 'vn') N.push(s.slice(1, 4).map(Number));
    else if (s[0] === 'vt') U.push([+s[1], 1 - +s[2]]);
    else if (s[0] === 'usemtl') use(s[1]);
    else if (s[0] === 'f') {
      const f = s.slice(1).map((q) => {
        let i = cur.m.get(q);
        if (i === undefined) {
          const [a, b, c] = q.split('/').map(Number),
            P = V[a < 0 ? V.length + a : a - 1],
            n = N[c < 0 ? N.length + c : c - 1],
            u = U[b < 0 ? U.length + b : b - 1];
          if (!P) return 0;
          i = cur.pos.length / 3;
          cur.pos.push(...P);
          cur.nrm.push(...(n || [0, 0, 0]));
          cur.uv.push(...(u || [0, 0]));
          cur.m.set(q, i);
        }
        return i;
      });
      for (let i = 2; i < f.length; i++) cur.idx.push(f[0], f[i - 1], f[i]);
    }
  }
  let c = 0;
  const prims = [...groups.entries()]
    .filter(([, g]) => g.idx.length)
    .map(([k, g]) => {
      const pos = new Float32Array(g.pos),
        idx = new Uint32Array(g.idx),
        hue = (c++ * 0.618) % 1;
      return {
        geo: N.length
          ? { pos, nrm: new Float32Array(g.nrm), uv: new Float32Array(g.uv), idx }
          : creased(pos, new Float32Array(g.uv), idx),
        mat: {
          base:
            groups.size > 2
              ? [
                  0.55 + 0.35 * Math.cos(6.28 * hue),
                  0.55 + 0.35 * Math.cos(6.28 * (hue + 0.33)),
                  0.55 + 0.35 * Math.cos(6.28 * (hue + 0.67)),
                  1,
                ]
              : [0.8, 0.8, 0.82, 1],
          metal: 0,
          rough: 0.5,
          emis: [0, 0, 0],
          cut: 0,
          mode: 2,
        },
      };
    });
  return { prims, nodes: [], roots: [], anims: [] };
}
/* Upload a model's pictures once per drawing context. */
export function textured(G, mat) {
  if (mat.G === G) return mat;
  const gl = G.gl,
    up = (im) => {
      if (!im) return null;
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      let s = im;
      if (Math.max(im.width, im.height) > 4096) {
        const k = 4096 / Math.max(im.width, im.height);
        s = document.createElement('canvas');
        s.width = im.width * k;
        s.height = im.height * k;
        s.getContext('2d').drawImage(im, 0, 0, s.width, s.height);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.REPEAT);
      return t;
    };
  mat.G = G;
  mat.A = up(mat.iA) || G.white;
  mat.MR = up(mat.iMR);
  mat.NM = up(mat.iNM);
  mat.EM = up(mat.iEM);
  return mat;
}
