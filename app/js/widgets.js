// Building blocks of the interface: icons, number fields that scrub, colour and choice fields, menus, dialogs, notices.
import { h, clamp, round, hex, rgb, css, $ } from './util.js';
import { compile } from './expr.js';
import { T, finds, rtl, words } from './text.js';

words({ ok: 'OK', cancel: 'Cancel', back: 'Back', close: 'Close' });

/* ---------- icons: 20 x 20, drawn with a 1.5 stroke; a leading ! means filled ---------- */
const P = {
  select: 'M5 3l11 7.2-5 1.1L8.4 16z',
  hand: 'M10 3v14M3 10h14M10 3L8 5m2-2l2 2M10 17l-2-2m2 2l2-2M3 10l2-2m-2 2l2 2M17 10l-2-2m2 2l-2 2',
  pen: 'M4 16l1.2-4.6L12.6 4a1.7 1.7 0 012.4 0l1 1a1.7 1.7 0 010 2.4L8.6 14.8zM11 5.6L14.4 9',
  rect: 'M3.5 5h13v10h-13z',
  ellipse: 'M10 3.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13z',
  star: 'M10 2.8l2.1 4.7 5.1.5-3.8 3.4 1.1 5-4.5-2.6-4.5 2.6 1.1-5L2.8 8l5.1-.5z',
  poly: 'M10 3l6 3.5v7L10 17l-6-3.5v-7z',
  line: 'M4 16L16 4',
  text: 'M4 5.5V4h12v1.5M10 4v12M7.5 16h5',
  play: '!M6 3.8l10.2 6.2L6 16.2z',
  pause: '!M5.5 4h3.2v12H5.5zM11.3 4h3.2v12h-3.2z',
  prevf: 'M12.5 5l-5 5 5 5',
  nextf: 'M7.5 5l5 5-5 5',
  start: 'M14.5 5l-5 5 5 5M5.5 5v10',
  end: 'M5.5 5l5 5-5 5M14.5 5v10',
  loop: 'M4.5 9.5V8a2 2 0 012-2h9l-2.2-2.2M15.5 6l-2.2 2.2M15.5 10.5V12a2 2 0 01-2 2h-9l2.2 2.2M4.5 14l2.2-2.2',
  vol: 'M3.5 8v4H6l4 3V5L6 8zM12.5 7.5a3.5 3.5 0 010 5M14.6 5.4a6.5 6.5 0 010 9.2',
  mute: 'M3.5 8v4H6l4 3V5L6 8zM13 8l4 4m0-4l-4 4',
  eye: 'M2.5 10S5.2 5 10 5s7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5zM10 8a2 2 0 100 4 2 2 0 000-4z',
  eyeoff:
    'M3 3l14 14M8.2 5.2A8 8 0 0110 5c4.8 0 7.5 5 7.5 5a13 13 0 01-2.4 2.9M12.6 14.5A7.5 7.5 0 0110 15c-4.8 0-7.5-5-7.5-5a13 13 0 013-3.5',
  lock: 'M6.5 9V7a3.5 3.5 0 017 0v2M5 9h10v7H5z',
  unlock: 'M6.5 9V7a3.5 3.5 0 016.7-1.4M5 9h10v7H5z',
  solo: 'M10 6.2a3.8 3.8 0 100 7.6 3.8 3.8 0 000-7.6z',
  mb: 'M12 5a5 5 0 110 10 5 5 0 010-10zM6.6 5.8a6.6 6.6 0 000 8.4M3.6 7.4a7 7 0 000 5.2',
  cube: 'M10 2.8l6.2 3.5v7.4L10 17.2l-6.2-3.5V6.3zM3.8 6.3L10 9.8l6.2-3.5M10 9.8v7.4',
  fx: 'M9.4 5C7.6 4.2 6.5 5.2 6.2 7L5 15.4M3.4 9h4.4M11 9.2l5 6M16 9.2l-5 6',
  kf: 'M10 4.2l5.8 5.8-5.8 5.8L4.2 10z',
  kfon: '!M10 3.8l6.2 6.2-6.2 6.2L3.8 10z',
  expr: 'M8 4C6 4 6 5 6 7s0 3-2 3c2 0 2 1 2 3s0 3 2 3M12 4c2 0 2 1 2 3s0 3 2 3c-2 0-2 1-2 3s0 3-2 3',
  trash: 'M4 6h12M8 6V4h4v2M5.8 6l.8 10.5h6.8L14.2 6M8.6 9v4.6M11.4 9v4.6',
  plus: 'M10 4v12M4 10h12',
  undo: 'M7 4.5L3.5 8 7 11.5M4 8h7.5a4 4 0 010 8H8',
  redo: 'M13 4.5L16.5 8 13 11.5M16 8H8.5a4 4 0 000 8H12',
  drop: 'M10 3.2c2.9 3.4 4.8 5.9 4.8 8.4a4.8 4.8 0 01-9.6 0c0-2.5 1.9-5 4.8-8.4z',
  cut: 'M5.5 3.5a2 2 0 100 4 2 2 0 000-4zM5.5 12.5a2 2 0 100 4 2 2 0 000-4zM7.2 6.6L16.5 14M7.2 13.4L16.5 6',
  import: 'M10 3v9m0 0L6.5 8.5M10 12l3.5-3.5M4 13.5V16h12v-2.5',
  export: 'M10 12.5V3m0 0L6.5 6.5M10 3l3.5 3.5M4 12v4h12v-4',
  folder: 'M3 5h5l1.6 2H17v8.5H3z',
  video: 'M3 4.5h14v11H3zM6.5 4.5v11M13.5 4.5v11M3 8.2h3.5M3 11.8h3.5M13.5 8.2H17M13.5 11.8H17',
  audio: 'M8 14.5V5.2l8-1.7V13M8 14.5a2 2 0 11-4 0 2 2 0 014 0zM16 13a2 2 0 11-4 0 2 2 0 014 0z',
  image: 'M3 4.5h14v11H3zM3 13.2l4-4 4.2 4.2 2.3-2.3L17 14.5M13 7.6h.01',
  comp: 'M10 3l7.2 3.9L10 10.8 2.8 6.9zM2.8 10L10 13.9 17.2 10M2.8 13.1L10 17l7.2-3.9',
  null: 'M4 4h12v12H4zM10 7.5v5M7.5 10h5',
  adjust: 'M10 3a7 7 0 100 14 7 7 0 000-14zM10 3v14M12.5 5v10M15 7v6',
  camera: 'M2.8 6h9.4v8H2.8zM12.2 9.2l5-2.7v7l-5-2.7',
  solid: '!M4 5h12v10H4z',
  shape: 'M7.5 3.5a4 4 0 100 8 4 4 0 000-8zM9 9.5h7.5v7H9z',
  lut: 'M4 4h12v12H4zM4 8h12M4 12h12M8 4v12M12 4v12',
  font: 'M4 16L9 4h1.6l5 12M5.8 12h8',
  graph: 'M3.5 3.5v13h13M5.8 13.8c5 0 4-7.6 10-7.6',
  magnet: 'M5 4v6a5 5 0 0010 0V4h-3v6a2 2 0 01-4 0V4zM5 7h3M12 7h3',
  menu: 'M4 6h12M4 10h12M4 14h12',
  more: '!M4.4 8.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8zM10 8.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8zM15.6 8.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8z',
  sliders:
    'M4 6h6.2M14.8 6H16M12.5 3.9a2.1 2.1 0 100 4.2 2.1 2.1 0 000-4.2zM4 14h1.2M9.8 14H16M7.5 11.9a2.1 2.1 0 100 4.2 2.1 2.1 0 000-4.2z',
  search: 'M9 4a5 5 0 100 10A5 5 0 009 4zM12.8 12.8L17 17',
  down: 'M6 8l4 4 4-4',
  right: 'M8 6l4 4-4 4',
  left: 'M12 6l-4 4 4 4',
  link: 'M8.3 11.7l3.4-3.4M7.2 8.8L5.6 10.4a2.8 2.8 0 004 4l1.6-1.6M8.8 7.2l1.6-1.6a2.8 2.8 0 014 4l-1.6 1.6',
  mask: 'M3 4.5h14v11H3zM10 7a3 3 0 100 6 3 3 0 000-6z',
  split: 'M10 3v14M6.5 6L3 10l3.5 4M13.5 6L17 10l-3.5 4',
  copy: 'M7 7h9v9H7zM4 13V4h9',
  grid: 'M3.5 3.5h13v13h-13zM3.5 7.8h13M3.5 12.2h13M7.8 3.5v13M12.2 3.5v13',
  alpha: '!M3 3h4.7v4.7H3zM12.3 3H17v4.7h-4.7zM7.7 7.7h4.6v4.6H7.7zM3 12.3h4.7V17H3zM12.3 12.3H17V17h-4.7z',
  pip: 'M11.4 5.4l3.2 3.2M4 16l.9-3 6.7-6.7 2.1 2.1L7 15.1zM13 7l2-2a1.4 1.4 0 012 2l-2 2',
  target: 'M10 2.8v4M10 13.2v4M2.8 10h4M13.2 10h4M10 8.6a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8z',
  light: 'M10 2.8a4.8 4.8 0 00-2.6 8.8v1.9h5.2v-1.9A4.8 4.8 0 0010 2.8zM8 16.2h4',
  model: 'M10 2.8l6.2 3.5v7.4L10 17.2l-6.2-3.5V6.3zM3.8 6.3L10 9.8l6.2-3.5M10 9.8v7.4',
  brush: 'M16.5 3.5L9 11M7.2 11.2a2.6 2.6 0 012.4 2.8c-.2 2-2.6 2.8-6 2.6 1.2-.7 1-1.6 1.2-3a2.5 2.5 0 012.4-2.4z',
  stamp: 'M8.2 8.5C7.6 7 7 6.2 7 5a3 3 0 016 0c0 1.2-.6 2-1.2 3.5l.3 2H15v3H5v-3h2.9zM4.5 16.5h11',
  eraser: 'M8.5 15.5L4 11l7-7 5 5-6.5 6.5zM7 8l5 5M8.5 15.5H16',
  roto: 'M10 4.2a2.3 2.3 0 100 4.6 2.3 2.3 0 000-4.6zM5 16.5c0-3.5 2-5.5 5-5.5s5 2 5 5.5M2.8 6V2.8H6M14 2.8h3.2V6',
  pin: 'M10 3a4 4 0 100 8 4 4 0 000-8zM10 11v6',
  view3: 'M3 5.5l7-2.5 7 2.5v9L10 17l-7-2.5zM10 8v9M3 5.5L10 8l7-2.5',
  trans: 'M3 5h6v10H3zM11 5h6v10h-6zM6 10h8M11.6 7.6L14 10l-2.4 2.4',
  film: 'M3 4h14v12H3zM3 7.5h14M3 12.5h14M6.5 4v3.5M10 4v3.5M13.5 4v3.5M6.5 12.5V16M10 12.5V16M13.5 12.5V16',
  actor: 'M10 2.8a2.2 2.2 0 100 4.4 2.2 2.2 0 000-4.4zM10 7.2v5M10 12.2l-3 5M10 12.2l3 5M5.6 9.8l4.4-1.4 4.4 1.4',
  sound: 'M3 10h1.5M6 7v6M8.5 4.5v11M11 7.5v5M13.5 5.5v9M16 8.5v3',
  ram: 'M3 3.5h14v9H3zM8.6 5.9l3.4 2.1-3.4 2.1zM3 16.2h9.5',
  alL: 'M4 3v14M6.5 5.5h9v3h-9zM6.5 11.5H12v3H6.5z',
  alC: 'M10 3v2.5M10 8.5v3M10 14.5V17M5 5.5h10v3H5zM7 11.5h6v3H7z',
  alR: 'M16 3v14M4.5 5.5h9v3h-9zM8 11.5h5.5v3H8z',
  alT: 'M3 4h14M5.5 6.5h3v9h-3zM11.5 6.5h3V12h-3z',
  alM: 'M3 10h2.5M8.5 10h3M14.5 10H17M5.5 5h3v10h-3zM11.5 7h3v6h-3z',
  alB: 'M3 16h14M5.5 4.5h3v9h-3zM11.5 8h3v5.5h-3z',
  spH: 'M3.5 4v12M16.5 4v12M8.5 6.5h3v7h-3z',
  spV: 'M4 3.5h12M4 16.5h12M6.5 8.5h7v3h-7z',
  user: 'M10 3.4a3.1 3.1 0 100 6.2 3.1 3.1 0 000-6.2zM3.8 16.6c.4-3.2 2.8-5 6.2-5s5.8 1.8 6.2 5',
  globe: 'M10 3a7 7 0 100 14 7 7 0 000-14zM3 10h14M10 3c2.4 2 3 4.4 3 7s-.6 5-3 7c-2.4-2-3-4.4-3-7s.6-5 3-7z',
  keys: 'M2.5 5.5h15v9h-15zM5.5 8.7h.01M8.5 8.7h.01M11.5 8.7h.01M14.5 8.7h.01M6.5 11.7h7',
  save: 'M4 4h9.6L16 6.4V16H4zM7 4v3.6h5V4M7 16v-4.4h6V16',
  magic: 'M10 3l1.7 5.3L17 10l-5.3 1.7L10 17l-1.7-5.3L3 10l5.3-1.7z',
  track: 'M3 6.5V3h3.5M13.5 3H17v3.5M17 13.5V17h-3.5M6.5 17H3v-3.5M10 7v6M7 10h6',
  speed: 'M4.2 14.5a7 7 0 1111.6 0M10 12l3.2-4.4',
  marker: 'M6 3h8v9l-4 4.2L6 12z',
  check: 'M4 10.5l4 4 8-9',
  x: 'M5 5l10 10M15 5L5 15',
  info: 'M10 3a7 7 0 100 14 7 7 0 000-14zM10 9.2v4.3M10 6.6h.01',
  still: 'M3 6h3l1.4-2h5.2L14 6h3v10H3zM10 8a2.8 2.8 0 100 5.6A2.8 2.8 0 0010 8z',
  fit: 'M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4',
  monitor: 'M3 4h14v9.5H3zM7.5 17h5M10 13.5V17',
  layers: 'M3 5h14M3 10h9M3 15h12',
  ease: 'M3.5 16C9 16 11 4 16.5 4',
  timeline: 'M3 5.5h9M6 10h11M4 14.5h7M13.5 3v14',
};
const NS = 'http://www.w3.org/2000/svg';
export function icon(n, size = 18) {
  const s = document.createElementNS(NS, 'svg'),
    d = P[n] || P.x,
    f = d[0] === '!';
  s.setAttribute('viewBox', '0 0 20 20');
  s.setAttribute('width', size);
  s.setAttribute('height', size);
  s.setAttribute('aria-hidden', 'true');
  s.classList.add('ic');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', f ? d.slice(1) : d);
  f
    ? p.setAttribute('fill', 'currentColor')
    : (p.setAttribute('fill', 'none'),
      p.setAttribute('stroke', 'currentColor'),
      p.setAttribute('stroke-width', '1.5'),
      p.setAttribute('stroke-linecap', 'round'),
      p.setAttribute('stroke-linejoin', 'round'));
  s.append(p);
  return s;
}
export const logo = (size) => {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 32 32');
  s.setAttribute('width', size);
  s.setAttribute('height', size);
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML =
    '<path d="M4 11V4h7M21 4h7v7M28 21v7h-7M11 28H4v-7" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="M16 8.6l7.4 7.4-7.4 7.4L8.6 16z" fill="var(--red)"/>';
  return s;
};

