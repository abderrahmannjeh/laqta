// Places for the characters: painted backgrounds in three depths, so that a moving camera gives them real distance.
import { hash } from './util.js';

const W = 3200,
  H = 1200,
  G = 920; // each sheet is wider than the picture, with the ground line at G
const TAU = Math.PI * 2;
/* A small drawing kit over a canvas. */
function pen() {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  let seed = 1;
  const R = (a = 0, b = 1) => a + (b - a) * hash(seed++, 41);
  const K = {
    cv,
    c,
    R,
    fill: (f, d) => {
      c.fillStyle = f;
      c.beginPath();
      d(c);
      c.fill();
    },
    box: (x, y, w, h, f, r = 0) => {
      c.fillStyle = f;
      c.beginPath();
      r && c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h);
      c.fill();
    },
    ball: (x, y, r, f, ry = r) => {
      c.fillStyle = f;
      c.beginPath();
      c.ellipse(x, y, r, ry, 0, 0, TAU);
      c.fill();
    },
    line: (f, w, d) => {
      c.strokeStyle = f;
      c.lineWidth = w;
      c.lineCap = c.lineJoin = 'round';
      c.beginPath();
      d(c);
      c.stroke();
    },
    grad: (y0, y1, ...s) => {
      const g = c.createLinearGradient(0, y0, 0, y1);
      s.forEach((q, i) => g.addColorStop(i / (s.length - 1), q));
      return g;
    },
    sky: (...s) => {
      c.fillStyle = K.grad(0, G, ...s);
      c.fillRect(0, 0, W, H);
    },
    hills: (y, amp, f, n = 5, k = 1) =>
      K.fill(f, (q) => {
        q.moveTo(0, H);
        q.lineTo(0, y);
        for (let i = 0; i < n * 2; i++) {
          const x0 = (W * i) / (n * 2),
            x1 = (W * (i + 1)) / (n * 2),
            y1 = y + (i % 2 ? 1 : -1) * amp * R(0.4, 1) * k;
          q.quadraticCurveTo((x0 + x1) / 2, y1, x1, y);
        }
        q.lineTo(W, H);
      }),
    cloud: (x, y, s, f = 'rgba(255,255,255,.92)') =>
      K.fill(f, (q) => {
        for (const [a, b, r] of [
          [-60, 8, 34],
          [-22, -14, 44],
          [28, -8, 40],
          [66, 10, 30],
        ]) {
          q.moveTo(x + a * s + r * s, y + b * s);
          q.arc(x + a * s, y + b * s, r * s, 0, TAU);
        }
        q.rect(x - 92 * s, y + 6 * s, 186 * s, 34 * s);
      }),
    clouds: (n, y0, y1, f) => {
      for (let i = 0; i < n; i++) K.cloud((W * (i + R(0.15, 0.85))) / n, R(y0, y1), R(0.7, 1.6), f);
    },
    tree: (x, y, s, a = '#3f8f4f', b = '#2f7341', t = '#7a4f30') => {
      K.box(x - 9 * s, y - 120 * s, 18 * s, 122 * s, t, 6 * s);
      for (const [dx, dy, r] of [
        [0, -190, 78],
        [-52, -146, 56],
        [54, -148, 58],
      ])
        K.ball(x + dx * s, y + dy * s, r * s, b);
      for (const [dx, dy, r] of [
        [-14, -204, 62],
        [-62, -156, 42],
        [38, -164, 44],
      ])
        K.ball(x + dx * s, y + dy * s, r * s, a);
    },
    pine: (x, y, s, a = '#2f6b4a', b = '#24563b') => {
      K.box(x - 8 * s, y - 40 * s, 16 * s, 42 * s, '#6b4a30');
      for (let i = 0; i < 4; i++) {
        const w = (112 - i * 22) * s,
          yy = y - (36 + i * 56) * s;
        K.fill(i % 2 ? a : b, (q) => {
          q.moveTo(x - w, yy);
          q.lineTo(x, yy - 96 * s);
          q.lineTo(x + w, yy);
        });
      }
    },
    palm: (x, y, s, l = '#3d8b4d') => {
      K.line('#8a623d', 17 * s, (q) => {
        q.moveTo(x, y);
        q.quadraticCurveTo(x + 26 * s, y - 150 * s, x + 6 * s, y - 296 * s);
      });
      for (const [dx, dy] of [
        [-140, 34],
        [-120, -46],
        [-50, -92],
        [52, -94],
        [126, -44],
        [146, 38],
        [-84, 96],
        [88, 98],
      ])
        K.fill(dy > 40 ? '#2f7340' : l, (q) => {
          q.moveTo(x + 6 * s, y - 300 * s);
          q.quadraticCurveTo(x + dx * 0.55 * s, y - 300 * s + (dy - 74) * s, x + dx * s, y - 300 * s + dy * s);
          q.quadraticCurveTo(x + dx * 0.5 * s, y - 300 * s + (dy - 26) * s, x + 6 * s, y - 292 * s);
        });
      for (const d of [-8, 8, 0]) K.ball(x + (6 + d) * s, y - 288 * s, 8 * s, '#8a5a2c');
    },
    windows: (x, y, w, h, nx, ny, f, lit, k = 0.3) => {
      const cw = w / nx,
        ch = h / ny;
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++)
          K.box(x + cw * (i + 0.24), y + ch * (j + 0.22), cw * 0.52, ch * 0.56, lit && R() < k ? lit : f, 2);
    },
    bush: (x, y, s, a = '#4c9a55') => {
      for (const [dx, r] of [
        [-46, 30],
        [-12, 42],
        [30, 36],
        [58, 24],
      ])
        K.ball(x + dx * s, y - r * 0.55 * s, r * s, a);
    },
    lamp: (x, y, on) => {
      K.box(x - 5, y - 330, 10, 330, '#39424f');
      K.box(x - 13, y - 12, 26, 12, '#39424f', 3);
      K.line('#39424f', 8, (q) => {
        q.moveTo(x, y - 326);
        q.quadraticCurveTo(x + 4, y - 360, x + 52, y - 356);
      });
      K.box(x + 36, y - 362, 42, 13, '#39424f', 5);
      if (on) {
        const g = c.createRadialGradient(x + 57, y - 344, 4, x + 57, y - 344, 170);
        g.addColorStop(0, 'rgba(255,224,150,.85)');
        g.addColorStop(1, 'rgba(255,214,130,0)');
        c.fillStyle = g;
        c.fillRect(x - 120, y - 520, 360, 360);
      }
      K.box(x + 40, y - 350, 34, 7, on ? '#fff3cf' : '#e8edf2', 3);
    },
  };
  return K;
}
/* An arch-topped door or window. */
const arch = (K, x, y, w, h, f) =>
  K.fill(f, (q) => {
    q.moveTo(x, y);
    q.lineTo(x, y - h + w / 2);
    q.arc(x + w / 2, y - h + w / 2, w / 2, Math.PI, 0);
    q.lineTo(x + w, y);
  });
