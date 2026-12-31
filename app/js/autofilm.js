// Auto film: a recorded voice and some pictures become a finished film that stays editable. It is cut where the voice pauses;
// every picture moves; transitions, colour, a title and the spoken words are added as ordinary layers.
import { S, bus, newProject, setProject, newLayer, commit } from './model.js';
import { h, uid, clamp, timecode } from './util.js';
import { dialog, field, choice, btn, icon, toast, tok } from './widgets.js';
import { media, kindOf } from './media.js';
import { keepMedia } from './files.js';
import { cues } from './subs.js';
import { place } from './cuts.js';
import { K } from './presets.js';
import { STYLES, TITLES } from './ready.js';
import { speech, shotList, focus, glide, captions } from './cutplan.js';
import { seek, pause } from './play.js';
import { T, tr, rtl, words } from './text.js';

words({
  af: 'Auto film',
  afM: 'Auto film from a voice and pictures…',
  afH: 'Give it a recorded voice and some pictures. It cuts where the voice pauses, moves every picture, and adds transitions, colour and words. Everything stays editable.',
  afVoice: 'Voice',
  afVoiceB: 'Choose the recorded voice',
  afVoiceH: 'MP3, WAV, M4A, or a video with sound',
  afPics: 'Pictures and clips',
  afPicsB: 'Add pictures or clips',
  afPicsH: 'They appear in this order. Drag to change it.',
  afMore: 'Add more',
  afForm: 'Format',
  afV: 'Vertical',
  afL: 'Landscape',
  afS: 'Square',
  afPace: 'Pace',
  afP1: 'Calm',
  afP2: 'Normal',
  afP3: 'Fast',
  afMove: 'Movement',
  afM1: 'Soft',
  afM2: 'Strong',
  afCut: 'Transitions',
  afC1: 'Mixed',
  afC2: 'Soft',
  afC3: 'Energetic',
  afC0: 'Straight cuts',
  afLook: 'Film style',
  afNone: 'None',
  afTitle: 'Title at the start',
  afOpt: 'optional',
  afWords: 'Words on the screen',
  afWordsH: 'Paste what the voice says and the words follow it. An SRT text keeps its own times.',
  afB1: 'Subtitles',
  afB2: 'Big words',
  afGo: 'Make the film',
  afGoX: 'Make and export',
  afListen: 'Listening to the voice…',
  afBuild: 'Building the film…',
  afPhr: 'phrases',
  afPhr1: 'phrase',
  afShots: 'shots',
  afShot1: 'shot',
  afNoP: 'No clear pauses in this sound, so the cuts are evenly spaced.',
  afSilent: 'This file has no sound to work with',
  afNeedV: 'Choose a voice first',
  afNeedP: 'Add at least one picture',
  afLess: 'The voice is too short for all the pictures. Pictures used:',
  afBad: 'This file could not be read: ',
  afLeft: 'Move earlier',
  afRight: 'Move later',
  afDrop: 'Remove',
  afDone: 'Your film is ready to watch and edit',
});
const LEAD = 0.5, // the film breathes in before the first word
  TAIL = 1.3, // and out after the last one
  PACE = { calm: 6.5, normal: 4.4, fast: 2.7 },
  FORM = { v: [1080, 1920], l: [1920, 1080], s: [1080, 1080] },
  ARAB = /[\u0600-\u06FF]/;
/* Transition, seconds, settings. The first list is for ordinary pauses, the second for long ones, where a thought ends. */
const CUTS = {
  mixed: [
    [
      ['dissolve', 0.5],
      ['blurd', 0.6],
      ['film', 0.7],
      ['zoomi', 0.5],
      ['leakt', 0.9],
      ['slide', 0.6],
    ],
    [
      ['through', 1, { col: [0, 0, 0, 1] }],
      ['film', 1],
    ],
  ],
  soft: [
    [
      ['dissolve', 0.7],
      ['film', 0.8],
    ],
    [['through', 1.1, { col: [0, 0, 0, 1] }]],
  ],
  fast: [
    [
      ['whip', 0.4],
      ['zoomi', 0.4],
      ['push', 0.45],
      ['rgbz', 0.45],
      ['flash', 0.4],
      ['spin', 0.5],
    ],
    [
      ['flash', 0.6],
      ['zoomo', 0.6],
    ],
  ],
};

