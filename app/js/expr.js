// A small, safe interpreter for motion expressions (JavaScript-like syntax).
// It never uses eval or Function: a project file received from someone else cannot run code in the page.
import { clamp, lerp, mod, hash, noise1 } from './util.js';

/* ---------- values: numbers, strings, arrays, functions, and "references" that carry a live value ---------- */
export class Ref {
  constructor(get, val) {
    this.get = get;
    this.val = val;
  }
} // get(name) -> member, val() -> plain value
const plain = (v) => (v instanceof Ref ? (v.val ? v.val() : v) : v);
const arr = Array.isArray;
const bin = (f) => {
  const g = (a, b) =>
    arr(a) ? a.map((x, i) => g(x, arr(b) ? (b[i] ?? 0) : b)) : arr(b) ? b.map((y) => g(a, y)) : f(+a, +b);
  return (a, b) => g(plain(a), plain(b));
};
const sub = bin((a, b) => a - b),
  mul = bin((a, b) => a * b),
  div = bin((a, b) => a / b),
  rem = bin((a, b) => a % b),
  pow = bin((a, b) => a ** b),
  addN = bin((a, b) => a + b);
const add = (a, b) => {
  a = plain(a);
  b = plain(b);
  return typeof a === 'string' || typeof b === 'string' ? str(a) + str(b) : addN(a, b);
};
const str = (v) => {
  v = plain(v);
  return arr(v) ? v.map(str).join(',') : typeof v === 'number' ? String(+v.toFixed(6)) : String(v);
};

const M_ARR = new Set([
  'map',
  'filter',
  'reduce',
  'join',
  'slice',
  'concat',
  'indexOf',
  'includes',
  'reverse',
  'sort',
  'push',
  'pop',
  'every',
  'some',
]);
const M_STR = new Set([
  'charAt',
  'charCodeAt',
  'toUpperCase',
  'toLowerCase',
  'slice',
  'substring',
  'substr',
  'split',
  'indexOf',
  'lastIndexOf',
  'replace',
  'repeat',
  'padStart',
  'padEnd',
  'trim',
  'includes',
  'startsWith',
  'endsWith',
]);
const M_NUM = new Set(['toFixed', 'toString']);
const HIDDEN =
  /^(__|constructor$|prototype$|hasOwnProperty$|isPrototypeOf$|propertyIsEnumerable$|toLocaleString$|valueOf$)/; // never reachable from an expression
function member(o, k) {
  if (typeof k === 'string' && HIDDEN.test(k)) return undefined;
  if (o instanceof Ref) {
    if (typeof k === 'number' || /^\d+$/.test(k)) return plain(o)[k];
    const v = o.get(String(k));
    if (v !== undefined) return v;
    o = plain(o);
    if (o instanceof Ref) return undefined;
  }
  if (arr(o))
    return typeof k === 'number' || /^\d+$/.test(k)
      ? o[k]
      : k === 'length'
        ? o.length
        : M_ARR.has(k)
          ? (...a) => o[k](...a)
          : undefined;
  if (typeof o === 'string')
    return typeof k === 'number'
      ? o[k]
      : k === 'length'
        ? o.length
        : M_STR.has(k)
          ? (...a) => o[k](...a.map(plain))
          : undefined;
  if (typeof o === 'number') return M_NUM.has(k) ? (...a) => o[k](...a) : undefined;
  return undefined;
}

/* ---------- lexer ---------- */
const RX =
  /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([A-Za-z_$\u0600-\u06FF][\w$\u0600-\u06FF]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(===|!==|\*\*|=>|==|!=|<=|>=|&&|\|\||\+\+|--|\+=|-=|\*=|\/=|[-+*/%=<>!?:.,;()[\]{}])/gy;
function lex(src) {
  const out = [];
  RX.lastIndex = 0;
  let m;
  while (RX.lastIndex < src.length) {
    const at = RX.lastIndex;
    m = RX.exec(src);
    if (!m) throw new Error('Unexpected symbol: ' + src[at]);
    if (m[1] !== undefined) out.push({ k: 'n', v: +m[1] });
    else if (m[2]) out.push({ k: 'i', v: m[2] });
    else if (m[3])
      out.push({
        k: 's',
        v: m[3].slice(1, -1).replace(/\\(n|t|.)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c)),
      });
    else if (m[4]) out.push({ k: 'p', v: m[4] });
  }
  out.push({ k: 'e', v: '' });
  return out;
}

