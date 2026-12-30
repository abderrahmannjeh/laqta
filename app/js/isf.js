// Plugins: free shader effects in the open ISF format (isf.video), and plain Shadertoy-style code.
// A plugin is only a picture formula that runs on the graphics card; it cannot read files or reach the network.
import { FX, ready } from './effects.js';
import { n, c, b, e, pt } from './fxkit.js';
import { clamp } from './util.js';

const NAME = /^[A-Za-z_]\w{0,60}$/,
  num = (v, d) => (Number.isFinite(+v) ? +v : d);
const hash = (s) => {
  let a = 5381,
    z = 52711;
  for (let i = 0; i < s.length; i++) {
    const k = s.charCodeAt(i);
    a = ((a * 33) ^ k) >>> 0;
    z = (z * 31 + k) >>> 0;
  }
  return a.toString(36) + z.toString(36);
};
function header(src) {
  const i = src.indexOf('/*'),
    j = src.indexOf('*/', i);
  if (i < 0 || j < 0 || !/^\s*\{/.test(src.slice(i + 2, j))) return null;
  const t = src
    .slice(i + 2, j)
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/,(\s*[}\]])/g, '$1')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ');
  try {
    return JSON.parse(t);
  } catch {
    try {
      return JSON.parse(t.replace(/\t/g, ' ').replace(/\r?\n/g, ' '));
    } catch {
      throw new Error('its settings header is not valid JSON');
    }
  }
}

/* Sizes of helper pictures: small sums such as "$WIDTH/2.0" or "max($WIDTH*0.25,1.0)". */
function sum(src, vars) {
  const t = String(src).match(/\$?[A-Za-z_]\w*|\d*\.?\d+(?:e[-+]?\d+)?|[-+*/(),]/gi) || [];
  let i = 0;
  const FN = {
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    min: Math.min,
    max: Math.max,
    abs: Math.abs,
    sqrt: Math.sqrt,
    pow: Math.pow,
    fmod: (a, z) => a % z,
  };
  const atom = () => {
    const q = t[i++];
    if (q === '(') {
      const v = add();
      i++;
      return v;
    }
    if (q === '-') return -atom();
    if (q === '+') return atom();
    if (/^[\d.]/.test(q || '')) return parseFloat(q);
    if (FN[q] && t[i] === '(') {
      i++;
      const a = [];
      while (i < t.length && t[i] !== ')') {
        a.push(add());
        if (t[i] === ',') i++;
      }
      i++;
      return FN[q](...a);
    }
    return +(vars[(q || '').replace('$', '')] ?? 0);
  };
  const mul = () => {
      let v = atom();
      while (t[i] === '*' || t[i] === '/') {
        const o = t[i++],
          w = atom();
        v = o === '*' ? v * w : v / (w || 1);
      }
      return v;
    },
    add = () => {
      let v = mul();
      while (t[i] === '+' || t[i] === '-') {
        const o = t[i++],
          w = mul();
        v = o === '+' ? v + w : v - w;
      }
      return v;
    };
  return add();
}