/* ---------- listening and looking ---------- */
/* What the voice does: stretches of speech, and how loud it is. */
export function hear(A) {
  const q = media.get(A.id);
  if (!q.buf) return null;
  if (q.heard) return q.heard;
  const r = speech(q.rms, 200);
  if (!r.spans.length) return null;
  let peak = 0,
    sum = 0,
    n = 0;
  for (const x of q.peaks) if (x > peak) peak = x;
  for (const [a, b] of r.spans)
    for (let i = Math.floor(a * 200); i < b * 200 && i < q.rms.length; i++) {
      sum += q.rms[i] ** 2;
      n++;
    }
  return (q.heard = { ...r, peak, loud: Math.sqrt(sum / Math.max(1, n)) });
}
function spot(A) {
  const q = media.get(A.id),
    k = 72 / Math.max(A.w, A.h),
    c = document.createElement('canvas');
  c.width = Math.max(8, Math.round(A.w * k));
  c.height = Math.max(8, Math.round(A.h * k));
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(q.bmp, 0, 0, c.width, c.height);
  return focus(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
}
/* The plan of the film: when the voice starts in it, how long it is, and its shots. */
let plan0 = null;
export function planFilm(voice, pics, pace) {
  const key = [voice.id, pics, pace].join();
  if (plan0?.key === key) return plan0.plan;
  plan0 = { key, plan: think(voice, pics, pace) };
  return plan0.plan;
}
function think(voice, pics, pace) {
  const v = hear(voice),
    st = LEAD - v.spans[0][0],
    spans = v.spans.map(([a, b]) => [a + st, b + st]),
    dur = Math.ceil((spans[spans.length - 1][1] + TAIL) * 30) / 30;
  return { st, spans, dur, clear: v.clear, ...shotList({ dur, spans, pics: Math.max(1, pics), pace: PACE[pace] }) };
}

/* ---------- building ---------- */
const flat = (C, name, o) => newLayer('solid', C, { name, w: C.w, h: C.h, color: [0, 0, 0, 1], label: 7, ...o });
function shot(C, A, s, i, o, ext) {
  const len = s.b - s.a,
    L = newLayer(A.kind === 'image' ? 'image' : 'video', C, { src: A.id, st: s.a, ip: s.a, op: s.b }),
    cover = Math.max(C.w / A.w, C.h / A.h);
  if (A.kind === 'image') {
    A.spot ||= spot(A);
    const g = glide({ w: A.w, h: A.h, W: C.w, H: C.h, at: A.spot, i, part: s.part, len, strong: o.strong }),
      put = (q, t) => {
        const k = cover * q.z;
        return [
          K(t, [k * 100, k * 100, 100], 'linear'),
          K(t, [C.w / 2 + (0.5 - q.c[0]) * A.w * k, C.h / 2 + (0.5 - q.c[1]) * A.h * k, 0], 'linear'),
        ];
      },
      a = put(g.a, -ext[0]),
      b = put(g.b, len + ext[1]);
    L.p.scale = { v: a[0].v, k: [a[0], b[0]] };
    L.p.position = { v: a[1].v, k: [a[1], b[1]] };
    return L;
  }
  /* A clip is silent, fills the frame, and is slowed down when it is shorter than its shot. */
  L.p.scale.v = [cover * 100, cover * 100, 100];
  if (L.p.level) L.p.level.v = 0;
  const need = len + ext[0] + ext[1],
    from = Math.max(0, (A.dur - need) * ((0.2 + s.part * 0.38) % 1)) + ext[0]; // another part of the clip each time
  if (A.dur >= need) L.st = s.a - from;
  else {
    L.remap = true;
    L.fb = 1;
    L.p.remap = {
      v: 0,
      k: [K(-ext[0], 0, 'linear'), K(len + ext[1], Math.max(0, A.dur - 1 / (A.fps || 30)), 'linear')],
    };
  }
  return L;
}
function titleOn(C, text, first) {
  const m = Math.min(C.w, C.h),
    ar = ARAB.test(text),
    n = clamp(first - 0.2, 2.4, 4.2),
    at = 0.3,
    made = TITLES.flatMap((g) => g[1]).find((x) => x[0] === (ar ? 'arabic' : 'cinema'))[2]({ ...C, dur: n }),
    L = made.find((l) => l.tx);
  L.p.text.v = text;
  L.p.boxW.v = Math.round(C.w * 0.86);
  L.p.position.v = [C.w / 2, C.h * (C.h > C.w ? 0.34 : 0.46), 0];
  if (text.length > 16) L.p.size.v = Math.round(L.p.size.v * clamp(20 / text.length, 0.5, 1));
  const dark = flat(C, 'Shade', {});
  dark.p.opacity = { v: 0, k: [K(0, 0), K(0.6, 48), K(n - 0.6, 48), K(n, 0)] };
  for (const l of [L, dark]) {
    l.st = l.ip = at;
    l.op = Math.min(C.dur, at + n);
    delete l.len;
  }
  return [L, dark];
}
function wordsOn(C, list, big) {
  const m = Math.min(C.w, C.h),
    all = list.map((q) => q[2]).join(' '),
    ar = ARAB.test(all),
    tall = C.h > C.w * 1.2,
    snap = (t) => Math.round(t * C.fps) / C.fps,
    k = [],
    put = (t, v) => {
      t = snap(t);
      const l = k[k.length - 1];
      if (l && l.t >= t - 1e-6) l.v = v;
      else k.push({ id: uid(), t, v, o: [0.33, 0], i: [0.67, 1], h: 1 });
    };
  put(0, '');
  list.forEach(([a, b, s], i) => {
    put(a, s);
    if (!list[i + 1] || list[i + 1][0] > b + 0.04) put(b, '');
  });
  const size = Math.round(m * (big ? (ar ? 0.108 : 0.092) : tall ? 0.054 : 0.05)),
    L = newLayer('text', C, {
      name: tr(big ? 'Big words' : 'Subtitles'),
      ip: 0,
      op: Math.min(C.dur, list[list.length - 1][1] + 0.3),
      tx: { font: ar ? 'Cairo' : 'Montserrat', weight: big ? 900 : 700, align: 'center' },
      p: {
        size,
        position: [C.w / 2, C.h * (tall ? (big ? 0.66 : 0.74) : big ? 0.8 : 0.88), 0],
        fill: [1, 1, 1, 1],
        strokeC: [0, 0, 0, 1],
        strokeW: Math.max(2, Math.round(size * (big ? 0.12 : 0.09))),
        leading: big ? 112 : 125,
        boxW: Math.round(C.w * (tall ? 0.82 : 0.8)),
      },
    });
  L.p.text = { v: list[0][2], k };
  if (big) {
    const q = [];
    for (const [t] of list) {
      const s = snap(t);
      if (q.length && s < q[q.length - 1].t + 0.02) continue;
      q.push(K(s, [116, 116, 100], 'easeOut'), K(s + 0.14, [100, 100, 100], 'easeOut'));
    }
    /* Between two words the size stays, it does not drift. */
    q.forEach((x, i) => {
      if (i % 2) x.h = 1;
    });
    L.p.scale = { v: [100, 100, 100], k: q };
  }
  media.font(L.tx.font, L.tx.weight, all.slice(0, 2000));
  return L;
}
/* o: { voice, pics (assets), form: [w, h], pace, strong, cut, look, title, words, big }. Returns the project. */
export function buildFilm(o) {
  const [w, H] = o.form,
    plan = planFilm(o.voice, o.pics.length, o.pace),
    P = newProject({ w, h: H, fps: 30, dur: plan.dur, bg: [0, 0, 0, 1] }),
    C = Object.values(P.comps)[0],
    v = hear(o.voice),
    was = S.P;
  P.name = C.name = (o.title || '').trim() || tr('Auto film');
  P.assets[o.voice.id] = o.voice;
  const pics = o.pics.slice(0, plan.used);
  for (const A of pics) P.assets[A.id] = A;
  S.P = P;
  try {
    /* Choose the transitions first: a picture keeps moving under them. */
    const list = plan.shots,
      set = CUTS[o.cut],
      n = [0, 0],
      joins = list.slice(1).map((s, i) => {
        if (!set || s.pic === list[i].pic) return null;
        const gap = plan.spans.reduce((g, q, j) => {
            const next = plan.spans[j + 1];
            return next && q[1] - 0.05 <= s.a && next[0] + 0.05 >= s.a ? next[0] - q[1] : g;
          }, 0),
          big = gap > 0.72 ? 1 : 0,
          pick = set[big][n[big]++ % set[big].length],
          room = Math.min(s.b - s.a, list[i].b - list[i].a) * 0.6;
        return [pick[0], Math.max(4 / C.fps, Math.min(pick[1], room)), pick[2]];
      }),
      clips = list.map((s, i) =>
        shot(C, pics[s.pic], s, i, o, [(joins[i - 1]?.[1] || 0) / 2, (joins[i]?.[1] || 0) / 2]),
      );
    C.layers = [...clips];
    joins.forEach((j, i) => {
      if (!j) return;
      const X = place(C, j[0], [clips[i], clips[i + 1]], j[2]),
        at = clips[i + 1].ip;
      X.ip = X.st = Math.max(0, at - j[1] / 2);
      X.op = Math.min(C.dur, at + j[1] / 2);
    });
    const top = [],
      edge = flat(C, 'Fade', {});
    edge.p.opacity = { v: 0, k: [K(0, 100), K(0.45, 0), K(C.dur - 0.9, 0), K(C.dur - 0.05, 100)] };
    edge.p.opacity.k[1].h = 1;
    top.push(edge);
    const [title, dark] = o.title?.trim() ? titleOn(C, o.title.trim(), list[0].b) : [];
    if (title) top.push(title);
    const said = (o.words || '').trim();
    if (said) {
      const q = said.includes('-->')
        ? cues(said).map(([a, b, s]) => [a + plan.st, b + plan.st, s])
        : captions(said, plan.spans, o.big ? (H > w ? 16 : 22) : H > w ? 34 : 44);
      const inside = q.filter((c) => c[0] < C.dur - 0.1 && c[1] > 0);
      if (inside.length) top.push(wordsOn(C, inside, o.big));
    }
    if (dark) top.push(dark);
    if (o.look) {
      const id = uid(),
        l = STYLES.find((s) => s[0] === o.look)[2](C);
      for (const L of l) {
        L.st = L.ip = 0;
        L.op = C.dur;
        L.made = { k: 'style', id, all: true };
        if (H >= w) L.fx = L.fx.filter((f) => f.type !== 'bars'); // cinema bars only suit a wide frame
      }
      top.push(l);
    }
    const voice = newLayer('audio', C, {
        src: o.voice.id,
        st: plan.st,
        ip: Math.max(0, plan.st),
        op: Math.min(C.dur, plan.st + (o.voice.dur || C.dur)),
      }),
      gain = clamp(Math.min(0.14 / Math.max(v.loud, 1e-3), 0.96 / Math.max(v.peak, 1e-3)), 0.4, 4);
    if (Math.abs(gain - 1) > 0.12) voice.p.level.v = Math.round(gain * 100);
    C.layers = [...top.flat(), ...C.layers, voice];
  } finally {
    S.P = was;
  }
  S.sel = [];
  return { P, plan };
}

/* ---------- the window ---------- */
const st = { form: 'v', pace: 'normal', strong: false, cut: 'mixed', look: 'modern', title: '', words: '', big: true };
/* `guard` asks about unsaved work; `done` is called with true when the film must be exported straight away. */
export function autoFilm({ guard, done } = {}) {
  pause();
  let voice = null,
    busy = 0;
  const pics = [],
    made = new Set(),
    acts = {};
  const vBox = h('div'),
    pBox = h('div'),
    wave = h('canvas.afw', { width: 1040, height: 116 }),
    note = h('p.est', { dir: 'auto' }),
    load = async (f) => {
      const keep = S.P,
        A = await media.add(f);
      delete keep.assets[A.id];
      made.add([A, f]);
      return A;
    },
    ask = (accept, multi, f) => {
      const i = h('input', { type: 'file', accept, multiple: multi, style: { display: 'none' } });
      d.el.append(i);
      i.addEventListener('change', () => {
        const l = [...i.files];
        i.remove();
        if (l.length) f(l);
      });
      i.addEventListener('cancel', () => i.remove());
      i.click();
    };
  const setVoice = async ([f]) => {
    busy++;
    vBox.replaceChildren(h('p.est', null, T('afListen')));
    try {
      const A = await load(f);
      if (!media.get(A.id).buf || !hear(A)) throw new Error(T('afSilent'));
      voice = A;
    } catch (e) {
      toast(e.message === 'type' || e.message === 'audio' ? T('afBad') + f.name : e.message, 'bad');
    }
    busy--;
    show();
  };
  const addPics = async (l) => {
    const bad = [];
    busy++;
    show();
    for (const f of l) {
      const k = kindOf(f);
      if (k !== 'image' && k !== 'video') {
        if (k === 'audio' && !voice) await setVoice([f]);
        else bad.push(f.name);
        continue;
      }
      try {
        pics.push(await load(f));
      } catch {
        bad.push(f.name);
      }
      show();
    }
    busy--;
    if (bad.length) toast(T('afBad') + bad.slice(0, 4).join(', '), 'bad');
    show();
  };
  const seg = (k, list) =>
    h(
      'div.seg',
      { role: 'group' },
      list.map(([v, l]) =>
        h(
          'button',
          {
            type: 'button',
            'data-v': String(v),
            'aria-pressed': String(st[k] === v),
            onclick: (e) => {
              st[k] = v;
              for (const b of e.currentTarget.parentNode.children)
                b.setAttribute('aria-pressed', b === e.currentTarget);
              draw();
            },
          },
          l,
        ),
      ),
    );
  /* The voice with its pauses, and where the pictures will change. */
  function draw() {
    const go = d?.el.querySelectorAll('footer button');
    go?.forEach((b) => (b.disabled = !voice || !pics.length || busy > 0));
    if (!voice) return;
    const plan = planFilm(voice, pics.length, st.pace),
      q = media.get(voice.id),
      x = wave.getContext('2d'),
      W = wave.width,
      Hh = wave.height,
      X = (t) => (t / plan.dur) * W,
      ph = plan.spans.length,
      sh = plan.shots.length;
    x.clearRect(0, 0, W, Hh);
    const quiet = tok('t3'),
      loud = tok('blue');
    let j = 0;
    for (let i = 0; i < W; i += 4) {
      const t = (i / W) * plan.dur;
      while (j < ph - 1 && t > plan.spans[j][1]) j++;
      const on = t >= plan.spans[j][0] && t <= plan.spans[j][1],
        a = Math.floor((t - plan.st) * 200),
        b = Math.floor((((i + 4) / W) * plan.dur - plan.st) * 200);
      let m = 0;
      for (let k = Math.max(0, a); k < b && k < q.peaks.length; k++) m = Math.max(m, q.peaks[k]);
      const y = Math.max(2, (m / Math.max(0.05, hear(voice).peak)) * (Hh - 26));
      x.fillStyle = on ? loud : quiet;
      x.fillRect(i, (Hh - y) / 2, 2.6, y);
    }
    x.fillStyle = tok('red');
    if (pics.length) for (const s of plan.shots.slice(1)) x.fillRect(X(s.a) - 1.5, 0, 3, Hh);
    note.textContent = [
      timecode(plan.dur, 30).replace(/^0:/, '').slice(0, -3),
      `${ph} ${T(ph === 1 ? 'afPhr1' : 'afPhr')}`,
      pics.length ? `${sh} ${T(sh === 1 ? 'afShot1' : 'afShots')}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (!plan.clear) note.textContent += `\n${T('afNoP')}`;
    if (plan.used < pics.length) note.textContent += `\n${T('afLess')} ${plan.used} / ${pics.length}`;
  }
  function show() {
    vBox.replaceChildren(
      voice
        ? h(
            'div.afv',
            null,
            h(
              'div.hrow',
              null,
              h('b', { dir: 'auto' }, voice.name),
              btn('import', T('replace'), () => ask('audio/*,video/*,.m4a,.opus', false, setVoice), { size: 16 }),
            ),
            wave,
            note,
          )
        : h(
            'button.drop',
            { type: 'button', id: 'af-voice', onclick: () => ask('audio/*,video/*,.m4a,.opus', false, setVoice) },
            icon('audio', 22),
            h('b', null, T('afVoiceB')),
            h('small', null, T('afVoiceH')),
          ),
    );
    let from = -1;
    const move = (i, to) => {
        const [A] = pics.splice(i, 1);
        pics.splice(clamp(to, 0, pics.length), 0, A);
        show();
      },
      tile = (A, i) =>
        h(
          'div.aft',
          {
            draggable: 'true',
            tabindex: '0',
            title: A.name,
            role: 'listitem',
            'aria-label': `${i + 1}. ${A.name}`,
            ondragstart: (e) => {
              from = i;
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', String(i));
            },
            ondragover: (e) => {
              if (from >= 0) e.preventDefault();
            },
            ondrop: (e) => {
              if (from < 0) return;
              e.preventDefault();
              e.stopPropagation();
              move(from, i);
            },
            onkeydown: (e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
                move(i, i + ((e.key === 'ArrowLeft') !== rtl ? -1 : 1));
              else if (e.key === 'Delete') {
                pics.splice(i, 1);
                show();
              }
            },
          },
          h('img', { src: media.get(A.id).thumb, alt: '', draggable: 'false' }),
          h('i', null, String(i + 1)),
          btn(
            'x',
            T('afDrop'),
            () => {
              pics.splice(i, 1);
              show();
            },
            { size: 14 },
          ),
        );
    pBox.replaceChildren(
      pics.length
        ? h(
            'div',
            null,
            h('div.afts', { role: 'list' }, pics.map(tile)),
            h(
              'button.sec.sm',
              { type: 'button', id: 'af-more', onclick: () => ask('image/*,video/*', true, addPics) },
              icon('plus', 16),
              T('afMore'),
            ),
            h('p.hint', null, T('afPicsH')),
          )
        : h(
            'button.drop',
            { type: 'button', id: 'af-pics', onclick: () => ask('image/*,video/*', true, addPics) },
            icon('image', 22),
            h('b', null, T('afPicsB')),
          ),
    );
    draw();
  }
  const make = async (now) => {
    if (!voice) return (toast(T('afNeedV')), true);
    if (!pics.length) return (toast(T('afNeedP')), true);
    if (guard && !(await guard())) return true;
    toast(T('afBuild'));
    const { P } = buildFilm({ ...st, voice, pics: [...pics], form: FORM[st.form] });
    media.dropVideos();
    setProject(P);
    for (const [A, f] of made) {
      if (P.assets[A.id]) keepMedia(A, f);
      else media.forget(A.id);
    }
    made.clear();
    commit();
    bus.emit('commit'); // the film is not in a file yet: closing it asks first
    seek(Math.min(1.4, P.comps[P.cur].dur / 2)); // past the fade-in, so that a picture is seen
    bus.emit('select');
    bus.emit('media');
    await media.allFonts();
    bus.emit('opencomp', P.cur);
    if (!now) toast(T('afDone'));
    setTimeout(() => done?.(now)); // once this window has closed
  };
  const text = (id, tag, attrs, k) => {
      const e = h(tag, { id, dir: 'auto', ...attrs });
      e.value = st[k];
      e.addEventListener('input', () => {
        st[k] = e.value;
      });
      return e;
    },
    d = dialog(
      T('af'),
      [
        h('p.hint.afh', null, T('afH')),
        h('h3', null, T('afVoice')),
        vBox,
        h('h3', null, T('afPics')),
        pBox,
        h('h3', null, T('afForm')),
        seg('form', [
          ['v', `${T('afV')} 9:16`],
          ['l', `${T('afL')} 16:9`],
          ['s', `${T('afS')} 1:1`],
        ]),
        h(
          'div.frow',
          null,
          field(
            T('afPace'),
            seg('pace', [
              ['calm', T('afP1')],
              ['normal', T('afP2')],
              ['fast', T('afP3')],
            ]),
          ),
          field(
            T('afMove'),
            seg('strong', [
              [false, T('afM1')],
              [true, T('afM2')],
            ]),
          ),
          field(
            T('afCut'),
            choice({
              get: () => st.cut,
              set: (v) => (st.cut = v),
              options: [
                ['mixed', T('afC1')],
                ['soft', T('afC2')],
                ['fast', T('afC3')],
                ['none', T('afC0')],
              ],
              id: 'af-cut',
            }),
          ),
          field(
            T('afLook'),
            choice({
              get: () => st.look,
              set: (v) => (st.look = v),
              options: [['', T('afNone')], ...STYLES.map((s) => [s[0], tr(s[1])])],
              id: 'af-look',
            }),
          ),
        ),
        h('h3', null, `${T('afTitle')} (${T('afOpt')})`),
        text('af-title', 'input.tin1', { type: 'text', maxlength: '80' }, 'title'),
        h('h3', null, `${T('afWords')} (${T('afOpt')})`),
        text('af-words', 'textarea.src', { rows: '4', placeholder: T('afWordsH') }, 'words'),
        seg('big', [
          [true, T('afB2')],
          [false, T('afB1')],
        ]),
      ],
      [
        { l: T('afGoX'), pri: 1, i: 'export', id: 'af-export', f: () => make(true) },
        { l: T('afGo'), i: 'film', id: 'af-go', f: () => make(false) },
      ],
      {
        cls: 'wide',
        modal: true,
        onclose: () => {
          for (const [A] of made) media.forget(A.id);
        },
      },
    );
  /* Files can be dropped anywhere on the window. */
  d.el.addEventListener('dragover', (e) => e.preventDefault());
  d.el.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const l = [...(e.dataTransfer?.files || [])];
    if (l.length) addPics(l);
  });
  acts.addPics = addPics;
  acts.setVoice = setVoice;
  show();
  return { ...d, ...acts };
}
