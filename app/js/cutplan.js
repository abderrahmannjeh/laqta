// The thinking behind the automatic film: where a voice speaks and pauses, where to cut, how to frame a picture, and when
// each word of a text is said. Plain arithmetic: no browser and no other module, so the tests can check it by itself.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/* ---------- listening ---------- */
/* rms: loudness of the sound, `rate` values a second. Returns the stretches of speech in seconds, and whether pauses are clear. */
export function speech(rms, rate) {
  const n = rms.length,
    dur = n / rate,
    w = Math.max(1, Math.round(rate * 0.015)),
    sum = new Float64Array(n + 1),
    db = new Float32Array(n);
  if (!n) return { spans: [], clear: false };
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + rms[i];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - w),
      b = Math.min(n, i + w + 1);
    db[i] = 20 * Math.log10((sum[b] - sum[a]) / (b - a) + 1e-6);
  }
  const s = Float32Array.from(db).sort(),
    at = (q) => s[Math.min(n - 1, Math.floor(n * q))],
    low = at(0.08),
    top = at(0.95);
  if (top < -70) return { spans: [], clear: false };
  /* Music without a voice, or a constant noise: nothing to hold on to. */
  if (top - low < 9) return { spans: [[0, dur]], clear: false };
  const on = Math.max(top - 30, low + (top - low) * 0.42),
    off = on - 4,
    raw = [];
  let a = -1,
    last = 0;
  for (let i = 0; i < n; i++) {
    if (db[i] > on || (a >= 0 && db[i] > off)) {
      if (a < 0) a = i;
      last = i;
    } else if (a >= 0 && i - last > rate * 0.16) {
      raw.push([a, last + 1]);
      a = -1;
    }
  }
  if (a >= 0) raw.push([a, last + 1]);
  const spans = raw
    .map(([p, q]) => [Math.max(0, p / rate - 0.03), Math.min(dur, q / rate + 0.04)])
    .filter(([p, q]) => q - p > 0.14);
  return { spans, clear: spans.length > 1 };
}

/* ---------- cutting ---------- */
/* Cuts for `shots` shots over `dur` seconds: in the pauses where there are some, just before the voice starts again, with shots of similar length. */
export function cutsFor({ dur, spans, shots, min = 1.2 }) {
  if (shots < 2) return [];
  const ideal = dur / shots,
    low = Math.min(min, ideal * 0.55),
    P = [{ t: 0, v: 0 }];
  for (let i = 0; i + 1 < spans.length; i++) {
    const a = spans[i][1],
      b = spans[i + 1][0],
      gap = b - a;
    P.push({ t: b - Math.min(0.1, gap * 0.3), v: 0.3 + Math.min(gap, 0.9) / 0.9 });
  }
  /* Somewhere to cut when a voice hardly ever pauses. */
  const near = (t) => P.some((p) => Math.abs(p.t - t) < 0.2);
  const more = [];
  for (let t = 0.25; t < dur - 0.2; t += 0.25) if (!near(t)) more.push({ t, v: 0 });
  P.push(...more, { t: dur, v: 0 });
  P.sort((p, q) => p.t - q.t);
  const M = P.length,
    far = Math.max(ideal * 4, low * 2),
    from = Array.from({ length: shots + 1 }, () => new Int32Array(M).fill(-1));
  let best = new Float64Array(M).fill(-Infinity);
  best[0] = 0;
  for (let k = 1; k <= shots; k++) {
    const next = new Float64Array(M).fill(-Infinity);
    for (let j = 1; j < M; j++)
      for (let i = j - 1; i >= 0; i--) {
        const len = P[j].t - P[i].t;
        if (len > far) break;
        if (len < low || best[i] === -Infinity) continue;
        const v = best[i] + P[j].v - 1.2 * ((len - ideal) / ideal) ** 2;
        if (v > next[j]) {
          next[j] = v;
          from[k][j] = i;
        }
      }
    best = next;
  }
  if (best[M - 1] === -Infinity) return Array.from({ length: shots - 1 }, (_, i) => (dur * (i + 1)) / shots);
  const out = [];
  for (let k = shots, j = M - 1; k > 1; k--) {
    j = from[k][j];
    out.unshift(P[j].t);
  }
  return out;
}
/* How many shots, and which picture each one shows. `pace` is the usual length of a shot in seconds. A picture stays for up to
   four shots, framed differently each time; when the voice is longer than that, the pictures come round again. */
export function shotList({ dur, spans, pics, pace = 4.5 }) {
  const least = 0.7,
    use = Math.max(1, Math.min(pics, Math.floor(dur / least))),
    shots = Math.max(use, Math.min(Math.round(dur / pace) || 1, 240)),
    rounds = shots / use > 4 ? Math.ceil(shots / use / 3) : 1,
    at = [0, ...cutsFor({ dur, spans, shots, min: Math.min(1.2, pace * 0.4) }), dur],
    seen = new Array(use).fill(0),
    out = [];
  for (let i = 0; i < shots; i++) {
    const pic = Math.floor((((i * rounds) / shots) % 1) * use);
    out.push({ a: at[i], b: at[i + 1], pic, part: seen[pic]++ });
  }
  return { shots: out, used: use };
}

