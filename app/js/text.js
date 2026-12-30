// Interface wording in one place: each panel registers its phrases, T(key) reads them.
const D = { app: 'Laqta' };
export const words = (o) => Object.assign(D, o);
export const T = (k) => D[k] ?? k;
