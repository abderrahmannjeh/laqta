// Opens Photoshop files as scenes: every layer keeps its own size, place, blending, mask and style, and every group becomes a scene of its own.
import { newComp, newLayer, newFx, newItem } from './model.js';
import { media } from './media.js';
import { clamp } from './util.js';

export async function loadPsd(blob, flat) {
  const { readPsd } = await import('../vendor/psd.min.js');
  return readPsd(
    await blob.arrayBuffer(),
    flat ? { skipLayerImageData: true, skipThumbnail: true } : { skipCompositeImageData: true, skipThumbnail: true },
  );
}
const BM = {
  dissolve: 'diss',
  darken: 'darken',
  multiply: 'multiply',
  'color burn': 'burn',
  'linear burn': 'lburn',
  'darker color': 'dcol',
  lighten: 'lighten',
  screen: 'screen',
  'color dodge': 'dodge',
  'linear dodge': 'add',
  'lighter color': 'lcol',
  overlay: 'overlay',
  'soft light': 'soft',
  'hard light': 'hard',
  'vivid light': 'vivid',
  'linear light': 'linear',
  'pin light': 'pin',
  'hard mix': 'hardmix',
  difference: 'diff',
  exclusion: 'excl',
  subtract: 'sub',
  divide: 'div',
  hue: 'hue',
  saturation: 'sat',
  color: 'color',
  luminosity: 'lum',
};
const hsv = (h, s, v) => {
  const f = (n) => {
    const k = (n + h * 6) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
};
const rgb = (c) => {
  if (!c) return [0, 0, 0, 1];
  let o;
  if ('r' in c) o = [c.r / 255, c.g / 255, c.b / 255];
  else if ('fr' in c) o = [c.fr, c.fg, c.fb];
  else if ('h' in c) {
    const s = c.s > 1 ? 100 : 1,
      v = c.b > 1 ? 100 : 1;
    o = hsv(c.h > 1 ? c.h / 360 : c.h, c.s / s, c.b / v);
  } else if ('c' in c) {
    const m = Math.max(c.c, c.m, c.y, c.k) > 1 ? 100 : 1,
      k = 1 - c.k / m;
    o = [1 - c.c / m, 1 - c.m / m, 1 - c.y / m].map((x) => x * k);
  } else if ('k' in c) o = Array(3).fill(1 - c.k / (c.k > 1 ? 100 : 1));
  else if ('l' in c) o = Array(3).fill(clamp(c.l / 100));
  else o = [0, 0, 0];
  return [...o.map((x) => clamp(+x || 0)), 1];
};
const hund = (x) => (Math.abs(x) <= 10 ? x * 100 : x),
  canvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  },
  U = (u) => (typeof u === 'number' ? u : (u?.value ?? 0)),
  png = (c) => new Promise((r) => c.toBlob(r, 'image/png'));

