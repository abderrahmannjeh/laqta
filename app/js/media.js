// Footage: importing files, decoding pictures, video frames and sound, fonts, LUTs, waveforms and spectrum.
import { S, bus, asset, srcTime, srcDur, hasAudio, visual, ev, comp, hold, cutsAt, heldAt } from './model.js';
import { FX } from './effects.js';
import { uid, clamp, lerp } from './util.js';

export const lib = () => import('../vendor/mediabunny.min.js'); // muxing and demuxing, loaded only when needed
const KIND = (f) =>
  /\.matte$/i.test(f.name)
    ? 'matte'
    : /\.seq$/i.test(f.name)
      ? 'seq'
      : /\.cube$/i.test(f.name)
        ? 'lut'
        : /\.(glb|gltf|obj)$/i.test(f.name)
          ? 'model'
          : /\.(ttf|otf|woff2?)$/i.test(f.name)
            ? 'font'
            : /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|svg|avif|bmp|tiff?|tga|psd|psb)$/i.test(f.name)
              ? 'image'
              : /^video\//.test(f.type) || /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(f.name)
                ? 'video'
                : /^audio\//.test(f.type) || /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i.test(f.name)
                  ? 'audio'
                  : null;
export const kindOf = KIND;
const RATE = 48000,
  MAX_AUDIO = 15 * 60;
const HAIR = 0.0015; // WebM rounds frame times to the millisecond; asking a hair later avoids getting the frame before

class Media {
  store = new Map(); // asset id -> { blob, url, bmp, tex, buf (AudioBuffer), peaks, rms, lut, thumb }
  vids = new Map(); // layer path -> live <video> used by the preview
  exact = null; // during export: layer path -> { tex, w, h }
  fontsRev = 0;
  fonts = new Map();
  loading = 0;

  get(id) {
    let q = this.store.get(id);
    if (!q) this.store.set(id, (q = {}));
    return q;
  }
  url(id) {
    const q = this.get(id);
    return (q.url ||= q.blob && URL.createObjectURL(q.blob));
  }
  busy(d) {
    this.loading += d;
    bus.emit('busy', this.loading);
  }

  /* ---------- import ---------- */
  async add(file, info) {
    const kind = KIND(file);
    if (!kind) throw new Error('type');
    const id = uid(),
      A = { id, kind, name: file.name, size: file.size, mime: file.type, ...info };
    this.store.set(id, { blob: file });
    this.busy(1);
    try {
      await this.probe(A);
      S.P.assets[id] = A;
      return A;
    } catch (e) {
      this.store.delete(id);
      throw e;
    } finally {
      this.busy(-1);
    }
  }
  async probe(A) {
    const q = this.get(A.id);
    if (A.kind === 'image') {
      await this.decodeImage(A);
      A.w = q.w;
      A.h = q.h;
    } else if (A.kind === 'video') await this.probeVideo(A);
    else if (A.kind === 'seq') await this.probeSeq(A);
    else if (A.kind === 'audio') {
      await this.decodeAudio(A);
      if (!q.buf) throw new Error('audio');
      A.dur = q.buf.duration;
      A.audio = true;
    } else if (A.kind === 'matte') q.matte = readMatte(await q.blob.arrayBuffer());
    else if (A.kind === 'model') {
      const { loadModel } = await import('./mesh.js');
      q.model = await loadModel(q.blob, A.name);
      A.anim = q.model.dur > 0;
    } else if (A.kind === 'lut') {
      q.lut = parseCube(await q.blob.text());
    } else if (A.kind === 'font') {
      A.family =
        A.name
          .replace(/\.[^.]+$/, '')
          .replace(/[^\p{L}\p{N} _-]/gu, ' ')
          .trim() || 'Font';
      await this.loadFile(A);
    }
  }
  /* After opening a project: rebuild everything that is not stored in it. */
  async revive(A, blob) {
    this.store.set(A.id, { blob });
    this.busy(1);
    try {
      await this.probe(A);
    } catch (e) {
      console.warn('asset', A.name, e);
      this.get(A.id).bad = true;
    } finally {
      this.busy(-1);
      bus.emit('frame');
    }
  }
  forget(id) {
    const q = this.store.get(id);
    if (q?.url) URL.revokeObjectURL(q.url);
    this.store.delete(id);
  }