/* ---------- framing ---------- */
/* The place in a small picture that catches the eye: detail, strong colour and skin, a little above the middle. */
export function focus(px, w, h) {
  const n = w * h,
    Y = new Float32Array(n),
    E = new Float32Array(n);
  for (let i = 0; i < n; i++) Y[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x,
        r = px[i * 4],
        g = px[i * 4 + 1],
        b = px[i * 4 + 2],
        max = Math.max(r, g, b),
        min = Math.min(r, g, b),
        edge = Math.abs(Y[i + 1] - Y[i - 1]) + Math.abs(Y[i + w] - Y[i - w]),
        sat = max ? (max - min) / max : 0,
        skin = r > 60 && r > g && g > b * 0.9 && r - b > 18 && r - b < 130 && sat > 0.12 && sat < 0.68 ? 1 : 0,
        dx = x / w - 0.5,
        dy = y / h - 0.44;
      E[i] = (edge * 1.6 + sat * 0.18 + skin * 0.4) * Math.exp(-(dx * dx + dy * dy) / 0.18);
    }
  const s = Float32Array.from(E).sort(),
    cut = s[Math.floor(n * 0.82)];
  let m = 0,
    fx = 0,
    fy = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const e = E[y * w + x] - cut;
      if (e <= 0) continue;
      m += e;
      fx += e * (x + 0.5);
      fy += e * (y + 0.5);
    }
  return m > 1e-6 ? [fx / m / w, fy / m / h] : [0.5, 0.45];
}
/* A slow move over a still picture. Sizes are in pixels; the answer gives the centre of the view inside the picture (0 to 1)
   and the zoom (1 = the picture just covers the frame) at the start and at the end. The frame is never left empty. */
export function glide({ w, h, W, H, at = [0.5, 0.45], i = 0, part = 0, len = 4, strong = false }) {
  const cover = Math.max(W / w, H / h),
    seen = (z) => [W / (w * cover * z), H / (h * cover * z)],
    fit = ([x, y], z) => {
      const [a, b] = seen(z);
      return [clamp(x, a / 2, 1 - a / 2), clamp(y, b / 2, 1 - b / 2)];
    },
    amount = strong ? clamp(len * 0.045, 0.12, 0.3) : clamp(len * 0.022, 0.05, 0.15),
    [sx, sy] = seen(1),
    flip = i % 2 ? -1 : 1,
    out = (p, z0, q, z1) => ({ a: { c: fit(p, z0), z: z0 }, b: { c: fit(q, z1), z: z1 } });
  /* Another shot of the same picture: closer, drifting around what matters, but not so close that it turns soft; then the whole
     picture again, the other way round; then its other side. */
  if (part % 4 === 3) {
    const q = glide({ w, h, W, H, at, i: i + 1, len, strong });
    return { a: q.b, b: q.a };
  }
  if (part) {
    const near = clamp(2.4 / cover, 1.25, part % 2 ? 1.6 : 1.9),
      d = amount * 0.35 * flip,
      x = part % 4 ? at[0] : at[0] + (at[0] > 0.5 ? -0.3 : 0.3);
    return part % 2
      ? out([x - d, at[1]], near, [x + d, at[1]], near * (1 + amount * 0.4))
      : out([x, at[1]], near * (1 + amount * 0.6), [x, at[1] + 0.02], near);
  }
  /* A picture much wider or taller than the frame is travelled across, ending on what matters. */
  const spareX = 1 - sx,
    spareY = 1 - sy,
    go = strong ? 0.6 : 0.38;
  if (spareX > 0.14) {
    const side = at[0] > 0.5 ? -1 : 1,
      d = Math.min(spareX * go, 0.3);
    return out([at[0] + side * d, at[1]], 1.02, at, 1.02 + amount * 0.5);
  }
  if (spareY > 0.14) {
    const side = at[1] < 0.5 ? 1 : -1,
      d = Math.min(spareY * go, 0.3);
    return out([at[0], at[1] + side * d], 1.02, at, 1.02 + amount * 0.5);
  }
  if (i % 3 === 2) {
    const z = 1 + amount;
    return out([0.5 - amount * 0.5 * flip, at[1]], z, [0.5 + amount * 0.5 * flip, at[1]], z);
  }
  return i % 3 ? out(at, 1.01 + amount, [0.5, 0.5], 1.01) : out([0.5, 0.5], 1.01, at, 1.01 + amount);
}

