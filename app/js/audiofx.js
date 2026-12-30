// Sound effects. Each one wires a small Web Audio graph between a layer's sound and the mix; the same graph runs in the preview and in the export.
//   audio(ctx, input, x) -> output node. x.v(key) is the value at the start, x.bind(param, key, map) follows keyframes and expressions, x.start and x.len give the time span.
import { n, b, e, pct, pm } from './fxkit.js';

const hz = (k, l, d) => n(k, l, d, { min: 20, max: 20000, step: 10, unit: 'Hz' }),
  db = (k, l, d = 0) => n(k, l, d, { min: -40, max: 40, step: 0.5, unit: 'dB' }),
  ms = (k, l, d, max = 2000) => n(k, l, d, { min: 0, max, unit: 'ms' });
const fil = (c, type, x, f, q, g) => {
  const b0 = c.createBiquadFilter();
  b0.type = type;
  if (typeof f === 'string') x.bind(b0.frequency, f);
  else b0.frequency.value = f;
  if (q) typeof q === 'string' ? x.bind(b0.Q, q) : (b0.Q.value = q);
  if (g) x.bind(b0.gain, g);
  return b0;
};
/* Mix the untouched sound with the processed one. */
const wet = (c, x, inp, node, d = 'dry', w = 'wet') => {
  const o = c.createGain(),
    a = c.createGain(),
    z = c.createGain();
  x.bind(a.gain, d, (v) => v / 100);
  x.bind(z.gain, w, (v) => v / 100);
  inp.connect(a).connect(o);
  node.connect(z).connect(o);
  return o;
};
const DW = (d = 75, w = 40) => [n('dry', 'Dry', d, pct), n('wet', 'Wet', w, pct)];
const rooms = new Map();
function room(c, sec, damp, seed = 1) {
  const k = [c.sampleRate, sec, damp, seed].join();
  let q = rooms.get(k);
  if (!q) {
    const N = Math.max(1, Math.round(c.sampleRate * sec));
    q = new AudioBuffer({ length: N, numberOfChannels: 2, sampleRate: c.sampleRate });
    let s = seed * 7919;
    const r = () => {
      s = (s * 16807) % 2147483647;
      return s / 1073741823.5 - 1;
    };
    for (let ch = 0; ch < 2; ch++) {
      const d = q.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < N; i++) {
        const t = i / N,
          a = Math.exp(-t * 6.2),
          m = Math.min(0.96, damp * (0.3 + t));
        y = y * m + r() * (1 - m);
        d[i] = y * a * (i < 400 ? i / 400 : 1);
      }
    }
    if (rooms.size > 10) rooms.clear();
    rooms.set(k, q);
  }
  return q;
}