  async decodeImage(A) {
    const q = this.get(A.id);
    let src;
    if (/svg/i.test(A.mime) || /\.svg$/i.test(A.name)) {
      const im = new Image();
      im.src = this.url(A.id);
      await im.decode();
      let w = im.naturalWidth || 512,
        h = im.naturalHeight || 512;
      const k = Math.min(4, 4096 / Math.max(w, h), Math.max(1, 1600 / Math.max(w, h)));
      src = document.createElement('canvas');
      src.width = Math.round(w * k);
      src.height = Math.round(h * k);
      src.getContext('2d').drawImage(im, 0, 0, src.width, src.height);
      q.w = w;
      q.h = h;
    } else {
      src = await picture(q.blob, A.name);
      q.w = src.width;
      q.h = src.height;
    }
    q.bmp = src;
    q.thumb = thumb(src, src.width, src.height);
  }
  image(id, G) {
    const q = this.get(id);
    if (!q.bmp) return null;
    if (!q.tex || q.G !== G) {
      let s = q.bmp;
      const k = G.max / Math.max(s.width, s.height);
      if (k < 1) {
        const c = document.createElement('canvas');
        c.width = Math.floor(s.width * k);
        c.height = Math.floor(s.height * k);
        c.getContext('2d').drawImage(s, 0, 0, c.width, c.height);
        s = c;
      }
      q.tex = G.texture();
      q.G = G;
      G.upload(q.tex, s, true);
      q.tw = s.width;
      q.th = s.height;
    }
    return { tex: q.tex, w: q.tw, h: q.th };
  }

  /* ---------- numbered pictures played as footage ---------- */
  async probeSeq(A) {
    const { unzip } = await import('./files.js'),
      q = this.get(A.id),
      m = await unzip(q.blob);
    q.frames = [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (!q.frames.length) throw new Error('empty');
    q.pics = new Map();
    const b = await this.pic(A, 0);
    A.w = b.width;
    A.h = b.height;
    A.fps ||= 30;
    A.frames = q.frames.length;
    A.dur = A.frames / A.fps;
    A.audio = false;
    q.thumb = thumb(b, b.width, b.height);
  }
  seqAt(A, t) {
    return clamp(Math.floor(t * A.fps + 1e-4), 0, (A.frames || 1) - 1);
  }
  async pic(A, i) {
    const q = this.get(A.id),
      P = q.pics;
    let p = P.get(i);
    if (p) {
      P.delete(i);
      P.set(i, p);
      return p.job;
    }
    p = { bmp: null };
    P.set(i, p);
    const keep = clamp(Math.floor(4e8 / ((A.w || 1920) * (A.h || 1080) * 4)), 4, 160);
    for (const [k, o] of P) {
      if (P.size <= keep) break;
      P.delete(k);
      o.gone = true;
      o.bmp?.close?.();
    }
    const [n, b] = q.frames[i];
    return (p.job = picture(b, n).then((x) => (p.bmp = x)));
  }
  seq(key, A, T, G, live) {
    const q = this.get(A.id);
    if (!q.frames) return null;
    const i = this.seqAt(A, T);
    let v = this.vids.get(key);
    if (!v || v.id !== A.id) {
      v?.el?.pause?.();
      this.vids.set(key, (v = { id: A.id, el: null, at: -1, seq: true }));
    }
    v.used = performance.now();
    if (!v.tex || v.G !== G) {
      v.tex = G.texture();
      v.G = G;
      v.at = -1;
    }
    if (v.at !== i) {
      const p = q.pics.get(i);
      if (p?.bmp) {
        G.upload(v.tex, p.bmp, true);
        v.at = i;
      } else
        this.pic(A, i).then(
          () => bus.emit('frame'),
          () => {},
        );
    }
    if (live)
      for (let k = 1; k < 5 && i + k < A.frames; k++) if (!q.pics.has(i + k)) this.pic(A, i + k).catch(() => {});
    return v.at >= 0 ? { tex: v.tex, w: A.w, h: A.h } : null;
  }

  /* ---------- video ---------- */
  async probeVideo(A) {
    const q = this.get(A.id),
      v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = this.url(A.id);
    await new Promise((ok, no) => {
      v.onloadeddata = ok;
      v.onerror = () => no(new Error('video'));
      setTimeout(() => no(new Error('timeout')), 20000);
    });
    A.w = v.videoWidth;
    A.h = v.videoHeight;
    A.dur = v.duration;
    if (!A.w) throw new Error('video');
    if (!Number.isFinite(A.dur)) {
      v.currentTime = 1e7;
      await new Promise((r) => {
        v.ontimeupdate = r;
        setTimeout(r, 3000);
      });
      A.dur = Number.isFinite(v.duration) ? v.duration : v.currentTime;
    } // streams recorded without a duration
    await seek(v, Math.min(A.dur * 0.1, 1));
    q.thumb = thumb(v, A.w, A.h);
    v.removeAttribute('src');
    v.load();
    try {
      // frame rate and sound track, when the browser can read them
      const M = await lib(),
        I = new M.Input({ source: new M.BlobSource(q.blob), formats: M.ALL_FORMATS }),
        t = await I.getPrimaryVideoTrack(),
        a = await I.getPrimaryAudioTrack();
      if (t) {
        const s = await t.computePacketStats(120);
        A.fps = Math.round(s.averagePacketRate * 1000) / 1000;
      }
      A.audio = !!a;
      I.dispose?.();
    } catch {
      A.audio = undefined;
    }
    if (A.audio !== false) {
      await this.decodeAudio(A);
      A.audio = !!q.buf;
    }
  }
  /* The frame a layer shows now. While paused, a seek is started and the picture is refreshed when it lands. */
  /* With frame blending on, a moment between two frames shows both, weighted. */
  video(key, L, C, t, G, V) {
    const s = srcTime(L, C, t);
    if (!L.fb || (V.playing && !this.exact)) return this.shown(key, L, s, G, V);
    const A = asset(L.src),
      f = A?.fps || 30,
      x = Math.max(0, s) * f,
      i = Math.floor(x + 1e-3),
      u = x - i,
      a = this.shown(key, L, i / f, G, V);
    if (u < 0.02 || (i + 1) / f > (A?.dur || 0) - 0.5 / f) return a;
    const b = this.shown(key + '#b', L, (i + 1) / f, G, V);
    return a && b ? { ...a, next: b.tex, mix: u, pair: L.fb === 2 ? key + '|' + L.src + '|' + i : '' } : a || b;
  }
  shown(key, L, s, G, V) {
    if (this.exact) return this.exact.get(key) || null;
    const A = asset(L.src);
    if (!A || !this.get(A.id).blob) return null;
    if (A.kind === 'seq') return this.seq(key, A, clamp(s + HAIR, 0, A.dur), G, V.playing);
    let v = this.vids.get(key);
    if (!v || v.id !== A.id) {
      v?.el?.pause();
      const el = document.createElement('video');
      el.muted = true;
      el.playsInline = true;
      el.preload = 'auto';
      el.src = this.url(A.id);
      v = { el, id: A.id, fresh: false, want: -1 };
      this.vids.set(key, v);
      el.onloadeddata = el.onseeked = () => {
        v.fresh = true;
        if (v.next !== undefined && Math.abs(v.next - el.currentTime) > 0.002) {
          const n = v.next;
          v.next = undefined;
          el.currentTime = n;
        }
        bus.emit('frame');
      };
    }
    const el = v.el,
      T = clamp(s + HAIR, 0, Math.max(A.dur - 0.002, 0)),
      rate = (L.speed ?? 100) / 100,
      live = V.playing && !L.rev && !L.remap && rate >= 0.0625 && rate <= 8;
    v.used = performance.now();
    if (live) {
      el.playbackRate = rate;
      if (Math.abs(el.currentTime - T) > 0.16 * Math.max(rate, 1) && !el.seeking) el.currentTime = T;
      if (el.paused) el.play().catch(() => {});
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(v.want - T) > 1e-4) {
        v.want = T;
        if (el.seeking) v.next = T;
        else el.currentTime = T;
      }
    }
    if (!v.tex || v.G !== G) {
      v.tex = G.texture();
      v.G = G;
      v.ok = false;
      v.fresh = el.readyState >= 2;
    }
    if (el.readyState >= 2 && (live || v.fresh)) {
      try {
        G.upload(v.tex, el);
        v.ok = true;
        v.fresh = false;
      } catch {
        /* frame not ready */
      }
    }
    return v.ok ? { tex: v.tex, w: A.w, h: A.h } : null;
  }
  pauseAll() {
    for (const v of this.vids.values()) if (v.el && !v.el.paused) v.el.pause();
  }
  dropVideos() {
    for (const v of this.vids.values()) {
      if (!v.el) continue;
      v.el.pause();
      v.el.removeAttribute('src');
      v.el.load();
    }
    this.vids.clear();
  }

