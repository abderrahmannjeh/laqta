// Playback against the audio clock, and frame-by-frame export to MP4, WebM, GIF, PNG and WAV.
import { desk } from './desk.js';
import { S, bus, comp, eye3 } from './model.js';
import { media, lib, schedule } from './media.js';
import { clamp, snapT } from './util.js';
import { zip } from './files.js';
import { T } from './text.js';

export const range = (C) => (C.wa ? [clamp(C.wa[0], 0, C.dur), clamp(C.wa[1], 0, C.dur)] : [0, C.dur]);

/* ---------- playback ---------- */
let ac = null,
  out = null,
  nodes = [],
  base = 0,
  clock = 0,
  raf = 0;
export const player = { playing: false, loop: true, volume: 1, slow: 1, span: null };
const span = (C) => player.span || range(C); // a preview may hold only a part of the work area
export function setVolume(v) {
  player.volume = v;
  if (out) out.gain.value = v;
}
function begin(t) {
  for (const n of nodes)
    try {
      n.stop();
    } catch {
      /* not started */
    }
  const C = comp(),
    [, b] = span(C),
    at = ac.currentTime + 0.05;
  nodes = schedule(ac, C, t, Math.max(b, t + 0.01), at, out);
  base = t;
  clock = performance.now() + 50;
}
export async function play() {
  if (player.playing) return;
  const C = comp(),
    [a, b] = span(C);
  let t = S.time;
  if (t < a - 1e-6 || t >= b - 1.5 / C.fps) t = a;
  ac ||= new (window.AudioContext || window.webkitAudioContext)();
  if (!out) {
    out = ac.createGain();
    out.connect(ac.destination);
    out.gain.value = player.volume;
  }
  player.playing = true;
  bus.emit('play');
  await Promise.race([ac.resume().catch(() => {}), new Promise((r) => setTimeout(r, 300))]);
  if (!player.playing) return;
  begin(t);
  let last = performance.now(),
    avg = 0;
  player.slow = 1;
  const tick = (now) => {
    if (!player.playing) return;
    raf = requestAnimationFrame(tick);
    const C = comp(),
      [a, b] = span(C);
    let t = base + Math.max(0, performance.now() - clock) / 1000;
    avg = avg * 0.9 + (now - last) * 0.1;
    last = now;
    const want = Math.max(1000 / C.fps, 16.7);
    if (avg > want * 1.5 && player.slow > 0.3) {
      player.slow *= 0.8;
      avg = want;
    } // too slow: draw smaller until paused
    if (t >= b - 1e-4) {
      if (!player.loop) {
        S.time = Math.max(a, b - 1 / C.fps);
        return pause();
      }
      begin(a);
      t = a;
    }
    t = Math.floor(t * C.fps + 1e-4) / C.fps;
    if (t !== S.time) {
      S.time = t;
      bus.emit('time');
    }
  };
  raf = requestAnimationFrame(tick);
}
export function pause() {
  player.span = null;
  if (!player.playing) return;
  player.playing = false;
  cancelAnimationFrame(raf);
  for (const n of nodes)
    try {
      n.stop();
    } catch {
      /* ended */
    }
  nodes = [];
  media.pauseAll();
  player.slow = 1;
  S.time = snapT(S.time, comp().fps);
  bus.emit('play');
  bus.emit('time');
}
export const toggle = () => (player.playing ? pause() : play());
export function seek(t) {
  const C = comp();
  S.time = clamp(snapT(t, C.fps), 0, Math.max(0, C.dur - 1 / C.fps));
  if (player.playing) begin(S.time);
  bus.emit('time');
}
export const restartAudio = () => {
  if (player.playing) begin(S.time);
};

/* ---------- export ---------- */
export const FORMATS = {
  mp4: ['MP4', 'video/mp4'],
  webm: ['WebM', 'video/webm'],
  gif: ['GIF', 'image/gif'],
  png: ['PNG', 'application/zip'],
  wav: ['WAV', 'audio/wav'],
};
const BPP = { low: 0.045, mid: 0.09, high: 0.17, max: 0.32 };
export const bitrate = (w, h, fps, q) =>
  Math.round(clamp(w * h * Math.min(fps, 60) * BPP[q] * (fps > 40 ? 0.75 : 1), 4e5, 12e7));

