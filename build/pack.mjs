// Packs the program with Electron into dist/, ready to run without installing anything: npm run build [win32|linux]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const { version } = read('package.json');
const platform = process.argv[2] || process.platform;
const windows = platform === 'win32';

/* Only what the program needs goes in: no build tools, no node_modules. */
const wanted = /^\/(app|main\.cjs|preload\.cjs|plugins\.cjs|icon\.png|package\.json|THIRD-PARTY\.txt)(\/|$)/;

const [folder] = await packager({
  dir: root,
  out: path.join(root, 'dist'),
  overwrite: true,
  platform,
  arch: 'x64',
  electronVersion: read('node_modules/electron/package.json').version,
  asar: true,
  prune: false,
  ignore: (file) => file !== '' && !wanted.test(file),
  name: 'Laqta',
  executableName: windows ? 'Laqta' : 'laqta',
  icon: path.join(root, 'build', 'icon.ico'),
  appVersion: version,
  buildVersion: version,
  appCopyright: 'Laqta',
  win32metadata: {
    CompanyName: 'Laqta',
    FileDescription: 'Laqta',
    ProductName: 'Laqta',
    InternalName: 'Laqta',
    OriginalFilename: 'Laqta.exe',
  },
});

/* Electron brings 55 languages and a shader compiler that only WebGPU uses: leaving them out saves about 60 MB. */
for (const file of fs.readdirSync(path.join(folder, 'locales')))
  if (!/^(en-US|fr|ar)\.pak$/.test(file)) fs.rmSync(path.join(folder, 'locales', file));
for (const file of ['dxcompiler.dll', 'dxil.dll']) fs.rmSync(path.join(folder, file), { force: true });
fs.copyFileSync(path.join(root, 'THIRD-PARTY.txt'), path.join(folder, 'THIRD-PARTY.txt'));
const licence = path.join(folder, 'LICENSE');
if (fs.existsSync(licence)) fs.renameSync(licence, path.join(folder, 'LICENSE.electron.txt'));
console.log(`\nReady: ${path.join(folder, windows ? 'Laqta.exe' : 'laqta')}`);
