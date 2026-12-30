// Ready-made film material: complete picture styles, camera moves, fire-and-weather elements, and titles. Each entry builds ordinary layers that stay editable.
import { S, newLayer, newFx, newAnim, newMask, zoom0, getVal, find } from './model.js';
import { K } from './presets.js';
import { LOOKS } from './looks.js';
import { D2R, copy } from './util.js';

const M = (C) => Math.min(C.w, C.h),
  look = (n) => LOOKS.findIndex((l) => l[0] === n);
const fxs = (L, C, l) => {
  for (const [id, p] of l) L.fx.push(newFx(id, L, C, p));
  return L;
};
const sheet = (C, name, l, o = {}) =>
    fxs(newLayer('solid', C, { name, w: C.w, h: C.h, color: [1, 1, 1, 1], ...o }), C, l),
  over = (C, name, l, o = {}) => fxs(newLayer('adjust', C, { name, ...o }), C, l);
const text = (C, t, font, weight, size, o = {}) => {
  const { p, tx, ...r } = o;
  return newLayer('text', C, {
    name: '',
    ...r,
    tx: { font, weight, ...tx },
    p: { text: t, size, position: [C.w / 2, C.h / 2, 0], ...p },
  });
};
const shape = (C, name, sh, p, o = {}) => newLayer('shape', C, { name, sh, p, ...o });
const key = (L, path, list) => {
    const P = find(L, path).p;
    P.k = list.map(([t, v, e]) => K(t, v, e));
    P.v = copy(P.k[0].v);
    return L;
  },
  fxKey = (L, i, k, list) => key(L, `fx:${L.fx[i].id}:${k}`, list),
  ex = (L, k, x) => {
    L.p[k].x = x;
    return L;
  };
const anim = (L, o, k, a, b, t0, t1, e = 'linear') => {
  const A = newAnim(o);
  A.p[k] = { v: b, k: [K(t0, a, e), K(t1, b, e)] };
  L.anim.push(A);
  return L;
};
const grad = (C, name, a, b, o) =>
  sheet(C, name, [['ramp', { p0: [C.w * 0.5, 0], c0: a, p1: [C.w * 0.5, C.h], c1: b }]], { label: 9, ...o });

/* ---------- whole-picture styles, on an adjustment layer above everything ---------- */
const lk = (n, amount = 100) => ['look', { kind: look(n), amount }],
  bars = (ratio, o) => ['bars', { ratio, ...o }];
export const STYLES = [
  [
    'modern',
    'Modern film',
    (C) => [
      over(C, 'Modern film', [lk('Warm print', 85), ['film', { gr: 24, hal: 35, weave: 6, flk: 5, dust: 0, vig: 24 }]]),
    ],
  ],
  [
    'block',
    'Blockbuster',
    (C) => [
      over(C, 'Blockbuster', [
        lk('Blockbuster'),
        ['anam', { thr: 90, amt: 38 }],
        ['film', { gr: 14, hal: 20, weave: 0, flk: 0, dust: 0, vig: 30 }],
        bars(0),
      ]),
    ],
  ],
  [
    'silent',
    'Silent film 1920',
    (C) => [
      over(C, 'Silent film', [
        ['posterT', { fps: 16 }],
        lk('Orthochromatic'),
        ['film', { gr: 62, gs: 2.6, hal: 30, weave: 80, flk: 70, dust: 80, scr: 65, vig: 85, cad: 16 }],
        bars(6),
      ]),
    ],
  ],
  [
    'newsreel',
    'Newsreel 1940',
    (C) => [
      over(C, 'Newsreel', [
        lk('Silver screen'),
        ['film', { gr: 55, gs: 2.2, hal: 20, weave: 45, flk: 35, dust: 45, scr: 45, vig: 45 }],
        bars(6),
      ]),
    ],
  ],
  [
    'fifties',
    'Colour film 1955',
    (C) => [
      over(C, 'Colour film 1955', [
        lk('Two-colour film', 75),
        ['film', { gr: 35, gs: 2, hal: 55, weave: 25, flk: 12, dust: 18, vig: 35 }],
      ]),
    ],
  ],
  [
    'home8',
    'Home movie 8 mm',
    (C) => [
      over(C, 'Home movie', [
        ['posterT', { fps: 18 }],
        lk('Seventies'),
        ['leak', { amount: 55 }],
        [
          'film',
          { gr: 72, gs: 3.4, hal: 65, halr: 60, weave: 90, flk: 35, dust: 55, scr: 25, vig: 70, age: 45, cad: 18 },
        ],
        bars(6, { fea: 14 }),
      ]),
    ],
  ],
  ['vhs', 'Video tape 1988', (C) => [over(C, 'Video tape', [['grade', { sat: 18, con: -8 }], ['vhs', {}], bars(6)])]],
  [
    'camcorder',
    'Camcorder',
    (C) => {
      const m = M(C),
        u = m * 0.052,
        t = (s, x, y, al, o) =>
          text(C, s, 'Roboto Mono', 700, u, { tx: { align: al }, p: { position: [x, y, 0], ...o } }),
        a = C.w * 0.055,
        b = C.h * 0.085,
        rec = t('REC', a + u * 1.1, b, 'left'),
        dot = shape(
          C,
          'Red dot',
          { kind: 'ellipse' },
          { size: [u * 0.62, u * 0.62], position: [a + u * 0.3, b, 0], fill: [1, 0.12, 0.1, 1] },
        ),
        clock = t('00:00:00', C.w - a, b, 'right'),
        date = t('PLAY  SP', a, C.h - b, 'left');
      ex(dot, 'opacity', 'time % 1 < 0.6 ? 100 : 0');
      ex(
        clock,
        'text',
        'const s = Math.floor(time); const p = n => (n < 10 ? "0" : "") + n; p(Math.floor(s / 3600)) + ":" + p(Math.floor(s / 60) % 60) + ":" + p(s % 60)',
      );
      const c = m * 0.09,
        w = m * 0.006,
        col = [1, 1, 1, 0.9],
        cor = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([x, y], i) => {
          const X = C.w / 2 + x * C.w * 0.42,
            Y = C.h / 2 + y * C.h * 0.37,
            P = {
              c: false,
              v: [
                [X - x * c, Y],
                [X, Y],
                [X, Y - y * c],
              ],
              i: [
                [0, 0],
                [0, 0],
                [0, 0],
              ],
              o: [
                [0, 0],
                [0, 0],
                [0, 0],
              ],
            };
          return shape(
            C,
            `Corner ${i + 1}`,
            { kind: 'path', fill: 'none', stroke: true, cap: 'butt', join: 'miter' },
            { path: P, position: [0, 0, 0], strokeC: col, strokeW: w },
          );
        });
      return [
        rec,
        dot,
        clock,
        date,
        ...cor,
        over(C, 'Camcorder picture', [
          ['vhs', { amount: 55, trk: 15, jit: 20, nse: 30 }],
          ['grade', { con: -6, sat: 10 }],
        ]),
      ];
    },
  ],
  [
    'security',
    'Security camera',
    (C) => {
      const m = M(C),
        u = m * 0.042,
        l = text(C, 'CAM 04', 'Roboto Mono', 700, u, {
          tx: { align: 'left' },
          p: { position: [C.w * 0.04, C.h * 0.07, 0] },
        }),
        t = text(C, '00:00:00', 'Roboto Mono', 700, u, {
          tx: { align: 'right' },
          p: { position: [C.w * 0.96, C.h * 0.93, 0] },
        });
      ex(
        t,
        'text',
        'const f = Math.floor((time % 1) * 25); const s = Math.floor(time); const p = n => (n < 10 ? "0" : "") + n; "22:14:" + p(s % 60) + ":" + p(f)',
      );
      return [
        l,
        t,
        over(C, 'Security camera', [
          ['posterT', { fps: 10 }],
          ['tint', { ca: [0.02, 0.05, 0.04, 1], cb: [0.82, 1, 0.9, 1], amount: 92 }],
          ['grade', { con: 22, expo: 0.15 }],
          ['noise', { amount: 14 }],
          ['lens', { amount: 28 }],
          ['vignette', { amount: 60, size: 55 }],
          ['crt', { size: 4, amount: 26, curve: 12, roll: 30, dark: true }],
        ]),
      ];
    },
  ],
  [
    'night',
    'Night vision',
    (C) => {
      const m = M(C);
      return [
        over(C, 'Night vision', [
          ['grade', { expo: 0.9, con: 14 }],
          ['tint', { ca: [0, 0.04, 0.01, 1], cb: [0.5, 1, 0.42, 1], amount: 100 }],
          ['glow', { thr: 45, r: m * 0.03, amt: 90 }],
          ['noise', { amount: 26 }],
          ['crt', { size: 3, amount: 22, curve: 0, roll: 0 }],
          ['bars', { ratio: 7, fea: m * 0.5, done: 92 }],
          ['vignette', { amount: 95, size: 42, soft: 30 }],
        ]),
      ];
    },
  ],
  [
    'thermal',
    'Heat camera',
    (C) => [
      over(C, 'Heat camera', [
        ['blur', { r: 6, edge: true }],
        [
          'colorama',
          {
            src: 0,
            cyc: 1,
            k0: [0.03, 0.02, 0.25, 1],
            k1: [0.55, 0.05, 0.6, 1],
            k2: [1, 0.5, 0.08, 1],
            k3: [1, 1, 0.75, 1],
          },
        ],
      ]),
    ],
  ],
  [
    'dream',
    'Dream',
    (C) => {
      const m = M(C);
      return [
        over(C, 'Dream', [
          lk('Pastel dream', 85),
          ['glow', { thr: 35, r: m * 0.09, amt: 95 }],
          ['tilt', { wid: m * 0.45, fea: m * 0.5, r: m * 0.02, st: 105 }],
          ['vignette', { amount: 55, size: 62, soft: 90, col: [1, 0.97, 0.95, 1] }],
        ]),
      ];
    },
  ],
  [
    'flashback',
    'Flashback',
    (C) => {
      const m = M(C);
      return [
        over(C, 'Flashback', [
          lk('Sepia', 78),
          ['glow', { thr: 45, r: m * 0.07, amt: 80 }],
          ['film', { gr: 40, gs: 2.4, hal: 30, weave: 30, flk: 40, dust: 35, vig: 0 }],
          ['vignette', { amount: 80, size: 55, soft: 85, col: [1, 0.95, 0.84, 1] }],
        ]),
      ];
    },
  ],
  [
    'under',
    'Under water',
    (C) => {
      const m = M(C);
      return [
        over(C, 'Under water', [
          ['turb', { amt: m * 0.02, size: m * 0.34, speed: 0.5, edge: 2 }],
          ['grade', { temp: -46, tint: -14, con: -8, expo: -0.12 }],
          ['tint', { ca: [0, 0.09, 0.2, 1], cb: [0.62, 1, 0.96, 1], amount: 42 }],
          ['caust', { size: m * 0.24, op: 70 }],
          [
            'shafts',
            { pos: [C.w * 0.4, -C.h * 0.2], angle: 88, spr: 80, len: C.h * 1.5, op: 60, col: [0.6, 0.95, 1, 1] },
          ],
          ['vignette', { amount: 55, size: 55, col: [0, 0.1, 0.2, 1] }],
        ]),
      ];
    },
  ],
  [
    'dizzy',
    'Dizzy',
    (C) => {
      const m = M(C),
        L = over(C, 'Dizzy', [
          ['wave', { hgt: m * 0.022, wid: m * 0.7, speed: 0.35, angle: 80, edge: 2 }],
          ['rblur', { kind: 0, amount: 22 }],
          ['rgbs', { amt: m * 0.008, edge: 1 }],
          ['hs', { sat: 25 }],
        ]);
      ex(L, 'opacity', '100');
      L.fx[1].p.amount.x = '18 + Math.sin(time * 2.2) * 14';
      L.fx[2].p.angle.x = 'time * 90';
      return [L];
    },
  ],
  [
    'comic',
    'Comic book',
    (C) => {
      const m = M(C);
      return [
        over(C, 'Comic book', [
          ['oil', { r: Math.max(3, m * 0.005) }],
          ['grade', { expo: 0.28, sat: 24 }],
          ['toon', { r: Math.max(3, m * 0.006), lev: 6, edge: 100 }],
          ['halftone', { size: m * 0.0105, angle: 35, mode: 2 }],
        ]),
      ];
    },
  ],
  [
    'painting',
    'Painting',
    (C) => {
      const m = M(C);
      return [
        over(C, 'Painting', [
          ['oil', { r: Math.max(3, m * 0.007) }],
          ['grade', { sat: 22, con: 10 }],
          ['noise', { amount: 5 }],
          ['vignette', { amount: 28, size: 62 }],
        ]),
      ];
    },
  ],
  [
    'pencil',
    'Pencil drawing',
    (C) => [
      over(C, 'Pencil drawing', [
        ['blur', { r: 2, edge: true }],
        ['edges', { amt: 190, inv: true, col: [0.18, 0.18, 0.22, 1], mixo: 12 }],
        ['noise', { amount: 9 }],
        ['tint', { ca: [0.12, 0.12, 0.16, 1], cb: [0.97, 0.955, 0.92, 1], amount: 100 }],
      ]),
    ],
  ],
  [
    'mini',
    'Miniature',
    (C) => {
      const m = M(C);
      return [
        over(C, 'Miniature', [
          ['posterT', { fps: 12 }],
          ['tilt', { wid: m * 0.13, fea: m * 0.38, r: m * 0.022, st: 142 }],
          ['grade', { con: 14 }],
        ]),
      ];
    },
  ],
  [
    'oldtv',
    'Old television',
    (C) => {
      const m = M(C);
      return [
        over(C, 'Old television', [
          lk('Silver screen'),
          ['statc', { amount: 9 }],
          ['glow', { thr: 55, r: m * 0.02, amt: 60 }],
          ['vignette', { amount: 60, size: 52 }],
          bars(6),
          ['crt', { size: m * 0.0046, amount: 55, curve: 46, roll: 40, dark: true }],
        ]),
      ];
    },
  ],
  [
    'horror',
    'Horror',
    (C) => {
      const L = over(C, 'Horror', [
        lk('Horror'),
        ['film', { gr: 48, hal: 10, weave: 14, flk: 55, dust: 15, vig: 82 }],
        ['rgbs', { amt: M(C) * 0.0025, rad: true, edge: 1 }],
      ]);
      return [L];
    },
  ],
  [
    'scifi',
    'Science fiction',
    (C) => [
      over(C, 'Science fiction', [
        lk('Arctic', 70),
        ['anam', { thr: 78, amt: 120, col: [0.2, 0.75, 1, 1] }],
        ['rgbs', { amt: M(C) * 0.0022, rad: true, edge: 1 }],
        ['film', { gr: 10, hal: 0, weave: 0, flk: 0, dust: 0, vig: 35 }],
        bars(0),
      ]),
    ],
  ],
  [
    'neon',
    'Neon night',
    (C) => {
      const m = M(C);
      return [
        over(C, 'Neon night', [
          lk('Neon city'),
          ['glow', { thr: 50, r: m * 0.05, amt: 110, col: [1, 0.75, 1, 1] }],
          ['leak', { kind: 3, amount: 40 }],
          ['vignette', { amount: 45, size: 58 }],
        ]),
      ];
    },
  ],
  [
    'western',
    'Western',
    (C) => [
      over(C, 'Western', [
        lk('Desert'),
        ['film', { gr: 40, gs: 2, hal: 45, weave: 22, flk: 14, dust: 30, scr: 10, vig: 45 }],
        bars(1),
      ]),
    ],
  ],
];