export async function mixdown(C, a, b) {
  const x = new OfflineAudioContext(2, Math.max(1, Math.ceil((b - a) * 48000)), 48000),
    n = schedule(x, C, a, b, 0, x.destination);
  return n.length ? x.startRendering() : null;
}
const breathe = () =>
    new Promise((r) => {
      const c = new MessageChannel();
      c.port1.onmessage = r;
      c.port2.postMessage(0);
    }),
  rest = (ms) => new Promise((r) => setTimeout(r, ms));
/* Reading one pixel waits until the picture is really drawn, so a graphics card that has just restarted is noticed here. */
const drawn = (R) => {
  const gl = R.G.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return !gl.isContextLost();
};

/* Some graphics drivers promise an encoder and then hang or fail. Three frames are encoded first; when that goes wrong the software encoder is tried. */
const proven = new Map();
async function steady(M, codec, quality, W, H, fps) {
  const k = [codec, W, H].join();
  if (proven.has(k)) return proven.get(k);
  let ok = null;
  for (const hw of ['no-preference', 'prefer-software']) {
    try {
      const c = new OffscreenCanvas(W, H),
        x = c.getContext('2d'),
        out = new M.Output({
          format: codec === 'avc' || codec === 'hevc' ? new M.Mp4OutputFormat() : new M.WebMOutputFormat(),
          target: new M.BufferTarget(),
        }),
        s = new M.CanvasSource(c, { codec, quality, latencyMode: 'quality', hardwareAcceleration: hw });
      out.addVideoTrack(s, { frameRate: fps });
      await Promise.race([
        (async () => {
          await out.start();
          for (let i = 0; i < 3; i++) {
            x.fillStyle = `rgb(${i * 90},120,60)`;
            x.fillRect(0, 0, W, H);
            await s.add(i / fps, 1 / fps);
          }
          await out.finalize();
        })(),
        new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 7000)),
      ]);
      ok = hw;
      break;
    } catch (e) {
      console.warn(codec, hw, e.message);
    }
  }
  proven.set(k, ok);
  return ok;
}
/* MP4 files want AAC sound. Where the browser cannot write it, a small FFmpeg encoder steps in, tried on a tenth of a second first. */
async function aac(M) {
  if (aac.ok !== undefined) return aac.ok;
  try {
    if (await M.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000 })) return (aac.ok = true);
  } catch {
    /* ask the other one */
  }
  try {
    new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
  } catch {
    return (aac.ok = false);
  } // this page may not run WebAssembly
  try {
    globalThis[Symbol.for('@mediabunny/aac-encoder:workerUrl')] = new URL(
      '../vendor/aac.worker.js',
      import.meta.url,
    ).href;
    const { registerAacEncoder } = await import('../vendor/aac.min.js');
    registerAacEncoder();
    const out = new M.Output({ format: new M.Mp4OutputFormat(), target: new M.BufferTarget() }),
      s = new M.AudioBufferSource({ codec: 'aac', quality: new M.Quality({ bitrate: 128000 }) });
    out.addAudioTrack(s);
    await Promise.race([
      (async () => {
        await out.start();
        await s.add(new AudioBuffer({ length: 4800, numberOfChannels: 2, sampleRate: 48000 }));
        await out.finalize();
      })(),
      new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 8000)),
    ]);
    return (aac.ok = true);
  } catch (e) {
    console.warn('aac', e);
    return (aac.ok = false);
  }
}
/* o: { format, w, h, fps, from, to, quality, alpha, audio }  ->  { blob, ext, note } */
export async function exportComp(R, o, progress, signal) {
  pause();
  eye3.off++;
  try {
    return await exporting(
      R,
      o,
      (p) => {
        desk?.busy(p);
        progress(p);
      },
      signal,
    );
  } finally {
    eye3.off--;
    desk?.busy(-1);
  }
}
async function exporting(R, o, progress, signal) {
  const C = comp(),
    even = (v) => Math.max(2, Math.round(v / 2) * 2),
    W = o.format === 'mp4' || o.format === 'webm' ? even(o.w) : Math.round(o.w),
    H = o.format === 'mp4' || o.format === 'webm' ? even(o.h) : Math.round(o.h);
  const N = Math.max(1, Math.round((o.to - o.from) * o.fps)),
    stop = () => {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    };
  if (o.format === 'wav') {
    progress(0.1);
    const b = await mixdown(C, o.from, o.to);
    stop();
    if (!b) throw new Error(T('noAudio'));
    const f = wav(b);
    if (o.path) {
      await desk.write(o.path, f);
      return { blob: null, saved: true, path: o.path, ext: 'wav' };
    }
    return { blob: f, ext: 'wav' };
  }
  const disk = o.path && o.format !== 'png' ? await desk.writer(o.path) : null;
  await media.allFonts();
  await document.fonts.ready;
  media.startExact(
    R.G,
    media.plan(
      C,
      Array.from({ length: N }, (_, i) => o.from + i / o.fps),
    ),
  );
  let sink,
    note = '';
  try {
    if (o.format === 'mp4' || o.format === 'webm') {
      const M = await lib(),
        q = new M.Quality({ bitrate: bitrate(W, H, o.fps, o.quality) }),
        fmt =
          o.format === 'mp4'
            ? new M.Mp4OutputFormat({ fastStart: disk ? false : 'in-memory' })
            : new M.WebMOutputFormat(),
        alpha = o.alpha && o.format === 'webm';
      let vc = null,
        hw = null;
      for (const c of alpha
        ? ['vp9', 'vp8']
        : o.format === 'mp4'
          ? ['avc', 'hevc', 'av1', 'vp9']
          : ['vp9', 'av1', 'vp8'])
        if (
          (await M.canEncodeVideo(c, { width: W, height: H, quality: q })) &&
          (hw = await steady(M, c, q, W, H, o.fps))
        ) {
          vc = c;
          break;
        }
      stop();
      if (!vc) throw new Error(T('noEncoder'));
      const target = disk ? new M.StreamTarget(disk.stream, { chunked: true }) : new M.BufferTarget(),
        out = new M.Output({ format: fmt, target }),
        vs = new M.CanvasSource(R.canvas, {
          codec: vc,
          quality: q,
          keyFrameInterval: 2,
          latencyMode: 'quality',
          hardwareAcceleration: hw,
          alpha: alpha ? 'keep' : 'discard',
        });
      out.addVideoTrack(vs, { frameRate: o.fps });
      if (vc !== 'avc' && o.format === 'mp4') note = T('noAvc') + vc.toUpperCase();
      let as = null,
        buf = o.audio ? await mixdown(C, o.from, o.to) : null;
      stop();
      if (buf) {
        const aq = new M.Quality({ bitrate: 192000 }),
          ac0 = await M.getFirstEncodableAudioCodec(
            (o.format === 'mp4'
              ? (await aac(M))
                ? ['aac', 'opus', 'mp3']
                : ['opus', 'mp3']
              : ['opus', 'vorbis']
            ).filter((c) => fmt.getSupportedAudioCodecs().includes(c)),
            { numberOfChannels: 2, sampleRate: 48000, quality: aq },
          );
        if (ac0) {
          as = new M.AudioBufferSource({ codec: ac0, quality: aq });
          out.addAudioTrack(as);
          if (ac0 !== 'aac' && o.format === 'mp4') note = (note ? note + '. ' : '') + T('noAac');
        } else note = T('noAudioEnc');
      }
      out.setMetadataTags({ title: S.P.name });
      await out.start();
      if (as) await as.add(buf);
      sink = {
        add: (i) => vs.add(i / o.fps, 1 / o.fps),
        async end() {
          await out.finalize();
          return disk ? null : new Blob([target.buffer], { type: fmt.mimeType });
        },
        async drop() {
          try {
            await out.cancel();
          } catch {
            /* already closed */
          }
        },
      };
    } else if (o.format === 'gif') {
      const g = gif(W, H, o.fps),
        px = new Uint8Array(W * H * 4),
        gl = R.G.gl;
      sink = {
        add() {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
          g.frame(px);
        },
        end: () => g.end(),
        drop() {},
      };
    } else {
      const fs = [],
        pad = String(N - 1).length;
      sink = {
        async add(i) {
          const b = await new Promise((r) => R.canvas.toBlob(r, 'image/png')),
            name = `frame_${String(i).padStart(Math.max(4, pad), '0')}.png`;
          if (o.path) await desk.write(desk.join(o.path, name), b);
          else fs.push({ name, blob: b });
        },
        end: () => (o.path ? null : zip(fs)),
        drop() {},
      };
    }
    const when = (i) => o.from + i / o.fps,
      opt = { bg: !(o.alpha && o.format !== 'mp4' && o.format !== 'gif'), exact: true };
    let mine = R.G;
    for (let i = 0; i < N; i++) {
      /* When the graphics card restarts (a driver update, sleep, too much at once), wait for it and go on from this same frame. */
      for (let n = 0; ; n++) {
        stop();
        if (n > 8) throw new Error(T('gpuGone'));
        for (let k = 0; R.G.gl.isContextLost(); k++) {
          if (k > 150) throw new Error(T('gpuGone'));
          await rest(100);
          stop();
        }
        if (R.G !== mine) {
          mine = R.G;
          await media.endExact();
          media.startExact(
            mine,
            media.plan(
              C,
              Array.from({ length: N - i }, (_, j) => when(i + j)),
            ),
          );
        }
        await media.prepare(C, when(i));
        if (R.G !== mine || mine.gl.isContextLost()) continue;
        if (!i && !n)
          while (!R.draw(C, when(0), W, H, { ...opt, soft: true })) {
            await rest(40);
            stop();
          }
        R.draw(C, when(i), W, H, opt);
        if (drawn(R)) break;
      }
      await sink.add(i);
      progress((i + 1) / N);
      await breathe();
    }
    stop();
    const blob = await sink.end();
    if (disk) {
      if (blob) await disk.put(blob);
      await disk.close();
    }
    return {
      blob,
      saved: !!o.path,
      path: o.path,
      ext: o.format === 'png' && !o.path ? 'zip' : o.format,
      note,
      W,
      H,
      frames: N,
    };
  } catch (e) {
    await sink?.drop();
    await disk?.drop();
    throw e;
  } finally {
    await media.endExact();
  }
}