/* Icon button. on: pressed state (value or function). */
export function btn(ic, title, f, o = {}) {
  const b = h(
    'button.ib' + (o.cls ? '.' + o.cls : ''),
    { type: 'button', title, 'aria-label': title, onclick: (e) => f?.(e, b), id: o.id },
    ic && icon(ic, o.size),
    o.text && h('span', null, o.text),
  );
  if (o.on !== undefined) b.setAttribute('aria-pressed', !!o.on);
  if (o.dis) b.disabled = true;
  return b;
}
export const press = (b, on) => b.setAttribute('aria-pressed', !!on);

/* ---------- number field: drag sideways to change, tap to type; accepts sums such as 1920/2 ---------- */
export function num(o) {
  const step = o.step ?? 1,
    dec = o.dec ?? (step >= 1 ? 1 : Math.min(4, String(step).split('.')[1]?.length || 2)),
    i = h('input.num', {
      type: 'text',
      inputmode: 'decimal',
      autocomplete: 'off',
      spellcheck: 'false',
      dir: 'ltr',
      'aria-label': o.label || '',
      id: o.id,
    });
  const fmt = (v) => String(round(v, dec)),
    lim = (v) => clamp(v, o.min ?? -1e9, o.max ?? 1e9);
  let v0 = 0,
    live = false;
  const show = () => {
    if (document.activeElement !== i || live) {
      const s = fmt(o.get()) + (o.unit && !o.bare ? '\u2009' + o.unit : '');
      if (i.value !== s) i.value = s;
    }
  };
  show();
  const apply = (v, end) => {
    o.set(lim(o.int ? Math.round(v) : v), end);
    show();
  };
  i.addEventListener('pointerdown', (e) => {
    if (document.activeElement === i || e.button > 0) return;
    if (e.pointerType === 'mouse') e.preventDefault();
    const x0 = e.clientX;
    let moved = false;
    v0 = +o.get();
    try {
      i.setPointerCapture(e.pointerId);
    } catch {
      /* gone */
    }
    const mv = (ev) => {
      const dx = ev.clientX - x0;
      if (!moved && Math.abs(dx) < 4) return;
      moved = live = true;
      i.classList.add('drag');
      apply(v0 + Math.round(dx / (o.slow || 2)) * step * (ev.shiftKey ? 10 : 1) * (ev.altKey ? 0.1 : 1), false);
    };
    const up = (ev) => {
      i.removeEventListener('pointermove', mv);
      i.removeEventListener('pointerup', up);
      i.removeEventListener('pointercancel', up);
      i.classList.remove('drag');
      live = false;
      if (moved) o.set(+o.get(), true);
      else if (ev.type === 'pointerup') {
        i.value = fmt(o.get());
        i.focus();
        i.select();
      }
    };
    i.addEventListener('pointermove', mv);
    i.addEventListener('pointerup', up);
    i.addEventListener('pointercancel', up);
  });
  const read = () => {
    const s = i.value
        .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632)
        .replace('٫', '.')
        .replace(/[^\d.+\-*/()eE ]/g, ''),
      c = compile(s || '0');
    let v = NaN;
    if (!c.err)
      try {
        v = +c.run(() => undefined);
      } catch {
        /* not a number */
      }
    return Number.isFinite(v) ? v : null;
  };
  i.addEventListener('focus', () => {
    v0 = +o.get();
    i.value = fmt(v0);
  });
  i.addEventListener('blur', () => {
    const v = read();
    if (v !== null && Math.abs(v - v0) > 1e-9) apply(v, true);
    show();
  });
  i.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') i.blur();
    else if (e.key === 'Escape') {
      i.value = fmt(v0);
      i.blur();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const v = (read() ?? v0) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
      o.set(lim(v), true);
      v0 = +o.get();
      i.value = fmt(v0);
    }
  });
  i.show = show;
  return i;
}
export function slider(o) {
  const lo = o.slMin ?? o.min ?? 0,
    hi = o.slMax ?? o.max ?? 100,
    r = h('input.sl', {
      type: 'range',
      min: String(lo),
      max: String(hi),
      step: String(o.step ?? (hi - lo > 20 ? 1 : 0.01)),
      'aria-label': o.label || '',
    });
  const show = () => {
    r.value = o.get();
    r.style.setProperty('--f', clamp((o.get() - lo) / (hi - lo)) * 100 + '%');
  };
  r.addEventListener('input', () => {
    o.set(+r.value, false);
    show();
  });
  r.addEventListener('change', () => o.set(+r.value, true));
  r.show = show;
  show();
  return r;
}
/* ---------- colour ---------- */
export function colour(o) {
  const i = h('input', { type: 'color', 'aria-label': o.label || '' }),
    sw = h('span.sw', null, i),
    box = h('span.clr', null, sw),
    tx = h('input.num.hex', { type: 'text', dir: 'ltr', spellcheck: 'false', 'aria-label': (o.label || '') + ' HEX' });
  const show = () => {
    const c = o.get();
    sw.style.setProperty('--c', css(c));
    i.value = hex(c);
    if (document.activeElement !== tx) tx.value = hex(c);
    a?.show();
  };
  const put = (c, end) => {
    const q = o.get();
    o.set([c[0], c[1], c[2], o.alpha && q[3] === 0 ? 1 : (q[3] ?? 1)], end);
    show();
  };
  i.addEventListener('input', () => put(rgb(i.value), false));
  i.addEventListener('change', () => put(rgb(i.value), true));
  tx.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') tx.blur();
  });
  tx.addEventListener('change', () => {
    if (/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(tx.value.trim())) put(rgb(tx.value.trim()), true);
    show();
  });
  let a = null;
  box.append(tx);
  if (o.alpha) {
    a = num({
      get: () => (o.get()[3] ?? 1) * 100,
      set: (v, e) => {
        const c = [...o.get()];
        c[3] = v / 100;
        o.set(c, e);
        show();
      },
      min: 0,
      max: 100,
      unit: '%',
      label: o.label,
    });
    a.classList.add('al');
    box.append(a);
  }
  if (o.pick) box.append(btn('pip', T('pickColour'), () => o.pick((c) => put(c, true))));
  box.show = show;
  show();
  return box;
}
export function choice(o) {
  const s = h(
    'select',
    { 'aria-label': o.label || '', id: o.id },
    o.options.map(([v, l]) => h('option', { value: String(v) }, l)),
  );
  s.show = () => (s.value = String(o.get()));
  s.show();
  s.addEventListener('change', () => o.set(o.options.find((q) => String(q[0]) === s.value)?.[0]));
  s.addEventListener('keydown', (e) => e.stopPropagation());
  return s;
}
export function toggle(o) {
  const b = h(
    'button.tg',
    {
      type: 'button',
      role: 'switch',
      'aria-label': o.label || '',
      id: o.id,
      onclick: () => {
        o.set(!o.get());
        b.show();
      },
    },
    h('i'),
  );
  b.show = () => b.setAttribute('aria-checked', !!o.get());
  b.show();
  return b;
}