/* ---------- camera moves ---------- */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  add = (a, b, k = 1) => a.map((x, i) => x + b[i] * k),
  len = (a) => Math.hypot(...a),
  unit = (a) => {
    const l = len(a) || 1;
    return a.map((x) => x / l);
  };
/* cam: works on a 3D camera (g gives where it is, what it looks at, its lens). flat: works on any layer, or on a null that carries the whole scene. */
export const MOVES = [
  [
    'push',
    'Push in',
    {
      cam: (q, g) =>
        q.pos(
          [
            [0, g.p],
            [1, add(g.p, g.d, 0.38)],
          ],
          'ease',
        ),
      flat: (q) =>
        q.scale(
          [
            [0, 1],
            [1, 1.22],
          ],
          'ease',
        ),
    },
  ],
  [
    'pull',
    'Pull out',
    {
      cam: (q, g) =>
        q.pos(
          [
            [0, add(g.p, g.d, 0.4)],
            [1, g.p],
          ],
          'ease',
        ),
      flat: (q) =>
        q.scale(
          [
            [0, 1.24],
            [1, 1],
          ],
          'ease',
        ),
    },
  ],
  [
    'left',
    'Slide left',
    {
      cam: (q, g) => {
        const v = add([0, 0, 0], g.r, -g.D * 0.22);
        q.pos(
          [
            [0, add(g.p, v, -1)],
            [1, add(g.p, v)],
          ],
          'ease',
        );
        q.poi(
          [
            [0, add(g.t, v, -1)],
            [1, add(g.t, v)],
          ],
          'ease',
        );
      },
      flat: (q) => {
        q.scale([
          [0, 1.18],
          [1, 1.18],
        ]);
        q.move(
          [
            [0, [-0.075, 0]],
            [1, [0.075, 0]],
          ],
          'ease',
        );
      },
    },
  ],
  [
    'right',
    'Slide right',
    {
      cam: (q, g) => {
        const v = add([0, 0, 0], g.r, g.D * 0.22);
        q.pos(
          [
            [0, add(g.p, v, -1)],
            [1, add(g.p, v)],
          ],
          'ease',
        );
        q.poi(
          [
            [0, add(g.t, v, -1)],
            [1, add(g.t, v)],
          ],
          'ease',
        );
      },
      flat: (q) => {
        q.scale([
          [0, 1.18],
          [1, 1.18],
        ]);
        q.move(
          [
            [0, [0.075, 0]],
            [1, [-0.075, 0]],
          ],
          'ease',
        );
      },
    },
  ],
  [
    'up',
    'Crane up',
    {
      cam: (q, g) =>
        q.pos(
          [
            [0, add(g.p, [0, g.D * 0.1, 0])],
            [1, add(g.p, [0, -g.D * 0.55, 0])],
          ],
          'ease',
        ),
      flat: (q) => {
        q.scale([
          [0, 1.2],
          [1, 1.2],
        ]);
        q.move(
          [
            [0, [0, -0.08]],
            [1, [0, 0.08]],
          ],
          'ease',
        );
      },
    },
  ],
  [
    'down',
    'Crane down',
    {
      cam: (q, g) =>
        q.pos(
          [
            [0, add(g.p, [0, -g.D * 0.6, 0])],
            [1, g.p],
          ],
          'ease',
        ),
      flat: (q) => {
        q.scale([
          [0, 1.2],
          [1, 1.2],
        ]);
        q.move(
          [
            [0, [0, 0.08]],
            [1, [0, -0.08]],
          ],
          'ease',
        );
      },
    },
  ],
  [
    'orbit',
    'Orbit',
    {
      cam: (q, g) => q.turn(-32, 32, 'ease'),
      flat: (q) => {
        q.scale([
          [0, 1.16],
          [1, 1.16],
        ]);
        q.tilt(
          [
            [0, -16],
            [1, 16],
          ],
          'ease',
        );
      },
    },
  ],
  [
    'turn',
    'Full turn',
    {
      cam: (q) => q.turn(0, 360, 'linear'),
      flat: (q) =>
        q.tilt(
          [
            [0, 0],
            [1, 360],
          ],
          'linear',
        ),
    },
  ],
  [
    'vertigo',
    'Vertigo zoom',
    {
      cam: (q, g) => {
        q.pos(
          [
            [0, g.p],
            [1, add(g.p, g.d, 0.55)],
          ],
          'ease',
        );
        q.zoom(
          [
            [0, g.z],
            [1, g.z * 0.45],
          ],
          'ease',
        );
      },
      flat: (q) => {
        q.scale(
          [
            [0, 1],
            [1, 1.5],
          ],
          'ease',
        );
        q.fx(
          'bulge',
          { r: 1.1, amount: 0 },
          'amount',
          [
            [0, 0],
            [1, -48],
          ],
          'ease',
        );
      },
    },
  ],
  [
    'fly',
    'Fly through',
    {
      cam: (q, g) => {
        q.pos(
          [
            [0, add(g.p, g.d, -0.5)],
            [1, add(g.p, g.d, 1.15)],
          ],
          'easeIn',
        );
        q.poi(
          [
            [0, g.t],
            [1, add(g.t, g.d, 1.4)],
          ],
          'easeIn',
        );
      },
      flat: (q) => {
        q.scale(
          [
            [0, 1],
            [1, 2.6],
          ],
          'easeIn',
        );
        q.fx(
          'rblur',
          { kind: 0, amount: 0 },
          'amount',
          [
            [0, 0],
            [1, 34],
          ],
          'easeIn',
        );
      },
    },
  ],
  [
    'reveal',
    'Drone reveal',
    {
      cam: (q, g) => {
        q.pos(
          [
            [0, add(add(g.p, g.d, 0.62), [0, g.D * 0.02, 0])],
            [1, add(add(g.p, g.d, -0.35), [0, -g.D * 0.75, 0])],
          ],
          'ease',
        );
        q.poi(
          [
            [0, add(g.t, [0, g.D * 0.16, 0])],
            [1, g.t],
          ],
          'ease',
        );
      },
      flat: (q) => {
        q.scale(
          [
            [0, 1.75],
            [1, 1],
          ],
          'ease',
        );
        q.move(
          [
            [0, [0, -0.14]],
            [1, [0, 0]],
          ],
          'ease',
        );
      },
    },
  ],
  [
    'burns',
    'Photo drift',
    {
      cam: (q, g) => {
        const v = add([0, 0, 0], g.r, g.D * 0.1);
        q.pos(
          [
            [0, add(g.p, v, -1)],
            [1, add(add(g.p, g.d, 0.2), v)],
          ],
          'linear',
        );
      },
      flat: (q) => {
        q.scale(
          [
            [0, 1.06],
            [1, 1.24],
          ],
          'linear',
        );
        q.move(
          [
            [0, [0.02, 0.015]],
            [1, [-0.035, -0.03]],
          ],
          'linear',
        );
      },
    },
  ],
  [
    'hand',
    'Handheld',
    {
      cam: (q, g) => {
        q.wig('position', 0.9, g.D * 0.012);
        q.wig('poi', 0.7, g.D * 0.016);
      },
      flat: (q) => {
        q.scale([
          [0, 1.07],
          [1, 1.07],
        ]);
        q.wig('position', 0.9, 0.016);
        q.wig('rotation', 0.7, 0.9);
      },
    },
  ],
  [
    'shake',
    'Earthquake',
    {
      cam: (q, g) => {
        q.wig('position', 13, g.D * 0.03);
        q.wig('poi', 11, g.D * 0.03);
      },
      flat: (q) => {
        q.scale([
          [0, 1.12],
          [1, 1.12],
        ]);
        q.wig('position', 13, 0.035);
        q.wig('rotation', 11, 2.2);
        q.blur();
      },
    },
  ],
  [
    'crash',
    'Crash zoom',
    {
      now: 0.4,
      cam: (q, g) =>
        q.zoom(
          [
            [0, g.z],
            [1, g.z * 2.3],
          ],
          'strong',
        ),
      flat: (q) => {
        q.scale(
          [
            [0, 1],
            [1, 1.9],
          ],
          'strong',
        );
        q.fx(
          'rblur',
          { kind: 0, amount: 0 },
          'amount',
          [
            [0, 0],
            [0.5, 46],
            [1, 0],
          ],
          'ease',
        );
      },
    },
  ],
  [
    'dutch',
    'Dutch tilt',
    {
      cam: (q) =>
        q.roll(
          [
            [0, 0],
            [1, 14],
          ],
          'ease',
        ),
      flat: (q) => {
        q.scale(
          [
            [0, 1.04],
            [1, 1.24],
          ],
          'ease',
        );
        q.spin(
          [
            [0, 0],
            [1, -9],
          ],
          'ease',
        );
      },
    },
  ],
  [
    'focus',
    'Come into focus',
    {
      now: 1.4,
      cam: (q, g) => {
        q.set('aperture', 60);
        q.key(
          'focus',
          [
            [0, g.D * 0.25],
            [1, g.D],
          ],
          'ease',
        );
      },
      flat: (q) =>
        q.fx(
          'bokeh',
          { r: 0 },
          'r',
          [
            [0, 0.035],
            [1, 0],
          ],
          'ease',
          true,
        ),
    },
  ],
  [
    'defocus',
    'Lose focus',
    {
      end: 1.4,
      cam: (q, g) => {
        q.set('aperture', 60);
        q.key(
          'focus',
          [
            [0, g.D],
            [1, g.D * 0.25],
          ],
          'ease',
        );
      },
      flat: (q) =>
        q.fx(
          'bokeh',
          { r: 0 },
          'r',
          [
            [0, 0],
            [1, 0.035],
          ],
          'ease',
          true,
        ),
    },
  ],
  [
    'beat',
    'Zoom on the beat',
    {
      cam: (q, g) => q.expr('zoom', 'value * (1 + audioLevel() * 0.14)'),
      flat: (q) => q.expr('scale', 'value * (1 + audioLevel() * 0.14)'),
    },
  ],
];
/* The hands that carry a move out. t0..t1 is the time it takes. */
export function moveCamera(L, C, id, t0, t1) {
  const D0 = MOVES.find((m) => m[0] === id)[2],
    T = (u) => t0 + (t1 - t0) * u - L.st,
    v = (k) => copy(getVal(L, k, t0)),
    put = (k, l, e) => {
      const P = L.p[k];
      delete P.x;
      P.k = l.map(([u, x]) => K(T(u), x, e));
    };
  if (L.type === 'camera') {
    const p = v('position'),
      t = v('poi'),
      d = add(t, p, -1),
      D = len(d) || 1,
      r = unit(cross([0, 1, 0], unit(d))),
      g = { p, t, d, D, r: len(r) ? r : [1, 0, 0], z: v('zoom') };
    D0.cam(
      {
        pos: (l, e) => put('position', l, e),
        poi: (l, e) => put('poi', l, e),
        zoom: (l, e) => put('zoom', l, e),
        roll: (l, e) => put('rotation', l, e),
        key: put,
        set: (k, x) => {
          L.p[k] = { v: x };
        },
        wig: (k, f, a) => {
          L.p[k].x = `wiggle(${f}, ${Math.round(a * 10) / 10})`;
        },
        expr: (k, x) => {
          L.p[k].x = x;
        },
        turn: (a, b, e) => {
          const n = Math.max(2, Math.round(Math.abs(b - a) / 15)),
            q = add(p, t, -1),
            at = (w) => {
              const c = Math.cos(w * D2R),
                s = Math.sin(w * D2R);
              return [t[0] + q[0] * c + q[2] * s, p[1], t[2] - q[0] * s + q[2] * c];
            },
            l = [];
          for (let i = 0; i <= n; i++) l.push([i / n, at(a + ((b - a) * i) / n)]);
          const ez = (u) => (e === 'linear' ? u : u * u * (3 - 2 * u)),
            iv = (y) => {
              let lo = 0,
                hi = 1;
              for (let i = 0; i < 24; i++) {
                const m = (lo + hi) / 2;
                ez(m) < y ? (lo = m) : (hi = m);
              }
              return lo;
            };
          put(
            'position',
            l.map(([u, x]) => [iv(u), x]),
            'linear',
          );
          const k = L.p.position.k,
            h = (4 / 3) * Math.tan((((b - a) / n) * D2R) / 4);
          k.forEach((o, i) => {
            const w = (a + ((b - a) * i) / n) * D2R,
              tan = [(-q[0] * Math.sin(w) + q[2] * Math.cos(w)) * h, 0, (-q[0] * Math.cos(w) - q[2] * Math.sin(w)) * h];
            if (i < n) o.to = tan;
            if (i) o.ti = tan.map((x) => -x);
          });
        },
      },
      g,
    );
    return;
  }
  /* An adjustment layer moves the whole picture under it with a Transform effect; any other layer moves itself. */
  if (L.type === 'adjust') {
    const c = [C.w / 2, C.h / 2],
      f = newFx('xform', L, C, { anc: c, pos: [...c] }),
      kf = (P, l, e) => {
        P.k = l.map(([u, x]) => K(T(u), x, e));
        P.v = copy(l[0][1]);
      },
      on = [];
    let used = false,
      tl = null;
    D0.flat({
      scale: (l, e) => {
        used = true;
        if (l[0][1] === l[l.length - 1][1]) f.p.sx.v = f.p.sy.v = l[0][1] * 100;
        else
          for (const k of ['sx', 'sy'])
            kf(
              f.p[k],
              l.map(([u, k]) => [u, k * 100]),
              e,
            );
      },
      move: (l, e) => {
        used = true;
        kf(
          f.p.pos,
          l.map(([u, d]) => [u, [c[0] + d[0] * C.w, c[1] + d[1] * C.h]]),
          e,
        );
      },
      spin: (l, e) => {
        used = true;
        kf(f.p.rota, l, e);
      },
      tilt: (l, e) => {
        tl = newFx('tilt3', L, C, { edge: 2 });
        kf(tl.p.roty, l, e);
      },
      wig: (k, q, a) => {
        used = true;
        f.p[k === 'position' ? 'pos' : 'rota'].x =
          `wiggle(${q}, ${Math.round(a * (k === 'position' ? C.w : 1) * 10) / 10})`;
      },
      expr: (k, x) => {
        used = true;
        f.p.sx.x = f.p.sy.x = x;
      },
      blur: () => {},
      fx: (type, o, k, l, e, px) => {
        const g = newFx(type, L, C, type === 'bulge' ? { ...o, r: Math.max(C.w, C.h) * o.r } : o);
        kf(
          g.p[k],
          l.map(([u, x]) => [u, px ? x * C.h : x]),
          e,
        );
        on.push(g);
      },
    });
    L.fx.push(...[tl, used && f, ...on].filter(Boolean));
    return;
  }
  const s = v('scale'),
    p = v('position'),
    r = v('rotation');
  D0.flat({
    scale: (l, e) =>
      l[0][1] === l[l.length - 1][1]
        ? (delete L.p.scale.k, (L.p.scale.v = s.map((x, i) => (i < 2 ? x * l[0][1] : x))))
        : put(
            'scale',
            l.map(([u, k]) => [u, s.map((x, i) => (i < 2 ? x * k : x))]),
            e,
          ),
    move: (l, e) =>
      put(
        'position',
        l.map(([u, d]) => [u, [p[0] + d[0] * C.w, p[1] + d[1] * C.h, p[2] || 0]]),
        e,
      ),
    spin: (l, e) =>
      put(
        'rotation',
        l.map(([u, d]) => [u, r + d]),
        e,
      ),
    tilt: (l, e) => {
      L.d3 = true;
      put('ry', l, e);
    },
    wig: (k, f, a) => {
      L.p[k].x = `wiggle(${f}, ${Math.round(a * (k === 'position' ? C.w : 1) * 10) / 10})`;
    },
    expr: (k, x) => {
      L.p[k].x = x;
    },
    blur: () => {
      L.mb = true;
    },
    fx: (type, o, k, l, e, px) => {
      if (!['null', 'camera', 'light', 'audio'].includes(L.type)) {
        const f = newFx(type, L, C, type === 'bulge' ? { ...o, r: (Math.max(C.w, C.h) * o.r) / (s[0] / 100 || 1) } : o);
        f.p[k].k = l.map(([u, x]) => K(T(u), px ? (x * C.h) / (s[0] / 100 || 1) : x, e));
        L.fx.push(f);
      }
    },
  });
}

