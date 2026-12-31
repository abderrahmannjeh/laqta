// The free effects that come with Laqta, read from app/plugins/: for the desktop program and for npm run web.
const path = require('node:path');
const fs = require('node:fs').promises;

/* A plugin is a .fs file; some also have a .vs file with the same name, whatever the capitals. */
module.exports = async function readPlugins(folder) {
  const files = (await fs.readdir(folder).catch(() => [])).sort();
  const nameOf = (file) => file.slice(0, -3);
  const vertex = new Map(files.filter((f) => /\.vs$/i.test(f)).map((f) => [nameOf(f).toLowerCase(), f]));
  const read = (file) => (file ? fs.readFile(path.join(folder, file), 'utf8') : '');
  return Promise.all(
    files
      .filter((f) => /\.fs$/i.test(f))
      .map(async (f) => ({ name: nameOf(f), fs: await read(f), vs: await read(vertex.get(nameOf(f).toLowerCase())) })),
  );
};