/* Read a plugin's text into an effect. */
export function parse(name, fs, vs = '') {
  fs = fs.replace(/^\uFEFF/, '');
  const toy = !/void\s+main\s*\(/.test(fs) && /void\s+mainImage\s*\(/.test(fs),
    H = header(fs) || (toy ? { INPUTS: [{ NAME: 'inputImage', TYPE: 'image' }] } : null);
  if (!H) throw new Error('it has no ISF header');
  const ins = (H.INPUTS || []).filter((q) => q && NAME.test(q.NAME) && q.NAME !== '__proto__'),
    p = [],
    decl = [],
    images = [],
    maps = [];
  for (const q of ins) {
    const k = q.NAME,
      l = String(
        q.LABEL ||
          k
            .replace(/_/g, ' ')
            .replace(/([a-z\d])([A-Z])/g, '$1 $2')
            .replace(/^./, (x) => x.toUpperCase()),
      ).slice(0, 60),
      D = q.DEFAULT,
      t = String(q.TYPE).toLowerCase();
    if (t === 'image') {
      images.push(k);
      if (!/^(inputImage|startImage)$/.test(k)) {
        p.push({ k, l, t: 'layer', d: '' });
        maps.push([k, (v) => v]);
      }
    } else if (t === 'audio' || t === 'audiofft') {
      images.push(k);
      p.push({ k, l, t: 'layer', audio: 1, d: '' });
    } else if (t === 'float') {
      const lo = num(q.MIN, Math.min(0, num(D, 0))),
        hi = Math.max(num(q.MAX, Math.max(1, num(D, 1))), lo + 1e-6),
        st = 10 ** Math.floor(Math.log10((hi - lo) / 100) + 1e-9);
      decl.push(`uniform float ${k};`);
      p.push(n(k, l, clamp(num(D, (lo + hi) / 2), lo, hi), { min: lo, max: hi, step: st, sl: 1 }));
      maps.push([k, (v) => v]);
    } else if (t === 'bool' || t === 'event') {
      decl.push(`uniform bool ${k};`);
      p.push(b(k, l, !!D && t === 'bool'));
      maps.push([k, (v) => (v ? 1 : 0)]);
    } else if (t === 'long') {
      decl.push(`uniform int ${k};`);
      const V = Array.isArray(q.VALUES) ? q.VALUES.map(Number) : null;
      if (V && V.length) {
        const L = (q.LABELS || V).map(String);
        p.push(
          e(
            k,
            l,
            V.map((v, i) => L[i] ?? String(v)),
            Math.max(0, V.indexOf(num(D, V[0]))),
          ),
        );
        maps.push([k, (v) => V[Math.round(v)] ?? V[0]]);
      } else {
        p.push(n(k, l, num(D, num(q.MIN, 0)), { min: num(q.MIN, 0), max: num(q.MAX, 100), step: 1, sl: 1 }));
        maps.push([k, (v) => Math.round(v)]);
      }
    } else if (t === 'color') {
      decl.push(`uniform vec4 ${k};`);
      const C = Array.isArray(D) ? [0, 1, 2, 3].map((i) => clamp(num(D[i], 1))) : [1, 1, 1, 1];
      p.push(c(k, l, C));
      maps.push([k, (v) => v]);
    } else if (t === 'point2d') {
      decl.push(`uniform vec2 ${k};`);
      const unit = Array.isArray(q.MAX) && q.MAX.every((x) => x <= 1),
        a = Array.isArray(D) ? D.map((x) => num(x, 0)) : [0, 0];
      p.push(
        unit
          ? pt(k, l, a[0] ?? 0.5, 1 - (a[1] ?? 0.5))
          : a[0] || a[1]
            ? pt(k, l, clamp(a[0] / 1920), 1 - clamp(a[1] / 1080))
            : pt(k, l),
      );
      maps.push([
        k,
        (v, X) => (unit ? [(v[0] - X.x) / X.W, 1 - (v[1] - X.y) / X.H] : [v[0] - X.x, X.H - (v[1] - X.y)]),
      ]);
    }
  }
  const passes = (Array.isArray(H.PASSES) && H.PASSES.length ? H.PASSES : [{}]).slice(0, 32).map((q) => ({
      target: NAME.test(q.TARGET || '') ? q.TARGET : '',
      w: q.WIDTH,
      h: q.HEIGHT,
      keep: !!q.PERSISTENT,
      deep: !!q.FLOAT,
    })),
    bufs = [...new Set(passes.map((q) => q.target).filter(Boolean))];
  for (const [k, q] of Object.entries(
    H.PERSISTENT_BUFFERS && !Array.isArray(H.PERSISTENT_BUFFERS)
      ? H.PERSISTENT_BUFFERS
      : Object.fromEntries((H.PERSISTENT_BUFFERS || []).map((x) => [x, {}])),
  ))
    for (const z of passes)
      if (z.target === k) {
        z.keep = true;
        z.w ??= q.WIDTH;
        z.h ??= q.HEIGHT;
        z.deep ||= !!q.FLOAT;
      }
  const extra = Object.keys(
      H.IMPORTED && !Array.isArray(H.IMPORTED)
        ? H.IMPORTED
        : Object.fromEntries((H.IMPORTED || []).map((x) => [x.NAME, 1])),
    ).filter((k) => NAME.test(k)),
    tex = [...new Set([...images, ...bufs, ...extra])];
  const body = fs.replace(/^\s*#version.*$/gm, '').replace(/^\s*precision\s+\w+\s+\w+\s*;/gm, '');
  return {
    name,
    H,
    p,
    maps,
    passes,
    images,
    audio: ins.filter((q) => /^audio/i.test(q.TYPE)).map((q) => [q.NAME, clamp(Math.round(num(q.MAX, 256)), 2, 1024)]),
    gen: !images.includes('inputImage') && !images.includes('startImage'),
    extra,
    src: (k) => sources(k, body, vs.replace(/^\uFEFF/, '').replace(/^\s*#version.*$/gm, ''), decl.join(''), tex, toy),
    credit: String(H.CREDIT || '').slice(0, 120),
    about: String(H.DESCRIPTION || '').slice(0, 300),
  };
}

const COMMON = `uniform int PASSINDEX,FRAMEINDEX; uniform vec2 RENDERSIZE; uniform float TIME,TIMEDELTA; uniform vec4 DATE;
`,
  VDEF = `void main(){ isf_vertShaderInit(); }`;
/* k = 3: modern shading language; k = 1: the old one, for plugins that use its words as names. */
function sources(k, fs, vs, decl, tex, toy) {
  const samp = tex
      .map((x) => `uniform sampler2D ${x}; uniform vec4 _${x}_imgRect; uniform vec2 _${x}_imgSize;`)
      .join(''),
    wrap = toy
      ? `\n#define iTime TIME\n#define iTimeDelta TIMEDELTA\n#define iFrame FRAMEINDEX\n#define iResolution vec3(RENDERSIZE,1.)\n#define iMouse vec4(0.)\n#define iDate DATE\n#define iChannel0 inputImage\n#define iChannel1 inputImage\n#define iChannel2 inputImage\n#define iChannel3 inputImage\n`
      : '',
    tail = toy
      ? `\nvoid main(){ vec4 q=vec4(0,0,0,1); mainImage(q,isf_FragNormCoord*RENDERSIZE); gl_FragColor=q; }`
      : '';
  if (k === 3) {
    const M = `#define IMG_NORM_PIXEL(i,p) texture(i,p)\n#define IMG_PIXEL(i,p) texture(i,(p)/vec2(textureSize(i,0)))\n#define IMG_THIS_PIXEL(i) texture(i,isf_FragNormCoord)\n#define IMG_THIS_NORM_PIXEL(i) texture(i,isf_FragNormCoord)\n#define IMG_SIZE(i) vec2(textureSize(i,0))\n#define texture2D texture\n#define texture2DLod textureLod\n#define texture2DRect(i,p) texture(i,(p)/vec2(textureSize(i,0)))\n#define vv_FragNormCoord isf_FragNormCoord\n#define vv_vertShaderInit isf_vertShaderInit\n`,
      P = `#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\n`;
    return [
      P +
        `layout(location=0) in vec2 isf_corner_; out vec2 isf_FragNormCoord;\n#define varying out\n#define attribute in\n` +
        M +
        COMMON +
        decl +
        samp +
        `\nvec4 position; void isf_vertShaderInit(){ gl_Position=vec4(isf_corner_*2.-1.,0.,1.); position=gl_Position; isf_FragNormCoord=isf_corner_; }\n` +
        (/void\s+main\s*\(/.test(vs) ? vs : VDEF),
      P +
        `in vec2 isf_FragNormCoord; out vec4 isf_Out;\n#define varying in\n#define gl_FragColor isf_Out\n` +
        M +
        COMMON +
        decl +
        samp +
        wrap +
        '\n' +
        fs +
        tail,
    ];
  }
  const Z = tex
      .map((x) => `uniform vec2 _sz_${x}; vec4 _px_${x}(vec2 p){ return texture2D(${x},p/_sz_${x}); }`)
      .join(''),
    fix = (s) =>
      s.replace(/\bIMG_PIXEL\s*\(\s*(\w+)\s*,/g, '_px_$1(').replace(/\bIMG_SIZE\s*\(\s*(\w+)\s*\)/g, '_sz_$1'),
    M = `#define IMG_NORM_PIXEL(i,p) texture2D(i,p)\n#define IMG_THIS_PIXEL(i) texture2D(i,isf_FragNormCoord)\n#define IMG_THIS_NORM_PIXEL(i) texture2D(i,isf_FragNormCoord)\n#define vv_FragNormCoord isf_FragNormCoord\n#define vv_vertShaderInit isf_vertShaderInit\n`,
    P = `precision highp float; precision highp int;\n`;
  return [
    P +
      `attribute vec2 isf_corner_; varying vec2 isf_FragNormCoord;\n` +
      M +
      COMMON +
      decl +
      samp +
      Z +
      `\nvec4 position; void isf_vertShaderInit(){ gl_Position=vec4(isf_corner_*2.-1.,0.,1.); position=gl_Position; isf_FragNormCoord=isf_corner_; }\n` +
      (/void\s+main\s*\(/.test(vs) ? fix(vs) : VDEF),
    P + `varying vec2 isf_FragNormCoord;\n` + M + COMMON + decl + samp + Z + wrap + '\n' + fix(fs) + tail,
  ];
}
/* Desktop shaders lean on habits that the browser's dialect refuses. The common ones can be put right automatically. */
function mend(src, msg) {
  let m = msg.match(/ERROR: 0:(\d+): '([^']*)' : (.*)/);
  if (!m) return null;
  const L = src.split('\n'),
    at = +m[1] - 1,
    line = L[at] || '',
    why = m[3];
  if (/built-in function cannot be redeclared/.test(why)) {
    const i = L.findIndex((l) => l.startsWith('precision'));
    L.splice(i + 1, 0, `#define ${m[2]} my_${m[2]}`);
    return L.join('\n');
  }
  if (/global variable initializers must be constant/.test(why)) {
    const g = line.match(/^(\s*)(?:const\s+)?(?:highp\s+|mediump\s+|lowp\s+)?(\w+)\s+(\w+)\s*=\s*([^;]+);(.*)$/);
    if (!g) return null;
    L[at] = `${g[1]}${g[2]} ${g[3]};${g[5]}`;
    return L.join('\n').replace(
      /(void\s+main\s*\([^)]*\)\s*\{)((?:\/\*g\*\/[^\n]*\/\*e\*\/)?)/,
      (_, a, z) => a + (z ? z.replace('/*e*/', `${g[3]}=${g[4]};/*e*/`) : `/*g*/${g[3]}=${g[4]};/*e*/`),
    );
  }
  if (/wrong operand types|cannot convert|not matching type|no matching overloaded/.test(why)) {
    const to = /uint/.test(why) ? '$1u' : '$1.0',
      f = line.replace(/(?<![\w.\[])(\d+)(?![\w.\]])/g, to);
    if (f === line) return null;
    L[at] = f;
    return L.join('\n');
  }
  return null;
}
/* Compile once; the version that worked is remembered. */
function program(G, d) {
  if (d.G === G) return d.bad ? null : G.prog(...d.good, true);
  const at = d.at?.G === G ? d.at : null;
  d.at = null;
  if (!at) d.bad = '';
  d.good = null;
  for (const k of [3, 1]) {
    if (at && at.k === 1 && k === 3) continue;
    let [vs, fs] = at && at.k === k ? at.s : d.src(k);
    for (let i = 0; i < 40; i++)
      try {
        const n = G.late,
          P = G.prog(vs, fs, true);
        if (G.late > n) {
          d.at = { G, k, s: [vs, fs] };
          return P;
        }
        d.G = G;
        d.good = [vs, fs];
        d.bad = '';
        d.k = k;
        return P;
      } catch (x) {
        const msg = String(x.message),
          z = k === 3 && mend(fs, msg);
        d.bad ||=
          msg
            .replace(/^shader: /, '')
            .split('\n')
            .find((l) => /ERROR/.test(l)) || msg.slice(0, 200);
        if (!z || z === fs) break;
        fs = z;
      }
  }
  d.G = G;
  return null;
}

const COPY_IN = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D A; void main(){ vec4 c=texture(A,vec2(uv.x,1.-uv.y)); o=c.a>1e-4?vec4(c.rgb/c.a,c.a):vec4(0); }`;
const COPY_OUT = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D A,Q; uniform float gen; void main(){ vec4 c=clamp(texture(A,vec2(uv.x,1.-uv.y)),0.,1.); if(gen>.5) c.a*=texture(Q,uv).a; o=vec4(c.rgb*c.a,c.a); }`;
const memory = new Map(); // pictures that a plugin carries from one frame to the next
function drop(G, m) {
  for (const r of m.bufs.values()) G.put(r);
  m.bufs.clear();
}

function run(d, G, F, v, env) {
  const P = program(G, d);
  if (!P) return F;
  const gl = G.gl,
    k = Math.min(1, G.max / Math.max(F.w / F.s, F.h / F.s)),
    W = Math.max(1, Math.round((F.w / F.s) * k)),
    H = Math.max(1, Math.round((F.h / F.s) * k)),
    X = { x: F.x, y: F.y, W: F.w / F.s, H: F.h / F.s };
  const first = G.rt(W, H, false),
    own = [first],
    extra = [];
  G.full(first, COPY_IN, { A: F.tex });
  const vals = {
      TIME: env.t,
      TIMEDELTA: 1 / env.C.fps,
      FRAMEINDEX: Math.round(env.t * env.C.fps),
      DATE: [2026, 1, 1, env.t],
    },
    pics = {};
  for (const [key, m] of d.maps) vals[key] = m(v[key], X);
  for (const key of d.images) {
    if (/^(inputImage|startImage)$/.test(key)) {
      pics[key] = first;
      continue;
    }
    const au = d.audio.find((a) => a[0] === key);
    if (au) {
      const N = au[1],
        s = /fft/i.test(d.H.INPUTS.find((q) => q.NAME === key).TYPE)
          ? env.spectrum(v[key], N)
          : env.waveform(v[key], N, 0.04).map((x) => x * 0.5 + 0.5),
        a = new Float32Array(N * 4);
      s.forEach((x, i) => a.set([x, x, x, 1], i * 4));
      const t = G.data(N, 1, a);
      extra.push(t);
      pics[key] = { tex: t, w: N, h: 1 };
      continue;
    }
    const M = v[key] && env.layer(v[key]);
    if (M) {
      const r = G.rt(M.w, M.h, false);
      G.full(r, COPY_IN, { A: M.tex });
      own.push(r);
      pics[key] = r;
      G.free(M);
    }
  }
  const lasting = d.passes.some((q) => q.keep),
    id = env.f.id;
  let m = null;
  if (lasting) {
    m = memory.get(id);
    if (!m || m.G !== G) memory.set(id, (m = { G, t: -1, bufs: new Map(), old: new Map(), W, H }));
    const dt = env.t - m.t;
    if (m.W !== W || m.H !== H || dt < -1e-6 || dt > 0.25) {
      drop(G, m);
      m.W = W;
      m.H = H;
    }
    m.t = env.t;
    if (memory.size > 12) {
      const [a, z] = memory.entries().next().value;
      if (a !== id) {
        drop(G, z);
        memory.delete(a);
      }
    }
  }
  if (m) for (const [t, r] of m.bufs) pics[t] = r;
  const sizes = { WIDTH: W, HEIGHT: H, ...Object.fromEntries(d.maps.map(([key]) => [key, +vals[key] || 0])) },
    temp = new Map();
  let out = null;
  gl.bindVertexArray(G.vao);
  d.passes.forEach((q, i) => {
    const w = clamp(Math.round(q.w == null ? W : sum(q.w, sizes)) || 1, 1, G.max),
      hh = clamp(Math.round(q.h == null ? H : sum(q.h, sizes)) || 1, 1, G.max),
      r = G.rt(w, hh, true, q.deep || G.deep);
    G.target(r);
    gl.useProgram(P.p);
    G.blend(null);
    const u = { ...vals, PASSINDEX: i, RENDERSIZE: [w, hh] };
    for (const key in P.u)
      if (P.u[key].unit >= 0) u[key] = pics[key]?.tex || G.clear;
      else if (key.startsWith('_sz_')) {
        const z = pics[key.slice(4)];
        u[key] = z ? [z.w, z.h] : [1, 1];
      } else if (/^_\w+_imgRect$/.test(key)) u[key] = [0, 0, 1, 1];
      else if (/^_\w+_imgSize$/.test(key)) {
        const z = pics[key.slice(1, -8)];
        u[key] = z ? [z.w, z.h] : [1, 1];
      }
    G.uniforms(P, u);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!q.target) {
      if (out) G.put(out);
      out = r;
      return;
    }
    if (q.keep) {
      const old = m.bufs.get(q.target);
      m.bufs.set(q.target, r);
      if (old) own.push(old);
    } else {
      const old = temp.get(q.target);
      if (old) own.push(old);
      temp.set(q.target, r);
    }
    pics[q.target] = r;
  });
  const last = out || pics[d.passes[d.passes.length - 1].target],
    o = G.rt(F.w, F.h, false);
  G.full(o, COPY_OUT, { A: last.tex, Q: F.tex, gen: d.gen ? 1 : 0 });
  if (out) G.put(out);
  for (const r of [...own, ...temp.values()]) G.put(r);
  for (const t of extra) gl.deleteTexture(t);
  const N = { ...F, tex: o.tex, rt: o };
  G.free(F);
  return N;
}

/* ---------- the list of installed plugins ---------- */
export const plugins = new Map(); // id -> { id, name, fs, vs }
export function install({ name, fs, vs = '', own }) {
  const id = 'isf-' + hash(fs + '\u0000' + vs);
  if (FX[id]) return FX[id];
  const d = parse(name, fs, vs);
  plugins.set(id, { id, name, fs, vs, ...(own ? { own } : 0) });
  FX[id] = { c: 'plug', n: name, p: d.p, far: 1, plugin: d, run: (G, F, v, env) => run(d, G, F, v, env) };
  return ready(id);
}
export function uninstall(id) {
  plugins.delete(id);
  delete FX[id];
}
/* Does it work on this computer? Returns what the graphics driver complained about, or ''. */
export const test = (G, id) => {
  const d = FX[id].plugin;
  program(G, d);
  return d.bad;
};