/* ---------- words ---------- */
const END = /[.!?؟…:]["'»”)]*$/,
  SOFT = /[,;،؛–—-]["'»”)]*$/,
  weigh = (w) => {
    const s = w.replace(/[\u064B-\u065F\u0670\u0640]/g, ''),
      digits = (s.match(/[0-9\u0660-\u0669]/g) || []).length;
    return Math.max(1, (s.match(/[\p{L}]/gu) || []).length + digits * 3) + 1.2;
  };
/* When each caption of a text is said: [from, to, words]. Sentences are matched with the pauses of the voice, and words share the
   time between two matched points by their length. `max` is the length of a caption in letters. */
export function captions(text, spans, max = 42) {
  const list = [];
  for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    const ws = line.trim().split(/\s+/).filter(Boolean);
    ws.forEach((w, i) => {
      const last = i === ws.length - 1;
      list.push({ w, g: weigh(w), end: last || END.test(w) ? 2 : SOFT.test(w) ? 1 : 0 });
    });
  }
  if (!list.length || !spans.length) return [];
  let total = 0;
  for (const q of list) {
    q.p = total;
    total += q.g;
    q.q = total;
  }
  /* `said` counts only the time spent speaking. */
  const len = spans.map(([a, b]) => b - a),
    T = len.reduce((a, b) => a + b, 0),
    pauses = [];
  let sofar = 0;
  for (let i = 0; i + 1 < spans.length; i++) {
    sofar += len[i];
    pauses.push({ s: sofar, gap: spans[i + 1][0] - spans[i][1] });
  }
  const marks = list.slice(0, -1).filter((q) => q.end),
    sd = Math.max(0.7, T * 0.045),
    m = marks.length,
    n = pauses.length,
    cost = Array.from({ length: m + 1 }, () => new Float64Array(n + 1)),
    way = Array.from({ length: m + 1 }, () => new Uint8Array(n + 1)),
    skipM = (q) => (q.end === 2 ? 1 : 0.35),
    skipP = (p) => clamp((p.gap - 0.22) * 1.6, 0, 0.9);
  for (let i = 1; i <= m; i++) {
    cost[i][0] = cost[i - 1][0] + skipM(marks[i - 1]);
    way[i][0] = 1;
  }
  for (let j = 1; j <= n; j++) {
    cost[0][j] = cost[0][j - 1] + skipP(pauses[j - 1]);
    way[0][j] = 2;
  }
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++) {
      const q = marks[i - 1],
        p = pauses[j - 1],
        d = ((q.q / total) * T - p.s) / sd,
        both = cost[i - 1][j - 1] + d * d * 0.5 + (q.end === 2 ? clamp(0.4 - p.gap, 0, 0.4) : 0),
        a = cost[i - 1][j] + skipM(q),
        b = cost[i][j - 1] + skipP(p);
      cost[i][j] = Math.min(both, a, b);
      way[i][j] = cost[i][j] === both ? 0 : cost[i][j] === a ? 1 : 2;
    }
  const pin = [[total, T]];
  for (let i = m, j = n; i > 0 || j > 0;) {
    const k = way[i][j];
    if (k === 0) {
      pin.unshift([marks[i - 1].q, pauses[j - 1].s]);
      i--;
      j--;
    } else if (k === 1) i--;
    else j--;
  }
  pin.unshift([0, 0]);
  const said = (g) => {
      let k = 1;
      while (k < pin.length - 1 && pin[k][0] < g - 1e-9) k++;
      const [g0, s0] = pin[k - 1],
        [g1, s1] = pin[k];
      return s0 + ((g - g0) / Math.max(1e-9, g1 - g0)) * (s1 - s0);
    },
    clock = (s, end) => {
      let k = 0;
      while (k < spans.length - 1 && (end ? s > len[k] + 1e-6 : s >= len[k] - 1e-6)) s -= len[k++];
      return Math.min(spans[k][0] + Math.max(0, s), spans[k][1]);
    };
  const out = [],
    add = (l) => {
      const size = l.reduce((n, q) => n + q.w.length + 1, -1),
        k = size > max * 1.2 ? Math.ceil(size / max) : 1,
        parts = Array.from({ length: k }, () => []);
      let n = 0;
      for (const q of l) {
        parts[Math.min(k - 1, Math.floor(((n + q.w.length / 2) / size) * k))].push(q);
        n += q.w.length + 1;
      }
      for (const p of parts)
        if (p.length)
          out.push([clock(said(p[0].p), false), clock(said(p[p.length - 1].q), true), p.map((q) => q.w).join(' ')]);
    };
  /* A caption ends with a sentence, or at a comma once it is long enough; a long one is shared out evenly. */
  let from = 0,
    size = 0;
  list.forEach((q, i) => {
    size += q.w.length + 1;
    if (q.end === 2 || (q.end === 1 && size > max * 0.45)) {
      add(list.slice(from, i + 1));
      from = i + 1;
      size = 0;
    }
  });
  /* A few words for a long voice do not stay on the screen for ever. Two captions that follow closely leave no gap between
     them, and none is too short to read. */
  out.forEach((c, i) => {
    const next = out[i + 1]?.[0] ?? Infinity;
    c[1] = Math.min(c[1], c[0] + 2 + c[2].length * 0.16);
    c[1] = next - c[1] < 0.45 ? next : Math.min(c[1] + 0.25, next);
    if (c[1] - c[0] < 0.35) c[1] = Math.min(next, c[0] + 0.35);
  });
  return out.filter((c) => c[1] > c[0]);
}