/* A single picture of the current frame. */
export async function still(R, C, t, alpha) {
  await media.allFonts();
  eye3.off++;
  media.startExact(R.G, media.plan(C, [t]));
  try {
    await media.prepare(C, t);
    R.draw(C, t, C.w, C.h, { bg: !alpha, exact: true });
    if (!drawn(R)) throw new Error(T('gpuGone'));
    return await new Promise((r) => R.canvas.toBlob(r, 'image/png'));
  } finally {
    eye3.off--;
    await media.endExact();
  }
}

export function wav(b) {
  const n = b.length,
    c = b.numberOfChannels,
    d = new DataView(new ArrayBuffer(44 + n * c * 2)),
    s = (o, x) => [...x].forEach((q, i) => d.setUint8(o + i, q.charCodeAt(0)));
  s(0, 'RIFF');
  d.setUint32(4, 36 + n * c * 2, true);
  s(8, 'WAVEfmt ');
  d.setUint32(16, 16, true);
  d.setUint16(20, 1, true);
  d.setUint16(22, c, true);
  d.setUint32(24, b.sampleRate, true);
  d.setUint32(28, b.sampleRate * c * 2, true);
  d.setUint16(32, c * 2, true);
  d.setUint16(34, 16, true);
  s(36, 'data');
  d.setUint32(40, n * c * 2, true);
  const ch = Array.from({ length: c }, (_, i) => b.getChannelData(i));
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < c; k++) {
      d.setInt16(o, clamp(ch[k][i], -1, 1) * 32767, true);
      o += 2;
    }
  return new Blob([d.buffer], { type: 'audio/wav' });
}