/* ---------- menu: near the pointer on a large screen, a sheet from the bottom on a phone ---------- */
let open = null;
export function closeMenu() {
  open?.remove();
  open = null;
}
export function menu(at, items, o = {}) {
  closeMenu();
  const m = (open = h('div.menu', { role: 'menu', tabindex: '-1' })),
    sheet = innerWidth < 640;
  if (sheet) m.classList.add('sheet');
  const list = (its, up) => {
    m.replaceChildren();
    if (up)
      m.append(
        row({
          l: T('back'),
          i: rtl ? 'right' : 'left',
          f: () => {
            list(...up);
            return true;
          },
        }),
      );
    for (const it of its)
      if (it) m.append(it.sep ? h('hr') : it.head ? h('b', null, it.head) : it.el ? it.el : row(it, its, up));
  };
  const row = (it, its, up) => {
    const b = h(
      'button',
      {
        type: 'button',
        role: 'menuitem',
        disabled: !!it.dis,
        onclick: () => {
          if (it.sub) return list(it.sub, [its, up]);
          if (it.f?.() !== true) closeMenu();
        },
      },
      it.c
        ? h('i.dot', { style: { background: it.c } })
        : it.on
          ? icon('check', 16)
          : it.i
            ? icon(it.i, 16)
            : h('i.dot.none'),
      h('span', it.own ? { dir: 'auto' } : null, it.l),
      it.k && h('kbd', { dir: 'ltr' }, it.k),
      it.sub && icon(rtl ? 'left' : 'right', 14),
    );
    b.said = it.l;
    return b;
  };
  list(items);
  document.body.append(m);
  const place = () => {
    if (sheet) return;
    const r = at instanceof Element ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y },
      w = m.offsetWidth,
      hh = m.offsetHeight;
    let x = o.end ? r.right - w : r.left,
      y = r.bottom + 4;
    if (y + hh > innerHeight - 8) y = Math.max(8, r.top - hh - 4 > 8 ? r.top - hh - 4 : innerHeight - hh - 8);
    m.style.left = clamp(x, 8, Math.max(8, innerWidth - w - 8)) + 'px';
    m.style.top = y + 'px';
  };
  place();
  requestAnimationFrame(place);
  if (o.search) {
    const q = h('input.q', {
      type: 'search',
      placeholder: T('search'),
      oninput: () => m.querySelectorAll('button').forEach((b) => (b.hidden = !finds(b.said || b.textContent, q.value))),
    });
    m.prepend(q);
    if (!sheet) q.focus();
  } else m.focus({ preventScroll: true });
  m.addEventListener('keydown', (e) => {
    e.stopPropagation();
    const bs = [...m.querySelectorAll('button:not([disabled]):not([hidden])')],
      i = bs.indexOf(document.activeElement);
    if (e.key === 'Escape') closeMenu();
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      bs[(i + 1) % bs.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      bs[(i - 1 + bs.length) % bs.length]?.focus();
    }
  });
  return m;
}
addEventListener(
  'pointerdown',
  (e) => {
    if (open && !open.contains(e.target)) {
      closeMenu();
    }
  },
  true,
);

