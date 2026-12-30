// Colour looks for film: each one is a small recipe that is worked out once into a colour cube, then applied by the graphics card.
// ev exposure, wb light gains, bw black-and-white weights, mx channel mix, co contrast, roll soft highlights, pull hues moved [around, width, to, how much, saturation],
// sat saturation, sh/mi/hi colour added to shadows, middle and highlights, lo/up darkest and brightest level, duo two colours instead of the original ones.
const mixv = (a, b, u) => a + (b - a) * u,
  cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  sm = (a, b, x) => {
    const t = cl((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const dh = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;
function hsv(r, g, b) {
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn;
  let h = 0;
  if (d > 1e-6) h = 60 * (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4);
  return [h, mx ? d / mx : 0, mx];
}
function rgb(h, s, v) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}
const lumi = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
export function graded(q, r, g, b) {
  let v = [r, g, b].map((x) => Math.pow(x, 2.2) * 2 ** (q.ev || 0));
  if (q.wb) v = v.map((x, i) => x * q.wb[i]);
  if (q.mx) v = [0, 1, 2].map((i) => Math.max(0, q.mx[i][0] * v[0] + q.mx[i][1] * v[1] + q.mx[i][2] * v[2]));
  if (q.bw) {
    const y = v[0] * q.bw[0] + v[1] * q.bw[1] + v[2] * q.bw[2];
    v = [y, y, y];
  }
  const co = q.co || 1;
  if (co !== 1) {
    const up = co < 1 ? 1 / (0.18 * Math.pow(1 / 0.18, co)) : 1;
    v = v.map((x) => 0.18 * Math.pow(x / 0.18, co) * mixv(1, up, Math.sqrt(cl(x))));
  }
  const ro = q.roll || 0;
  if (ro) v = v.map((x) => (x < 0.35 ? x : mixv(x, 0.35 + 0.65 * (1 - Math.exp(-(x - 0.35) / 0.65)), ro)));
  let d = v.map((x) => Math.pow(cl(x), 1 / 2.2));
  if (q.pull || q.sat !== undefined) {
    let [h, s, m] = hsv(...d);
    const y0 = lumi(d),
      h0 = h;
    let ks = q.sat ?? 1;
    for (const [c, w, to, amt, st = 1] of q.pull || []) {
      const k = sm(w, w * 0.35, Math.abs(dh(c, h0)));
      h += dh(h, to) * amt * k;
      ks *= mixv(1, st, k);
    }
    s = 1 - Math.pow(1 - cl(s), ks > 1 ? ks : 1);
    if (ks < 1) s *= ks;
    d = rgb((h + 360) % 360, s, m);
    const y1 = lumi(d),
      g0 = y1 > 1e-4 ? mixv(1, y0 / y1, 0.75) : 1;
    d = d.map((x) => cl(x * g0));
  }
  let y = lumi(d);
  if (q.duo) {
    const [a, z, k = 1, c] = q.duo;
    d = d.map((x, i) =>
      mixv(x, c ? (y < 0.5 ? mixv(a[i], c[i], y * 2) : mixv(c[i], z[i], y * 2 - 1)) : mixv(a[i], z[i], y), k),
    );
  }
  const ws = (1 - y) * (1 - y),
    wh = y * y,
    wm = 4 * y * (1 - y);
  d = d.map(
    (x, i) =>
      x + (q.sh ? q.sh[i] * ws * Math.min(1, y * 5 + 0.25) : 0) + (q.mi ? q.mi[i] * wm : 0) + (q.hi ? q.hi[i] * wh : 0),
  );
  const lo = q.lo || 0,
    up = q.up ?? 1;
  return d.map((x) => cl(lo + cl(x) * (up - lo)));
}
const WARM = [28, 75, 28],
  TEAL = [205, 95, 190];
export const LOOKS = [
  [
    'Teal and orange',
    {
      co: 1.12,
      roll: 0.5,
      pull: [
        [...WARM, 0.55, 1.12],
        [...TEAL, 0.7, 0.95],
        [110, 55, 150, 0.35, 0.7],
      ],
      sh: [-0.075, 0.018, 0.075],
      hi: [0.035, 0.008, -0.035],
    },
  ],
  [
    'Blockbuster',
    {
      co: 1.35,
      ev: 0.08,
      roll: 0.8,
      pull: [
        [...WARM, 0.75, 1.25],
        [...TEAL, 0.9, 1.05],
        [110, 60, 165, 0.6, 0.55],
      ],
      sh: [-0.115, 0.02, 0.105],
      hi: [0.05, 0.012, -0.05],
    },
  ],
  [
    'Warm print',
    {
      co: 1.14,
      roll: 0.8,
      wb: [1.05, 1, 0.9],
      sat: 1.05,
      pull: [
        [120, 60, 95, 0.3, 0.75],
        [220, 60, 205, 0.4, 0.8],
      ],
      sh: [0.012, -0.004, -0.012],
      hi: [0.02, 0.006, -0.05],
      lo: 0.02,
      up: 0.985,
    },
  ],
  [
    'Cool print',
    {
      co: 1.14,
      roll: 0.8,
      wb: [0.95, 1, 1.07],
      sat: 0.95,
      pull: [[120, 60, 140, 0.3, 0.75]],
      sh: [-0.02, 0.004, 0.035],
      hi: [0.01, 0.008, -0.008],
      lo: 0.018,
      up: 0.985,
    },
  ],
  [
    'Soft film',
    {
      co: 0.84,
      ev: 0.1,
      roll: 0.7,
      sat: 0.86,
      pull: [[110, 60, 90, 0.3, 0.8]],
      sh: [0.012, 0.012, 0.03],
      hi: [0.02, 0.008, -0.025],
      lo: 0.06,
      up: 0.97,
    },
  ],
  [
    'Slide film',
    {
      co: 1.24,
      ev: 0.05,
      roll: 0.75,
      sat: 1.22,
      pull: [
        [15, 40, 8, 0.4, 1.1],
        [215, 50, 222, 0.4, 1.15],
      ],
      sh: [-0.012, -0.006, 0.02],
    },
  ],
  ['Bleach bypass', { co: 1.5, ev: 0.06, roll: 0.6, sat: 0.38, sh: [-0.008, 0, 0.012] }],
  [
    'Thriller',
    {
      co: 1.3,
      ev: -0.12,
      roll: 0.7,
      sat: 0.62,
      wb: [0.93, 1, 1.06],
      pull: [
        [...WARM, 0.3, 1.15],
        [120, 70, 190, 0.5, 0.6],
      ],
      sh: [-0.05, 0.004, 0.045],
      hi: [0.004, 0.008, 0.004],
    },
  ],
  [
    'Horror',
    {
      co: 1.38,
      ev: -0.22,
      roll: 0.7,
      sat: 0.48,
      wb: [0.9, 1.04, 0.96],
      sh: [-0.04, 0.018, 0.012],
      hi: [0.006, 0.022, -0.02],
    },
  ],
  [
    'War film',
    {
      co: 1.3,
      ev: -0.04,
      roll: 0.6,
      sat: 0.5,
      wb: [1.04, 1.01, 0.86],
      pull: [[110, 60, 70, 0.5, 0.8]],
      sh: [0.004, 0.008, -0.012],
      hi: [0.018, 0.014, -0.03],
      lo: 0.012,
    },
  ],
  [
    'Golden hour',
    {
      co: 1.06,
      ev: 0.08,
      roll: 0.9,
      wb: [1.16, 1.0, 0.74],
      sat: 1.12,
      pull: [
        [120, 60, 80, 0.4, 0.9],
        [215, 60, 200, 0.3, 0.7],
      ],
      sh: [0.03, 0.0, 0.012],
      hi: [0.04, 0.014, -0.07],
    },
  ],
  [
    'Desert',
    {
      co: 1.2,
      ev: 0.06,
      roll: 0.8,
      wb: [1.14, 1.0, 0.66],
      sat: 0.86,
      pull: [[210, 80, 175, 0.5, 0.65]],
      sh: [0.03, 0.01, -0.02],
      hi: [0.03, 0.02, -0.06],
    },
  ],
  [
    'Autumn',
    {
      co: 1.14,
      roll: 0.7,
      wb: [1.06, 0.99, 0.84],
      pull: [
        [95, 62, 36, 0.75, 1.1],
        [220, 60, 200, 0.3, 0.75],
      ],
      sh: [0.012, -0.002, -0.004],
      hi: [0.02, 0.01, -0.03],
    },
  ],
  [
    'Candlelight',
    {
      co: 1.24,
      ev: -0.15,
      roll: 0.9,
      wb: [1.26, 0.92, 0.52],
      sat: 0.95,
      sh: [0.03, -0.006, -0.01],
      hi: [0.03, 0.02, -0.04],
    },
  ],
  [
    'Moonlight',
    {
      co: 1.24,
      ev: -1.0,
      roll: 0.5,
      sat: 0.4,
      wb: [0.5, 0.82, 1.5],
      sh: [-0.03, 0.0, 0.08],
      hi: [-0.03, 0.01, 0.05],
      up: 0.94,
    },
  ],
  [
    'Arctic',
    {
      co: 1.1,
      ev: 0.12,
      roll: 0.8,
      sat: 0.62,
      wb: [0.86, 1, 1.18],
      sh: [-0.02, 0.006, 0.045],
      hi: [-0.012, 0.006, 0.02],
    },
  ],
  [
    'Green night',
    {
      co: 1.3,
      ev: -0.16,
      roll: 0.7,
      sat: 0.55,
      wb: [0.8, 1.12, 0.78],
      sh: [-0.05, 0.04, -0.006],
      mi: [-0.02, 0.02, -0.015],
      hi: [-0.025, 0.035, -0.035],
    },
  ],
  [
    'Neon city',
    {
      co: 1.26,
      ev: -0.04,
      roll: 0.7,
      sat: 1.06,
      wb: [1.02, 0.9, 1.14],
      pull: [
        [60, 60, 350, 0.22, 1.1],
        [205, 95, 190, 0.5, 1.35],
        [110, 45, 172, 0.8, 1],
      ],
      sh: [0.045, -0.045, 0.15],
      mi: [0.012, -0.02, 0.03],
      hi: [-0.02, 0.014, 0.03],
    },
  ],
  [
    'Synth sunset',
    { co: 1.12, roll: 0.6, sat: 0.7, duo: [[0.07, 0.03, 0.2], [1, 0.86, 0.55], 0.62, [0.86, 0.22, 0.46]] },
  ],
  [
    'Pastel dream',
    { co: 0.78, ev: 0.3, roll: 0.9, sat: 0.72, sh: [0.03, 0.012, 0.05], hi: [0.02, -0.004, 0.004], lo: 0.1, up: 0.985 },
  ],
  [
    'Seventies',
    {
      co: 0.96,
      ev: 0.05,
      roll: 0.8,
      wb: [1.1, 1.0, 0.74],
      sat: 0.82,
      pull: [
        [215, 70, 185, 0.5, 0.6],
        [120, 60, 75, 0.5, 0.8],
      ],
      sh: [0.03, 0.012, -0.004],
      hi: [0.012, 0.008, -0.08],
      lo: 0.055,
      up: 0.95,
    },
  ],
  [
    'Faded memory',
    {
      co: 0.76,
      ev: 0.1,
      roll: 0.9,
      sat: 0.55,
      wb: [1.06, 1, 0.92],
      sh: [0.03, 0.02, 0.045],
      hi: [0.02, 0.012, -0.03],
      lo: 0.12,
      up: 0.94,
    },
  ],
  [
    'Cross process',
    {
      co: 1.32,
      ev: 0.05,
      roll: 0.5,
      sat: 1.15,
      sh: [-0.05, -0.004, 0.1],
      mi: [0.02, 0.03, -0.03],
      hi: [0.05, 0.05, -0.12],
    },
  ],
  [
    'Two-colour film',
    {
      co: 1.15,
      roll: 0.7,
      mx: [
        [1.02, 0.02, -0.04],
        [0.02, 0.55, 0.43],
        [-0.02, 0.5, 0.52],
      ],
      sat: 1.12,
      sh: [0.0, 0.01, 0.02],
      hi: [0.02, 0.008, -0.03],
      lo: 0.02,
    },
  ],
  ['Comic', { co: 1.42, ev: 0.1, roll: 0.6, sat: 1.5 }],
  [
    'Sepia',
    { co: 1.12, roll: 0.7, bw: [0.3, 0.59, 0.11], duo: [[0.09, 0.05, 0.03], [1, 0.93, 0.8], 1, [0.62, 0.46, 0.32]] },
  ],
  ['Noir', { co: 1.72, ev: 0.12, roll: 0.55, bw: [0.42, 0.5, 0.08] }],
  ['Silver screen', { co: 1.08, ev: 0.06, roll: 0.9, bw: [0.28, 0.6, 0.12], lo: 0.03, up: 0.98 }],
  ['Orthochromatic', { co: 1.28, ev: 0.18, roll: 0.8, bw: [0.02, 0.58, 0.4], lo: 0.025, up: 0.97 }],
  [
    'Cold steel',
    { co: 1.36, roll: 0.7, bw: [0.3, 0.59, 0.11], duo: [[0.02, 0.035, 0.06], [0.95, 0.985, 1], 1, [0.4, 0.47, 0.54]] },
  ],
];
export const N = 33;
export function cube(i) {
  const q = (LOOKS[i] || LOOKS[0])[1],
    d = new Uint8Array(N * N * N * 4);
  let k = 0;
  for (let b = 0; b < N; b++)
    for (let g = 0; g < N; g++)
      for (let r = 0; r < N; r++) {
        const c = graded(q, r / (N - 1), g / (N - 1), b / (N - 1));
        d[k++] = c[0] * 255 + 0.5;
        d[k++] = c[1] * 255 + 0.5;
        d[k++] = c[2] * 255 + 0.5;
        d[k++] = 255;
      }
  return d;
}

/* ---------- camera log to normal picture ---------- */
const prim = (r, g, b) => {
  const X = [r, g, b].map(([x, y]) => [x / y, 1, (1 - x - y) / y]),
    W = [0.3127 / 0.329, 1, (1 - 0.3127 - 0.329) / 0.329],
    M = [0, 1, 2].map((i) => X.map((c) => c[i])),
    s = mul(inv(M), W);
  return M.map((l) => l.map((x, i) => x * s[i]));
};
const mul = (M, v) => M.map((l) => l[0] * v[0] + l[1] * v[1] + l[2] * v[2]),
  inv = (m) => {
    const [a, b, c] = m[0],
      [d, e, f] = m[1],
      [g, h, i] = m[2],
      A = e * i - f * h,
      B = f * g - d * i,
      C = d * h - e * g,
      q = 1 / (a * A + b * B + c * C);
    return [
      [A * q, (c * h - b * i) * q, (b * f - c * e) * q],
      [B * q, (a * i - c * g) * q, (c * d - a * f) * q],
      [C * q, (b * g - a * h) * q, (a * e - b * d) * q],
    ];
  };
const R709 = inv(prim([0.64, 0.33], [0.3, 0.6], [0.15, 0.06])),
  p10 = (x) => 10 ** x;
const LOG = [
  [
    'S-Log3',
    prim([0.766, 0.275], [0.225, 0.8], [0.089, -0.087]),
    (x) =>
      x >= 171.2102946929 / 1023
        ? p10((x * 1023 - 420) / 261.5) * 0.19 - 0.01
        : ((x * 1023 - 95) * 0.01125) / (171.2102946929 - 95),
  ],
  [
    'LogC3',
    prim([0.684, 0.313], [0.221, 0.848], [0.0861, -0.102]),
    (x) =>
      x > 5.367655 * 0.010591 + 0.092809
        ? (p10((x - 0.385537) / 0.24719) - 0.052272) / 5.555556
        : (x - 0.092809) / 5.367655,
  ],
  [
    'V-Log',
    prim([0.73, 0.28], [0.165, 0.84], [0.1, -0.03]),
    (x) => (x < 0.181 ? (x - 0.125) / 5.6 : p10((x - 0.598206) / 0.241514) - 0.00873),
  ],
  [
    'C-Log3',
    prim([0.74, 0.27], [0.17, 1.14], [0.08, -0.1]),
    (x) =>
      0.9 *
      (x < 0.04076162
        ? -(p10((0.07623209 - x) / 0.42889912) - 1) / 14.98325
        : x <= 0.105357102
          ? (x - 0.073059361) / 2.3069815
          : (p10((x - 0.069886632) / 0.42889912) - 1) / 14.98325),
  ],
  [
    'D-Log',
    prim([0.71, 0.31], [0.21, 0.88], [0.09, -0.08]),
    (x) => (x <= 0.14 ? (x - 0.0929) / 6.025 : (p10(3.89616 * x - 2.27752) - 0.0108) / 0.9892),
  ],
  [
    'HLG',
    prim([0.708, 0.292], [0.17, 0.797], [0.131, 0.046]),
    (x) => 3 * (x <= 0.5 ? (x * x) / 3 : (Math.exp((x - 0.55991073) / 0.17883277) + 0.28466892) / 12),
  ],
  ['Flat (generic)', null, (x) => 0.18 * 2 ** ((x - 0.46) * 9.5) - 0.18 * 2 ** (-0.46 * 9.5)],
];
export const LOGS = LOG.map((l) => l[0]);
/* Light to screen with a film-like shoulder: middle grey stays put, six stops above it still hold detail. */
const tone = (x) => {
    x = Math.max(0, x);
    const a = (x * (x * 2.51 + 0.03)) / (x * (x * 2.43 + 0.59) + 0.14);
    return a;
  },
  K = (() => {
    let lo = 0.2,
      hi = 3;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      tone(0.18 * m) < 0.18 ? (lo = m) : (hi = m);
    }
    return lo;
  })();
export function logCube(i, ex = 0) {
  const gain = K * 2 ** ex;
  const [, P, f] = LOG[i] || LOG[0],
    M = P && R709.map((l) => [0, 1, 2].map((c) => l[0] * P[0][c] + l[1] * P[1][c] + l[2] * P[2][c])),
    d = new Uint8Array(N * N * N * 4),
    t = Array.from({ length: N }, (_, k) => f(k / (N - 1)));
  let k = 0;
  for (let b = 0; b < N; b++)
    for (let g = 0; g < N; g++)
      for (let r = 0; r < N; r++) {
        let v = [t[r], t[g], t[b]];
        if (M) v = mul(M, v);
        for (const x of v) d[k++] = cl(Math.pow(tone(x * gain), 1 / 2.2)) * 255 + 0.5;
        d[k++] = 255;
      }
  return d;
}