/* ---------- GIF: median-cut palette per frame, ordered dither, LZW ---------- */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v / 16 - 0.47) * 9);
function gif(W, H, fps) {
  const parts = [],
    u8 = (a) => parts.push(new Uint8Array(a)),
    w2 = (v) => [v & 255, (v >> 8) & 255],
    idx = new Uint8Array(W * H);
  let debt = 0;
  u8([...'GIF89a'].map((c) => c.charCodeAt(0)));
  u8([...w2(W), ...w2(H), 0x70, 0, 0]);
  u8([0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0]);
  return {
    frame(px) {
      // bottom-up RGBA
      const hist = new Uint32Array(32768),
        step = W * H > 4e5 ? 3 : 1;
      for (let i = 0; i < W * H; i += step) {
        const p = i * 4;
        hist[((px[p] >> 3) << 10) | ((px[p + 1] >> 3) << 5) | (px[p + 2] >> 3)]++;
      }
      const cols = [];
      for (let i = 0; i < 32768; i++) if (hist[i]) cols.push([i >> 10, (i >> 5) & 31, i & 31, hist[i]]);
      const mk = (c) => {
        const b = { c, n: 0, lo: [31, 31, 31], hi: [0, 0, 0] };
        for (const q of c) {
          b.n += q[3];
          for (let k = 0; k < 3; k++) {
            if (q[k] < b.lo[k]) b.lo[k] = q[k];
            if (q[k] > b.hi[k]) b.hi[k] = q[k];
          }
        }
        b.r = Math.max(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]);
        return b;
      };
      const box = [mk(cols)];
      while (box.length < 256) {
        let k = -1,
          m = 0;
        box.forEach((b, i) => {
          const s = b.r * Math.sqrt(b.n);
          if (b.c.length > 1 && s > m) {
            m = s;
            k = i;
          }
        });
        if (k < 0) break;
        const b = box[k],
          ax = [0, 1, 2].reduce((a, x) => (b.hi[x] - b.lo[x] > b.hi[a] - b.lo[a] ? x : a), 0);
        b.c.sort((p, q) => p[ax] - q[ax]);
        let s = 0,
          j = 0;
        while (j < b.c.length - 1 && s + b.c[j][3] <= b.n / 2) s += b.c[j++][3];
        j = Math.max(1, j);
        box.splice(k, 1, mk(b.c.slice(0, j)), mk(b.c.slice(j)));
      }
      const pal = box.map((b) => {
          const s = [0, 0, 0];
          for (const q of b.c) for (let k = 0; k < 3; k++) s[k] += q[k] * q[3];
          return s.map((v) => Math.round(((v / b.n) * 255) / 31));
        }),
        near = new Int16Array(32768).fill(-1);
      for (let y = 0, o = 0; y < H; y++) {
        let p = (H - 1 - y) * W * 4;
        for (let x = 0; x < W; x++, p += 4, o++) {
          const d = BAYER[((y & 3) << 2) | (x & 3)],
            r = clamp(px[p] + d, 0, 255) >> 3,
            g = clamp(px[p + 1] + d, 0, 255) >> 3,
            b = clamp(px[p + 2] + d, 0, 255) >> 3,
            k = (r << 10) | (g << 5) | b;
          let q = near[k];
          if (q < 0) {
            let m = 1e9;
            const R = r * 8.226,
              G = g * 8.226,
              B = b * 8.226;
            for (let i = 0; i < pal.length; i++) {
              const c = pal[i],
                e = (c[0] - R) ** 2 * 0.9 + (c[1] - G) ** 2 * 1.4 + (c[2] - B) ** 2 * 0.7;
              if (e < m) {
                m = e;
                q = i;
              }
            }
            near[k] = q;
          }
          idx[o] = q;
        }
      }
      debt += 100 / fps;
      const cs = Math.max(2, Math.round(debt));
      debt -= cs;
      const t = new Uint8Array(768);
      pal.forEach((c, i) => t.set(c, i * 3));
      u8([0x21, 0xf9, 4, 4, ...w2(cs), 0, 0]);
      u8([0x2c, 0, 0, 0, 0, ...w2(W), ...w2(H), 0x87]);
      parts.push(t);
      lzw(idx, parts);
    },
    end() {
      u8([0x3b]);
      return new Blob(parts, { type: 'image/gif' });
    },
  };
}
function lzw(px, parts) {
  const out = new Uint8Array(px.length * 2 + 1024),
    HS = 1 << 14,
    hk = new Int32Array(HS).fill(-1),
    hv = new Int16Array(HS);
  let n = 0,
    acc = 0,
    bits = 0,
    size = 9,
    next = 258,
    blk = 1;
  out[n++] = 8;
  let at = n++;
  const byte = (b) => {
      out[n++] = b;
      if (++blk > 255) {
        out[at] = 255;
        at = n++;
        blk = 1;
      }
    },
    put = (c) => {
      acc |= c << bits;
      bits += size;
      while (bits >= 8) {
        byte(acc & 255);
        acc >>>= 8;
        bits -= 8;
      }
    };
  put(256);
  let cur = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = px[i],
      key = (cur << 8) | k;
    let h = ((key * 40503) >>> 0) % HS;
    while (hk[h] !== -1 && hk[h] !== key) h = (h + 1) & (HS - 1);
    if (hk[h] === key) {
      cur = hv[h];
      continue;
    }
    put(cur);
    if (next < 4096) {
      if (next === 1 << size) size++;
      hk[h] = key;
      hv[h] = next++;
    } else {
      put(256);
      hk.fill(-1);
      next = 258;
      size = 9;
    }
    cur = k;
  }
  put(cur);
  put(257);
  if (bits > 0) byte(acc & 255);
  if (blk > 1) {
    out[at] = blk - 1;
    out[n++] = 0;
  } else out[at] = 0;
  parts.push(out.slice(0, n));
}
