// Shorthand for declaring effect parameters, shared by the effect files.
const n = (k, l, d, o) => ({ k, l, t: 'n', d, ...o }),
  c = (k, l, d) => ({ k, l, t: 'c', d }),
  b = (k, l, d = false) => ({ k, l, t: 'b', d }),
  e = (k, l, o, d = 0) => ({ k, l, t: 'e', o, d });
const pt = (k, l, fx = 0.5, fy = 0.5) => ({ k, l, t: 'pt', d: (B) => [B.x + B.w * fx, B.y + B.h * fy] });
const px = { min: 0, unit: 'px' },
  pct = { min: 0, max: 100, unit: '%', sl: 1 },
  pm = { min: -100, max: 100, unit: '%', sl: 1 },
  dg = { unit: '°' };
const AMT = (d = 100) => n('amount', 'Amount', d, pct),
  CEN = pt('center', 'Center');
const ANG = (d = 0, l = 'Angle') => n('angle', l, d, dg),
  COL = (d, l = 'Colour') => c('col', l, d),
  SOFT = (d = 0, o = {}) => n('soft', 'Softness', d, { ...pct, ...o });
const DONE = n('done', 'Completion', 50, pct),
  EVO = n('evo', 'Evolution', 0, dg);
const SPEED = (d = 0) => n('speed', 'Speed', d, { step: 0.1 }),
  EDGE = e('edge', 'Picture edges', ['Empty', 'Repeat', 'Mirror']);
const over = `vec4 over(vec4 a,vec4 b){ return a+b*(1.-a.a); }`;
export { n, c, b, e, pt, px, pct, pm, dg, AMT, CEN, ANG, COL, SOFT, DONE, EVO, SPEED, EDGE, over };