export async function fromPsd(blob, name) {
  const P = await loadPsd(blob),
    comps = {},
    rep = { name, scenes: 0, layers: 0, missing: [], skipped: new Map(), expr: [], notes: new Set() },
    skip = (n) => rep.skipped.set(n, (rep.skipped.get(n) || 0) + 1),
    base = name.replace(/\.ps[db]$/i, '');
  const scene = (nm, bg) => {
      const C = newComp({ name: nm || 'Group', w: P.width, h: P.height, fps: 30, dur: 10, bg, under: true });
      comps[C.id] = C;
      rep.scenes++;
      return C;
    },
    light = P.globalAngle ?? P.imageResources?.globalAngle ?? 120;
  const root = scene(base, [1, 1, 1, 1]);
  rep.main = root.id;
  await fill(root, P.children || []);
  if (!root.layers.length) {
    const flat = await loadPsd(blob, true);
    if (flat.canvas) await pic(root, { name: base, canvas: flat.canvas, left: 0, top: 0 });
  }
  return { comps, rep };

  async function pic(C, q) {
    const A = await media.add(
        new File([await png(q.canvas)], `${(q.name || 'Layer').slice(0, 60)}.png`, { type: 'image/png' }),
      ),
      L = newLayer('image', C, { src: A.id, name: q.name || '', st: 0, ip: 0, op: C.dur }),
      w = q.canvas.width,
      h = q.canvas.height;
    L.p.anchor.v = [w / 2, h / 2, 0];
    L.p.position.v = [(q.left || 0) + w / 2, (q.top || 0) + h / 2, 0];
    L.p.scale.v = [100, 100, 100];
    C.layers.unshift(L);
    rep.layers++;
    return L;
  }
  /* A mask painted in greys, with one value everywhere outside its own box. Density weakens it, feather softens it. */
  function veil(c, left, top, m) {
    const w = c.width,
      h = c.height,
      k = canvas(w, h),
      x = k.getContext('2d'),
      d = (m.defaultColor ?? 0) / 255,
      dn = m.userMaskDensity ?? m.vectorMaskDensity ?? 1,
      fe = m.userMaskFeather || m.vectorMaskFeather || 0,
      g = canvas(w, h),
      y0 = g.getContext('2d');
    y0.fillStyle = `rgba(255,255,255,${d})`;
    y0.fillRect(0, 0, w, h);
    if (m.canvas) {
      const mc = canvas(m.canvas.width, m.canvas.height),
        y = mc.getContext('2d', { willReadFrequently: true });
      y.drawImage(m.canvas, 0, 0);
      const I = y.getImageData(0, 0, mc.width, mc.height),
        D = I.data;
      for (let i = 0; i < D.length; i += 4) {
        D[i + 3] = D[i];
        D[i] = D[i + 1] = D[i + 2] = 255;
      }
      y.putImageData(I, 0, 0);
      y0.clearRect((m.left || 0) - left, (m.top || 0) - top, mc.width, mc.height);
      y0.drawImage(mc, (m.left || 0) - left, (m.top || 0) - top);
    }
    if (fe > 0) x.filter = `blur(${fe}px)`;
    x.drawImage(g, 0, 0);
    x.filter = 'none';
    if (dn < 1) {
      x.globalCompositeOperation = 'destination-over';
      const q = canvas(w, h),
        z = q.getContext('2d');
      z.globalAlpha = dn;
      z.drawImage(k, 0, 0);
      z.globalAlpha = 1;
      z.globalCompositeOperation = 'lighter';
      z.fillStyle = `rgba(255,255,255,${1 - dn})`;
      z.fillRect(0, 0, w, h);
      return cut(c, q);
    }
    return cut(c, k);
  }
  function outline(c, left, top, v) {
    const k = canvas(c.width, c.height),
      x = k.getContext('2d'),
      p = new Path2D();
    for (const q of v.paths) {
      const n = q.knots.map((z) => z.points);
      if (n.length < 2) continue;
      p.moveTo(n[0][2], n[0][3]);
      for (let i = 1; i <= n.length; i++) {
        const a = n[i - 1],
          b = n[i % n.length];
        if (i === n.length && q.open) break;
        p.bezierCurveTo(a[4], a[5], b[0], b[1], b[2], b[3]);
      }
    }
    x.fillStyle = '#fff';
    if (v.invert) {
      x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = 'destination-out';
    }
    x.translate(-left, -top);
    x.fill(p, 'evenodd');
    return k;
  }
  function cut(c, k) {
    const o = canvas(c.width, c.height),
      z = o.getContext('2d');
    z.drawImage(c, 0, 0);
    z.globalCompositeOperation = 'destination-in';
    z.drawImage(k, 0, 0);
    return o;
  }
  function maskOf(q) {
    const l =
      q.vectorFill && q.vectorMask?.paths?.length
        ? [q.realMask, q.mask?.fromVectorData ? null : q.mask]
        : [q.realMask && q.mask ? null : q.mask, q.realMask, q.mask];
    return l.find((m) => m && !m.disabled && (m.canvas || m.defaultColor === 0));
  }
  /* Masks of things that are not pictures work as a matte: a hidden white layer cut to the mask. */
  async function matte(C, L, q, m) {
    const c = canvas(P.width, P.height),
      x = c.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, P.width, P.height);
    const M = await pic(C, { name: (q.name || '') + ' mask', canvas: veil(c, 0, 0, m), left: 0, top: 0 });
    M.on = false;
    L.matte = { id: M.id, mode: 'a' };
  }

  async function fill(C, list) {
    let under = null;
    for (const q of list) {
      let L = null;
      const m = maskOf(q),
        W = P.width,
        H = P.height;
      if (q.children) {
        const K = scene(q.name, [0, 0, 0, 0]);
        K.dur = C.dur;
        if (q.artboard?.backgroundType !== undefined && q.artboard.backgroundType !== 3) {
          const r = q.artboard.rect || {},
            B = newLayer('solid', K, {
              w: Math.max(1, Math.round(r.right - r.left) || W),
              h: Math.max(1, Math.round(r.bottom - r.top) || H),
              color:
                q.artboard.backgroundType === 2
                  ? [0, 0, 0, 1]
                  : q.artboard.color && q.artboard.backgroundType === 4
                    ? rgb(q.artboard.color)
                    : [1, 1, 1, 1],
              name: 'Artboard',
            });
          B.p.anchor.v = [0, 0, 0];
          B.p.position.v = [r.left || 0, r.top || 0, 0];
          K.layers.unshift(B);
        }
        await fill(K, q.children);
        L = newLayer('comp', C, { src: K.id, name: q.name || '', st: 0, ip: 0, op: C.dur });
        L.p.anchor.v = [W / 2, H / 2, 0];
        L.p.position.v = [W / 2, H / 2, 0];
        C.layers.unshift(L);
        rep.layers++;
        if (m) await matte(C, L, q, m);
      } else if (q.adjustment) {
        L = adjust(C, q);
        if (!L) {
          skip('Adjustment: ' + q.adjustment.type);
          continue;
        }
        C.layers.unshift(L);
        rep.layers++;
        if (m) await matte(C, L, q, m);
      } else if (['color', 'solid'].includes(q.vectorFill?.type) && (!q.canvas || q.canvas.width < 2)) {
        L = shape(C, q);
        C.layers.unshift(L);
        rep.layers++;
        if (m) await matte(C, L, q, m);
      } else if (q.canvas && q.canvas.width && q.canvas.height && q.right > q.left) {
        let c = q.canvas;
        const v = q.vectorMask;
        if (
          v?.paths?.length &&
          !v.disable &&
          !q.vectorFill &&
          !q.vectorStroke &&
          !q.vectorOrigination &&
          !q.mask?.fromVectorData
        )
          c = cut(c, outline(c, q.left || 0, q.top || 0, v));
        if (m) c = veil(c, q.left || 0, q.top || 0, m);
        L = await pic(C, { ...q, canvas: c });
      } else {
        if (q.vectorFill?.type === 'pattern') skip('Pattern fill');
        continue;
      }
      L.name = (q.name || L.name || '').slice(0, 80);
      L.on = !q.hidden;
      L.lock = !!q.transparencyProtected && !!q.protected?.position && false;
      L.blend = BM[q.blendMode] || 'normal';
      const op = clamp(q.opacity ?? 1),
        fo = clamp(q.fillOpacity ?? 1),
        styled = q.effects && !q.effects.disabled;
      L.p.opacity.v = Math.round((styled ? op : op * fo) * 1000) / 10;
      if (styled) styles(L, C, q.effects);
      if (q.clipping && under) L.matte ||= { id: under.id, mode: 'a' };
      else under = L;
    }
  }
  /* Shape and fill layers stay editable: paths with a colour or a gradient. */
  function shape(C, q) {
    const L = newLayer('shape', C, { sh: { kind: 'tree' }, items: [], name: q.name || '' }),
      out = [],
      ps = (q.vectorMask && !q.vectorMask.disable && q.vectorMask.paths?.filter((p) => p.knots.length > 1)) || [];
    let b = [1e9, 1e9, -1e9, -1e9];
    for (const p of ps) {
      const it = newItem('sh'),
        k = p.knots.map((n) => n.points);
      for (const a of k) {
        b[0] = Math.min(b[0], a[2]);
        b[1] = Math.min(b[1], a[3]);
        b[2] = Math.max(b[2], a[2]);
        b[3] = Math.max(b[3], a[3]);
      }
      it.p.path.v = {
        c: !p.open,
        v: k.map((a) => [a[2], a[3]]),
        i: k.map((a) => [a[0] - a[2], a[1] - a[3]]),
        o: k.map((a) => [a[4] - a[2], a[5] - a[3]]),
      };
      out.push(it);
    }
    if (!out.length) {
      const r = newItem('rc');
      r.p.size.v = [P.width, P.height];
      r.p.pos.v = [P.width / 2, P.height / 2];
      out.push(r);
      b = [0, 0, P.width, P.height];
    } else {
      const ops = new Set(ps.slice(1).map((p) => p.operation));
      if (ops.has('subtract') || ops.has('intersect')) {
        const mm = newItem('mm');
        mm.p.mode.v = ops.has('subtract') ? 2 : 3;
        out.push(mm);
      }
    }
    const paint = (s, solid, gradient) => {
        if (s?.type === 'solid' && s.colorStops?.length) {
          const g = newItem(gradient);
          gradOf(g, s, b);
          return g;
        }
        const f = newItem(solid);
        f.p.col.v = rgb(s?.color);
        return f;
      },
      s = q.vectorStroke;
    if (s?.strokeEnabled) {
      const t = paint(s.content, 'st', 'gs');
      t.p.w.v = U(s.lineWidth);
      t.p.op.v = Math.round((s.opacity ?? 1) * 100);
      t.p.cap.v = { butt: 0, round: 1, square: 2 }[s.lineCapType] ?? 0;
      t.p.join.v = { miter: 0, round: 1, bevel: 2 }[s.lineJoinType] ?? 0;
      out.push(t);
    }
    if (s?.fillEnabled !== false) {
      const f = paint(q.vectorFill, 'fl', 'gf');
      f.p.rule.v = ps.some((p) => p.fillRule === 'even-odd') ? 1 : 0;
      out.push(f);
    }
    L.items = out;
    L.p.anchor.v = [0, 0, 0];
    L.p.position.v = [0, 0, 0];
    return L;
  }
  function gradOf(it, g, b) {
    const w = b[2] - b[0],
      h = b[3] - b[1],
      cx = (b[0] + b[2]) / 2 + (g.offset?.x || 0) * w,
      cy = (b[1] + b[3]) / 2 + (g.offset?.y || 0) * h,
      a = ((g.angle ?? 90) * Math.PI) / 180,
      k = hund(g.scale ?? 1) / 100,
      rad = g.style && g.style !== 'linear' && g.style !== 'reflected',
      c = Math.cos(a),
      s = -Math.sin(a),
      len = rad
        ? (Math.hypot(w, h) / 2) * k
        : (Math.abs(c) < 1e-6
            ? h / 2
            : Math.abs(s) < 1e-6
              ? w / 2
              : Math.min(w / 2 / Math.abs(c), h / 2 / Math.abs(s))) * k;
    it.p.kind.v = rad ? 1 : 0;
    it.p.s.v = rad || g.style === 'reflected' ? [cx, cy] : [cx - c * len, cy - s * len];
    it.p.e.v = [cx + c * len, cy + s * len];
    const al = (g.opacityStops || []).slice().sort((x, y) => x.location - y.location),
      at = (t) => {
        if (!al.length) return 1;
        if (t <= al[0].location) return al[0].opacity;
        for (let i = 1; i < al.length; i++)
          if (t <= al[i].location) {
            const p = al[i - 1],
              q = al[i];
            return p.opacity + ((q.opacity - p.opacity) * (t - p.location)) / Math.max(q.location - p.location, 1e-6);
          }
        return al[al.length - 1].opacity;
      },
      cs = g.colorStops
        .slice()
        .sort((x, y) => x.location - y.location)
        .map((q) => [q.location, ...rgb(q.color).slice(0, 3)]),
      col = (t) => {
        if (t <= cs[0][0]) return cs[0].slice(1);
        for (let i = 1; i < cs.length; i++)
          if (t <= cs[i][0]) {
            const u = (t - cs[i - 1][0]) / Math.max(cs[i][0] - cs[i - 1][0], 1e-6);
            return cs[i - 1].slice(1).map((x, j) => x + (cs[i][j + 1] - x) * u);
          }
        return cs[cs.length - 1].slice(1);
      },
      ts = [...new Set([...cs.map((q) => q[0]), ...al.map((q) => q.location)])].sort((x, y) => x - y);
    let st = ts.map((t) => [t, ...col(t), at(t)]);
    if (st.length < 2)
      st = [
        [0, ...st[0].slice(1)],
        [1, ...st[0].slice(1)],
      ];
    if (g.reverse) st = st.map((q) => [1 - q[0], ...q.slice(1)]).reverse();
    it.p.stops.v = st;
  }

  /* ---------- layer styles ---------- */
  function styles(L, C, E) {
    const add = (type, s, map, more) => {
        for (const e of [].concat(s || [])) {
          if (!e || e.enabled === false || e.present === false) continue;
          const f = newFx(type, L, C);
          for (const [k, v] of Object.entries(map(e))) if (v !== undefined && f.p[k]) f.p[k].v = v;
          more?.(f, e);
          L.fx.push(f);
        }
      },
      pc = (x, d = 100) => Math.round((x ?? d / 100) * 100),
      ang = (e) => 180 - (e.useGlobalLight ? light : (e.angle ?? 120));
    add('ishadow', E.innerShadow, (e) => ({
      col: rgb(e.color),
      op: pc(e.opacity, 75),
      angle: ang(e),
      dist: U(e.distance),
      r: U(e.size),
    }));
    add('iglow', E.innerGlow, (e) => ({
      col: rgb(e.color),
      op: pc(e.opacity, 75),
      r: U(e.size),
      from: e.source === 'center' ? 1 : 0,
    }));
    add('satin', E.satin, (e) => ({
      col: rgb(e.color),
      op: pc(e.opacity, 50),
      angle: 180 - (e.angle ?? 19),
      dist: U(e.distance),
      r: U(e.size),
      inv: !!e.invert,
    }));
    add('colov', E.solidFill, (e) => ({ col: rgb(e.color), op: pc(e.opacity) }));
    add('gradov', E.gradientOverlay, (e) => {
      const s = (e.gradient?.colorStops || []).slice().sort((a, b) => a.location - b.location),
        a = rgb(s[0]?.color),
        b = rgb(s[s.length - 1]?.color);
      return {
        c0: e.reverse ? b : a,
        c1: e.reverse ? a : b,
        angle: -(e.angle ?? 90),
        scl: hund(e.scale ?? 1),
        op: pc(e.opacity),
        kind: { linear: 0, radial: 1, angle: 2, reflected: 3 }[e.type] ?? 0,
      };
    });
    add('bevel', E.bevel, (e) => ({
      kind: { 'inner bevel': 0, 'outer bevel': 1 }[e.style] ?? 2,
      dep: hund(e.strength ?? 1),
      r: Math.max(0.5, U(e.size)),
      angle: -(e.useGlobalLight ? light : (e.angle ?? 120)),
      alt: e.altitude ?? 30,
      hc: rgb(e.highlightColor),
      ho: pc(e.highlightOpacity, 75),
      sc: rgb(e.shadowColor),
      so: pc(e.shadowOpacity, 75),
    }));
    add('stroke', E.stroke, (e) => ({
      col: rgb(e.color || e.gradient?.colorStops?.[0]?.color),
      wid: U(e.size),
      op: pc(e.opacity),
      at: { center: 1, inside: 2 }[e.position] || 0,
    }));
    add('oglow', E.outerGlow, (e) => ({ col: rgb(e.color), op: pc(e.opacity, 75), r: U(e.size), spr: U(e.choke) }));
    add('shadow', E.dropShadow, (e) => ({
      col: rgb(e.color),
      op: pc(e.opacity, 75),
      angle: ang(e),
      dist: U(e.distance),
      r: U(e.size),
    }));
    if (E.patternOverlay?.enabled) skip('Pattern overlay');
  }

  /* ---------- adjustment layers ---------- */
  function adjust(C, q) {
    const a = q.adjustment,
      L = newLayer('adjust', C, { name: q.name || '' }),
      fx = (t, o) => {
        const f = newFx(t, L, C);
        for (const [k, v] of Object.entries(o)) if (v !== undefined && f.p[k]) f.p[k].v = v;
        L.fx.push(f);
      },
      bal = (o) => [o?.cyanRed || 0, o?.magentaGreen || 0, o?.yellowBlue || 0];
    switch (a.type) {
      case 'brightness/contrast':
        fx('bc', { bri: (a.brightness || 0) / (a.useLegacy ? 2.55 : 1), con: a.contrast || 0, old: !!a.useLegacy });
        break;
      case 'exposure':
        fx('expo', { stops: a.exposure || 0, off: a.offset || 0, gam: a.gamma ?? 1 });
        break;
      case 'vibrance':
        fx('vib', { vb: a.vibrance || 0, sat: a.saturation || 0 });
        break;
      case 'invert':
        fx('invert', {});
        break;
      case 'posterize':
        fx('posterize', { lev: a.levels || 4 });
        break;
      case 'threshold':
        fx('threshold', { thr: (a.level ?? 128) / 2.55 });
        break;
      case 'levels':
        ['rgb', 'red', 'green', 'blue'].forEach((k, i) => {
          const l = a.channels?.[i] ?? a[k];
          if (
            !l ||
            (i &&
              l.shadowInput === 0 &&
              l.highlightInput === 255 &&
              l.shadowOutput === 0 &&
              l.highlightOutput === 255 &&
              l.midtoneInput === 1)
          )
            return;
          fx('levels', {
            ch: i,
            ib: l.shadowInput,
            iw: l.highlightInput,
            gam: l.midtoneInput,
            ob: l.shadowOutput,
            ow: l.highlightOutput,
          });
        });
        break;
      case 'curves': {
        const c = (k, i) => {
          const p = (a.channels?.[i] ?? a[k] ?? [])
            .map((x) => [x.input / 255, x.output / 255])
            .sort((x, y) => x[0] - y[0]);
          return p.length > 1
            ? p
            : [
                [0, 0],
                [1, 1],
              ];
        };
        fx('curves', { curve: { m: c('rgb', 0), r: c('red', 1), g: c('green', 2), b: c('blue', 3) } });
        break;
      }
      case 'hue/saturation': {
        if (a.colorize) {
          const m = a.colorization || {};
          fx('hs', { hue: m.hue || 0, sat: (m.saturation || 0) * 2 - 100, lig: m.lightness || 0, uni: true });
          break;
        }
        const m = a.master || {};
        fx('hs', { hue: m.hue || 0, sat: m.saturation || 0, lig: m.lightness || 0 });
        break;
      }
      case 'channel mixer': {
        const G = [a.monochrome ? a.gray : a.red, a.green, a.blue],
          o = { mono: !!a.monochrome };
        G.forEach((q, i) => {
          if (q) {
            o['rgb'[i] + 'r'] = q.red;
            o['rgb'[i] + 'g'] = q.green;
            o['rgb'[i] + 'b'] = q.blue;
          }
        });
        fx('mixer', o);
        break;
      }
      case 'selective color':
        ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas', 'whites', 'neutrals', 'blacks'].forEach((k, i) => {
          const q = a[k];
          if (q && (q.c || q.m || q.y || q.k)) fx('selcol', { which: i, cc: q.c, mm: q.m, yy: q.y, kk: q.k });
        });
        if (!L.fx.length) fx('selcol', {});
        break;
      case 'color balance': {
        const [s, m, h] = [a.shadows, a.midtones, a.highlights].map(bal);
        fx('balance', {
          sr: s[0],
          sg: s[1],
          sb: s[2],
          mr: m[0],
          mg: m[1],
          mb: m[2],
          hr: h[0],
          hg: h[1],
          hb: h[2],
          keep: a.preserveLuminosity !== false,
        });
        break;
      }
      case 'black & white':
        fx('bw', {
          re: a.reds,
          ye: a.yellows,
          gr: a.greens,
          cy: a.cyans,
          bl: a.blues,
          ma: a.magentas,
          tn: !!a.useTint,
          col: a.tintColor ? rgb(a.tintColor) : undefined,
        });
        break;
      case 'photo filter':
        fx('photof', { kind: 5, col: rgb(a.color), dens: a.density, keep: a.preserveLuminosity !== false });
        break;
      default:
        return null;
    }
    return L;
  }
}