/* ---------- elements: sky, weather, fire, light ---------- */
const part = (C, name, p, o) => sheet(C, name, [['particles', p]], { blend: 'add', ...o });
export const ELEMENTS = [
  [
    'Fire and smoke',
    [
      [
        'fire',
        'Fire',
        (C) => [sheet(C, 'Fire', [['fire', { pos: [C.w / 2, C.h * 0.985], wid: M(C) * 0.5, hgt: C.h * 0.78 }]])],
      ],
      [
        'wall',
        'Wall of fire',
        (C) => [
          sheet(C, 'Wall of fire', [
            ['fire', { pos: [C.w / 2, C.h * 1.01], wid: C.w * 1.25, hgt: C.h * 0.66, tur: 70 }],
          ]),
        ],
      ],
      [
        'blast',
        'Explosion',
        (C) => {
          const m = M(C),
            a = sheet(C, 'Explosion', [['burst', { size: m * 0.44 }]], { len: 1.9 }),
            w = over(C, 'Shockwave', [['shock', { spd: m * 1.5, wid: m * 0.16, amt: m * 0.09, life: 1 }]], { len: 1 }),
            f = sheet(C, 'Flash', [], { len: 0.5, blend: 'add', color: [1, 0.8, 0.5, 1] });
          key(f, 'opacity', [
            [0, 90, 'easeOut'],
            [0.45, 0],
          ]);
          return [f, w, a];
        },
      ],
      [
        'smoke',
        'Smoke',
        (C) => [sheet(C, 'Smoke', [['smokec', { pos: [C.w / 2, C.h], wid: M(C) * 0.16, hgt: C.h * 0.95 }]])],
      ],
      [
        'embers',
        'Flying embers',
        (C) => {
          const m = M(C);
          return [
            part(C, 'Embers', {
              pos: [C.w / 2, C.h * 1.03],
              ew: C.w * 1.1,
              rate: 60,
              life: 4.2,
              vel: C.h * 0.27,
              dirA: -88,
              spread: 40,
              turb: m * 0.13,
              s0: m * 0.026,
              s1: m * 0.009,
              c0: [1, 0.78, 0.35, 1],
              c1: [1, 0.2, 0.03, 0.9],
              rnd: 80,
              pre: 5,
            }),
          ].map((l) => fxs(l, C, [['glow', { thr: 0, r: m * 0.012, amt: 110, col: [1, 0.5, 0.15, 1] }]]));
        },
      ],
      [
        'sparks',
        'Sparks',
        (C) => {
          const m = M(C);
          return [
            part(C, 'Sparks', {
              pos: [C.w * 0.5, C.h * 0.55],
              rate: 230,
              life: 1.1,
              vel: m * 0.85,
              dirA: -90,
              spread: 170,
              grav: m * 1.7,
              shp: 6,
              s0: m * 0.022,
              s1: m * 0.006,
              c0: [1, 0.95, 0.7, 1],
              c1: [1, 0.4, 0.05, 1],
              rnd: 85,
              pre: 1,
            }),
          ];
        },
      ],
      [
        'haze',
        'Heat haze',
        (C) => {
          const m = M(C);
          return [over(C, 'Heat haze', [['turb', { amt: m * 0.02, size: m * 0.07, oct: 2, speed: 2.6, edge: 2 }]])];
        },
      ],
      [
        'fog',
        'Fog',
        (C) => {
          const L = sheet(
            C,
            'Fog',
            [
              [
                'fractal',
                {
                  kind: 0,
                  con: 120,
                  bri: -4,
                  size: C.w * 0.42,
                  sy: 42,
                  oct: 5,
                  speed: 0.35,
                  c0: [0.86, 0.9, 0.95, 0],
                  c1: [0.92, 0.95, 1, 1],
                  asA: true,
                },
              ],
            ],
            { blend: 'normal', p: { opacity: 62 } },
          );
          L.fx[0].p.ox.x = 'time * ' + Math.round(C.w * 0.022);
          const m = newMask(
            {
              c: true,
              v: [
                [-C.w * 0.1, C.h * 0.36],
                [C.w * 1.1, C.h * 0.36],
                [C.w * 1.1, C.h * 1.3],
                [-C.w * 0.1, C.h * 1.3],
              ],
              i: [
                [0, 0],
                [0, 0],
                [0, 0],
                [0, 0],
              ],
              o: [
                [0, 0],
                [0, 0],
                [0, 0],
                [0, 0],
              ],
            },
            { feather: C.h * 0.5 },
          );
          L.masks.push(m);
          return [L];
        },
      ],
    ],
  ],
  [
    'Weather',
    [
      [
        'rain',
        'Rain',
        (C) => [
          over(C, 'Rain', [
            ['grade', { temp: -14, expo: -0.18, sat: -14 }],
            ['rain', { size: M(C) * 0.0028, len: M(C) * 0.06, dens: 70 }],
          ]),
        ],
      ],
      [
        'storm',
        'Thunderstorm',
        (C) => {
          const m = M(C),
            b = sheet(
              C,
              'Lightning',
              [
                [
                  'bolt',
                  {
                    p0: [C.w * 0.32, -C.h * 0.03],
                    p1: [C.w * 0.62, C.h * 0.92],
                    wid: m * 0.004,
                    gl: m * 0.06,
                    fork: 70,
                    keep: false,
                    speed: 9,
                  },
                ],
              ],
              { blend: 'add' },
            ),
            f = over(C, 'Storm', [
              ['grade', { temp: -28, expo: -0.55, sat: -28, con: 14 }],
              ['rain', { size: m * 0.003, len: m * 0.08, dens: 90, wind: 18, speed: 1.3 }],
            ]);
          const x =
            'const t = (time - startTime) % 3.1; const on = t < 0.09 || t > 0.16 && t < 0.24 || t > 1.9 && t < 1.97 || t > 2.03 && t < 2.2; ';
          ex(b, 'opacity', x + 'on ? 100 : 0');
          f.fx[0].p.expo.x = x + 'on ? 0.75 : value';
          return [b, f];
        },
      ],
      [
        'snow',
        'Snow',
        (C) => [
          over(C, 'Snow', [
            ['grade', { temp: -12, sat: -12 }],
            ['snow', { size: M(C) * 0.009, dens: 70 }],
          ]),
        ],
      ],
      [
        'bliz',
        'Blizzard',
        (C) => {
          const m = M(C);
          return [
            over(C, 'Blizzard', [
              ['grade', { temp: -20, sat: -45, con: -22, expo: 0.12 }],
              ['snow', { size: m * 0.007, dens: 100, speed: 3.2, wind: 78 }],
              ['snow', { size: m * 0.016, dens: 70, speed: 4.4, wind: 90, op: 55 }],
            ]),
          ];
        },
      ],
      [
        'leaves',
        'Falling leaves',
        (C) => {
          const m = M(C);
          return [
            part(
              C,
              'Leaves',
              {
                pos: [C.w * 0.45, -C.h * 0.06],
                ew: C.w * 1.3,
                rate: 7,
                life: 7,
                vel: m * 0.17,
                dirA: 78,
                spread: 30,
                turb: m * 0.22,
                shp: 7,
                s0: m * 0.06,
                s1: m * 0.056,
                c0: [0.92, 0.5, 0.1, 1],
                c1: [0.78, 0.24, 0.06, 1],
                rnd: 60,
                pre: 8,
                add: false,
              },
              { blend: 'normal' },
            ),
          ];
        },
      ],
      ['sky', 'Blue sky', (C) => [sheet(C, 'Sky', [['clouds', {}]], { back: 1 })]],
      [
        'sunset',
        'Sunset sky',
        (C) => [
          sheet(
            C,
            'Sunset',
            [
              [
                'clouds',
                {
                  cov: 62,
                  sun: [C.w * 0.5, C.h * 0.8],
                  c0: [0.16, 0.16, 0.4, 1],
                  c1: [1, 0.56, 0.3, 1],
                  c2: [1, 0.74, 0.52, 1],
                  c3: [0.42, 0.24, 0.4, 1],
                },
              ],
            ],
            { back: 1 },
          ),
        ],
      ],
      [
        'stormsky',
        'Dark sky',
        (C) => [
          sheet(
            C,
            'Dark sky',
            [
              [
                'clouds',
                {
                  cov: 88,
                  speed: 2.4,
                  sun: [C.w * 0.3, C.h * 0.2],
                  c0: [0.07, 0.09, 0.13, 1],
                  c1: [0.34, 0.38, 0.43, 1],
                  c2: [0.62, 0.66, 0.7, 1],
                  c3: [0.11, 0.125, 0.16, 1],
                },
              ],
            ],
            { back: 1 },
          ),
        ],
      ],
    ],
  ],
  [
    'Light',
    [
      [
        'shafts',
        'Light shafts',
        (C) => {
          const m = M(C);
          return [
            over(C, 'Light shafts', [
              ['shafts', { pos: [C.w * 0.12, -C.h * 0.18], angle: 48, len: Math.hypot(C.w, C.h) }],
            ]),
          ];
        },
      ],
      ['bokeh', 'Bokeh lights', (C) => [sheet(C, 'Bokeh', [['bokehl', { size: M(C) * 0.13 }]], { blend: 'screen' })]],
      ['leak', 'Light leak', (C) => [over(C, 'Light leak', [['leak', {}]])]],
      [
        'flare',
        'Lens flare',
        (C) => {
          const L = over(C, 'Lens flare', [['flare', { center: [C.w * 0.24, C.h * 0.24], bri: 120 }]]);
          L.fx[0].p.center.x = '[value[0] + (time - startTime) * thisComp.width * 0.025, value[1]]';
          return [L];
        },
      ],
      [
        'dust',
        'Magic dust',
        (C) => {
          const m = M(C),
            L = part(C, 'Magic dust', {
              pos: [C.w / 2, C.h / 2],
              rate: 240,
              life: 1.7,
              vel: m * 0.1,
              spread: 360,
              grav: m * 0.1,
              turb: m * 0.07,
              shp: 3,
              s0: m * 0.034,
              s1: m * 0.004,
              c0: [1, 0.93, 0.62, 1],
              c1: [1, 0.62, 0.25, 1],
              rnd: 85,
            });
          L.fx[0].p.pos.x =
            'const t = time - startTime; [value[0] + Math.sin(t * 1.7) * thisComp.width * 0.32, value[1] + Math.sin(t * 2.9 + 0.6) * thisComp.height * 0.24]';
          L.fx.push(newFx('glow', L, C, { thr: 0, r: m * 0.03, amt: 190, col: [1, 0.8, 0.45, 1] }));
          return [L];
        },
      ],
      [
        'flies',
        'Fireflies',
        (C) => {
          const m = M(C);
          return [
            part(C, 'Fireflies', {
              pos: [C.w / 2, C.h * 0.62],
              ew: C.w * 1.05,
              eh: C.h * 0.7,
              rate: 11,
              life: 5,
              vel: m * 0.03,
              spread: 360,
              turb: m * 0.24,
              s0: m * 0.05,
              s1: m * 0.05,
              c0: [0.92, 1, 0.5, 1],
              c1: [0.62, 1, 0.3, 1],
              rnd: 70,
              pre: 6,
            }),
          ];
        },
      ],
      [
        'fworks',
        'Fireworks',
        (C) => [
          sheet(
            C,
            'Fireworks',
            [
              ['fworks', { size: M(C) * 0.3 }],
              ['glow', { thr: 10, r: M(C) * 0.02, amt: 70 }],
            ],
            { blend: 'add' },
          ),
        ],
      ],
      ['ring', 'Energy ring', (C) => [sheet(C, 'Energy ring', [['portal', { r: M(C) * 0.3 }]], { blend: 'add' })]],
      [
        'wave',
        'Shockwave',
        (C) => {
          const m = M(C);
          return [over(C, 'Shockwave', [['shock', { spd: m * 1.35, wid: m * 0.16, amt: m * 0.085 }]], { len: 1.2 })];
        },
      ],
      ['water', 'Water light', (C) => [over(C, 'Water light', [['caust', { size: M(C) * 0.2 }]])]],
    ],
  ],
  [
    'Space and design',
    [
      ['space', 'Space', (C) => [sheet(C, 'Space', [['galaxy', { neb: 80 }]], { back: 1 })]],
      [
        'nightsky',
        'Starry night',
        (C) => [
          sheet(
            C,
            'Starry night',
            [
              [
                'galaxy',
                {
                  neb: 14,
                  dens: 22,
                  ox: 2,
                  c0: [0.02, 0.035, 0.1, 1],
                  c1: [0.12, 0.16, 0.4, 1],
                  c2: [0.05, 0.12, 0.3, 1],
                },
              ],
            ],
            { back: 1 },
          ),
        ],
      ],
      [
        'hyper',
        'Light speed',
        (C) => {
          const m = M(C),
            L = sheet(
              C,
              'Light speed',
              [
                ['hypers', {}],
                ['glow', { thr: 20, r: m * 0.02, amt: 80, col: [0.5, 0.75, 1, 1] }],
              ],
              { back: 1 },
            );
          return [L];
        },
      ],
      [
        'aurora',
        'Northern lights',
        (C) => [
          sheet(C, 'Northern lights', [['aurora', { keep: false }]], { blend: 'add' }),
          sheet(C, 'Night', [['galaxy', { neb: 10, dens: 22, ox: 0, c0: [0.012, 0.03, 0.075, 1] }]], { back: 1 }),
        ],
      ],
      ['grid', 'Grid horizon', (C) => [sheet(C, 'Grid horizon', [['hgrid', {}]], { back: 1 })]],
      ['lines', 'Speed lines', (C) => [over(C, 'Speed lines', [['speedl', {}]])]],
      ['static', 'TV static', (C) => [sheet(C, 'TV static', [['statc', { size: M(C) * 0.0032 }]])]],
      [
        'confetti',
        'Confetti',
        (C) => {
          const m = M(C);
          return [
            part(
              C,
              'Confetti',
              {
                pos: [C.w / 2, -C.h * 0.06],
                ew: C.w * 1.1,
                rate: 75,
                life: 5,
                vel: m * 0.3,
                dirA: 90,
                spread: 50,
                grav: m * 0.05,
                turb: m * 0.12,
                shp: 4,
                s0: m * 0.036,
                s1: m * 0.036,
                c0: [1, 0.3, 0.42, 1],
                c1: [0.3, 0.6, 1, 1],
                rnd: 60,
                pre: 5,
                add: false,
              },
              { blend: 'normal' },
            ),
          ];
        },
      ],
      [
        'bubbles',
        'Bubbles',
        (C) => {
          const m = M(C);
          return [
            part(
              C,
              'Bubbles',
              {
                pos: [C.w / 2, C.h * 1.08],
                ew: C.w,
                rate: 9,
                life: 6,
                vel: m * 0.2,
                dirA: -90,
                spread: 24,
                turb: m * 0.09,
                shp: 12,
                s0: m * 0.06,
                s1: m * 0.15,
                c0: [0.85, 0.97, 1, 1],
                c1: [0.92, 1, 1, 0.9],
                rnd: 85,
                pre: 7,
              },
              { blend: 'screen' },
            ),
          ];
        },
      ],
      [
        'waves',
        'Radio waves',
        (C) => [
          sheet(
            C,
            'Radio waves',
            [
              [
                'rwaves',
                { exps: M(C) * 0.22, life: 4, freq: 1.6, w0: M(C) * 0.008, w1: 1, col: [0.35, 0.8, 1, 1], keep: false },
              ],
            ],
            { blend: 'add' },
          ),
        ],
      ],
    ],
  ],
];