  /* ---------- export: the exact frame, decoded in order ----------
     The decoder works ahead of the renderer, so it is told every moment it will be asked for before the first frame is drawn. */
  walk(C, now, f, path = '', guard = 0) {
    const solo = C.layers.some((l) => l.solo),
      mattes = new Set(C.layers.map((l) => l.matte?.id).filter(Boolean));
    const held = new Set(cutsAt(C, now).flatMap((l) => [l.a, l.b])),
      pz = heldAt(C, now);
    C.layers.forEach((L, i) => {
      if (
        !held.has(L.id) &&
        (!((L.on && (!solo || L.solo)) || mattes.has(L.id)) || now < L.ip - 1e-6 || now >= L.op - 1e-6)
      )
        return;
      const K = L.type === 'comp' && S.P.comps[L.src],
        at = pz && i > pz.i ? pz.t : now,
        t = held.has(L.id) ? hold(L, C, at) : at;
      if (K && guard < 12) {
        const s = srcTime(L, C, t);
        if (s >= 0 && s < K.dur) this.walk(K, s, f, path + L.id + '/', guard + 1);
      } else if (L.type === 'video' && asset(L.src) && this.get(L.src).blob) f(path + L.id, L, C, t);
    });
  }
  plan(C, times) {
    const m = new Map();
    for (const t of times) this.walk(C, t, (key, L, K, q) => this.note(m, key, L, K, q));
    return m;
  }
  note(m, key, L, C, t) {
    const A = asset(L.src),
      s = srcTime(L, C, t),
      add = (k, x) => {
        let e = m.get(k);
        if (!e) m.set(k, (e = { A, ts: [] }));
        e.ts.push(clamp(x + HAIR, 0, Math.max(A.dur - 0.002, 0)));
      };
    if (L.fb) {
      const f = A.fps || 30,
        i = Math.floor(Math.max(0, s) * f + 1e-3);
      add(key, i / f);
      add(key + '#b', (i + 1) / f);
    } else add(key, s);
    return m;
  }
  both(jobs) {
    return (key, L) => {
      jobs.push(this.fetch(key));
      if (L.fb) jobs.push(this.fetch(key + '#b'));
    };
  }
  startExact(G, plan) {
    this.pauseAll();
    this.exact = new Map();
    this.readers = new Map();
    this.planned = plan;
    this.EG = G;
  }
  async endExact() {
    for (const r of this.readers?.values() || []) (await r).close();
    this.exact = this.readers = this.planned = null;
    bus.emit('frame');
  }
  /* The same for one layer on its own, whatever it is made of. */
  one(L, C, t, f) {
    if (L.type === 'video') {
      if (asset(L.src) && this.get(L.src).blob) f(L.id, L, C, t);
    } else if (L.type === 'comp') {
      const K = S.P.comps[L.src],
        s = srcTime(L, C, t);
      if (K && s >= 0 && s < K.dur) this.walk(K, s, f, L.id + '/');
    }
  }
  planOne(L, C, times) {
    const m = new Map();
    for (const t of times) this.one(L, C, t, (key, l, k, q) => this.note(m, key, l, k, q));
    return m;
  }
  async prepareOne(L, C, t) {
    const jobs = [];
    this.one(L, C, t, this.both(jobs));
    await Promise.all(jobs);
  }
  async prepare(C, t) {
    const jobs = [];
    this.walk(C, t, this.both(jobs));
    await Promise.all(jobs);
  }
  async fetch(key) {
    const p = this.planned.get(key);
    if (!p) return null;
    let r = this.readers.get(key);
    if (!r)
      this.readers.set(
        key,
        (r =
          p.A.kind === 'seq' ? this.seqReader(p.A, p.ts) : reader(this.get(p.A.id).blob, this.url(p.A.id), p.A, p.ts)),
      );
    const src = await (await r).next();
    if (!src) return null;
    let e = this.exact.get(key);
    if (!e) this.exact.set(key, (e = { tex: this.EG.texture() }));
    this.EG.upload(e.tex, src);
    e.w = p.A.w;
    e.h = p.A.h;
    return src;
  }