const PLACES = {
  medina: [
    'White town by the sea',
    [
      (K) => {
        K.sky('#3f95e0', '#8cc8f0', '#fdebcf');
        K.ball(2350, 250, 74, '#ffe59a');
        K.clouds(6, 120, 330);
        K.box(0, 640, W, H - 640, K.grad(640, 920, '#3b9cc4', '#1f6f9c'));
        for (let i = 0; i < 46; i++) K.box(K.R(0, W), K.R(655, 900), K.R(30, 110), 4, 'rgba(255,255,255,.28)', 2);
        K.fill('#5d8aa0', (q) => {
          q.moveTo(1500, 642);
          q.quadraticCurveTo(1900, 520, 2400, 642);
        });
        for (const [x, s] of [
          [620, 1],
          [2680, 0.8],
        ]) {
          K.fill('#fff', (q) => {
            q.moveTo(x, 700);
            q.lineTo(x, 700 - 130 * s);
            q.lineTo(x + 84 * s, 700);
          });
          K.fill('#b9402f', (q) => {
            q.moveTo(x - 62 * s, 708);
            q.lineTo(x + 104 * s, 708);
            q.lineTo(x + 74 * s, 738);
            q.lineTo(x - 40 * s, 738);
          });
        }
      },
      (K) => {
        const u = [
          [60, 520, 420],
          [520, 380, 320],
          [980, 470, 560],
          [1620, 360, 380],
          [2060, 540, 460],
          [2700, 430, 420],
        ];
        u.forEach(([x, h, w], i) => {
          K.box(x, G - h, w, h + 90, i % 2 ? '#fbf7ee' : '#f4ecdc');
          K.box(x + w - w * 0.2, G - h, w * 0.2, h + 90, i % 2 ? '#e6dcc7' : '#ddd0b8');
          if (i % 3 === 0) {
            K.ball(x + w * 0.42, G - h, w * 0.24, '#fbf7ee');
            K.box(x, G - h, w, 8, '#e6dcc7');
          }
          K.box(x - 8, G - h - 14, w + 16, 16, '#fffdf7');
          for (let k = 0; k < Math.floor(w / 150); k++) {
            const wx = x + 40 + k * 140,
              wy = G - h + 70;
            K.box(wx, wy, 62, 88, '#2455b5', 5);
            K.box(wx + 6, wy + 6, 50, 76, '#1b428f', 3);
            K.line('#5b83d6', 3, (q) => {
              for (const d of [20, 40]) {
                q.moveTo(wx + d, wy + 6);
                q.lineTo(wx + d, wy + 82);
              }
            });
          }
          if (h > 400) arch(K, x + w * 0.3, G + 30, 108, 236, '#2455b5');
          if (h > 400)
            for (let k = 0; k < 6; k++)
              K.ball(x + w * 0.3 + 26 + (k % 2) * 56, G - 30 - Math.floor(k / 2) * 46, 5, '#e9c46a');
        });
        for (const [x, y] of [
          [450, 520],
          [1560, 480],
          [2620, 500],
        ])
          for (let i = 0; i < 26; i++)
            K.ball(x + K.R(-80, 80), y + K.R(-60, 210), K.R(12, 26), i % 5 ? '#d9477e' : '#4c8f4c');
      },
      (K) => {
        K.box(0, G - 8, W, H, '#e8d9bd');
        K.box(0, G - 8, W, 12, '#cdb991');
        for (let y = G + 30, r = 0; y < H; y += 46 + r * 8, r++)
          for (let x = (r % 2) * 60 - 60; x < W; x += 150 + r * 16)
            K.line('#d3c09b', 3, (q) => {
              q.rect(x, y, 150 + r * 16, 46 + r * 8);
            });
        K.palm(250, G + 40, 1.35);
        for (const x of [860, 2280]) {
          K.box(x, G - 70, 90, 92, '#c46a3f', 8);
          K.box(x - 8, G - 78, 106, 20, '#d97d4f', 6);
          for (let i = 0; i < 9; i++)
            K.ball(x + 45 + K.R(-50, 50), G - 110 + K.R(-34, 24), 20, i % 3 ? '#4f9a54' : '#e0567f');
        }
      },
    ],
  ],
  city: [
    'City street',
    [
      (K) => {
        K.sky('#5fb0ea', '#bfe3f6', '#f3f7f4');
        K.clouds(6, 90, 300);
        for (let i = 0; i < 24; i++) {
          const w = K.R(110, 210),
            h = K.R(260, 620),
            x = i * 135 - 40;
          K.box(x, G - h, w, h, ['#a9c6da', '#9bbbd2', '#b7d0e0'][i % 3]);
          K.windows(x, G - h + 16, w, h - 30, 4, Math.floor(h / 54), 'rgba(255,255,255,.35)');
        }
      },
      (K) => {
        const col = ['#e58a5b', '#6f9ce0', '#f0c15a', '#7fb58a', '#d9736f', '#8d86c9', '#e9b48a'];
        let x = -30,
          i = 0;
        while (x < W) {
          const w = K.R(300, 440),
            h = K.R(420, 690),
            f = col[i % 7];
          K.box(x, G - h, w - 8, h + 60, f);
          K.box(x, G - h, w - 8, 20, 'rgba(0,0,0,.14)');
          K.windows(x + 14, G - h + 44, w - 36, h - 250, 4, Math.floor((h - 250) / 92), '#dff0fb', '#fff3c4', 0.15);
          K.box(x + 22, G - 176, w - 52, 190, '#2e3947', 6);
          K.box(x + 32, G - 166, w - 72, 150, '#a7d5ea', 4);
          for (let k = 0; k < 7; k++)
            K.box(
              x + 14 + (k * (w - 36)) / 7,
              G - 210,
              (w - 36) / 7,
              46,
              k % 2 ? '#fff' : ['#d8463f', '#2f8f6b', '#2f6fdb'][i % 3],
            );
          x += w;
          i++;
        }
      },
      (K) => {
        K.box(0, G - 4, W, 92, '#c9ced4');
        K.box(0, G - 4, W, 10, '#e6eaee');
        K.box(0, G + 82, W, 12, '#9aa3ad');
        K.box(0, G + 94, W, H, '#4a525d');
        for (let x = 40; x < W; x += 250) K.box(x, G + 178, 130, 14, '#f3d36b', 4);
        for (let x = 180; x < W; x += 760) K.lamp(x, G + 30);
        for (const x of [520, 1300, 2060, 2820]) {
          K.box(x - 44, G + 8, 88, 34, '#8b929c', 5);
          K.tree(x, G + 16, 1.15);
        }
      },
    ],
  ],
  night: [
    'City at night',
    [
      (K) => {
        K.sky('#0b1030', '#25245c', '#6b3a78');
        for (let i = 0; i < 190; i++) {
          K.c.globalAlpha = K.R(0.3, 1);
          K.ball(K.R(0, W), K.R(0, 520), K.R(1, 2.8), '#fff');
        }
        K.c.globalAlpha = 1;
        K.ball(2500, 210, 66, '#fdf3d0');
        K.ball(2530, 194, 58, '#17173f');
        for (let i = 0; i < 24; i++) {
          const w = K.R(110, 210),
            h = K.R(280, 660),
            x = i * 135 - 40;
          K.box(x, G - h, w, h, ['#1c2050', '#232660', '#191c48'][i % 3]);
          K.windows(x, G - h + 16, w, h - 30, 4, Math.floor(h / 54), 'rgba(255,255,255,.05)', '#ffd77a', 0.34);
        }
      },
      (K) => {
        let x = -30,
          i = 0;
        while (x < W) {
          const w = K.R(300, 440),
            h = K.R(420, 690);
          K.box(x, G - h, w - 8, h + 60, ['#2b2a55', '#33305f', '#262a50'][i % 3]);
          K.windows(x + 14, G - h + 44, w - 36, h - 250, 4, Math.floor((h - 250) / 92), '#1c1d40', '#ffd98a', 0.42);
          K.box(x + 22, G - 176, w - 52, 190, '#14152e', 6);
          K.box(x + 32, G - 166, w - 72, 150, ['#ff9f6b', '#6fd3ff', '#ffd36b'][i % 3], 4);
          const n = ['#ff4f8b', '#38e1ff', '#ffe14f'][i % 3];
          K.c.shadowColor = n;
          K.c.shadowBlur = 36;
          K.line(n, 8, (q) => {
            q.roundRect ? q.roundRect(x + 60, G - 262, w - 128, 56, 18) : q.rect(x + 60, G - 262, w - 128, 56);
          });
          K.c.shadowBlur = 0;
          x += w;
          i++;
        }
      },
      (K) => {
        K.box(0, G - 4, W, 92, '#3a3a5c');
        K.box(0, G - 4, W, 8, '#54547c');
        K.box(0, G + 88, W, H, '#1d1e36');
        for (let x = 40; x < W; x += 250) K.box(x, G + 178, 130, 12, '#8f8a5a', 4);
        for (let x = 180; x < W; x += 700) {
          K.lamp(x, G + 30, 1);
          const g = K.c.createRadialGradient(x + 57, G + 60, 10, x + 57, G + 60, 260);
          g.addColorStop(0, 'rgba(255,214,130,.34)');
          g.addColorStop(1, 'rgba(255,214,130,0)');
          K.c.save();
          K.c.translate(0, (G + 60) * 0.72);
          K.c.scale(1, 0.28);
          K.c.fillStyle = g;
          K.c.translate(0, 0);
          K.c.fillRect(x - 260, G - 260, 640, 640);
          K.c.restore();
        }
      },
    ],
  ],
  park: [
    'Park',
    [
      (K) => {
        K.sky('#6cbcf0', '#c3e8f8', '#f4f9e9');
        K.ball(620, 230, 70, '#ffe79c');
        K.clouds(7, 90, 330);
        K.hills(720, 120, '#a5d3a0', 6);
        K.hills(790, 90, '#8ac687', 5);
      },
      (K) => {
        for (let i = 0; i < 17; i++)
          K.tree(i * 200 + K.R(-50, 50), G - 26 + K.R(-14, 14), K.R(1, 1.5), i % 3 ? '#5cab5c' : '#76bb5e', '#468f4d');
        K.hills(870, 40, '#74bd68', 4);
      },
      (K) => {
        K.box(0, G - 30, W, H, '#62b058');
        K.fill('#ecd9ae', (q) => {
          q.moveTo(0, G + 60);
          q.bezierCurveTo(900, G + 10, 1900, G + 90, W, G + 34);
          q.lineTo(W, G + 190);
          q.bezierCurveTo(1900, G + 236, 900, G + 150, 0, G + 214);
        });
        for (let i = 0; i < 90; i++) {
          const y = K.R(G - 14, H),
            x = K.R(0, W);
          if (y > G + 20 && y < G + 210) continue;
          K.ball(x, y, 7, ['#fff', '#ffd95e', '#f48fb1'][i % 3]);
          K.ball(x, y, 3, '#f0a81c');
        }
        for (const x of [700, 2300]) {
          K.box(x, G - 72, 270, 16, '#9a6238', 5);
          K.box(x, G - 116, 270, 16, '#a86c40', 5);
          for (const d of [24, 232]) K.box(x + d, G - 116, 12, 128, '#4a5560', 3);
        }
        K.tree(260, G + 26, 2, '#4f9f55', '#3a8246');
        K.tree(2960, G + 26, 1.9, '#4f9f55', '#3a8246');
        for (const x of [1180, 1720]) K.bush(x, G - 10, 1.5);
      },
    ],
  ],
  desert: [
    'Desert',
    [
      (K) => {
        K.sky('#3b88cf', '#9fcbe6', '#fbe3bf');
        K.ball(1700, 260, 88, '#fff0b5');
        K.hills(700, 150, '#e6b67c', 4);
        K.hills(770, 110, '#dea468', 5);
      },
      (K) => {
        K.hills(820, 110, '#d6935a', 4);
        for (const [x, s] of [
          [2180, 1],
          [2350, 0.72],
          [2060, 0.6],
        ])
          K.palm(x, 830, s);
        K.fill('#7a3b2e', (q) => {
          q.moveTo(1240, 836);
          q.lineTo(1400, 690);
          q.lineTo(1580, 836);
        });
        K.fill('#93493a', (q) => {
          q.moveTo(1400, 690);
          q.lineTo(1580, 836);
          q.lineTo(1660, 800);
        });
        K.fill('#2f1d1a', (q) => {
          q.moveTo(1370, 836);
          q.lineTo(1402, 740);
          q.lineTo(1440, 836);
        });
      },
      (K) => {
        K.hills(G - 30, 50, '#eab26d', 3);
        K.box(0, G - 10, W, H, '#eab26d');
        for (let i = 0; i < 16; i++) {
          const y = K.R(G + 30, H - 20),
            x = K.R(0, W);
          K.line('#dba05a', 5, (q) => {
            q.moveTo(x, y);
            q.quadraticCurveTo(x + 130, y - 20, x + 290, y + 4);
          });
        }
        for (const [x, s] of [
          [420, 1],
          [2660, 1.3],
        ]) {
          K.box(x - 24 * s, G - 210 * s, 48 * s, 226 * s, '#4f8f5a', 24 * s);
          K.box(x - 92 * s, G - 130 * s, 80 * s, 32 * s, '#4f8f5a', 16 * s);
          K.box(x - 92 * s, G - 184 * s, 32 * s, 80 * s, '#4f8f5a', 16 * s);
          K.box(x + 20 * s, G - 96 * s, 70 * s, 30 * s, '#458050', 15 * s);
          K.box(x + 60 * s, G - 160 * s, 30 * s, 88 * s, '#458050', 15 * s);
        }
      },
    ],
  ],
  beach: [
    'Beach',
    [
      (K) => {
        K.sky('#ff9d5c', '#ffc37a', '#ffe9b8');
        K.ball(1600, 560, 130, '#fff3c0');
        K.clouds(5, 120, 320, 'rgba(255,240,224,.75)');
        K.box(0, 620, W, H, K.grad(620, 920, '#f39a6a', '#3d8fa8'));
        for (let i = 0; i < 60; i++)
          K.box(1600 + K.R(-1, 1) * K.R(60, 900), K.R(632, 900), K.R(40, 170), 5, 'rgba(255,244,214,.5)', 3);
      },
      (K) => {
        K.fill('#5bb5bf', (q) => {
          q.moveTo(0, G - 80);
          for (let x = 0; x <= W; x += 160) q.quadraticCurveTo(x + 40, G - 104, x + 80, G - 80);
          q.lineTo(W, H);
          q.lineTo(0, H);
        });
        K.fill('rgba(255,255,255,.8)', (q) => {
          q.moveTo(0, G - 40);
          for (let x = 0; x <= W; x += 200) {
            q.quadraticCurveTo(x + 50, G - 62, x + 100, G - 38);
            q.quadraticCurveTo(x + 150, G - 18, x + 200, G - 40);
          }
          q.lineTo(W, G + 10);
          q.lineTo(0, G + 10);
        });
      },
      (K) => {
        K.fill('#f6dba6', (q) => {
          q.moveTo(0, G - 20);
          for (let x = 0; x <= W; x += 400) q.quadraticCurveTo(x + 200, G - 50, x + 400, G - 20);
          q.lineTo(W, H);
          q.lineTo(0, H);
        });
        for (let i = 0; i < 160; i++) K.ball(K.R(0, W), K.R(G + 10, H), K.R(1.5, 4), '#e7c587');
        K.palm(280, G + 60, 1.75);
        K.palm(2940, G + 60, 1.6);
        const x = 2240,
          y = G + 30;
        K.box(x - 5, y - 320, 10, 330, '#f2f2f2');
        K.fill('#e4473f', (q) => {
          q.moveTo(x - 210, y - 250);
          q.quadraticCurveTo(x, y - 440, x + 210, y - 250);
        });
        for (const d of [-1, 1])
          K.fill('#fff', (q) => {
            q.moveTo(x, y - 346);
            q.quadraticCurveTo(x + d * 84, y - 330, x + d * 138, y - 250);
            q.lineTo(x + d * 62, y - 250);
            q.quadraticCurveTo(x + d * 40, y - 310, x, y - 346);
          });
        K.box(1120, G - 14, 260, 40, '#3f8fd0', 10);
        for (let i = 0; i < 5; i++) K.box(1144 + i * 46, G - 14, 16, 40, 'rgba(255,255,255,.8)');
      },
    ],
  ],
  room: [
    'Living room',
    [
      (K) => {
        K.c.fillStyle = K.grad(0, G, '#f3dcc2', '#efd2b2');
        K.c.fillRect(0, 0, W, H);
        for (let x = 0; x < W; x += 120) K.box(x, 0, 60, G, 'rgba(255,255,255,.16)');
        for (const x of [420, 1980]) {
          K.box(x - 16, 184, 472, 412, '#fff', 8);
          K.box(x, 200, 440, 380, K.grad(200, 580, '#7fc3ee', '#d9f0f7'));
          K.cloud(x + 150, 330, 0.8);
          K.ball(x + 340, 560, 70, '#6fb36a');
          K.ball(x + 420, 580, 60, '#5ca35c');
          K.box(x + 214, 200, 12, 380, '#fff');
          K.box(x, 384, 440, 12, '#fff');
          for (const d of [-86, 454])
            K.fill('#d9736f', (q) => {
              q.moveTo(x + d, 170);
              q.lineTo(x + d + 72, 170);
              q.quadraticCurveTo(x + d + 50, 420, x + d + 78, 640);
              q.lineTo(x + d - 6, 640);
            });
          K.box(x - 110, 156, 660, 18, '#8a5a36', 9);
        }
      },
      (K) => {
        K.box(0, G - 26, W, 30, '#fff8ee');
        for (const [x, w, h, f] of [
          [1050, 200, 260, '#6f9ce0'],
          [1290, 150, 190, '#e9b44c'],
          [1290, 0, 0, '#000'],
        ])
          if (w) {
            K.box(x - 12, 250 - 12, w + 24, h + 24, '#7a4f30', 4);
            K.box(x, 250, w, h, '#fdf7ea');
            K.ball(x + w / 2, 250 + h * 0.45, w * 0.28, f);
            K.box(x + w * 0.2, 250 + h * 0.72, w * 0.6, 10, f, 5);
          }
        K.box(2700, 420, 330, G - 420, '#8a5a36', 8);
        for (let r = 0; r < 4; r++) {
          K.box(2716, 436 + r * 116, 298, 100, '#5f3c22');
          let x = 2724;
          while (x < 2990) {
            const w = K.R(16, 34),
              h = K.R(56, 90);
            K.box(
              x,
              536 + r * 116 - h,
              w - 3,
              h,
              ['#d8463f', '#3f8fd0', '#f0c15a', '#5ca36a', '#8d6bc0'][Math.floor(K.R(0, 5))],
              2,
            );
            x += w;
          }
        }
        K.box(60, G - 420, 14, 420, '#5b4a3a');
        K.fill('#ffe6ad', (q) => {
          q.moveTo(8, G - 410);
          q.lineTo(128, G - 410);
          q.lineTo(100, G - 520);
          q.lineTo(36, G - 520);
        });
      },
      (K) => {
        K.box(0, G, W, H, '#b97b4b');
        for (let y = G, r = 0; y < H; y += 44, r++) {
          K.box(0, y, W, 3, '#a2683c');
          for (let x = (r % 3) * 130; x < W; x += 390) K.box(x, y, 3, 44, '#a2683c');
        }
        K.ball(1600, G + 160, 760, '#c94f4a', 96);
        K.ball(1600, G + 160, 640, '#f0d9b0', 76);
        K.ball(1600, G + 160, 520, '#3f6f8f', 58);
        K.box(820, G - 170, 620, 130, '#3f8f8a', 30);
        K.box(790, G - 120, 80, 130, '#37807b', 24);
        K.box(1390, G - 120, 80, 130, '#37807b', 24);
        K.box(850, G - 70, 560, 66, '#4ba39d', 16);
        for (const x of [900, 1290]) K.box(x, G - 156, 96, 92, '#f0b94c', 18);
        for (const x of [860, 1390]) K.box(x, G, 18, 26, '#5b3a22');
        K.box(2300, G - 110, 90, 116, '#c46a3f', 10);
        for (let i = 0; i < 9; i++) {
          const a = -Math.PI / 2 + (i - 4) * 0.33;
          K.fill(i % 2 ? '#3f8a4c' : '#56a25c', (q) => {
            q.moveTo(2345, G - 104);
            q.quadraticCurveTo(
              2345 + Math.cos(a - 0.2) * 150,
              G - 104 + Math.sin(a - 0.2) * 170,
              2345 + Math.cos(a) * 230,
              G - 104 + Math.sin(a) * 250,
            );
            q.quadraticCurveTo(2345 + Math.cos(a + 0.2) * 150, G - 104 + Math.sin(a + 0.2) * 170, 2345, G - 104);
          });
        }
      },
    ],
  ],
  school: [
    'Classroom',
    [
      (K) => {
        K.c.fillStyle = '#e9f1ea';
        K.c.fillRect(0, 0, W, H);
        K.box(0, 640, W, G - 640, '#cfe0d3');
        K.box(0, 632, W, 12, '#9fbfa8');
        K.box(1000, 170, 1200, 420, '#7a4f30', 10);
        K.box(1020, 190, 1160, 380, '#2f6b52');
        K.c.globalAlpha = 0.8;
        K.line('#fff', 7, (q) => {
          q.moveTo(1110, 290);
          q.lineTo(1420, 290);
          q.moveTo(1110, 340);
          q.lineTo(1360, 340);
          q.moveTo(1560, 430);
          q.lineTo(1700, 270);
          q.lineTo(1840, 430);
          q.closePath();
          q.moveTo(2060, 350);
          q.arc(1990, 350, 70, 0, TAU);
        });
        K.c.globalAlpha = 1;
        for (const x of [240, 2480]) {
          K.box(x, 190, 480, 380, '#fff', 6);
          for (const [dx, dy] of [
            [14, 14],
            [246, 14],
            [14, 200],
            [246, 200],
          ])
            K.box(x + dx, 190 + dy, 220, 166, K.grad(190, 570, '#8fcdf2', '#e0f3f8'));
        }
        K.ball(1600, 100, 46, '#fff');
        K.line('#33404d', 6, (q) => {
          q.arc(1600, 100, 46, 0, TAU);
          q.moveTo(1600, 100);
          q.lineTo(1600, 72);
          q.moveTo(1600, 100);
          q.lineTo(1622, 108);
        });
      },
      (K) => {
        K.box(1200, G - 190, 480, 24, '#a86c40', 6);
        K.box(1220, G - 168, 440, 190, '#c08350');
        K.box(1240, G - 150, 190, 60, '#a86c40', 4);
        K.box(1300, G - 226, 110, 36, '#d8463f', 4);
        K.box(1310, G - 250, 96, 26, '#3f8fd0', 4);
        K.ball(1590, G - 206, 18, '#7dbb4b');
      },
      (K) => {
        K.box(0, G, W, H, '#d6b48a');
        for (let y = G, r = 0; y < H; y += 50, r++) K.box(0, y, W, 3, '#c19d72');
        for (const x of [220, 760, 2140, 2680]) {
          K.box(x, G - 116, 330, 20, '#e0a562', 6);
          for (const d of [24, 290]) K.box(x + d, G - 98, 14, 150, '#5f6b78', 4);
          K.box(x + 60, G - 134, 120, 16, ['#d8463f', '#3f8fd0', '#5ca36a', '#8d6bc0'][x % 4], 3);
        }
      },
    ],
  ],
  forest: [
    'Forest',
    [
      (K) => {
        K.sky('#8fc9c0', '#cfe8c8', '#f3f3cf');
        K.ball(1250, 260, 120, 'rgba(255,250,214,.85)');
        for (let i = 0; i < 40; i++)
          K.pine(i * 84 + K.R(-20, 20), 800 + K.R(-20, 20), K.R(1.3, 2), '#9cc7ae', '#8ab99f');
        K.box(0, 780, W, H, '#9cc49a');
      },
      (K) => {
        for (let i = 0; i < 24; i++)
          K.pine(i * 140 + K.R(-40, 40), G - 34 + K.R(-16, 16), K.R(1.7, 2.6), '#4f9270', '#3f7d5e');
        K.box(0, G - 44, W, H, '#5b9a60');
      },
      (K) => {
        K.box(0, G - 14, W, H, '#3f7f4c');
        K.fill('#c7a673', (q) => {
          q.moveTo(1180, G - 14);
          q.bezierCurveTo(1100, G + 90, 1500, G + 120, 900, H);
          q.lineTo(2250, H);
          q.bezierCurveTo(2100, G + 120, 1560, G + 100, 1420, G - 14);
        });
        for (const [x, s] of [
          [120, 3.2],
          [560, 2.6],
          [2620, 2.8],
          [3060, 3.3],
        ])
          K.pine(x, G + 30, s, '#2f6b4a', '#24563b');
        for (const [x, y] of [
          [860, G + 30],
          [2260, G + 40],
          [2420, G + 110],
          [700, G + 130],
        ]) {
          K.box(x - 11, y - 34, 22, 40, '#f2e8d5', 8);
          K.fill('#d8463f', (q) => {
            q.moveTo(x - 46, y - 28);
            q.quadraticCurveTo(x, y - 104, x + 46, y - 28);
          });
          for (const [d, e] of [
            [-18, 46],
            [10, 58],
            [22, 38],
          ])
            K.ball(x + d, y - e, 6, '#fff');
        }
        for (const x of [1000, 2040]) K.bush(x, G + 6, 1.4, '#4f9a57');
      },
    ],
  ],
  space: [
    'Another planet',
    [
      (K) => {
        K.sky('#080a1e', '#1b1745', '#4a2660');
        for (let i = 0; i < 380; i++) {
          K.c.globalAlpha = K.R(0.3, 1);
          K.ball(K.R(0, W), K.R(0, 800), K.R(1, 3), '#fff');
        }
        K.c.globalAlpha = 1;
        const g = K.c.createLinearGradient(2000, 90, 2500, 540);
        g.addColorStop(0, '#ffb27a');
        g.addColorStop(1, '#8d3a6b');
        const ring = (c, a, b) => {
          K.c.save();
          K.c.translate(2250, 330);
          K.c.rotate(-0.35);
          K.line(c, 22, (q) => q.ellipse(0, 0, 370, 74, 0, a, b));
          K.c.restore();
        };
        ring('#a9806f', Math.PI, Math.PI * 2);
        K.ball(2250, 330, 230, g);
        ring('#efcda6', 0, Math.PI);
        K.ball(700, 210, 62, '#8fd0e8');
        K.ball(722, 196, 12, '#6fb3d0');
        K.ball(680, 236, 16, '#6fb3d0');
      },
      (K) => {
        K.hills(800, 170, '#5a3a78', 6);
        K.hills(860, 90, '#6d478c', 5);
      },
      (K) => {
        K.hills(G - 20, 30, '#8a5aa6', 4);
        K.box(0, G, W, H, '#8a5aa6');
        for (let i = 0; i < 26; i++) {
          const x = K.R(0, W),
            y = K.R(G + 20, H),
            r = K.R(26, 90);
          K.ball(x, y, r, '#77498f', r * 0.26);
          K.ball(x, y - r * 0.05, r * 0.82, '#6a3f82', r * 0.18);
        }
        for (const x of [360, 2820])
          for (const [d, h, w] of [
            [0, 260, 60],
            [70, 180, 46],
            [-62, 140, 40],
          ]) {
            K.fill('#57e0d2', (q) => {
              q.moveTo(x + d - w / 2, G + 24);
              q.lineTo(x + d - w * 0.3, G - h);
              q.lineTo(x + d, G - h - 46);
              q.lineTo(x + d + w * 0.1, G + 24);
            });
            K.fill('#34b3ac', (q) => {
              q.moveTo(x + d + w * 0.1, G + 24);
              q.lineTo(x + d, G - h - 46);
              q.lineTo(x + d + w * 0.4, G - h + 20);
              q.lineTo(x + d + w / 2, G + 24);
            });
          }
      },
    ],
  ],
};
export const SETS = Object.entries(PLACES).map(([id, [n]]) => [id, n]);
export const SHEET = { w: W, h: H, ground: G };
/* The three sheets of a place, far to near. */
export function paintSet(id) {
  return PLACES[id][1].map((f) => {
    const K = pen();
    f(K);
    return K.cv;
  });
}
