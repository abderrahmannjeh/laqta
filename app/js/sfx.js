// Sound effects and simple music, made on the spot with oscillators and noise: nothing to download, nothing to credit.
import { hash } from './util.js';

const RATE = 48000,
  PI2 = Math.PI * 2;
/* What a sound is built from: c the context, o where it goes, and a repeatable random. */
function kit(c, o, len) {
  let seed = 1;
  const R = (a = 0, b = 1) => a + (b - a) * hash(seed++, 77),
    K = {
      c,
      o,
      len,
      R,
      env: (p, l) => {
        p.setValueAtTime(l[0][1], l[0][0]);
        for (let i = 1; i < l.length; i++) {
          const [t, v, e] = l[i];
          e === 'x'
            ? p.exponentialRampToValueAtTime(Math.max(v, 1e-4), t)
            : e === 'h'
              ? p.setValueAtTime(v, t)
              : p.linearRampToValueAtTime(v, t);
        }
        return p;
      },
      gain: (l, to = o) => {
        const g = c.createGain();
        if (typeof l === 'number') g.gain.value = l;
        else K.env(g.gain, l);
        g.connect(to);
        return g;
      },
      filt: (type, f, q, to) => {
        const x = c.createBiquadFilter();
        x.type = type;
        if (typeof f === 'number') x.frequency.value = f;
        else K.env(x.frequency, f);
        x.Q.value = q;
        x.connect(to);
        return x;
      },
      osc: (type, f, a, b, to, det = 0) => {
        const x = c.createOscillator();
        x.type = type;
        if (typeof f === 'number') x.frequency.value = f;
        else K.env(x.frequency, f);
        x.detune.value = det;
        x.connect(to);
        x.start(a);
        x.stop(b);
        return x;
      },
      noise: (kind, a, b, to) => {
        const n = Math.ceil(Math.min(b - a, 6) * RATE) + 1,
          B = c.createBuffer(2, n, RATE),
          k0 = seed++;
        for (let ch = 0; ch < 2; ch++) {
          const d = B.getChannelData(ch);
          let s = (k0 * 7919 + ch * 104729 + 12345) >>> 0,
            br = 0,
            p = [0, 0, 0];
          for (let i = 0; i < n; i++) {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            const w = s / 2147483648 - 1;
            if (kind === 'brown') {
              br = (br + 0.02 * w) / 1.02;
              d[i] = br * 3.5;
            } else if (kind === 'pink') {
              p[0] = 0.99765 * p[0] + w * 0.099046;
              p[1] = 0.963 * p[1] + w * 0.2965164;
              p[2] = 0.57 * p[2] + w * 1.0526913;
              d[i] = (p[0] + p[1] + p[2] + w * 0.1848) * 0.22;
            } else d[i] = w;
          }
        }
        const x = c.createBufferSource();
        x.buffer = B;
        x.loop = b - a > 6;
        x.connect(to);
        x.start(a);
        x.stop(b);
        return x;
      },
      pan: (l, to = o) => {
        const p = c.createStereoPanner();
        if (typeof l === 'number') p.pan.value = l;
        else K.env(p.pan, l);
        p.connect(to);
        return p;
      },
      drive: (k, to = o) => {
        const w = c.createWaveShaper(),
          n = 1024,
          d = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const x = (i / (n - 1)) * 2 - 1;
          d[i] = Math.tanh(x * k) / Math.tanh(k);
        }
        w.curve = d;
        w.connect(to);
        return w;
      },
      room: (sec, wet = 0.4, to = o, tone = 5000) => {
        const n = Math.ceil(sec * RATE),
          B = c.createBuffer(2, n, RATE);
        for (let ch = 0; ch < 2; ch++) {
          const d = B.getChannelData(ch);
          let s = 99991 * (ch + 1),
            y = 0;
          const a = Math.exp((-PI2 * tone) / RATE);
          for (let i = 0; i < n; i++) {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            y = y * a + (s / 2147483648 - 1) * (1 - a);
            d[i] = y * Math.exp((-6.2 * i) / n) * (i < 240 ? i / 240 : 1);
          }
        }
        const v = c.createConvolver();
        v.buffer = B;
        const w = c.createGain(),
          inn = c.createGain();
        w.gain.value = wet;
        inn.connect(to);
        inn.connect(v).connect(w).connect(to);
        return inn;
      },
      hit: (t, f0, f1, d, amp, to = o) =>
        K.osc(
          'sine',
          [
            [t, f0],
            [t + d * 0.5, f1, 'x'],
          ],
          t,
          t + d,
          K.gain(
            [
              [t, 0],
              [t + 0.004, amp],
              [t + d, 0, 'x'],
              [t + d + 0.001, 0],
            ],
            to,
          ),
        ), // a drum skin
      tick: (t, f, q, d, amp, to = o) =>
        K.noise(
          'white',
          t,
          t + d + 0.01,
          K.filt(
            'bandpass',
            f,
            q,
            K.gain(
              [
                [t, 0],
                [t + 0.001, amp],
                [t + d, 0, 'x'],
              ],
              to,
            ),
          ),
        ), // a click
      pluck: (t, f, d, amp, to = o, tone = 6) => {
        const g = K.gain(
            [
              [t, 0],
              [t + 0.004, amp],
              [t + d, 0, 'x'],
            ],
            to,
          ),
          lp = K.filt(
            'lowpass',
            [
              [t, f * tone],
              [t + d * 0.6, f * 1.5, 'x'],
            ],
            0.7,
            g,
          );
        K.osc('sawtooth', f, t, t + d, lp);
        K.osc('triangle', f * 2.003, t, t + d, K.gain(0.35, lp));
      },
      bell: (t, f, d, amp, to = o) => {
        for (const [m, a, k] of [
          [1, 1, 1],
          [2.01, 0.5, 0.7],
          [2.99, 0.28, 0.5],
          [4.2, 0.2, 0.32],
          [5.4, 0.1, 0.2],
        ])
          if (f * m < 2e4)
            K.osc(
              'sine',
              f * m,
              t,
              t + d * k,
              K.gain(
                [
                  [t, 0],
                  [t + 0.003, amp * a],
                  [t + d * k, 0, 'x'],
                ],
                to,
              ),
            );
      },
    };
  return K;
}
const M = (n) => 440 * 2 ** ((n - 69) / 12); // a note number as a frequency

