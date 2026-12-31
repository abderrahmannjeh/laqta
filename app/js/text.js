// Interface wording in one place: each panel registers its phrases, T(key) reads them. The program is written in English;
// another language is a list of 'English': 'translation' pairs, and whatever is missing from it simply stays in English.
import AR from './ar.js';

const D = { app: 'Laqta' };
export const LANGS = [
  ['en', 'English'],
  ['ar', 'العربية'],
];
const LISTS = { ar: AR };
export const lang = (() => {
  try {
    const v = localStorage.getItem('laqta.lang');
    return LISTS[v] ? v : 'en';
  } catch {
    return 'en';
  }
})();
export const rtl = lang === 'ar';
const list = LISTS[lang];
export const words = (o) => Object.assign(D, o);
/* A text of the program in the chosen language. 'Position X' and 'Band 2' follow 'Position' and 'Band'. */
const TAIL = /^(.+?)( (?:[XYZ]|HEX|\d+))$/;
export const tr = (s) => {
  if (!list || typeof s !== 'string') return s;
  if (Object.hasOwn(list, s)) return list[s];
  const m = TAIL.exec(s);
  return m && Object.hasOwn(list, m[1]) ? list[m[1]] + m[2] : s;
};
/* Sizes, times and shortcuts keep their order inside a text that reads from the right. */
const RIGHT = /[\u0590-\u08ff]/;
export const ltr = (s) => (rtl && typeof s === 'string' && /\d/.test(s) && !RIGHT.test(s) ? `\u2066${s}\u2069` : s);
export const T = (k) => {
  const s = D[k] ?? k;
  return Array.isArray(s) ? s : (list?.['#' + k] ?? tr(s));
};
/* Looking for a name works in English and in the chosen language, whatever the way the letters are written. */
const plain = (s) =>
  s
    .toLowerCase()
    .replace(/[\u064b-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
export const finds = (name, q) => {
  const w = plain(q.trim());
  return plain(name).includes(w) || (!!list && plain(tr(name)).includes(w));
};
if (globalThis.document) {
  document.documentElement.lang = lang;
  document.documentElement.classList.toggle('rtl', rtl);
}