/* ---------- titles ---------- */
const GOLD = [['gradov', { c0: [1, 0.95, 0.74, 1], c1: [0.72, 0.43, 0.12, 1], angle: 90 }]],
  fade = (L, C, a = 0.6, b = 0.6, len = C.dur) =>
    key(L, 'opacity', [
      [0, 0],
      [a, 100],
      [Math.max(a + 0.1, len - b), 100],
      [len, 0],
    ]);
const T5 = (C) => Math.min(C.dur, 5),
  line = (C, name, w, h0, x, y, col, o) =>
    shape(C, name, { kind: 'rect' }, { size: [w, h0], position: [x, y, 0], fill: col }, o);
const crawlText =
    'In a quiet town by the sea,\na young inventor discovers\na machine that can record\ndreams.\n\nWhen the dreams begin to\nescape, only one night\nremains to bring them back…',
  roll =
    'DIRECTED BY\nYour name\n\nWRITTEN BY\nFirst writer\nSecond writer\n\nCAST\nFirst actor   ·   The hero\nSecond actor   ·   The friend\nThird actor   ·   The stranger\n\nMUSIC\nComposer\n\nEDITING\nEditor\n\nSPECIAL THANKS\nEveryone who helped\n\n\nMade with Laqta';
export const TITLES = [
  [
    'Film openings',
    [
      [
        'cinema',
        'Cinema',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = text(C, 'YOUR FILM', 'Montserrat', 700, m * 0.1, {
              len: n,
              p: { tracking: m * 0.03, fill: [1, 1, 1, 1] },
            }),
            s = text(C, 'A STORY BY YOUR NAME', 'Montserrat', 400, m * 0.026, {
              len: n,
              p: { tracking: m * 0.012, position: [C.w / 2, C.h / 2 + m * 0.1, 0], fill: [1, 1, 1, 0.85] },
            });
          key(t, 'tracking', [
            [0, m * 0.02, 'linear'],
            [n, m * 0.045, 'linear'],
          ]);
          fade(t, C, 1.2, 0.8, n);
          fade(s, C, 2, 0.8, n);
          t.fx.push(newFx('glow', t, C, { thr: 40, r: m * 0.03, amt: 35 }));
          return [t, s];
        },
      ],
      [
        'epic',
        'Epic gold',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = fxs(text(C, 'THE LEGEND', 'Cinzel', 900, m * 0.16, { len: n, p: { tracking: m * 0.006 } }), C, [
              ...GOLD,
              ['bevel', { dep: 90, r: m * 0.004 }],
              ['sweep', { wid: m * 0.1, bri: 160, angle: 25, center: [-m * 1.1, 0] }],
              ['shadow', { op: 80, dist: m * 0.008, r: m * 0.03 }],
              ['glow', { thr: 62, r: m * 0.035, amt: 45, col: [1, 0.75, 0.35, 1] }],
            ]),
            s = text(C, 'BEGINS THIS WINTER', 'Cinzel', 400, m * 0.035, {
              len: n,
              p: { tracking: m * 0.014, fill: [1, 0.88, 0.62, 1], position: [C.w / 2, C.h / 2 + m * 0.135, 0] },
            });
          key(t, 'scale', [
            [0, [88, 88, 100], 'linear'],
            [n, [104, 104, 100], 'linear'],
          ]);
          fxKey(t, 2, 'center', [
            [1.1, [-m * 1.1, 0]],
            [2.7, [m * 1.1, 0]],
          ]);
          fade(t, C, 0.9, 0.7, n);
          fade(s, C, 1.9, 0.7, n);
          return [t, s];
        },
      ],
      [
        'thriller',
        'Thriller',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = text(C, 'NO WITNESS', 'Oswald', 700, m * 0.17, { len: n, p: { tracking: m * 0.012 } }),
            r = line(C, 'Red line', m * 0.9, m * 0.006, C.w / 2, C.h / 2 + m * 0.115, [0.85, 0.06, 0.06, 1], {
              len: n,
            });
          anim(t, { by: 'char', shape: 'up', rand: true, p: { opacity: 0, blur: 30 } }, 'offset', -100, 100, 0.3, 2.2);
          t.anim.push(newAnim({ by: 'char', p: { pos: [0, 0], opacity: 72 } }));
          t.anim[1].wig = true;
          t.anim[1].p.wf.v = 9;
          t.anim[1].p.wc.v = 10;
          key(r, 'size', [
            [1.6, [0, m * 0.006], 'strong'],
            [2.6, [m * 0.9, m * 0.006], 'strong'],
          ]);
          fade(r, C, 0.01, 0.4, n);
          key(t, 'opacity', [
            [n - 0.5, 100],
            [n, 0],
          ]);
          return [t, r];
        },
      ],
      [
        'horror',
        'Horror',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = fxs(
              text(C, 'The Cellar', 'Creepster', 400, m * 0.24, { len: n, p: { fill: [0.78, 0.04, 0.04, 1] } }),
              C,
              [
                ['rough', { amt: m * 0.006, size: m * 0.02, speed: 5 }],
                ['glow', { thr: 10, r: m * 0.05, amt: 90, col: [1, 0.05, 0.02, 1] }],
              ],
            );
          ex(t, 'position', `wiggle(14, ${(m * 0.006).toFixed(1)})`);
          ex(
            t,
            'opacity',
            'const t = time - inPoint; t < 1.2 ? (random() > 0.55 ? 100 : 12) : random() > 0.94 ? 35 : 100',
          );
          key(t, 'scale', [
            [0, [92, 92, 100], 'linear'],
            [n, [110, 110, 100], 'linear'],
          ]);
          return [t];
        },
      ],
      [
        'scifi',
        'Science fiction',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = fxs(
              text(C, 'ORBIT NINE', 'Orbitron', 900, m * 0.13, {
                len: n,
                p: { tracking: m * 0.02, fill: [0.86, 0.97, 1, 1] },
              }),
              C,
              [
                ['glitch', { amount: 0, size: m * 0.02, split: m * 0.014 }],
                ['glow', { thr: 20, r: m * 0.04, amt: 110, col: [0.15, 0.7, 1, 1] }],
              ],
            ),
            s = text(C, 'TRANSMISSION RECEIVED', 'Orbitron', 400, m * 0.026, {
              len: n,
              p: { tracking: m * 0.012, fill: [0.4, 0.85, 1, 1], position: [C.w / 2, C.h / 2 + m * 0.115, 0] },
            });
          fxKey(t, 0, 'amount', [
            [0, 100, 'linear'],
            [0.9, 0, 'linear'],
            [n - 0.5, 0, 'linear'],
            [n, 100, 'linear'],
          ]);
          key(t, 'opacity', [
            [0, 0, 'linear'],
            [0.2, 100, 'linear'],
            [n - 0.1, 100, 'linear'],
            [n, 0, 'linear'],
          ]);
          anim(s, { by: 'char', shape: 'square', p: { opacity: 0 } }, 'start', 0, 100, 1, 2.2);
          key(s, 'opacity', [
            [n - 0.5, 100],
            [n - 0.2, 0],
          ]);
          return [t, s];
        },
      ],
      [
        'western',
        'Western',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = fxs(text(C, 'Dust & Honour', 'Rye', 400, m * 0.15, { len: n, p: { fill: [0.95, 0.8, 0.52, 1] } }), C, [
              ['rough', { amt: m * 0.0035, size: m * 0.012 }],
              ['shadow', { op: 85, dist: m * 0.012, r: 0, col: [0.22, 0.08, 0.02, 1], angle: 45 }],
            ]),
            a = line(C, 'Upper line', m * 1.2, m * 0.005, C.w / 2, C.h / 2 - m * 0.125, [0.95, 0.8, 0.52, 1], {
              len: n,
            }),
            b = line(C, 'Lower line', m * 1.2, m * 0.005, C.w / 2, C.h / 2 + m * 0.13, [0.95, 0.8, 0.52, 1], {
              len: n,
            });
          for (const l of [a, b]) {
            key(l, 'size', [
              [0.1, [0, m * 0.005], 'strong'],
              [1, [m * 1.2, m * 0.005], 'strong'],
            ]);
            fade(l, C, 0.02, 0.5, n);
          }
          key(t, 'scale', [
            [0.4, [130, 130, 100], 'strong'],
            [1, [100, 100, 100], 'strong'],
          ]);
          key(t, 'opacity', [
            [0.4, 0],
            [0.8, 100],
            [n - 0.5, 100],
            [n, 0],
          ]);
          return [t, a, b];
        },
      ],
      [
        'solid3d',
        '3D letters',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = text(C, 'LAQTA', 'Archivo Black', 400, m * 0.26, {
              len: n,
              d3: true,
              p: {
                fill: [0.95, 0.3, 0.22, 1],
                exD: m * 0.13,
                exB: m * 0.006,
                exC: [0.62, 0.1, 0.09, 1],
                exR: 18,
                rx: 0,
              },
            }),
            l = newLayer('light', C, {
              name: 'Key light',
              len: n,
              li: { kind: 'spot' },
              p: { position: [C.w * 0.22, -C.h * 0.25, -m * 0.95], poi: [C.w / 2, C.h / 2, 0], inten: 125, cone: 95 },
            }),
            a = newLayer('light', C, { name: 'Soft light', len: n, li: { kind: 'ambient' }, p: { inten: 42 } });
          key(t, 'ry', [
            [0, -62, 'strong'],
            [1.8, 18, 'strong'],
            [n, 30],
          ]);
          key(t, 'opacity', [
            [0, 0],
            [0.5, 100],
            [n - 0.4, 100],
            [n, 0],
          ]);
          return [t, l, a];
        },
      ],
      [
        'crawl',
        'Opening crawl',
        (C) => {
          const m = M(C),
            n = Math.min(C.dur, 24),
            t = text(C, crawlText, 'Oswald', 700, m * 0.085, {
              len: n,
              d3: true,
              p: {
                fill: [1, 0.84, 0.22, 1],
                leading: 138,
                rx: -62,
                position: [C.w / 2, C.h * 1.5, 0],
                anchor: [0, 0, 0],
              },
            });
          key(t, 'position', [
            [0, [C.w / 2, C.h * 1.55, -m * 0.15], 'linear'],
            [n, [C.w / 2, -C.h * 0.1, m * 2.6], 'linear'],
          ]);
          key(t, 'opacity', [
            [n * 0.8, 100],
            [n, 0],
          ]);
          return [t];
        },
      ],
    ],
  ],
  [
    'Lower thirds',
    [
      [
        'lclean',
        'Clean name',
        (C) => {
          const m = M(C),
            n = T5(C),
            x = C.w * 0.07,
            y = C.h * 0.82,
            a = text(C, 'First Last', 'Montserrat', 700, m * 0.054, {
              len: n,
              tx: { align: 'left' },
              p: { position: [x + m * 0.03, y - m * 0.024, 0] },
            }),
            b = text(C, 'Role or place', 'Montserrat', 400, m * 0.032, {
              len: n,
              tx: { align: 'left' },
              p: { position: [x + m * 0.03, y + m * 0.034, 0], fill: [1, 1, 1, 0.82] },
            }),
            r = line(C, 'Bar', m * 0.008, m * 0.115, x, y, [0.99, 0.3, 0.22, 1], { len: n });
          key(r, 'size', [
            [0, [m * 0.008, 0], 'strong'],
            [0.6, [m * 0.008, m * 0.115], 'strong'],
            [n - 0.45, [m * 0.008, m * 0.115], 'strong'],
            [n, [m * 0.008, 0], 'strong'],
          ]);
          for (const [l, d] of [
            [a, 0.3],
            [b, 0.45],
          ]) {
            anim(
              l,
              { by: 'line', shape: 'up', p: { opacity: 0, pos: [-m * 0.07, 0] } },
              'offset',
              -100,
              100,
              d,
              d + 0.7,
              'snap',
            );
            key(l, 'opacity', [
              [n - 0.6, 100],
              [n - 0.3, 0],
            ]);
          }
          return [a, b, r];
        },
      ],
      [
        'lnews',
        'News banner',
        (C) => {
          const m = M(C),
            n = T5(C),
            y = C.h * 0.84,
            w = C.w * 0.86,
            box = line(C, 'Banner', w, m * 0.12, C.w / 2, y, [0.96, 0.97, 0.98, 1], { len: n }),
            tag = line(C, 'Tag', m * 0.24, m * 0.055, C.w * 0.07 + m * 0.12, y - m * 0.087, [0.8, 0.07, 0.09, 1], {
              len: n,
            }),
            tg = text(C, 'BREAKING', 'Barlow', 700, m * 0.035, {
              len: n,
              p: { position: [C.w * 0.07 + m * 0.12, y - m * 0.087, 0] },
            }),
            a = text(C, 'The headline of the day goes here', 'Barlow', 700, m * 0.055, {
              len: n,
              lead: 1,
              tx: { align: 'left' },
              p: { fill: [0.07, 0.09, 0.14, 1], position: [C.w * 0.07 + m * 0.03, y, 0] },
            });
          key(box, 'scale', [
            [0, [0, 100, 100], 'strong'],
            [0.6, [100, 100, 100], 'strong'],
            [n - 0.5, [100, 100, 100], 'strong'],
            [n, [0, 100, 100], 'strong'],
          ]);
          for (const l of [tag, tg])
            key(l, 'opacity', [
              [0.45, 0],
              [0.65, 100],
              [n - 0.6, 100],
              [n - 0.4, 0],
            ]);
          anim(a, { by: 'word', shape: 'up', p: { opacity: 0, pos: [0, m * 0.03] } }, 'offset', -100, 100, 0.5, 1.3);
          key(a, 'opacity', [
            [n - 0.6, 100],
            [n - 0.4, 0],
          ]);
          return [tg, tag, a, box];
        },
      ],
      [
        'lbox',
        'Two boxes',
        (C) => {
          const m = M(C),
            n = T5(C),
            x = C.w * 0.06,
            y = C.h * 0.8,
            mk = (s, w, z, dy, col, bg, d) => {
              const l = text(C, s, 'Poppins', w, z, {
                  len: n,
                  tx: { align: 'left' },
                  p: { fill: col, bgC: bg, bgPad: m * 0.018, bgR: m * 0.006, position: [x + m * 0.02, y + dy, 0] },
                }),
                M0 = newMask({
                  c: true,
                  v: [
                    [-m * 0.03, -m * 0.08],
                    [C.w, -m * 0.08],
                    [C.w, m * 0.08],
                    [-m * 0.03, m * 0.08],
                  ],
                  i: [
                    [0, 0],
                    [0, 0],
                    [0, 0],
                    [0, 0],
                  ],
                  o: [
                    [0, 0],
                    [0, 0],
                    [0, 0],
                    [0, 0],
                  ],
                });
              const p = l.p.position.v;
              key(l, 'position', [
                [d, [p[0] - m * 0.5, p[1], 0], 'strong'],
                [d + 0.7, p, 'strong'],
                [n - 0.6, p, 'strong'],
                [n, [p[0] - m * 0.5, p[1], 0], 'strong'],
              ]);
              key(l, 'opacity', [
                [d, 0],
                [d + 0.25, 100],
                [n - 0.3, 100],
                [n, 0],
              ]);
              return l;
            };
          return [
            mk('First Last', 700, m * 0.05, -m * 0.03, [1, 1, 1, 1], [0.13, 0.16, 0.9, 1], 0.1),
            mk('Role or place', 400, m * 0.03, m * 0.052, [0.1, 0.1, 0.16, 1], [1, 1, 1, 1], 0.25),
          ];
        },
      ],
      [
        'place',
        'Place and time',
        (C) => {
          const m = M(C),
            n = T5(C),
            x = C.w * 0.07,
            a = text(C, 'TUNIS, 6:42 AM', 'Special Elite', 400, m * 0.052, {
              len: n,
              tx: { align: 'left' },
              p: { position: [x, C.h * 0.84, 0], tracking: m * 0.004 },
            });
          anim(a, { by: 'char', shape: 'square', p: { opacity: 0 } }, 'start', 0, 100, 0.2, 1.7);
          key(a, 'opacity', [
            [n - 0.6, 100],
            [n, 0],
          ]);
          return [a];
        },
      ],
    ],
  ],
  [
    'Designs',
    [
      [
        'neon',
        'Neon sign',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = fxs(text(C, 'Open Late', 'Monoton', 400, m * 0.17, { len: n, p: { fill: [1, 0.72, 0.9, 1] } }), C, [
              ['glow', { thr: 0, r: m * 0.02, amt: 140, col: [1, 0.12, 0.62, 1] }],
              ['glow', { thr: 0, r: m * 0.11, amt: 90, col: [1, 0.08, 0.55, 1] }],
            ]);
          ex(
            t,
            'opacity',
            'const t = time - inPoint; t < 0.9 ? (random() > 0.5 ? 100 : 8) : Math.floor(t * 12) % 41 === 0 ? 45 : 100',
          );
          return [t];
        },
      ],
      [
        'comic',
        'Comic burst',
        (C) => {
          const m = M(C),
            n = Math.min(C.dur, 3),
            t = text(C, 'POW!', 'Bangers', 400, m * 0.3, {
              len: n,
              p: { fill: [1, 0.92, 0.2, 1], strokeC: [0.08, 0.05, 0.1, 1], strokeW: m * 0.012, rotation: -8 },
            }),
            s = shape(
              C,
              'Burst',
              { kind: 'star', stroke: true, join: 'miter' },
              {
                size: [m * 0.95, m * 0.78],
                points: 14,
                inner: 66,
                fill: [0.93, 0.16, 0.2, 1],
                strokeC: [0.08, 0.05, 0.1, 1],
                strokeW: m * 0.014,
                position: [C.w / 2, C.h / 2, 0],
              },
              { len: n },
            );
          for (const [l, d] of [
            [s, 0],
            [t, 0.12],
          ]) {
            key(l, 'scale', [
              [d, [0, 0, 100], 'back'],
              [d + 0.35, [100, 100, 100], 'back'],
              [n - 0.3, [100, 100, 100], 'antic'],
              [n, [0, 0, 100], 'antic'],
            ]);
          }
          ex(s, 'rotation', 'Math.sin(time * 9) * 3');
          return [t, s];
        },
      ],
      [
        'pixel',
        'Arcade',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = text(C, 'LEVEL 1', 'Press Start 2P', 400, m * 0.1, { len: n, p: { fill: [1, 0.9, 0.25, 1] } }),
            s = text(C, 'PRESS START', 'Press Start 2P', 400, m * 0.038, {
              len: n,
              p: { position: [C.w / 2, C.h / 2 + m * 0.13, 0] },
            });
          t.fx.push(newFx('long', t, C, { len: m * 0.012, angle: 45, col: [0.85, 0.2, 0.5, 1], fade: 0 }));
          anim(t, { by: 'char', shape: 'square', p: { opacity: 0 } }, 'start', 0, 100, 0, 0.7);
          ex(s, 'opacity', 'time % 0.9 < 0.55 ? 100 : 0');
          return [t, s];
        },
      ],
      [
        'type',
        'Typewriter',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = text(C, 'It was a cold night in March…', 'Special Elite', 400, m * 0.07, {
              len: n,
              p: { boxW: C.w * 0.84 },
            });
          anim(t, { by: 'char', shape: 'square', p: { opacity: 0 } }, 'start', 0, 100, 0.3, Math.min(2.8, n - 1));
          key(t, 'opacity', [
            [n - 0.5, 100],
            [n, 0],
          ]);
          return [t];
        },
      ],
      [
        'script',
        'Handwritten',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = text(C, 'Once upon a time', 'Great Vibes', 400, m * 0.19, { len: n, p: {} }),
            f = newFx('wipe', t, C, { angle: 180, fea: m * 0.16 });
          t.fx.push(f);
          fxKey(t, 0, 'done', [
            [0.1, 100],
            [2, 0],
          ]);
          key(t, 'opacity', [
            [n - 0.6, 100],
            [n, 0],
          ]);
          return [t];
        },
      ],
      [
        'kinetic',
        'Three words',
        (C) => {
          const m = M(C),
            w = ['THINK', 'CREATE', 'SHARE'],
            d = Math.min(C.dur / 3, 1);
          return w.map((s, i) => {
            const last = i === 2,
              t = text(C, s, 'Anton', 400, m * 0.34, {
                at: i * d,
                len: last ? 1.8 : d,
                free: 1,
                p: {
                  fill: [
                    [1, 1, 1, 1],
                    [1, 0.82, 0.2, 1],
                    [0.98, 0.3, 0.24, 1],
                  ][i],
                },
              });
            key(t, 'scale', [
              [0, [240, 240, 100], 'snap'],
              [0.28, [100, 100, 100], 'snap'],
              [last ? 1.8 : d, [92, 92, 100], 'linear'],
            ]);
            key(t, 'opacity', [
              [0, 0, 'linear'],
              [0.08, 100, 'linear'],
            ]);
            t.mb = true;
            return t;
          });
        },
      ],
      [
        'chapter',
        'Chapter card',
        (C) => {
          const m = M(C),
            n = T5(C),
            a = text(C, 'CHAPTER ONE', 'Cormorant Garamond', 700, m * 0.036, {
              len: n,
              p: { tracking: m * 0.016, position: [C.w / 2, C.h / 2 - m * 0.1, 0] },
            }),
            t = text(C, 'The Arrival', 'Abril Fatface', 400, m * 0.15, {
              len: n,
              p: { position: [C.w / 2, C.h / 2 + m * 0.01, 0] },
            }),
            l = line(C, 'Line', m * 0.22, m * 0.003, C.w / 2, C.h / 2 + m * 0.12, [1, 1, 1, 0.8], { len: n });
          fade(a, C, 0.7, 0.7, n);
          fade(t, C, 1.3, 0.7, n);
          fade(l, C, 0.02, 0.6, n);
          key(l, 'size', [
            [0.6, [0, m * 0.003], 'strong'],
            [1.7, [m * 0.22, m * 0.003], 'strong'],
          ]);
          return [t, a, l];
        },
      ],
      [
        'quote',
        'Quotation',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = text(C, 'The journey is the picture.', 'Playfair Display', 700, m * 0.085, {
              len: n,
              tx: { italic: true },
              p: { boxW: C.w * 0.7 },
            }),
            q = text(C, '“', 'Playfair Display', 900, m * 0.34, {
              len: n,
              p: { fill: [0.99, 0.78, 0.3, 1], position: [C.w / 2, C.h / 2 - m * 0.17, 0] },
            }),
            a = text(C, 'YOUR NAME', 'Montserrat', 400, m * 0.028, {
              len: n,
              p: { tracking: m * 0.01, position: [C.w / 2, C.h / 2 + m * 0.15, 0], fill: [1, 1, 1, 0.8] },
            });
          anim(
            t,
            { by: 'word', shape: 'up', p: { opacity: 0, blur: 12, pos: [0, m * 0.02] } },
            'offset',
            -100,
            100,
            0.4,
            2.2,
          );
          fade(q, C, 0.6, 0.5, n);
          fade(a, C, 2.2, 0.5, n);
          key(t, 'opacity', [
            [n - 0.5, 100],
            [n, 0],
          ]);
          return [t, q, a];
        },
      ],
      [
        'arabic',
        'Arabic title',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = fxs(text(C, 'حكاية مدينة', 'Aref Ruqaa', 700, m * 0.24, { len: n }), C, [
              ...GOLD,
              ['shadow', { op: 80, dist: m * 0.008, r: m * 0.03 }],
              ['glow', { thr: 55, r: m * 0.04, amt: 45, col: [1, 0.75, 0.35, 1] }],
            ]),
            s = text(C, 'فيلم من إخراج اسمك', 'Cairo', 400, m * 0.038, {
              len: n,
              p: { fill: [1, 0.9, 0.68, 1], position: [C.w / 2, C.h / 2 + m * 0.2, 0] },
            });
          key(t, 'scale', [
            [0, [90, 90, 100], 'linear'],
            [n, [103, 103, 100], 'linear'],
          ]);
          fade(t, C, 1, 0.7, n);
          fade(s, C, 1.9, 0.7, n);
          return [t, s];
        },
      ],
    ],
  ],
  [
    'Speech bubbles',
    [
      [
        'bubble',
        'Speech bubble',
        (C) => {
          const m = M(C),
            n = Math.min(C.dur, 3),
            t = text(C, 'Hello there!', 'Poppins', 700, m * 0.05, {
              len: n,
              p: {
                fill: [0.09, 0.09, 0.13, 1],
                bgC: [1, 1, 1, 1],
                bgPad: m * 0.036,
                bgR: m * 0.05,
                position: [C.w / 2, C.h * 0.3, 0],
              },
            }),
            s = shape(
              C,
              'Tail',
              { kind: 'path' },
              {
                path: {
                  c: true,
                  v: [
                    [-m * 0.03, 0],
                    [m * 0.034, 0],
                    [-m * 0.034, m * 0.085],
                  ],
                  i: [
                    [0, 0],
                    [0, 0],
                    [m * 0.012, -m * 0.03],
                  ],
                  o: [
                    [0, 0],
                    [-m * 0.004, m * 0.03],
                    [0, 0],
                  ],
                },
                position: [C.w / 2, C.h * 0.3 + m * 0.038, 0],
                fill: [1, 1, 1, 1],
              },
              { len: n },
            );
          key(t, 'scale', [
            [0, [0, 0, 100], 'back'],
            [0.3, [100, 100, 100], 'back'],
            [n - 0.2, [100, 100, 100], 'antic'],
            [n, [0, 0, 100], 'antic'],
          ]);
          return [t, s];
        },
      ],
      [
        'thought',
        'Thought',
        (C) => {
          const m = M(C),
            n = Math.min(C.dur, 3),
            t = text(C, 'I wonder…', 'Poppins', 400, m * 0.05, {
              len: n,
              tx: { italic: true },
              p: {
                fill: [0.16, 0.2, 0.32, 1],
                bgC: [1, 1, 1, 1],
                bgPad: m * 0.05,
                bgR: m * 0.2,
                position: [C.w / 2, C.h * 0.3, 0],
              },
            }),
            dots = [
              [-0.05, 0.1, 0.042],
              [-0.085, 0.15, 0.028],
              [-0.11, 0.185, 0.018],
            ].map(([x, y, r], i) => {
              const d = shape(
                C,
                `Bubble ${i + 1}`,
                { kind: 'ellipse' },
                { size: [m * r, m * r], position: [C.w / 2 + m * x, C.h * 0.3 + m * y, 0], fill: [1, 1, 1, 1] },
                { len: n },
              );
              key(d, 'opacity', [
                [0, 0],
                [0.12 * (3 - i), 0, 'linear'],
                [0.12 * (3 - i) + 0.1, 100],
              ]);
              return d;
            });
          key(t, 'scale', [
            [0.3, [0, 0, 100], 'back'],
            [0.7, [100, 100, 100], 'back'],
          ]);
          key(t, 'opacity', [
            [n - 0.3, 100],
            [n, 0],
          ]);
          return [t, ...dots];
        },
      ],
      [
        'shout',
        'Shout',
        (C) => {
          const m = M(C),
            n = Math.min(C.dur, 2.4),
            t = text(C, 'WATCH OUT!', 'Bangers', 400, m * 0.1, {
              len: n,
              p: { fill: [0.86, 0.1, 0.12, 1], position: [C.w / 2, C.h * 0.32, 0], rotation: -4 },
            }),
            s = shape(
              C,
              'Shout',
              { kind: 'star', stroke: true, join: 'miter' },
              {
                size: [m * 0.78, m * 0.42],
                points: 17,
                inner: 74,
                fill: [1, 1, 1, 1],
                strokeC: [0.08, 0.07, 0.1, 1],
                strokeW: m * 0.008,
                position: [C.w / 2, C.h * 0.32, 0],
              },
              { len: n },
            );
          key(t, 'scale', [
            [0, [0, 0, 100], 'back'],
            [0.22, [100, 100, 100], 'back'],
            [n - 0.15, [100, 100, 100]],
            [n, [0, 0, 100]],
          ]);
          ex(t, 'position', `wiggle(18, ${(m * 0.006).toFixed(1)})`);
          return [t, s];
        },
      ],
      [
        'narrate',
        'Narration box',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = text(C, 'Meanwhile, on the other side of town…', 'Bangers', 400, m * 0.048, {
              len: n,
              tx: { align: 'left' },
              p: {
                fill: [0.1, 0.09, 0.12, 1],
                bgC: [1, 0.87, 0.36, 1],
                bgPad: m * 0.024,
                bgR: 0,
                tracking: m * 0.001,
                position: [C.w * 0.07, C.h * 0.12, 0],
              },
            });
          key(t, 'opacity', [
            [0, 0],
            [0.25, 100],
            [n - 0.3, 100],
            [n, 0],
          ]);
          return [t];
        },
      ],
    ],
  ],
  [
    'Endings',
    [
      [
        'credits',
        'End credits',
        (C) => {
          const m = M(C),
            n = Math.min(C.dur, 16),
            t = text(C, roll, 'Montserrat', 400, m * 0.038, { len: n, p: { leading: 158 } }),
            h0 = roll.split('\n').length * m * 0.038 * 1.58;
          key(t, 'position', [
            [0, [C.w / 2, C.h + h0 / 2 + m * 0.04, 0], 'linear'],
            [n, [C.w / 2, -h0 / 2 - m * 0.04, 0], 'linear'],
          ]);
          return [t];
        },
      ],
      [
        'theend',
        'The End',
        (C) => {
          const m = M(C),
            n = T5(C),
            t = text(C, 'The End', 'Great Vibes', 400, m * 0.3, { len: n, p: {} }),
            f = newFx('shadow', t, C, { op: 70, dist: m * 0.006, r: m * 0.02 });
          t.fx.push(f);
          key(t, 'scale', [
            [0, [84, 84, 100], 'easeOut'],
            [n, [100, 100, 100], 'easeOut'],
          ]);
          fade(t, C, 1.2, 1, n);
          return [t];
        },
      ],
      [
        'leader',
        'Film leader 3-2-1',
        (C) => {
          const m = M(C),
            n = Math.min(C.dur, 5),
            ck = '(time - inPoint)',
            num = text(C, '5', 'Oswald', 700, m * 0.5, {
              name: 'Number',
              len: n,
              free: 1,
              p: { fill: [0.1, 0.1, 0.1, 1] },
            }),
            ring = (r) =>
              shape(
                C,
                'Circle',
                { kind: 'ellipse', fill: 'none', stroke: true },
                {
                  size: [m * r, m * r],
                  strokeC: [0.1, 0.1, 0.1, 1],
                  strokeW: m * 0.008,
                  position: [C.w / 2, C.h / 2, 0],
                },
                { len: n },
              ),
            sw = sheet(C, 'Sweep', [['rwipe', { done: 0 }]], { len: n, color: [0.62, 0.61, 0.58, 1] }),
            bg = sheet(C, 'Paper', [], { len: n, color: [0.84, 0.83, 0.79, 1] }),
            h1 = line(C, 'Across', C.w, m * 0.005, C.w / 2, C.h / 2, [0.1, 0.1, 0.1, 1], { len: n }),
            v1 = line(C, 'Down', m * 0.005, C.h, C.w / 2, C.h / 2, [0.1, 0.1, 0.1, 1], { len: n }),
            look0 = over(
              C,
              'Old film',
              [['film', { gr: 60, gs: 2.6, weave: 90, flk: 60, dust: 90, scr: 70, vig: 70 }]],
              { len: n },
            );
          ex(num, 'text', `String(Math.max(1, Math.ceil(outPoint - inPoint - ${ck.slice(1, -1)})))`);
          sw.fx[0].p.done.x = `100 - (${ck} % 1) * 100`;
          return [look0, num, ring(0.72), ring(0.62), h1, v1, sw, bg];
        },
      ],
    ],
  ],
];