  seqReader(A, ts) {
    let n = 0;
    return {
      next: () => {
        const k = n++;
        if (k + 1 < ts.length) this.pic(A, this.seqAt(A, ts[k + 1])).catch(() => {});
        return this.pic(A, this.seqAt(A, ts[k]));
      },
      close() {},
    };
  }

  /* ---------- sound ---------- */
  async decodeAudio(A) {
    const q = this.get(A.id);
    let buf = null;
    if (q.blob.size < 12e7)
      try {
        buf = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await q.blob.arrayBuffer());
      } catch {
        /* try the demuxer */
      }
    if (!buf)
      try {
        const M = await lib(),
          I = new M.Input({ source: new M.BlobSource(q.blob), formats: M.ALL_FORMATS }),
          t = await I.getPrimaryAudioTrack();
        if (!t) return;
        const rate = await t.getSampleRate(),
          ch = Math.min(2, await t.getNumberOfChannels()),
          len = Math.min(await t.computeDuration(), MAX_AUDIO),
          out = new AudioBuffer({ length: Math.max(1, Math.ceil(len * rate)), numberOfChannels: ch, sampleRate: rate });
        for await (const { buffer, timestamp } of new M.AudioBufferSink(t).buffers(0, len)) {
          const at = Math.max(0, Math.round(timestamp * rate));
          for (let c = 0; c < ch; c++) {
            const d = buffer.getChannelData(c),
              n = Math.min(d.length, out.length - at);
            if (n > 0) out.copyToChannel(n < d.length ? d.subarray(0, n) : d, c, at);
          }
        }
        buf = out;
      } catch (e) {
        console.warn('audio', e);
      }
    if (!buf) return;
    q.buf = buf;
    const N = Math.ceil(buf.duration * 200),
      pk = (q.peaks = new Float32Array(N)),
      rm = (q.rms = new Float32Array(N)),
      w = buf.sampleRate / 200;
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < N; i++) {
        let m = 0,
          s = 0;
        const a = Math.floor(i * w),
          b = Math.min(d.length, Math.floor(a + w));
        for (let j = a; j < b; j++) {
          const x = d[j];
          if (x > m) m = x;
          else if (-x > m) m = -x;
          s += x * x;
        }
        if (m > pk[i]) pk[i] = m;
        rm[i] += Math.sqrt(s / Math.max(b - a, 1)) / buf.numberOfChannels;
      }
    }
  }
  /* Follow nested compositions down to the first real sound at time t. */
  sound(L, C, t, g = 0) {
    if (!L || !L.on || t < L.ip || t >= L.op) return null;
    const s = srcTime(L, C, t);
    if (L.type === 'comp') {
      const K = S.P.comps[L.src];
      if (!K || g > 8) return null;
      for (const l of K.layers) {
        const r = this.sound(l, K, s, g + 1);
        if (r) return r;
      }
      return null;
    }
    const q = this.get(L.src);
    return q.buf ? { q, s } : null;
  }
  level(L, t) {
    const r = L && this.sound(L, comp(), t);
    if (!r) return 0;
    const i = r.s * 200,
      a = r.q.rms;
    if (i < 0 || i >= a.length) return 0;
    let m = 0;
    for (let k = -4; k <= 4; k++) m += (a[Math.floor(i) + k] || 0) * (5 - Math.abs(k));
    return Math.min(1, (m / 25) * 3.2);
  }
  spectrum(L, C, t, n) {
    const out = new Float32Array(n),
      src = L || C.layers.find((l) => hasAudio(l) && l.on),
      r = src && this.sound(src, C, t);
    if (!r) return out;
    const N = 4096,
      d = r.q.buf.getChannelData(0),
      sr = r.q.buf.sampleRate,
      a = Math.round(r.s * sr) - N / 2,
      re = new Float32Array(N),
      im = new Float32Array(N);
    for (let i = 0; i < N; i++) re[i] = (d[a + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
    fft(re, im);
    const f0 = 45,
      f1 = 14000;
    for (let b = 0; b < n; b++) {
      const lo = ((f0 * (f1 / f0) ** (b / n)) / sr) * N,
        hi = Math.max(((f0 * (f1 / f0) ** ((b + 1) / n)) / sr) * N, lo + 1);
      let m = 0;
      for (let k = Math.floor(lo); k < hi; k++) m = Math.max(m, Math.hypot(re[k], im[k]));
      const db = 20 * Math.log10(m / (N / 4) + 1e-7) + (8 * b) / n;
      out[b] = clamp((db + 62) / 58) ** 1.4;
    }
    return out;
  }

  /* The sound around time t as n samples between -1 and 1. */
  waveform(L, C, t, n, dur) {
    const out = new Float32Array(n),
      src = L || C.layers.find((l) => hasAudio(l) && l.on),
      r = src && this.sound(src, C, t);
    if (!r) return out;
    const d = r.q.buf.getChannelData(0),
      sr = r.q.buf.sampleRate,
      st = (dur * sr) / n,
      a = (r.s - dur / 2) * sr;
    for (let i = 0; i < n; i++) {
      const p = a + i * st,
        j = Math.floor(p),
        u = p - j;
      out[i] = clamp(((d[j] || 0) * (1 - u) + (d[j + 1] || 0) * u) * 1.6, -1, 1);
    }
    return out;
  }

  /* ---------- fonts and LUTs ---------- */
  async loadFile(A) {
    const f = new FontFace(A.family, await this.get(A.id).blob.arrayBuffer());
    await f.load();
    document.fonts.add(f);
    this.fonts.set(A.family, Promise.resolve());
    this.fontsRev++;
    bus.emit('fonts');
  }
  font(family, weight = 700, sample = 'أبجد Abc') {
    const k = family + weight;
    if ((this.fonts.has(family) && !FONTS.includes(family)) || this.fonts.has(k))
      return this.fonts.get(k) || Promise.resolve();
    if (FONTS.includes(family) && !globalThis.laqtaDesk && !document.querySelector(`link[data-f="${family}"]`)) {
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.dataset.f = family;
      l.href = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${WEIGHTS[family] || '400;700'}&display=swap`;
      const p = new Promise((r) => {
        l.onload = l.onerror = r;
        setTimeout(r, 8000);
      });
      document.head.append(l);
      this.fonts.set('@' + family, p);
    }
    const p = (this.fonts.get('@' + family) || Promise.resolve())
      .then(() => document.fonts.load(`${weight} 40px "${family}"`, sample))
      .catch(() => {})
      .then(() => {
        this.fontsRev++;
        bus.emit('fonts');
      });
    this.fonts.set(k, p);
    return p;
  }
  /* Every font the project uses; the export waits for them. */
  allFonts() {
    const j = [];
    for (const C of Object.values(S.P.comps))
      for (const L of C.layers) if (L.tx) j.push(this.font(L.tx.font, L.tx.weight, String(L.p.text.v) + 'أبجد Abc'));
    return Promise.all(j);
  }
  lut(id, G) {
    const q = this.get(id);
    if (!q.lut) return null;
    if (!q.tex || q.G !== G) {
      const gl = G.gl,
        n = q.lut.n,
        t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_3D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, n, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, q.lut.d);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
        gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
      q.tex = t;
      q.G = G;
    }
    return { tex: q.tex, n: q.lut.n };
  }
  resetGL() {
    for (const q of this.store.values()) {
      q.tex = null;
      if (q.model) for (const p of q.model.prims) p.mat.G = null;
    }
    for (const v of this.vids.values()) v.tex = null;
  }
}
export const media = new Media();
/* Cut-outs of the roto brush: one small run-length mask per source frame, kept as a file of the project. */
export function writeMatte(M) {
  const keys = [...M.f.keys()].sort((a, b) => a - b),
    n = keys.reduce((s, k) => s + M.f.get(k).length + 8, 12),
    b = new Uint8Array(n),
    d = new DataView(b.buffer);
  d.setUint32(0, 0x3154414d, true);
  d.setUint16(4, M.w, true);
  d.setUint16(6, M.h, true);
  d.setUint32(8, keys.length, true);
  let o = 12;
  for (const k of keys) {
    const m = M.f.get(k);
    d.setInt32(o, k, true);
    d.setUint32(o + 4, m.length, true);
    b.set(m, o + 8);
    o += 8 + m.length;
  }
  return new Blob([b], { type: 'application/octet-stream' });
}
function readMatte(buf) {
  const d = new DataView(buf);
  if (d.getUint32(0, true) !== 0x3154414d) throw new Error('matte');
  const M = { w: d.getUint16(4, true), h: d.getUint16(6, true), f: new Map() };
  let o = 12;
  for (let i = d.getUint32(8, true); i > 0; i--) {
    const k = d.getInt32(o, true),
      n = d.getUint32(o + 4, true);
    M.f.set(k, new Uint8Array(buf, o + 8, n));
    o += 8 + n;
  }
  return M;
}

const seek = (v, t) =>
  new Promise((r) => {
    if (Math.abs(v.currentTime - t) < 1e-3 && v.readyState >= 2) return r();
    const f = () => {
      v.removeEventListener('seeked', f);
      r();
    };
    v.addEventListener('seeked', f);
    v.currentTime = t;
    setTimeout(f, 4000);
  });
/* Decode a still. The browser knows the web formats; TIFF, TGA and Photoshop files get their own small readers. */
export async function picture(blob, name = '') {
  if (/\.tiff?$/i.test(name) || /tiff/.test(blob.type)) {
    const U = await import('../vendor/tiff.min.js'),
      b = await blob.arrayBuffer(),
      I = U.decode(b),
      p = I.reduce((a, c) => ((c.t256?.[0] || 0) > (a.t256?.[0] || 0) ? c : a), I[0]);
    U.decodeImage(b, p);
    return createImageBitmap(new ImageData(new Uint8ClampedArray(U.toRGBA8(p).buffer), p.width, p.height), {
      premultiplyAlpha: 'premultiply',
    });
  }
  if (/\.tga$/i.test(name))
    return createImageBitmap(tga(new Uint8Array(await blob.arrayBuffer())), { premultiplyAlpha: 'premultiply' });
  if (/\.ps[db]$/i.test(name)) {
    const { loadPsd } = await import('./psd.js'),
      P = await loadPsd(blob, true);
    if (!P.canvas) throw new Error('empty');
    return createImageBitmap(P.canvas, { premultiplyAlpha: 'premultiply' });
  }
  return createImageBitmap(blob, { premultiplyAlpha: 'premultiply' });
}
function tga(b) {
  const id = b[0],
    map = b[1],
    type = b[2],
    w = b[12] | (b[13] << 8),
    h = b[14] | (b[15] << 8),
    bits = b[16],
    up = !(b[17] & 32),
    S = bits >> 3,
    ms = (b[7] + 7) >> 3;
  let p = 18 + id;
  const pal = p;
  if (map) p += (b[5] | (b[6] << 8)) * ms;
  if (!w || !h || ![1, 2, 3, 9, 10, 11].includes(type)) throw new Error('tga');
  const I = new ImageData(w, h),
    D = I.data,
    grey = type === 3 || type === 11;
  const put = (i, o) => {
    let s = S;
    if (type === 1 || type === 9) {
      o = pal + b[o] * ms;
      s = ms;
    }
    const y = Math.floor(i / w),
      k = ((up ? h - 1 - y : y) * w + (i % w)) * 4;
    if (grey) {
      D[k] = D[k + 1] = D[k + 2] = b[o];
      D[k + 3] = 255;
    } else if (s === 2) {
      const v = b[o] | (b[o + 1] << 8);
      D[k] = (((v >> 10) & 31) * 255) / 31;
      D[k + 1] = (((v >> 5) & 31) * 255) / 31;
      D[k + 2] = ((v & 31) * 255) / 31;
      D[k + 3] = 255;
    } else {
      D[k] = b[o + 2];
      D[k + 1] = b[o + 1];
      D[k + 2] = b[o];
      D[k + 3] = s === 4 ? b[o + 3] : 255;
    }
  };
  const N = w * h;
  if (type < 9) for (let i = 0; i < N; i++, p += S) put(i, p);
  else
    for (let i = 0; i < N;) {
      const c = b[p++],
        n = (c & 127) + 1;
      if (c & 128) {
        for (let j = 0; j < n && i < N; j++) put(i++, p);
        p += S;
      } else for (let j = 0; j < n && i < N; j++, p += S) put(i++, p);
    }
  return I;
}
function thumb(src, w, h) {
  const c = document.createElement('canvas'),
    k = 160 / Math.max(w, h);
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.7);
}

/* Frame-accurate reader: the demuxer when the codec can be decoded, a seeking <video> otherwise. */
async function reader(blob, url, A, ts) {
  try {
    const M = await lib(),
      I = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS }),
      t = await I.getPrimaryVideoTrack();
    if (!t || !(await t.canDecode())) throw new Error('codec');
    const first = await t.getFirstTimestamp(),
      it = new M.CanvasSink(t, { poolSize: 3, alpha: /webm/i.test(A.mime) }).canvasesAtTimestamps(
        ts.map((x) => x + first),
      );
    let cur = null;
    return {
      async next() {
        const r = await it.next();
        return (cur = r.value?.canvas || cur);
      },
      close() {
        it.return?.().catch?.(() => {});
        I.dispose?.();
      },
    };
  } catch {
    const v = document.createElement('video');
    let i = 0;
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = url;
    await new Promise((r) => {
      v.onloadeddata = r;
      v.onerror = r;
    });
    return {
      async next() {
        await seek(v, ts[Math.min(i++, ts.length - 1)]);
        return v.readyState >= 2 ? v : null;
      },
      close() {
        v.removeAttribute('src');
        v.load();
      },
    };
  }
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let l = 2; l <= n; l <<= 1) {
    const a = (-2 * Math.PI) / l,
      wr = Math.cos(a),
      wi = Math.sin(a);
    for (let i = 0; i < n; i += l) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < l / 2; k++) {
        const p = i + k,
          q = p + l / 2,
          xr = re[q] * cr - im[q] * ci,
          xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr;
        im[q] = im[p] - xi;
        re[p] += xr;
        im[p] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
function parseCube(txt) {
  let n = 0,
    lo = [0, 0, 0],
    hi = [1, 1, 1];
  const v = [];
  for (const l of txt.split(/\r?\n/)) {
    const s = l.trim();
    if (!s || s[0] === '#') continue;
    const p = s.split(/\s+/);
    if (p[0] === 'LUT_3D_SIZE') n = +p[1];
    else if (p[0] === 'DOMAIN_MIN') lo = p.slice(1).map(Number);
    else if (p[0] === 'DOMAIN_MAX') hi = p.slice(1).map(Number);
    else if (/^[-+.\d]/.test(p[0]) && p.length >= 3) v.push(+p[0], +p[1], +p[2]);
  }
  if (!n || n > 129 || v.length < n * n * n * 3) throw new Error('cube');
  const d = new Uint8Array(n * n * n * 4);
  for (let i = 0; i < n * n * n; i++) {
    for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.round(clamp((v[i * 3 + c] - lo[c]) / (hi[c] - lo[c] || 1)) * 255);
    d[i * 4 + 3] = 255;
  }
  return { n, d };
}

/* ---------- the sound graph, shared by the preview (AudioContext) and the export (OfflineAudioContext) ---------- */
const reversed = new WeakMap();
function flip(ctx, b) {
  let r = reversed.get(b);
  if (!r) {
    r = new AudioBuffer({ length: b.length, numberOfChannels: b.numberOfChannels, sampleRate: b.sampleRate });
    for (let c = 0; c < b.numberOfChannels; c++) r.copyToChannel(b.getChannelData(c).slice().reverse(), c);
    reversed.set(b, r);
  }
  return r;
}
/* Schedule composition C from time t0 to t1, starting at context time `at`. Returns the started sources. */
export function schedule(ctx, C, t0, t1, at, dest, depth = 0) {
  const nodes = [],
    solo = C.layers.some((l) => l.solo);
  for (const L of C.layers) {
    if (!hasAudio(L) || !L.on || L.mute || (solo && !L.solo) || L.remap) continue;
    const a = Math.max(L.ip, t0),
      b = Math.min(L.op, t1),
      rate = (L.speed ?? 100) / 100;
    if (b - a < 0.001 || rate <= 0) continue;
    const g0 = ctx.createGain();
    g0.connect(dest);
    const P = L.p.level,
      lv = (t) => Math.max(0, ev(P, t - L.st, L, C, 'level') / 100),
      when = (t) => at + (t - t0);
    if (P.k || P.x) {
      const N = Math.min(6000, Math.max(2, Math.ceil((b - a) * 40))),
        cv = new Float32Array(N);
      for (let i = 0; i < N; i++) cv[i] = lv(lerp(a, b, i / (N - 1)));
      g0.gain.setValueCurveAtTime(cv, Math.max(when(a), 0), b - a - 0.0005);
    } else g0.gain.value = lv(a);
    const g = chain(ctx, L, C, a, b, when, g0, nodes);
    if (L.type === 'comp') {
      const K = S.P.comps[L.src];
      if (!K || depth > 8 || L.rev || Math.abs(rate - 1) > 1e-6) continue;
      const s = srcTime(L, C, a),
        e = Math.min(K.dur, s + b - a);
      if (e > Math.max(s, 0))
        nodes.push(...schedule(ctx, K, Math.max(s, 0), e, when(a) + Math.max(-s, 0), g, depth + 1));
      continue;
    }
    const q = media.get(L.src);
    if (!q.buf) continue;
    let s = srcTime(L, C, a),
      wait = 0;
    const D = q.buf.duration,
      src = ctx.createBufferSource();
    src.buffer = L.rev ? flip(ctx, q.buf) : q.buf;
    src.playbackRate.value = rate;
    if (L.rev) s = srcDur(L) - s;
    if (s < 0) {
      wait = -s / rate;
      s = 0;
    }
    if (s >= D || wait >= b - a) continue;
    src.connect(g);
    src.start(Math.max(when(a) + wait, 0), s, (b - a - wait) * rate);
    nodes.push(src);
  }
  return nodes;
}

/* The layer's sound effects, first to last, ending in `out`. Returns the node its sound should be sent to. */
function chain(ctx, L, C, a, b, when, out, nodes) {
  const list = L.fx.filter((f) => f.on && FX[f.type]?.audio);
  if (!list.length) return out;
  const inp = ctx.createGain();
  let q = inp;
  for (const f of list) {
    const defs = FX[f.type].p,
      at = (k, t) => +ev(f.p[k], t - L.st, L, C, `fx:${f.id}:${k}`),
      x = {
        start: when(a),
        len: b - a,
        v: (k) => {
          const v = ev(f.p[k], a - L.st, L, C, `fx:${f.id}:${k}`);
          return typeof v === 'boolean' ? v : +v;
        },
        run: (o) => {
          o.start(Math.max(when(a), 0));
          o.stop(Math.max(when(b), 0.001));
          nodes.push(o);
        },
        bind: (p, k, m = (v) => v) => {
          const P = f.p[k];
          if (P.k || P.x) {
            const N = Math.min(4000, Math.max(2, Math.ceil((b - a) * 30))),
              cv = new Float32Array(N);
            for (let i = 0; i < N; i++) cv[i] = m(at(k, lerp(a, b, i / (N - 1))));
            p.setValueCurveAtTime(cv, Math.max(when(a), 0), Math.max(b - a - 0.0005, 0.001));
          } else p.value = m(at(k, a));
        },
      };
    if (!defs) continue;
    try {
      q = FX[f.type].audio(ctx, q, x);
    } catch (e) {
      console.warn(f.type, e);
    }
  }
  q.connect(out);
  return inp;
}

/* Fonts offered in the text panel (Google Fonts, loaded on demand). */
export const FONTS = [
  'Inter',
  'Montserrat',
  'Poppins',
  'Barlow',
  'Oswald',
  'Bebas Neue',
  'Anton',
  'Archivo Black',
  'Space Grotesk',
  'Playfair Display',
  'DM Serif Display',
  'Roboto Mono',
  'Pacifico',
  'Permanent Marker',
  'Cinzel',
  'Cormorant Garamond',
  'Abril Fatface',
  'Orbitron',
  'Special Elite',
  'Great Vibes',
  'Bangers',
  'Creepster',
  'Monoton',
  'Press Start 2P',
  'Rye',
  'Lalezar',
  'Cairo',
  'Tajawal',
  'Almarai',
  'Changa',
  'El Messiri',
  'Reem Kufi',
  'Rakkas',
  'Amiri',
  'Aref Ruqaa',
  'Noto Kufi Arabic',
  'Noto Naskh Arabic',
  'IBM Plex Sans Arabic',
  'Readex Pro',
  'Marhey',
  'Lemonada',
  'Markazi Text',
  'Gulzar',
  'Blaka',
];
export const WEIGHTS = {
  Cairo: '400;700;900',
  Tajawal: '400;700;900',
  Almarai: '400;700;800',
  Changa: '400;700;800',
  Lalezar: '400',
  Rakkas: '400',
  Gulzar: '400',
  Blaka: '400',
  'Bebas Neue': '400',
  Anton: '400',
  'Archivo Black': '400',
  'DM Serif Display': '400',
  Pacifico: '400',
  'Permanent Marker': '400',
  Cinzel: '400;700;900',
  Orbitron: '400;700;900',
  'Abril Fatface': '400',
  'Special Elite': '400',
  'Great Vibes': '400',
  Bangers: '400',
  Creepster: '400',
  Monoton: '400',
  'Press Start 2P': '400',
  Rye: '400',
  Inter: '400;700;900',
  Montserrat: '400;700;900',
  Poppins: '400;700;900',
  Barlow: '400;700;900',
  'Noto Kufi Arabic': '400;700;900',
  'Playfair Display': '400;700;900',
  'IBM Plex Sans Arabic': '400;600;700',
  'Readex Pro': '400;600;700',
};