export const AUDIO = {
  aTone: {
    c: 'audio',
    n: 'Bass and treble',
    p: [db('bas', 'Bass', 6), db('tre', 'Treble', 0)],
    audio: (c, i, x) => {
      const a = fil(c, 'lowshelf', x, 220, 0, 'bas'),
        h = fil(c, 'highshelf', x, 3200, 0, 'tre');
      i.connect(a).connect(h);
      return h;
    },
  },
  aPass: {
    c: 'audio',
    n: 'High-low pass',
    p: [e('kind', 'Filter', ['High pass', 'Low pass']), hz('freq', 'Cutoff', 500), ...DW(0, 100)],
    audio: (c, i, x) => {
      const t = x.v('kind') ? 'lowpass' : 'highpass',
        a = fil(c, t, x, 'freq', 0.71),
        h = fil(c, t, x, 'freq', 0.71);
      i.connect(a).connect(h);
      return wet(c, x, i, h);
    },
  },
  aEQ: {
    c: 'audio',
    n: 'Parametric EQ',
    p: [1, 2, 3].flatMap((k) => [
      hz('f' + k, `Band ${k} frequency`, [150, 1000, 6000][k - 1]),
      n('q' + k, `Band ${k} width`, 1, { min: 0.1, max: 18, step: 0.1 }),
      db('g' + k, `Band ${k} gain`),
    ]),
    audio: (c, i, x) =>
      [1, 2, 3].reduce((p, k) => {
        const f = fil(c, 'peaking', x, 'f' + k, 'q' + k, 'g' + k);
        p.connect(f);
        return f;
      }, i),
  },
  aDelay: {
    c: 'audio',
    n: 'Delay',
    p: [
      ms('time', 'Delay time', 350, 5000),
      n('fb', 'Feedback', 40, { min: 0, max: 95, unit: '%', sl: 1 }),
      ...DW(85, 45),
    ],
    audio: (c, i, x) => {
      const d = c.createDelay(6),
        f = c.createGain();
      x.bind(d.delayTime, 'time', (v) => v / 1000);
      x.bind(f.gain, 'fb', (v) => v / 100);
      i.connect(d);
      d.connect(f).connect(d);
      return wet(c, x, i, d);
    },
  },
  aVerb: {
    c: 'audio',
    n: 'Reverb',
    p: [ms('time', 'Reverb time', 1800, 10000), n('damp', 'Brightness', 60, pct), ...DW(85, 35)],
    audio: (c, i, x) => {
      const v = c.createConvolver();
      v.buffer = room(c, Math.max(0.05, x.v('time') / 1000), 1 - x.v('damp') / 100);
      i.connect(v);
      return wet(c, x, i, v);
    },
  },
  aFlange: {
    c: 'audio',
    n: 'Flange and chorus',
    p: [
      n('num', 'Voices', 2, { min: 1, max: 6, step: 1 }),
      ms('sep', 'Separation', 12, 100),
      n('rate', 'Modulation rate', 0.5, { min: 0.01, max: 20, step: 0.01, unit: 'Hz' }),
      n('dep', 'Modulation depth', 35, pct),
      ...DW(70, 70),
    ],
    audio: (c, i, x) => {
      const o = c.createGain(),
        N = Math.round(x.v('num'));
      for (let k = 0; k < N; k++) {
        const d = c.createDelay(1),
          s = (x.v('sep') / 1000) * (k + 1),
          l = c.createOscillator(),
          g = c.createGain();
        d.delayTime.value = s;
        x.bind(l.frequency, 'rate', (v) => v * (1 + k * 0.13));
        g.gain.value = (s * 0.5 * x.v('dep')) / 100;
        l.connect(g).connect(d.delayTime);
        x.run(l);
        i.connect(d).connect(o);
      }
      o.gain.value = 1 / Math.sqrt(N);
      return wet(c, x, i, o);
    },
  },
  aMod: {
    c: 'audio',
    n: 'Modulator',
    p: [
      e('kind', 'Type', ['Tremolo', 'Vibrato', 'Ring']),
      n('rate', 'Rate', 5, { min: 0.05, max: 2000, step: 0.05, unit: 'Hz' }),
      n('dep', 'Depth', 50, pct),
    ],
    audio: (c, i, x) => {
      const l = c.createOscillator(),
        g = c.createGain(),
        k = x.v('kind'),
        d = x.v('dep') / 100;
      x.bind(l.frequency, 'rate');
      x.run(l);
      if (k === 1) {
        const y = c.createDelay(1);
        y.delayTime.value = 0.012;
        g.gain.value = 0.009 * d;
        l.connect(g).connect(y.delayTime);
        i.connect(y);
        return y;
      }
      const o = c.createGain();
      o.gain.value = k === 2 ? 1 - d : 1 - d / 2;
      g.gain.value = k === 2 ? d : d / 2;
      l.connect(g).connect(o.gain);
      i.connect(o);
      return o;
    },
  },
  aStereo: {
    c: 'audio',
    n: 'Stereo mixer',
    p: [
      n('left', 'Left level', 100, { min: 0, max: 400, unit: '%' }),
      n('right', 'Right level', 100, { min: 0, max: 400, unit: '%' }),
      n('pan', 'Pan', 0, pm),
      b('swap', 'Swap channels'),
      b('mono', 'Mono'),
    ],
    audio: (c, i, x) => {
      const s = c.createChannelSplitter(2),
        m = c.createChannelMerger(2),
        l = c.createGain(),
        r = c.createGain(),
        up = c.createGain();
      up.channelCount = 2;
      up.channelCountMode = 'explicit';
      i.connect(up).connect(s);
      x.bind(l.gain, 'left', (v) => v / 100);
      x.bind(r.gain, 'right', (v) => v / 100);
      s.connect(l, 0);
      s.connect(r, 1);
      const w = x.v('swap');
      if (x.v('mono'))
        for (const q of [l, r]) {
          const h = c.createGain();
          h.gain.value = 0.5;
          q.connect(h);
          h.connect(m, 0, 0);
          h.connect(m, 0, 1);
        }
      else {
        l.connect(m, 0, w ? 1 : 0);
        r.connect(m, 0, w ? 0 : 1);
      }
      const p = c.createStereoPanner();
      x.bind(p.pan, 'pan', (v) => v / 100);
      m.connect(p);
      return p;
    },
  },
  aComp: {
    c: 'audio',
    n: 'Compressor',
    p: [
      n('thr', 'Threshold', -24, { min: -100, max: 0, unit: 'dB' }),
      n('ratio', 'Ratio', 4, { min: 1, max: 20, step: 0.1 }),
      ms('att', 'Attack', 5, 1000),
      ms('rel', 'Release', 200, 1000),
      db('gain', 'Make-up gain', 4),
    ],
    audio: (c, i, x) => {
      const d = c.createDynamicsCompressor(),
        g = c.createGain();
      x.bind(d.threshold, 'thr');
      x.bind(d.ratio, 'ratio');
      d.knee.value = 6;
      d.attack.value = x.v('att') / 1000;
      d.release.value = x.v('rel') / 1000;
      x.bind(g.gain, 'gain', (v) => 10 ** (v / 20));
      i.connect(d).connect(g);
      return g;
    },
  },
  aDrive: {
    c: 'audio',
    n: 'Distortion',
    p: [n('drive', 'Drive', 35, pct), hz('tone', 'Tone', 6000), ...DW(0, 100)],
    audio: (c, i, x) => {
      const w = c.createWaveShaper(),
        k = x.v('drive') * 1.2 + 1,
        u = new Float32Array(1024);
      for (let q = 0; q < 1024; q++) {
        const v = q / 511.5 - 1;
        u[q] = (Math.tanh(v * k) / Math.tanh(k)) * 0.8;
      }
      w.curve = u;
      w.oversample = '4x';
      const t = fil(c, 'lowpass', x, 'tone', 0.7);
      i.connect(w).connect(t);
      return wet(c, x, i, t);
    },
  },
  aGen: {
    c: 'audio',
    n: 'Tone',
    p: [
      e('kind', 'Waveform', ['Sine', 'Square', 'Triangle', 'Sawtooth']),
      hz('freq', 'Frequency', 440),
      n('lev', 'Level', 25, pct),
      b('keep', 'Keep the sound', true),
    ],
    audio: (c, i, x) => {
      const o = c.createOscillator(),
        g = c.createGain(),
        m = c.createGain(),
        k = c.createGain();
      o.type = ['sine', 'square', 'triangle', 'sawtooth'][x.v('kind')];
      x.bind(o.frequency, 'freq');
      x.bind(g.gain, 'lev', (v) => v / 100);
      x.run(o);
      o.connect(g).connect(m);
      k.gain.value = x.v('keep') ? 1 : 0;
      i.connect(k).connect(m);
      return m;
    },
  },
};
for (const k in AUDIO) AUDIO[k].run = (G, F) => F;