/* ---------- parser: builds closures (env) => value ---------- */
const PREC = {
  '||': 1,
  '&&': 2,
  '==': 3,
  '!=': 3,
  '===': 3,
  '!==': 3,
  '<': 4,
  '>': 4,
  '<=': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
  '**': 7,
};
const OPS = {
  '+': add,
  '-': sub,
  '*': mul,
  '/': div,
  '%': rem,
  '**': pow,
  '==': (a, b) => plain(a) == plain(b),
  '!=': (a, b) => plain(a) != plain(b),
  '===': (a, b) => plain(a) === plain(b),
  '!==': (a, b) => plain(a) !== plain(b),
  '<': (a, b) => plain(a) < plain(b),
  '>': (a, b) => plain(a) > plain(b),
  '<=': (a, b) => plain(a) <= plain(b),
  '>=': (a, b) => plain(a) >= plain(b),
};
const BRK = {},
  CNT = {};
class Env {
  constructor(up, host) {
    this.v = new Map();
    this.up = up;
    this.host = host ?? up.host;
    this.n = up?.n ?? { c: 0 };
  }
  find(k) {
    for (let e = this; e; e = e.up) if (e.v.has(k)) return e;
    return null;
  }
  get(k) {
    const e = this.find(k);
    if (e) return e.v.get(k);
    const v = HIDDEN.test(k) ? undefined : this.host(k);
    if (v === undefined) throw new Error('Unknown name: ' + k);
    return v;
  }
  set(k, v) {
    let e = this.find(k);
    if (!e) {
      e = this;
      while (e.up) e = e.up;
    }
    e.v.set(k, v);
  }
  tick() {
    if (++this.n.c > 200000) throw new Error('Endless loop');
  }
}
function parse(src) {
  const T = lex(src);
  let i = 0;
  const pk = () => T[i],
    is = (v) => T[i].v === v && T[i].k !== 's',
    eat = (v) => (is(v) ? (i++, true) : false);
  const need = (v) => {
    if (!eat(v)) throw new Error('Expected: ' + v + (T[i].v !== '' ? ' … ' + T[i].v : ''));
  };

  function primary() {
    const t = T[i++];
    if (t.k === 'n' || t.k === 's') return () => t.v;
    if (t.k === 'i') {
      if (t.v === 'true') return () => true;
      if (t.v === 'false') return () => false;
      if (t.v === 'null' || t.v === 'undefined') return () => 0;
      if (is('=>')) {
        i++;
        return arrow([t.v]);
      }
      if (t.v === 'function') {
        const n = T[i].k === 'i' ? T[i++].v : null;
        const f = fn();
        return n
          ? (env) => {
              const g = f(env);
              env.v.set(n, g);
              return g;
            }
          : f;
      }
      const f = (env) => env.get(t.v);
      f.lhs = { set: (env, v) => env.set(t.v, v) };
      return f;
    }
    if (t.v === '(') {
      const save = i,
        ps = []; // maybe an arrow function: (a, b) => ...
      while (T[i].k === 'i') {
        ps.push(T[i++].v);
        if (!eat(',')) break;
      }
      if (eat(')') && is('=>')) {
        i++;
        return arrow(ps);
      }
      i = save;
      const e = expr();
      need(')');
      return e;
    }
    if (t.v === '[') {
      const xs = [];
      while (!is(']')) {
        xs.push(assign());
        if (!eat(',')) break;
      }
      need(']');
      return (env) => xs.map((x) => plain(x(env)));
    }
    throw new Error(t.k === 'e' ? 'Incomplete expression' : 'Unexpected: ' + t.v);
  }
  const call =
    (ps, body) =>
    (env) =>
    (...a) => {
      env.tick();
      const e = new Env(env);
      ps.forEach((p, k) => e.v.set(p, a[k]));
      return body(e);
    };
  function arrow(ps) {
    if (is('{')) {
      const b = block();
      return call(ps, (e) => {
        const r = b(e, {});
        return r && r.ret !== undefined ? r.ret : 0;
      });
    }
    const x = assign();
    return call(ps, x);
  }
  function fn() {
    need('(');
    const ps = [];
    while (!is(')')) {
      ps.push(T[i++].v);
      if (!eat(',')) break;
    }
    need(')');
    const b = block();
    return call(ps, (e) => {
      const r = b(e, {});
      return r && r.ret !== undefined ? r.ret : 0;
    });
  }
  function postfix() {
    let e = primary();
    for (;;) {
      const o = e;
      if (eat('.')) {
        const k = T[i++].v;
        e = (env) => {
          const v = o(env),
            r = member(v, k);
          if (r === undefined) throw new Error('No such property: ' + k);
          return r;
        };
      } else if (eat('[')) {
        const k = expr();
        need(']');
        e = (env) => member(o(env), plain(k(env))) ?? 0;
        e.lhs = {
          set: (env, v) => {
            const a = plain(o(env));
            if (arr(a)) a[+plain(k(env))] = v;
          },
        };
      } else if (is('(')) {
        i++;
        const as = [];
        while (!is(')')) {
          as.push(assign());
          if (!eat(',')) break;
        }
        need(')');
        e = (env) => {
          env.tick();
          let f = o(env);
          if (f instanceof Ref && f.call) f = f.call;
          if (typeof f !== 'function') throw new Error('Not a function');
          return f(...as.map((a) => a(env)));
        };
      } else if (is('++') || is('--')) {
        const d = T[i++].v === '++' ? 1 : -1;
        e = (env) => {
          const v = +plain(o(env));
          o.lhs.set(env, v + d);
          return v;
        };
      } else return e;
    }
  }
  function unary() {
    if (eat('-')) {
      const e = unary();
      return (env) => mul(e(env), -1);
    }
    if (eat('+')) {
      const e = unary();
      return (env) => mul(e(env), 1);
    }
    if (eat('!')) {
      const e = unary();
      return (env) => !plain(e(env));
    }
    if (is('++') || is('--')) {
      const d = T[i++].v === '++' ? 1 : -1,
        e = unary();
      return (env) => {
        const v = +plain(e(env)) + d;
        e.lhs.set(env, v);
        return v;
      };
    }
    return postfix();
  }
  function binary(p) {
    let l = unary();
    for (;;) {
      const op = T[i].k === 'p' ? T[i].v : '',
        q = PREC[op];
      if (!q || q < p) return l;
      i++;
      const a = l,
        b = binary(op === '**' ? q : q + 1);
      l =
        op === '&&'
          ? (env) => {
              const x = plain(a(env));
              return x ? b(env) : x;
            }
          : op === '||'
            ? (env) => {
                const x = plain(a(env));
                return x ? x : b(env);
              }
            : (env) => OPS[op](a(env), b(env));
    }
  }
  function assign() {
    const l = binary(1);
    if (eat('?')) {
      const a = assign();
      need(':');
      const b = assign();
      return (env) => (plain(l(env)) ? a(env) : b(env));
    }
    if (T[i].k === 'p' && /^(=|\+=|-=|\*=|\/=)$/.test(T[i].v)) {
      if (!l.lhs) throw new Error('Cannot assign here');
      const op = T[i++].v,
        r = assign();
      return (env) => {
        let v = plain(r(env));
        if (op !== '=') v = OPS[op[0]](l(env), v);
        l.lhs.set(env, v);
        return v;
      };
    }
    return l;
  }
  const expr = () => {
    let e = assign();
    while (is(',')) {
      i++;
      const a = e,
        b = assign();
      e = (env) => {
        a(env);
        return b(env);
      };
    }
    return e;
  };

  // Statements return a signal ({ret}, BRK, CNT) or undefined; `box.v` keeps the last expression value, as motion expressions expect.
  function block() {
    need('{');
    const ss = [];
    while (!is('}')) {
      if (pk().k === 'e') need('}');
      ss.push(stmt());
    }
    i++;
    return seqOf(ss);
  }
  const seqOf = (ss) => (env, box) => {
    for (const s of ss) {
      const r = s(env, box);
      if (r) return r;
    }
  };
  function decl() {
    const ds = [];
    do {
      const n = T[i++].v;
      ds.push([n, eat('=') ? assign() : () => 0]);
    } while (eat(','));
    return (env) => {
      for (const [n, x] of ds) env.v.set(n, plain(x(env)));
    };
  }
  function stmt() {
    if (eat(';')) return () => {};
    if (is('{')) return block();
    if (pk().k === 'i')
      switch (pk().v) {
        case 'var':
        case 'let':
        case 'const': {
          i++;
          const d = decl();
          eat(';');
          return (env) => {
            d(env);
          };
        }
        case 'if': {
          i++;
          need('(');
          const c = expr();
          need(')');
          const a = stmt(),
            b = eat('else') ? stmt() : null;
          return (env, box) => (plain(c(env)) ? a(env, box) : b ? b(env, box) : undefined);
        }
        case 'return': {
          i++;
          const e = is(';') || is('}') || pk().k === 'e' ? () => 0 : expr();
          eat(';');
          return (env) => ({ ret: plain(e(env)) });
        }
        case 'break':
          i++;
          eat(';');
          return () => BRK;
        case 'continue':
          i++;
          eat(';');
          return () => CNT;
        case 'while': {
          i++;
          need('(');
          const c = expr();
          need(')');
          const b = stmt();
          return (env, box) => {
            while (plain(c(env))) {
              env.tick();
              const r = b(env, box);
              if (r === BRK) break;
              if (r && r !== CNT) return r;
            }
          };
        }
        case 'for': {
          i++;
          need('(');
          let a = () => {};
          if (!is(';')) {
            if (/^(var|let|const)$/.test(pk().v)) {
              i++;
              a = decl();
            } else a = expr();
          }
          need(';');
          const c = is(';') ? () => true : expr();
          need(';');
          const n = is(')') ? () => {} : expr();
          need(')');
          const b = stmt();
          return (env, box) => {
            for (a(env); plain(c(env)); n(env)) {
              env.tick();
              const r = b(env, box);
              if (r === BRK) break;
              if (r && r !== CNT) return r;
            }
          };
        }
      }
    const e = expr();
    eat(';');
    return (env, box) => {
      box.v = e(env);
    };
  }
  const ss = [];
  while (pk().k !== 'e') ss.push(stmt());
  const run = seqOf(ss);
  return (host) => {
    const box = {},
      r = run(new Env(null, host), box);
    return plain(r && r.ret !== undefined ? r.ret : box.v);
  };
}