const S = {
  /* ---- film ---- */
  whoosh: [
    'Whoosh',
    0.95,
    (K) => {
      const p = K.pan([
          [0, -0.8],
          [0.95, 0.8],
        ]),
        g = K.gain(
          [
            [0, 0],
            [0.42, 0.9],
            [0.95, 0],
          ],
          p,
        );
      K.noise(
        'white',
        0,
        0.95,
        K.filt(
          'bandpass',
          [
            [0, 260],
            [0.45, 2600, 'x'],
            [0.95, 340, 'x'],
          ],
          0.9,
          g,
        ),
      );
    },
  ],
  fast: [
    'Fast whoosh',
    0.45,
    (K) => {
      const p = K.pan([
          [0, 0.8],
          [0.45, -0.8],
        ]),
        g = K.gain(
          [
            [0, 0],
            [0.17, 0.9],
            [0.45, 0],
          ],
          p,
        );
      K.noise(
        'white',
        0,
        0.45,
        K.filt(
          'bandpass',
          [
            [0, 700],
            [0.18, 5200, 'x'],
            [0.45, 900, 'x'],
          ],
          0.8,
          g,
        ),
      );
    },
  ],
  deep: [
    'Deep whoosh',
    1.7,
    (K) => {
      const g = K.gain([
        [0, 0],
        [0.75, 1],
        [1.7, 0],
      ]);
      K.noise(
        'brown',
        0,
        1.7,
        K.filt(
          'lowpass',
          [
            [0, 90],
            [0.75, 1100, 'x'],
            [1.7, 80, 'x'],
          ],
          1.2,
          g,
        ),
      );
      K.osc(
        'sine',
        [
          [0, 40],
          [0.75, 84, 'x'],
          [1.7, 32, 'x'],
        ],
        0,
        1.7,
        K.gain([
          [0, 0],
          [0.75, 0.5],
          [1.7, 0],
        ]),
      );
    },
  ],
  impact: [
    'Impact',
    2.4,
    (K) => {
      const r = K.room(2.1, 0.5, K.o, 2600);
      K.hit(0.005, 150, 38, 0.7, 1, r);
      K.noise(
        'white',
        0,
        0.25,
        K.filt(
          'lowpass',
          [
            [0, 5200],
            [0.2, 260, 'x'],
          ],
          0.7,
          K.gain(
            [
              [0, 0.9],
              [0.22, 0.001, 'x'],
            ],
            r,
          ),
        ),
      );
    },
  ],
  boom: [
    'Trailer boom',
    4.4,
    (K) => {
      const r = K.room(3.8, 0.55, K.o, 1400),
        d = K.drive(2.6, r);
      K.osc(
        'sine',
        [
          [0, 88],
          [0.5, 40, 'x'],
          [2.4, 27, 'x'],
        ],
        0,
        2.6,
        K.gain(
          [
            [0, 0],
            [0.006, 1],
            [2.5, 0.001, 'x'],
          ],
          d,
        ),
      );
      K.noise(
        'brown',
        0,
        0.9,
        K.filt(
          'lowpass',
          [
            [0, 2600],
            [0.7, 120, 'x'],
          ],
          0.8,
          K.gain(
            [
              [0, 1],
              [0.8, 0.001, 'x'],
            ],
            r,
          ),
        ),
      );
    },
  ],
  sub: [
    'Sub drop',
    2.8,
    (K) => {
      const d = K.drive(1.8);
      K.osc(
        'sine',
        [
          [0, 118],
          [2.6, 24, 'x'],
        ],
        0,
        2.8,
        K.gain(
          [
            [0, 0],
            [0.03, 0.9],
            [1.7, 0.8],
            [2.8, 0],
          ],
          d,
        ),
      );
    },
  ],
  riser: [
    'Riser',
    4,
    (K) => {
      const g = K.gain([
        [0, 0.001],
        [3.9, 0.9, 'x'],
        [3.98, 0],
      ]);
      K.noise(
        'white',
        0,
        4,
        K.filt(
          'bandpass',
          [
            [0, 240],
            [3.95, 8200, 'x'],
          ],
          1.6,
          g,
        ),
      );
      const lp = K.filt(
        'lowpass',
        [
          [0, 300],
          [3.95, 5200, 'x'],
        ],
        2,
        K.gain(0.24, g),
      );
      for (const x of [-14, 0, 13])
        K.osc(
          'sawtooth',
          [
            [0, 82],
            [3.95, 660, 'x'],
          ],
          0,
          4,
          lp,
          x,
        );
    },
  ],
  swell: [
    'Reverse swell',
    2.4,
    (K) => {
      const g = K.gain([
        [0, 0.001],
        [2.32, 0.95, 'x'],
        [2.38, 0],
      ]);
      K.noise('white', 0, 2.4, K.filt('highpass', 2600, 0.7, g));
      for (const f of [523, 785, 1175]) K.osc('triangle', f, 0, 2.4, K.gain(0.16, g));
    },
  ],
  brass: [
    'Giant horn',
    4.6,
    (K) => {
      const r = K.room(3.4, 0.5, K.o, 2200),
        d = K.drive(2.2, r),
        lp = K.filt(
          'lowpass',
          [
            [0, 140],
            [0.22, 1500, 'x'],
            [1.6, 620, 'x'],
            [3.4, 130, 'x'],
          ],
          1,
          d,
        );
      for (const [f, x, a] of [
        [41.2, 0, 1],
        [41.2, 9, 0.9],
        [82.4, -7, 0.9],
        [82.4, 6, 0.8],
        [123.5, 0, 0.5],
        [164.8, 5, 0.4],
      ])
        K.osc(
          'sawtooth',
          [
            [0, f * 0.97],
            [0.12, f],
          ],
          0,
          3.6,
          K.gain(
            [
              [0, 0],
              [0.09, 0.3 * a],
              [2, 0.24 * a],
              [3.5, 0],
            ],
            lp,
          ),
          x,
        );
      K.osc(
        'sine',
        41.2,
        0,
        3.4,
        K.gain(
          [
            [0, 0],
            [0.05, 0.6],
            [3.3, 0],
          ],
          r,
        ),
      );
    },
  ],
  braking: [
    'Metal scrape',
    2.2,
    (K) => {
      const r = K.room(1.8, 0.5);
      for (let i = 0; i < 9; i++)
        K.osc(
          'square',
          [
            [0, 610 + i * 137],
            [1.6, (610 + i * 137) * 0.82],
          ],
          0,
          1.7,
          K.filt(
            'bandpass',
            1900 + i * 420,
            18,
            K.gain(
              [
                [0, 0],
                [0.2, 0.12],
                [1.2, 0.09],
                [1.7, 0],
              ],
              r,
            ),
          ),
        );
      K.noise(
        'white',
        0,
        1.7,
        K.filt(
          'bandpass',
          [
            [0, 5200],
            [1.6, 3100],
          ],
          4,
          K.gain(
            [
              [0, 0],
              [0.2, 0.2],
              [1.7, 0],
            ],
            r,
          ),
        ),
      );
    },
  ],
  heartb: [
    'Heartbeat',
    4.4,
    (K) => {
      for (let i = 0; i < 4; i++)
        for (const [d, a] of [
          [0.02, 1],
          [0.3, 0.72],
        ])
          K.hit(i * 1.1 + d, 78, 36, 0.24, a, K.filt('lowpass', 220, 0.7, K.o));
    },
  ],
  clock: [
    'Ticking clock',
    4,
    (K) => {
      const r = K.room(0.5, 0.25);
      for (let i = 0; i < 8; i++) {
        K.tick(i * 0.5 + 0.01, i % 2 ? 2100 : 2900, 9, 0.035, 1, r);
        K.tick(i * 0.5 + 0.012, i % 2 ? 900 : 1250, 7, 0.05, 0.7, r);
      }
    },
  ],
  boomx: [
    'Explosion',
    3.6,
    (K) => {
      const r = K.room(3, 0.5, K.o, 1600),
        d = K.drive(3, r);
      K.noise(
        'brown',
        0,
        3,
        K.filt(
          'lowpass',
          [
            [0, 5200],
            [0.25, 1400, 'x'],
            [2.6, 90, 'x'],
          ],
          0.8,
          K.gain(
            [
              [0, 0],
              [0.008, 1],
              [0.5, 0.6],
              [3, 0.001, 'x'],
            ],
            d,
          ),
        ),
      );
      K.noise(
        'white',
        0,
        0.3,
        K.filt(
          'highpass',
          900,
          0.7,
          K.gain(
            [
              [0, 0.7],
              [0.28, 0.001, 'x'],
            ],
            r,
          ),
        ),
      );
      K.hit(0.01, 95, 26, 1.8, 0.9, d);
      for (let i = 0; i < 26; i++) K.tick(0.4 + K.R(0, 1.9), K.R(500, 3200), 5, 0.03, K.R(0.05, 0.3), r);
    },
  ],
  /* ---- nature ---- */
  wind: [
    'Wind',
    8,
    (K) => {
      for (const [f, q, a] of [
        [380, 1.4, 0.8],
        [820, 3.4, 0.35],
      ]) {
        const l = [[0, f]],
          v = [[0, 0]];
        for (let t = 0.8; t < 7.6; t += 0.8) {
          l.push([t, f * K.R(0.6, 1.7)]);
          v.push([t, a * K.R(0.35, 1)]);
        }
        l.push([8, f]);
        v.push([8, 0]);
        K.noise('pink', 0, 8, K.filt('bandpass', l, q, K.gain(v)));
      }
    },
  ],
  rainS: [
    'Rain',
    8,
    (K) => {
      K.noise(
        'white',
        0,
        8,
        K.filt(
          'highpass',
          1400,
          0.5,
          K.filt(
            'lowpass',
            8200,
            0.5,
            K.gain([
              [0, 0],
              [0.4, 0.3],
              [7.5, 0.3],
              [8, 0],
            ]),
          ),
        ),
      );
      K.noise(
        'pink',
        0,
        8,
        K.filt(
          'lowpass',
          900,
          0.5,
          K.gain([
            [0, 0],
            [0.4, 0.35],
            [7.5, 0.35],
            [8, 0],
          ]),
        ),
      );
      for (let i = 0; i < 190; i++) K.tick(K.R(0.1, 7.8), K.R(1800, 6200), 6, 0.012, K.R(0.05, 0.5), K.pan(K.R(-1, 1)));
    },
  ],
  thunder: [
    'Thunder',
    6,
    (K) => {
      const r = K.room(3.4, 0.5, K.o, 900);
      K.noise(
        'white',
        0,
        0.5,
        K.filt(
          'bandpass',
          [
            [0, 3600],
            [0.4, 500, 'x'],
          ],
          0.6,
          K.gain(
            [
              [0, 0],
              [0.02, 0.75],
              [0.14, 0.15],
              [0.2, 0.6],
              [0.5, 0.001, 'x'],
            ],
            r,
          ),
        ),
      );
      const v = [
        [0, 0],
        [0.08, 0.9],
      ];
      for (let t = 0.4; t < 4.8; t += 0.3) v.push([t, Math.exp(-t * 0.62) * K.R(0.35, 1.2)]);
      v.push([5.6, 0]);
      K.noise(
        'brown',
        0,
        5.7,
        K.filt(
          'lowpass',
          [
            [0, 900],
            [1.5, 260, 'x'],
            [5.6, 70, 'x'],
          ],
          0.8,
          K.gain(v, r),
        ),
      );
    },
  ],
  fireS: [
    'Fire',
    7,
    (K) => {
      K.noise(
        'brown',
        0,
        7,
        K.filt(
          'lowpass',
          520,
          0.6,
          K.gain([
            [0, 0],
            [0.4, 0.55],
            [6.5, 0.55],
            [7, 0],
          ]),
        ),
      );
      for (let i = 0; i < 95; i++) {
        const t = K.R(0.1, 6.8);
        K.tick(t, K.R(900, 5200), 3.4, K.R(0.004, 0.03), K.R(0.1, 1) ** 2, K.pan(K.R(-0.7, 0.7)));
      }
    },
  ],
  sea: [
    'Sea waves',
    10,
    (K) => {
      for (const [d, a, p] of [
        [0, 1, -0.4],
        [4.3, 0.85, 0.4],
      ]) {
        const v = [
          [0, 0.04],
          [d + 0.01, 0.05],
          [d + 2.1, a],
          [d + 2.6, a * 0.7],
          [Math.min(d + 5.6, 9.9), 0.04],
          [10, 0],
        ].filter((x, i, l) => !i || x[0] > l[i - 1][0]);
        K.noise(
          'pink',
          0,
          10,
          K.filt(
            'lowpass',
            [
              [0, 420],
              [d + 0.02, 420],
              [d + 2.1, 3600, 'x'],
              [Math.min(d + 5.6, 9.95), 380, 'x'],
            ],
            0.5,
            K.gain(v, K.pan(p)),
          ),
        );
      }
    },
  ],
  night: [
    'Crickets',
    7,
    (K) => {
      for (const [f, r, p, a] of [
        [4300, 0.62, -0.5, 0.5],
        [4720, 0.83, 0.5, 0.35],
        [3900, 1.1, 0.1, 0.25],
      ]) {
        const o = K.pan(p);
        for (let t = K.R(0, 0.3); t < 6.6; t += r)
          for (let i = 0; i < 4; i++)
            K.osc(
              'sine',
              f,
              t + i * 0.045,
              t + i * 0.045 + 0.034,
              K.gain(
                [
                  [t + i * 0.045, 0],
                  [t + i * 0.045 + 0.01, a],
                  [t + i * 0.045 + 0.034, 0],
                ],
                o,
              ),
            );
      }
      K.noise(
        'pink',
        0,
        7,
        K.filt(
          'lowpass',
          300,
          0.5,
          K.gain([
            [0, 0],
            [0.5, 0.1],
            [6.5, 0.1],
            [7, 0],
          ]),
        ),
      );
    },
  ],
  birds: [
    'Birds',
    6,
    (K) => {
      const r = K.room(0.9, 0.3);
      for (let i = 0; i < 17; i++) {
        const t0 = K.R(0.05, 5.4),
          f = K.R(2400, 4600),
          n = Math.ceil(K.R(1, 5)),
          o = K.gain(K.R(0.15, 0.55), K.pan(K.R(-0.8, 0.8), r));
        for (let j = 0; j < n; j++) {
          const t = t0 + j * 0.085;
          K.osc(
            'sine',
            [
              [t, f],
              [t + 0.03, f * K.R(1.1, 1.45)],
              [t + 0.07, f * K.R(0.8, 1.05)],
            ],
            t,
            t + 0.075,
            K.gain(
              [
                [t, 0],
                [t + 0.015, 1],
                [t + 0.075, 0],
              ],
              o,
            ),
          );
        }
      }
    },
  ],
  /* ---- machines ---- */
  projector: [
    'Film projector',
    6,
    (K) => {
      const g = K.gain([
        [0, 0],
        [0.25, 1],
        [5.8, 1],
        [6, 0],
      ]);
      for (let t = 0.02; t < 5.95; t += 1 / 18) {
        K.tick(t, 1700 * K.R(0.92, 1.08), 3, 0.016, K.R(0.55, 0.8), g);
        K.tick(t + 0.021, 620, 3, 0.02, 0.5, g);
      }
      K.osc('sawtooth', 98, 0, 6, K.filt('lowpass', 260, 1, K.gain(0.09, g)));
      K.noise('pink', 0, 6, K.filt('bandpass', 2100, 0.7, K.gain(0.09, g)));
    },
  ],
  typew: [
    'Typewriter',
    3,
    (K) => {
      const r = K.room(0.35, 0.22);
      let t = 0.03;
      while (t < 2.3) {
        K.tick(t, K.R(1900, 2800), 3.5, 0.022, 1, r);
        K.hit(t, 210, 120, 0.05, 0.5, r);
        t += K.R(0.075, 0.19);
      }
      K.bell(2.45, 2100, 0.5, 0.5, r);
    },
  ],
  shutter: [
    'Camera shutter',
    0.4,
    (K) => {
      K.tick(0.005, 3100, 2, 0.03, 1);
      K.noise(
        'white',
        0.03,
        0.12,
        K.filt(
          'bandpass',
          1900,
          1,
          K.gain([
            [0.03, 0.22],
            [0.12, 0.001, 'x'],
          ]),
        ),
      );
      K.tick(0.125, 2100, 2, 0.04, 0.9);
      K.hit(0.125, 240, 130, 0.05, 0.5);
    },
  ],
  vinyl: [
    'Vinyl crackle',
    8,
    (K) => {
      K.noise(
        'brown',
        0,
        8,
        K.filt(
          'lowpass',
          180,
          0.5,
          K.gain([
            [0, 0],
            [0.3, 0.25],
            [7.7, 0.25],
            [8, 0],
          ]),
        ),
      );
      K.noise(
        'white',
        0,
        8,
        K.filt(
          'highpass',
          5200,
          0.5,
          K.gain([
            [0, 0],
            [0.3, 0.022],
            [7.7, 0.022],
            [8, 0],
          ]),
        ),
      );
      for (let i = 0; i < 210; i++)
        K.tick(K.R(0.05, 7.9), K.R(1200, 6800), 2, 0.004, K.R(0.05, 0.9) ** 3, K.pan(K.R(-0.9, 0.9)));
    },
  ],
  tv: [
    'TV static',
    2.5,
    (K) => {
      K.noise(
        'white',
        0,
        2.5,
        K.filt(
          'highpass',
          700,
          0.5,
          K.gain([
            [0, 0],
            [0.015, 0.5],
            [2.46, 0.5],
            [2.5, 0],
          ]),
        ),
      );
    },
  ],
  tune: [
    'Radio tuning',
    3.2,
    (K) => {
      const g = K.gain(
        [
          [0, 0],
          [0.05, 1],
          [3.1, 1],
          [3.2, 0],
        ],
        K.filt('bandpass', 1500, 0.6, K.o),
      );
      const v = [[0, 0.5]];
      for (let t = 0.25; t < 3.1; t += 0.25) v.push([t, K.R(0.12, 0.6)]);
      K.noise('white', 0, 3.2, K.gain(v, g));
      for (let i = 0; i < 5; i++) {
        const t = i * 0.6 + K.R(0, 0.2),
          f = K.R(500, 1500);
        K.osc(
          'sine',
          [
            [t, f],
            [t + 0.5, f * K.R(0.5, 2.2), 'x'],
          ],
          t,
          t + 0.5,
          K.gain(
            [
              [t, 0],
              [t + 0.1, 0.5],
              [t + 0.5, 0],
            ],
            g,
          ),
        );
      }
    },
  ],
  ring: [
    'Telephone',
    3.4,
    (K) => {
      for (const t of [0, 1.7]) {
        const g = K.gain([
          [t, 0],
          [t + 0.01, 0.4],
          [t + 1, 0.4],
          [t + 1.02, 0],
        ]);
        for (let i = 0; i < 20; i++) K.bell(t + i * 0.05, i % 2 ? 1320 : 1560, 0.16, 0.45, g);
      }
    },
  ],
  knock: [
    'Door knock',
    1.4,
    (K) => {
      const r = K.room(0.7, 0.3, K.o, 2200);
      for (const t of [0.02, 0.24, 0.46]) {
        K.hit(t, 190, 110, 0.13, 1, r);
        K.tick(t, 900, 2, 0.03, 0.8, r);
      }
    },
  ],
  car: [
    'Car passing',
    4,
    (K) => {
      const p = K.pan([
          [0, -1],
          [2, 0],
          [4, 1],
        ]),
        g = K.gain(
          [
            [0, 0],
            [1.3, 0.25],
            [2, 1],
            [2.6, 0.32],
            [4, 0],
          ],
          p,
        );
      K.osc(
        'sawtooth',
        [
          [0, 118],
          [1.7, 116],
          [2.3, 92],
          [4, 88],
        ],
        0,
        4,
        K.filt('lowpass', 520, 1, K.gain(0.4, g)),
      );
      K.osc(
        'sawtooth',
        [
          [0, 177],
          [1.7, 174],
          [2.3, 138],
          [4, 132],
        ],
        0,
        4,
        K.filt('lowpass', 620, 1, K.gain(0.2, g)),
      );
      K.noise(
        'pink',
        0,
        4,
        K.filt(
          'bandpass',
          [
            [0, 800],
            [2, 1700],
            [4, 600],
          ],
          0.7,
          K.gain(0.8, g),
        ),
      );
    },
  ],
  walkS: [
    'Footsteps',
    4.2,
    (K) => {
      const r = K.room(0.5, 0.22, K.o, 3000);
      for (let i = 0; i < 8; i++) {
        const t = i * 0.525 + 0.02;
        K.hit(t, 130, 62, 0.09, 0.8, r);
        K.tick(t, 700 * K.R(0.8, 1.2), 1.4, 0.035, 0.6, r);
        K.tick(t + 0.07, 1500 * K.R(0.8, 1.2), 1.4, 0.03, 0.35, r);
      }
    },
  ],
  runS: [
    'Running',
    3.1,
    (K) => {
      const r = K.room(0.4, 0.2, K.o, 3000);
      for (let i = 0; i < 10; i++) {
        const t = i * 0.31 + 0.02;
        K.hit(t, 150, 70, 0.08, 1, r);
        K.tick(t, 1000 * K.R(0.8, 1.2), 1.3, 0.035, 0.8, r);
      }
    },
  ],
  crowd: [
    'Applause',
    6,
    (K) => {
      const g = K.gain([
        [0, 0],
        [0.7, 1],
        [4.2, 0.9],
        [6, 0],
      ]);
      for (let i = 0; i < 900; i++) K.tick(K.R(0, 5.9), K.R(900, 2600), 2.2, 0.014, K.R(0.05, 0.5), g);
    },
  ],
  /* ---- interface and cartoon ---- */
  pop: [
    'Pop',
    0.16,
    (K) =>
      K.osc(
        'sine',
        [
          [0, 260],
          [0.07, 980, 'x'],
        ],
        0,
        0.12,
        K.gain([
          [0, 0],
          [0.006, 0.9],
          [0.12, 0.001, 'x'],
        ]),
      ),
  ],
  click: [
    'Click',
    0.08,
    (K) => {
      K.tick(0.002, 3400, 2, 0.012, 1);
      K.hit(0.002, 700, 320, 0.025, 0.4);
    },
  ],
  ding: ['Ding', 1.9, (K) => K.bell(0.005, 1318, 1.8, 0.6)],
  notif: [
    'Notification',
    1.1,
    (K) => {
      K.bell(0.005, 987, 0.5, 0.5);
      K.bell(0.13, 1480, 0.9, 0.55);
    },
  ],
  good: [
    'Success',
    1.4,
    (K) => {
      [523, 659, 784, 1047].forEach((f, i) => K.bell(0.005 + i * 0.09, f, 0.9, 0.42));
    },
  ],
  bad: [
    'Error',
    0.6,
    (K) => {
      for (const t of [0, 0.22])
        K.osc(
          'square',
          148,
          t,
          t + 0.17,
          K.filt(
            'lowpass',
            1100,
            1,
            K.gain([
              [t, 0],
              [t + 0.008, 0.5],
              [t + 0.15, 0.45],
              [t + 0.17, 0],
            ]),
          ),
        );
    },
  ],
  reward: [
    'Reward',
    0.8,
    (K) => {
      for (const [t, f, d] of [
        [0, 880, 0.08],
        [0.08, 1175, 0.6],
      ])
        K.osc(
          'triangle',
          f,
          t,
          t + d,
          K.gain([
            [t, 0],
            [t + 0.004, 0.7],
            [t + d, 0.001, 'x'],
          ]),
        );
    },
  ],
  boing: [
    'Boing',
    0.9,
    (K) => {
      const x = K.osc(
          'sine',
          [
            [0, 320],
            [0.12, 160, 'x'],
            [0.9, 220],
          ],
          0,
          0.9,
          K.gain([
            [0, 0],
            [0.01, 0.9],
            [0.9, 0.001, 'x'],
          ]),
        ),
        l = K.c.createOscillator(),
        g = K.gain(
          [
            [0, 90],
            [0.9, 6],
          ],
          x.frequency,
        );
      l.frequency.value = 19;
      l.connect(g);
      l.start(0);
      l.stop(0.9);
    },
  ],
  laser: [
    'Laser',
    0.42,
    (K) => {
      K.osc(
        'sawtooth',
        [
          [0, 2600],
          [0.36, 130, 'x'],
        ],
        0,
        0.4,
        K.filt(
          'lowpass',
          5200,
          1,
          K.gain([
            [0, 0.6],
            [0.4, 0.001, 'x'],
          ]),
        ),
      );
    },
  ],
  glitchS: [
    'Glitch',
    0.9,
    (K) => {
      let t = 0;
      while (t < 0.8) {
        const d = K.R(0.015, 0.09);
        if (K.R() > 0.28)
          K.osc('square', K.R(80, 3200), t, t + d, K.filt('bandpass', K.R(400, 4200), 1, K.gain(K.R(0.2, 0.8))));
        else K.noise('white', t, t + d, K.gain(0.4));
        t += d + (K.R() > 0.7 ? K.R(0.01, 0.06) : 0);
      }
    },
  ],
  magic: [
    'Magic',
    2.6,
    (K) => {
      const r = K.room(1.9, 0.5);
      for (let i = 0; i < 26; i++)
        K.bell(
          i * 0.05 + K.R(0, 0.03),
          M(84 + [0, 2, 4, 7, 9][i % 5] + 12 * Math.floor(i / 9)),
          0.7,
          K.R(0.08, 0.26),
          K.pan(K.R(-0.8, 0.8), r),
        );
    },
  ],
  drop: [
    'Water drop',
    0.7,
    (K) => {
      const r = K.room(0.6, 0.45);
      K.osc(
        'sine',
        [
          [0, 420],
          [0.03, 380],
          [0.13, 1450, 'x'],
        ],
        0,
        0.15,
        K.gain(
          [
            [0, 0],
            [0.01, 0.8],
            [0.15, 0.001, 'x'],
          ],
          r,
        ),
      );
    },
  ],
  beep: [
    'Censor beep',
    1,
    (K) =>
      K.osc(
        'sine',
        1000,
        0,
        1,
        K.gain([
          [0, 0],
          [0.004, 0.5],
          [0.99, 0.5],
          [1, 0],
        ]),
      ),
  ],
  count: [
    'Countdown',
    4.6,
    (K) => {
      for (let i = 0; i < 4; i++)
        K.osc(
          'sine',
          i === 3 ? 1320 : 660,
          i,
          i + (i === 3 ? 0.55 : 0.14),
          K.gain([
            [i, 0],
            [i + 0.005, 0.6],
            [i + (i === 3 ? 0.5 : 0.12), 0.55],
            [i + (i === 3 ? 0.55 : 0.14), 0],
          ]),
        );
    },
  ],
  /* ---- music ---- */
  calm: [
    'Calm piano and pad',
    25.6,
    (K) => {
      const r = K.room(3.2, 0.5, K.o, 3600),
        ch = [
          [57, 60, 64, 67],
          [53, 57, 60, 64],
          [48, 55, 60, 64],
          [55, 59, 62, 67],
        ];
      for (let b = 0; b < 8; b++) {
        const t = b * 3.2,
          n = ch[b % 4],
          g = K.gain(
            [
              [t, 0],
              [t + 0.9, 0.1],
              [t + 2.7, 0.09],
              [t + 3.7, 0],
            ]
              .filter((x) => x[0] <= 25.6)
              .concat(t + 3.7 > 25.6 ? [[25.6, 0]] : []),
            K.filt('lowpass', 1500, 0.5, r),
          );
        for (const m of n) for (const d of [-7, 6]) K.osc('sawtooth', M(m), t, Math.min(25.6, t + 3.8), g, d);
        K.osc(
          'sine',
          M(n[0] - 12),
          t,
          Math.min(25.6, t + 3.4),
          K.gain(
            [
              [t, 0],
              [t + 0.1, 0.22],
              [Math.min(25.6, t + 3.3), 0],
            ],
            r,
          ),
        );
        if (b)
          for (let i = 0; i < 8; i++)
            if (hash(b * 8 + i, 5) > 0.35) {
              const m = n[Math.floor(hash(b * 8 + i, 9) * 4)] + 12,
                q = t + i * 0.4;
              for (const [k, a] of [
                [1, 0.26],
                [2, 0.08],
                [3.01, 0.03],
              ])
                K.osc(
                  'sine',
                  M(m) * k,
                  q,
                  Math.min(25.6, q + 1.6),
                  K.gain(
                    [
                      [q, 0],
                      [q + 0.006, a],
                      [Math.min(25.6, q + 1.6), 0.001, 'x'],
                    ],
                    r,
                  ),
                );
            }
      }
    },
    2.6,
  ],
  pulse: [
    'Trailer pulse',
    25.6,
    (K) => {
      const r = K.room(2.6, 0.4, K.o, 2600),
        roots = [38, 38, 34, 36, 38, 38, 41, 36];
      for (let b = 0; b < 8; b++) {
        const t = b * 3.2,
          up = 0.35 + b * 0.085;
        for (let i = 0; i < 16; i++) {
          const q = t + i * 0.2,
            m = roots[b] + (i % 8 === 6 ? 7 : i % 8 === 3 ? 12 : 0),
            g = K.gain(
              [
                [q, 0],
                [q + 0.012, 0.3 * up * (i % 4 ? 0.7 : 1)],
                [q + 0.19, 0.001, 'x'],
              ],
              K.filt('lowpass', 500 + b * 260, 1.4, r),
            );
          K.osc('sawtooth', M(m), q, q + 0.2, g);
          K.osc('sawtooth', M(m + 12), q, q + 0.2, g, 7);
        }
        for (const d of b < 2 ? [0] : [0, 1.2, 2.4, 2.8]) K.hit(t + d, 105, 40, 0.55, 0.85 * up + 0.15, r);
        if (b > 3) for (let i = 0; i < 8; i++) K.tick(t + i * 0.4 + 0.2, 7200, 1, 0.05, 0.16, r);
        const n = [0, 7, 12, 15].map((x) => roots[b] + 24 + x),
          g = K.gain(
            [
              [t, 0],
              [t + 1.6, 0.05 * up],
              [Math.min(t + 3.4, 25.6), 0],
            ],
            K.filt('lowpass', 1800, 0.6, r),
          );
        for (const m of n) K.osc('sawtooth', M(m), t, Math.min(25.6, t + 3.4), g, 5);
      }
    },
    0.6,
  ],
  tense: [
    'Suspense',
    20,
    (K) => {
      const r = K.room(3.4, 0.5, K.o, 1800);
      for (const [m, d] of [
        [26, 0],
        [26, 8],
        [33, -5],
      ])
        K.osc(
          'sawtooth',
          M(m),
          0,
          20,
          K.filt(
            'lowpass',
            [
              [0, 120],
              [10, 420],
              [20, 130],
            ],
            2,
            K.gain(
              [
                [0, 0],
                [2, 0.22],
                [18, 0.22],
                [20, 0],
              ],
              r,
            ),
          ),
          d,
        );
      for (let i = 0; i < 9; i++) {
        const t = i * 2.2 + 0.4;
        K.hit(t, 62, 34, 0.4, 0.7, r);
        K.hit(t + 0.3, 62, 34, 0.3, 0.45, r);
      }
      for (const [m, a] of [
        [80, 0.035],
        [81, 0.03],
        [86, 0.02],
      ]) {
        const g = K.gain(
            [
              [0, 0],
              [6, a],
              [17, a * 1.6],
              [20, 0],
            ],
            r,
          ),
          v = [];
        for (let t = 0; t < 20; t += 0.09) v.push([t, (Math.round(t / 0.09) % 2) * 0.7 + 0.3]);
        K.osc('sawtooth', M(m), 0, 20, K.filt('lowpass', 4200, 0.7, K.gain(v, g)));
      }
    },
  ],
  dance: [
    'Electronic beat',
    16,
    (K) => {
      const duck = [[0, 0.2]];
      for (let i = 0; i < 32; i++) {
        K.hit(i * 0.5, 155, 45, 0.28, 0.95);
        duck.push([i * 0.5 + 0.01, 0.12], [i * 0.5 + 0.3, 1]);
      }
      const g = K.gain(duck),
        r = K.room(1.2, 0.25, g),
        ch = [
          [45, 57, 60, 64],
          [41, 53, 57, 60],
          [48, 55, 60, 64],
          [43, 55, 59, 62],
        ];
      for (let i = 0; i < 64; i++) K.tick(i * 0.25 + 0.002, 9000, 0.8, i % 2 ? 0.06 : 0.025, i % 2 ? 0.28 : 0.14, g);
      for (let i = 0; i < 16; i++) {
        K.noise(
          'white',
          i + 0.5,
          i + 0.68,
          K.filt(
            'bandpass',
            1800,
            0.8,
            K.gain(
              [
                [i + 0.5, 0.5],
                [i + 0.68, 0.001, 'x'],
              ],
              r,
            ),
          ),
        );
      }
      for (let b = 0; b < 8; b++) {
        const n = ch[b % 4],
          t = b * 2;
        for (let i = 0; i < 16; i++) {
          const q = t + i * 0.125;
          if (i % 4)
            K.osc(
              'sawtooth',
              M(n[0] - 12),
              q,
              q + 0.12,
              K.filt(
                'lowpass',
                420,
                3,
                K.gain(
                  [
                    [q, 0.45],
                    [q + 0.12, 0.001, 'x'],
                  ],
                  g,
                ),
              ),
            );
          if (b > 1 && [0, 3, 6, 10, 12].includes(i))
            for (const m of n.slice(1))
              K.osc(
                'sawtooth',
                M(m + 12),
                q,
                q + 0.2,
                K.filt(
                  'lowpass',
                  [
                    [q, 3600],
                    [q + 0.2, 500, 'x'],
                  ],
                  1,
                  K.gain(
                    [
                      [q, 0.11],
                      [q + 0.2, 0.001, 'x'],
                    ],
                    r,
                  ),
                ),
              );
        }
      }
    },
  ],
  happy: [
    'Happy tune',
    16,
    (K) => {
      const r = K.room(1.1, 0.25),
        ch = [
          [60, 64, 67],
          [55, 59, 62],
          [57, 60, 64],
          [53, 57, 60],
        ],
        mel = [
          76, 79, 81, 79, 76, 74, 72, 74, 74, 76, 79, 76, 74, 71, 72, 0, 76, 79, 81, 84, 81, 79, 76, 74, 72, 74, 76, 74,
          72, 69, 72, 0,
        ];
      for (let b = 0; b < 8; b++) {
        const t = b * 2,
          n = ch[b % 4];
        for (let i = 0; i < 8; i++) {
          const q = t + i * 0.25;
          if (i % 2) for (const m of n) K.pluck(q, M(m), 0.22, 0.15, r, 5);
          else K.pluck(q, M(n[i % 4 ? 2 : 0] - 24), 0.3, 0.34, r, 4);
        }
        for (const c of [0.5, 1.5]) K.tick(t + c, 1500, 1.4, 0.06, 0.55, r);
        for (let i = 0; i < 8; i++) K.tick(t + i * 0.25 + 0.125, 8000, 1, 0.025, 0.13, r);
      }
      mel.forEach((m, i) => {
        if (m) K.pluck(i * 0.5, M(m), 0.5, 0.24, r, 7);
      });
    },
    0.3,
  ],
  east: [
    'Oriental rhythm',
    17.6,
    (K) => {
      const r = K.room(1.3, 0.3, K.o, 3600),
        beat = 0.275,
        dum = (t, a = 1) => {
          K.hit(t, 128, 74, 0.26, a, r);
          K.tick(t, 480, 1.4, 0.02, 0.4 * a, r);
        },
        tek = (t, a = 1) => {
          K.tick(t, 2700, 2.6, 0.045, 0.8 * a, r);
          K.hit(t, 520, 420, 0.05, 0.35 * a, r);
        };
      for (let b = 0; b < 8; b++) {
        const t = b * beat * 8;
        dum(t);
        tek(t + beat, 0.8);
        tek(t + beat * 3, 0.8);
        dum(t + beat * 4, 0.95);
        tek(t + beat * 6, 0.9);
        for (const i of [2, 5, 7]) tek(t + beat * i, 0.3);
        if (b % 4 === 3) for (let i = 0; i < 4; i++) tek(t + beat * (6 + i * 0.5), 0.55);
      }
      const sc = [50, 51, 54, 55, 57, 58, 60, 62],
        ph = [7, 6, 5, 4, 5, 4, 3, 2, 3, 2, 1, 0, 1, 2, 3, -1, 4, 5, 4, 3, 2, 3, 2, 1, 2, 1, 0, 1, 2, 1, 0, -1];
      for (let k = 0; k < 2; k++)
        ph.forEach((d, i) => {
          if (d < 0) return;
          const t = k * 8.8 + i * beat,
            m = sc[d] + 12;
          if (t > 17) return;
          K.pluck(t, M(m), 0.55, 0.3, r, 9);
          if (i % 4 === 0) {
            K.pluck(t + 0.07, M(m), 0.3, 0.14, r, 9);
            K.pluck(t, M(38), 0.9, 0.22, r, 6);
          }
        });
    },
    0.4,
  ],
};
export const SOUNDS = [
  [
    'Film',
    [
      'whoosh',
      'fast',
      'deep',
      'impact',
      'boom',
      'sub',
      'riser',
      'swell',
      'brass',
      'braking',
      'heartb',
      'clock',
      'boomx',
    ],
  ],
  ['Nature', ['wind', 'rainS', 'thunder', 'fireS', 'sea', 'night', 'birds']],
  [
    'People and machines',
    ['walkS', 'runS', 'crowd', 'knock', 'typew', 'shutter', 'projector', 'vinyl', 'tv', 'tune', 'ring', 'car'],
  ],
  [
    'Interface and cartoon',
    [
      'pop',
      'click',
      'ding',
      'notif',
      'good',
      'bad',
      'reward',
      'boing',
      'laser',
      'glitchS',
      'magic',
      'drop',
      'beep',
      'count',
    ],
  ],
  ['Simple music', ['calm', 'pulse', 'tense', 'dance', 'happy', 'east']],
].map(([g, l]) => [g, l.map((id) => ({ id, n: S[id][0], len: S[id][1] }))]);

const done = new Map();
/* The finished sound as an AudioBuffer, brought to an even level. */
export function makeSound(id) {
  if (!done.has(id))
    done.set(
      id,
      (async () => {
        const [, len, f, fade = 0.005] = S[id],
          c = new OfflineAudioContext(2, Math.ceil(len * RATE), RATE),
          o = c.createGain();
        o.connect(c.destination);
        f(kit(c, o, len));
        const b = await c.startRendering();
        let p = 0;
        for (let ch = 0; ch < 2; ch++)
          for (const x of b.getChannelData(ch)) {
            const a = Math.abs(x);
            if (a > p) p = a;
          }
        if (p > 0)
          for (let ch = 0; ch < 2; ch++) {
            const d = b.getChannelData(ch),
              k = 0.8 / p,
              n = d.length;
            for (let i = 0; i < n; i++) d[i] *= k * Math.min(1, i / 48, (n - 1 - i) / (fade * RATE));
          }
        return b;
      })(),
    );
  return done.get(id);
}
