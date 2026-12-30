// Shapes offered in the "add" menu, sized for the scene they land in.
const m = (C) => Math.round(Math.min(C.w, C.h) * 0.4);
export const SHAPES = [
  { n: 'Rectangle', i: 'rect', o: (C) => ({ sh: { kind: 'rect' }, p: { size: [m(C) * 1.5, m(C)] } }) },
  {
    n: 'Rounded rectangle',
    i: 'rect',
    o: (C) => ({ sh: { kind: 'rect' }, p: { size: [m(C) * 1.5, m(C)], round: Math.round(m(C) * 0.16) } }),
  },
  { n: 'Circle', i: 'ellipse', o: (C) => ({ sh: { kind: 'ellipse' }, p: { size: [m(C), m(C)] } }) },
  {
    n: 'Ring',
    i: 'solo',
    o: (C) => ({
      sh: { kind: 'ellipse', fill: 'none', stroke: true },
      p: { size: [m(C), m(C)], strokeW: Math.round(m(C) * 0.06) },
    }),
  },
  { n: 'Triangle', i: 'poly', o: (C) => ({ sh: { kind: 'poly' }, p: { size: [m(C), m(C)], points: 3 } }) },
  { n: 'Hexagon', i: 'poly', o: (C) => ({ sh: { kind: 'poly' }, p: { size: [m(C), m(C)], points: 6 } }) },
  { n: 'Star', i: 'star', o: (C) => ({ sh: { kind: 'star' }, p: { size: [m(C), m(C)], points: 5 } }) },
  {
    n: 'Eight-pointed star',
    i: 'star',
    o: (C) => ({ sh: { kind: 'star' }, p: { size: [m(C), m(C)], points: 8, inner: 76 } }),
  },
  {
    n: 'Line',
    i: 'line',
    o: (C) => ({
      sh: { kind: 'line', fill: 'none', stroke: true },
      p: { size: [m(C) * 1.6, 10], strokeW: Math.max(4, Math.round(m(C) * 0.02)) },
    }),
  },
];