/* ---------- dialog and notice ---------- */
export function dialog(title, body, actions = [], o = {}) {
  const d = h('dialog', { class: o.cls || '' }),
    close = () => {
      d.close();
      d.remove();
      o.onclose?.();
    };
  d.append(
    h('header', null, h('h2', null, title), btn('x', T('close'), close)),
    h('div.dbody', null, body),
    actions.length
      ? h(
          'footer',
          null,
          actions.map((a) =>
            h(
              'button.' + (a.pri ? 'pri' : 'sec'),
              {
                type: 'button',
                id: a.id,
                onclick: async () => {
                  if ((await a.f?.()) !== true) close();
                },
              },
              a.i && icon(a.i),
              a.l,
            ),
          ),
        )
      : '',
  );
  d.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  d.addEventListener('keydown', (e) => e.stopPropagation());
  d.addEventListener('pointerdown', (e) => {
    if (e.target === d && !o.modal) close();
  });
  document.body.append(d);
  d.showModal();
  return { el: d, close };
}
let tt = 0;
export function toast(msg, kind = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'on ' + kind;
  clearTimeout(tt);
  tt = setTimeout(() => (t.className = ''), kind === 'bad' ? 6000 : 2600);
}
export const hush = () => {
  clearTimeout(tt);
  $('#toast').className = '';
};
export const field = (label, ...c) => h('label.fd', null, h('span', null, label), ...c);

/* Theme colours for canvases: custom properties are resolved through a real element. */
let cols = {},
  pr = null;
export const tok = (n) =>
  (cols[n] ||= (() => {
    pr ||= document.body.appendChild(
      h('i', { style: { position: 'absolute', visibility: 'hidden', pointerEvents: 'none' } }),
    );
    pr.style.color = `var(--${n})`;
    return getComputedStyle(pr).color;
  })());
export const forgetTokens = () => (cols = {});