const cache = new Map();
export function compile(src) {
  let c = cache.get(src);
  if (!c) {
    try {
      c = { run: parse(src) };
    } catch (e) {
      c = { err: e.message };
    }
    if (cache.size > 500) cache.clear();
    cache.set(src, c);
  }
  return c;
}

/* ---------- the standard library every expression can call ---------- */
const map5 = (f) => (t, a, b, v1, v2) => {
  t = +plain(t);
  a = +plain(a);
  b = +plain(b);
  if (v1 === undefined) {
    v1 = a;
    v2 = b;
    a = 0;
    b = 1;
  }
  v1 = plain(v1);
  v2 = plain(v2);
  const u = f(clamp(b === a ? (t < a ? 0 : 1) : (t - a) / (b - a)));
  return arr(v1) ? v1.map((x, i) => lerp(x, v2[i], u)) : lerp(v1, v2, u);
};
const nums =
  (f) =>
  (...a) =>
    f(...a.map((x) => +plain(x)));
const MATH = {};
for (const k of [
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'abs',
  'floor',
  'ceil',
  'round',
  'sqrt',
  'exp',
  'log',
  'min',
  'max',
  'sign',
  'hypot',
  'trunc',
])
  MATH[k] = nums(Math[k]);
MATH.pow = nums(Math.pow);
MATH.PI = Math.PI;
MATH.E = Math.E;
export const LIB = {
  Math: new Ref((k) => MATH[k]),
  linear: map5((u) => u),
  ease: map5((u) => u * u * (3 - 2 * u)),
  easeIn: map5((u) => u * u),
  easeOut: map5((u) => u * (2 - u)),
  clamp: (v, a, b) => {
    v = plain(v);
    a = plain(a);
    b = plain(b);
    return arr(v) ? v.map((x) => clamp(x, a, b)) : clamp(v, a, b);
  },
  add,
  sub,
  mul,
  div,
  mod: nums(mod),
  length: (a, b) => {
    a = plain(a);
    b = b === undefined ? a.map(() => 0) : plain(b);
    return Math.hypot(...a.map((x, i) => x - b[i]));
  },
  normalize: (a) => {
    a = plain(a);
    const l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  },
  dot: (a, b) => {
    a = plain(a);
    b = plain(b);
    return a.reduce((s, x, i) => s + x * b[i], 0);
  },
  degreesToRadians: nums((x) => (x * Math.PI) / 180),
  radiansToDegrees: nums((x) => (x * 180) / Math.PI),
  noise: (x) => {
    x = plain(x);
    return arr(x) ? noise1(x[0] + 31.7 * (x[1] || 0) + 77.1 * (x[2] || 0), 5) : noise1(+x, 5);
  },
  parseFloat: (x) => parseFloat(plain(x)) || 0,
  parseInt: (x) => parseInt(plain(x)) || 0,
  Number: (x) => +plain(x) || 0,
  String: str,
  isNaN: (x) => isNaN(plain(x)),
};
export const rng = (seed) => {
  let n = 0;
  return (a, b) => {
    const u = hash(seed, n++);
    a = plain(a);
    b = plain(b);
    if (a === undefined) return u;
    if (b === undefined) {
      b = a;
      a = arr(b) ? b.map(() => 0) : 0;
    }
    return arr(a) ? a.map((x, i) => lerp(x, b[i], i ? hash(seed, 900 + n * 7 + i) : u)) : lerp(a, b, u);
  };
};
export { plain };
