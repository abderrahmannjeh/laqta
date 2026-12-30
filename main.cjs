// Laqta for the desktop: a window around the editor, native file dialogs and direct access to the files the person chooses.
const { app, BrowserWindow, protocol, dialog, ipcMain, shell, session, Menu, powerSaveBlocker } = require('electron');
const path = require('node:path'),
  fs = require('node:fs'),
  fsp = fs.promises;

const ROOT = path.join(__dirname, 'app'),
  DEV = process.argv.includes('--dev'),
  MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.woff2': 'font/woff2',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.txt': 'text/plain; charset=utf-8',
    '.json': 'application/json',
  };
const CSP =
  "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' blob: data:; connect-src 'self' blob: data:; base-uri 'none'; form-action 'none'";
app.setName('Laqta');
if (process.platform === 'win32') app.setAppUserModelId('app.laqta.editor');
for (const s of [
  'ignore-gpu-blocklist',
  'force_high_performance_gpu',
  'enable-unsafe-swiftshader',
  'disable-background-timer-throttling',
  'disable-renderer-backgrounding',
])
  app.commandLine.appendSwitch(s);
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'laqta',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
  },
]);

let win = null,
  waiting = [],
  up = false,
  bye = false,
  awake = null;
const may = new Set(),
  roots = new Set(),
  out = new Map();
let seq = 0;
const PROJECT = /\.(laqta|zip|aep|aepx|aet|psd|psb|lottie|json)$/i,
  fromArgs = (a) =>
    a
      .slice(1)
      .filter((x) => !x.startsWith('-') && PROJECT.test(x) && fs.existsSync(x))
      .map((x) => path.resolve(x));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  waiting = fromArgs(process.argv);
  app.on('second-instance', (_, argv, cwd) => {
    const f = argv
      .slice(1)
      .filter((x) => !x.startsWith('-') && PROJECT.test(x))
      .map((x) => path.resolve(cwd, x))
      .filter((x) => fs.existsSync(x));
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
    send(f);
  });
  app.on('open-file', (e, p) => {
    e.preventDefault();
    send([p]);
  });
  app.on('window-all-closed', () => app.quit());
  app
    .whenReady()
    .then(start)
    .catch((e) => {
      console.error(e);
      app.exit(1);
    });
}
function send(files) {
  if (!files.length) return;
  for (const f of files) may.add(f);
  if (up && win) win.webContents.send('open', files);
  else waiting.push(...files);
}

/* ---------- window ---------- */
const place = () => path.join(app.getPath('userData'), 'window.json');
function saved() {
  try {
    const s = JSON.parse(fs.readFileSync(place(), 'utf8'));
    return s && s.width > 400 && s.height > 300 ? s : null;
  } catch {
    return null;
  }
}
async function start() {
  protocol.handle('laqta', async (req) => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p === '/') p = '/index.html';
    const f = path.normalize(path.join(ROOT, p));
    if (u.host !== 'app' || !f.startsWith(ROOT + path.sep)) return new Response('', { status: 403 });
    try {
      const b = await fsp.readFile(f),
        h = { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' };
      if (f.endsWith('.html')) h['content-security-policy'] = CSP;
      return new Response(b, { headers: h });
    } catch {
      return new Response('', { status: 404 });
    }
  });
  const ok = new Set([
    'local-fonts',
    'fullscreen',
    'clipboard-sanitized-write',
    'clipboard-read',
    'pointerLock',
    'media',
  ]);
  session.defaultSession.setPermissionRequestHandler((_, p, cb) => cb(ok.has(p) && p !== 'media'));
  session.defaultSession.setPermissionCheckHandler((_, p) => ok.has(p));
  Menu.setApplicationMenu(null);
  const s = saved() || { width: 1480, height: 920 };
  win = new BrowserWindow({
    ...s,
    minWidth: 720,
    minHeight: 520,
    show: false,
    backgroundColor: '#161617',
    title: 'Laqta',
    icon: path.join(__dirname, 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#202022', symbolColor: '#e8e8e6', height: 44 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  if (s.max) win.maximize();
  win.once('ready-to-show', () => win.show());
  const keep = () => {
    try {
      fs.writeFileSync(place(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() }));
    } catch {
      /* not vital */
    }
  };
  win.on('close', async (e) => {
    keep();
    if (bye || !up) return;
    e.preventDefault();
    if (awake !== null) {
      const r = await dialog.showMessageBox(win, {
        type: 'question',
        message: 'An export is running.',
        detail: 'Closing now stops it.',
        buttons: ['Keep exporting', 'Stop and close'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (r.response !== 1) return;
    }
    win.webContents.send('bye');
    setTimeout(() => {
      bye = true;
      win?.close();
    }, 3000); // the page keeps the session first, then says goodbye
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('laqta://app/')) e.preventDefault();
  });
  win.webContents.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    if (k.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    } else if (k.key === 'F12' || (k.control && k.shift && k.code === 'KeyI')) {
      win.webContents.toggleDevTools();
      e.preventDefault();
    }
  });
  if (DEV) win.webContents.on('console-message', (d) => console.log('[page]', d.level, d.message));
  win.webContents.on('render-process-gone', (_, d) => {
    if (d.reason !== 'clean-exit') win.reload();
  });
  await win.loadURL('laqta://app/');
}

/* ---------- what the page may ask for ---------- */
const only =
    (f) =>
    (e, ...a) => {
      if (!win || e.sender !== win.webContents || !e.senderFrame?.url.startsWith('laqta://app/'))
        throw new Error('refused');
      return f(...a);
    },
  on = (n, f) => ipcMain.handle(n, only(f)),
  str = (p) => {
    if (typeof p !== 'string' || !path.isAbsolute(p)) throw new Error('path');
    return path.normalize(p);
  };
const LABEL = {
    mp4: 'MP4 video',
    webm: 'WebM video',
    gif: 'GIF',
    png: 'PNG picture',
    wav: 'WAV sound',
    laqta: 'Laqta project',
    zip: 'Zip archive',
  },
  writable = (p) => may.has(p) || [...roots].some((r) => p.startsWith(r + path.sep));
on('saveAs', async (name) => {
  const ext = (/\.([a-z0-9]+)$/i.exec(name) || [, 'laqta'])[1].toLowerCase(),
    last = saveAs.dir || app.getPath(ext === 'laqta' ? 'documents' : 'videos'),
    r = await dialog.showSaveDialog(win, {
      defaultPath: path.join(last, path.basename(name)),
      filters: [{ name: LABEL[ext] || ext.toUpperCase(), extensions: [ext] }],
    });
  if (r.canceled || !r.filePath) return null;
  let p = path.normalize(r.filePath);
  if (!path.extname(p)) p += '.' + ext;
  saveAs.dir = path.dirname(p);
  may.add(p);
  return p;
});
const saveAs = {};
on('folder', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openDirectory', 'createDirectory'],
    defaultPath: saveAs.dir || app.getPath('videos'),
  });
  if (r.canceled || !r.filePaths[0]) return null;
  roots.add(path.normalize(r.filePaths[0]));
  return path.normalize(r.filePaths[0]);
});
on('open', async (p) => {
  p = str(p);
  if (!writable(p)) throw new Error('refused');
  await fsp.mkdir(path.dirname(p), { recursive: true });
  const part = p + '.part',
    h = await fsp.open(part, 'w'),
    id = ++seq;
  out.set(id, { h, p, part });
  return id;
});
on('write', async (id, at, data) => {
  const o = out.get(id);
  if (!o) throw new Error('closed');
  const b = Buffer.from(data.buffer || data, data.byteOffset || 0, data.byteLength);
  let n = 0;
  while (n < b.length) n += (await o.h.write(b, n, b.length - n, at + n)).bytesWritten;
});
on('close', async (id, good) => {
  const o = out.get(id);
  if (!o) return;
  out.delete(id);
  await o.h.close();
  if (good) {
    await fsp.rm(o.p, { force: true });
    await fsp.rename(o.part, o.p);
  } else await fsp.rm(o.part, { force: true });
});
on('reveal', (p) => {
  p = str(p);
  fs.existsSync(p) && fs.statSync(p).isDirectory() ? shell.openPath(p) : shell.showItemInFolder(p);
});
on('exists', (l) =>
  l.map((p) => {
    try {
      return fs.existsSync(str(p));
    } catch {
      return false;
    }
  }),
);
on('title', (s, unsaved) => {
  win.setTitle(s ? `${unsaved ? '\u2022 ' : ''}${String(s).slice(0, 120)} - Laqta` : 'Laqta');
});
on('bye', async () => {
  for (const o of out.values()) {
    try {
      await o.h.close();
    } catch {
      /* closed already */
    }
    await fsp.rm(o.part, { force: true }).catch(() => {});
  }
  out.clear();
  bye = true;
  win.close();
}); // a stopped export leaves nothing behind
/* While something is exported the computer stays awake and the taskbar shows how far it is. */
on('busy', (p) => {
  const run = typeof p === 'number' && p >= 0;
  win.setProgressBar(run ? Math.max(0.01, Math.min(1, p)) : -1);
  if (run && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
  else if (!run && awake !== null) {
    powerSaveBlocker.stop(awake);
    awake = null;
    if (!win.isFocused()) win.flashFrame(true);
  }
});
on('licences', () =>
  shell.openPath(path.join(app.isPackaged ? path.dirname(app.getPath('exe')) : __dirname, 'THIRD-PARTY.txt')),
);
on('theme', (color, symbolColor) => {
  if (/^#[0-9a-f]{6}$/i.test(color) && /^#[0-9a-f]{6}$/i.test(symbolColor)) {
    win.setBackgroundColor(color);
    try {
      win.setTitleBarOverlay({ color, symbolColor, height: 44 });
    } catch {
      /* no overlay on this system */
    }
  }
});
on('relative', (base, list) => {
  const d = path.dirname(str(base));
  return list.map((p) => {
    const r = path.relative(d, str(p));
    return path.isAbsolute(r) ? '' : r.split(path.sep).join('/');
  });
});
const real = (p) => {
    try {
      return p && fs.statSync(p).isFile() ? p : null;
    } catch {
      return null;
    }
  },
  base = (p) =>
    String(p || '')
      .split(/[\\/]/)
      .pop();
on('resolve', async (list, project) => {
  const d = project ? path.dirname(project) : '',
    r = list.map(
      (q) =>
        real(q.path) ||
        (d && q.rel && real(path.join(d, q.rel))) ||
        (d && real(path.join(d, q.name || base(q.path)))) ||
        null,
    );
  if (d && r.includes(null)) {
    const by = new Map((await walk(d, 3, [])).map((p) => [path.basename(p).toLowerCase(), p]));
    r.forEach((x, i) => {
      if (!x) r[i] = by.get(base(list[i].path || list[i].name).toLowerCase()) || null;
    });
  }
  return r;
});
/* Footage of an imported project: its full path, its place relative to the project, then a look through the folders around it. */
on('locate', async (project, needs) => {
  const d = project ? path.dirname(project) : '',
    out = [],
    left = [];
  for (const n of needs.slice(0, 5000)) {
    const parts = String(n.path || '')
        .split(/[\\/]/)
        .filter(Boolean),
      tries = [n.path];
    if (d)
      for (let i = 0; i < parts.length; i++)
        tries.push(path.join(d, ...parts.slice(i)), path.join(d, '..', ...parts.slice(i)));
    if (n.kind === 'seq') {
      const dirs = [...tries, d && path.join(d, base(n.path))].filter(Boolean);
      let hit = null;
      for (const t of dirs) for (const q of [t, path.dirname(t)]) if (!hit) hit = await run(q, n);
      if (hit) out.push(...hit);
      else left.push(n);
      continue;
    }
    const f = tries.map(real).find(Boolean);
    f ? out.push(f) : left.push(n);
  }
  if (left.length && d) {
    const seen = await walk(d, 4, []),
      by = new Map(seen.map((p) => [path.basename(p).toLowerCase(), p]));
    for (const n of left) {
      if (n.kind === 'seq') {
        const dir = [...new Set(seen.map((p) => path.dirname(p)))];
        for (const q of dir) {
          const h = await run(q, n);
          if (h) {
            out.push(...h);
            break;
          }
        }
      } else {
        const p = by.get(base(n.path || n.name).toLowerCase()) || by.get(String(n.name).toLowerCase());
        if (p) out.push(p);
      }
    }
  }
  return [...new Set(out)];
});
async function run(dir, n) {
  try {
    const e = String(n.ext || '').toLowerCase(),
      pre = String(n.prefix || '').toLowerCase(),
      l = (await fsp.readdir(dir)).filter((f) => {
        const x = f.toLowerCase();
        return (
          x.startsWith(pre) && x.endsWith(e) && /^\d+$/.test(x.slice(pre.length, x.length - e.length || undefined))
        );
      });
    return l.length > 1 ? l.sort().map((f) => path.join(dir, f)) : null;
  } catch {
    return null;
  }
}
async function walk(d, depth, a) {
  if (depth < 0 || a.length > 20000) return a;
  let l = [];
  try {
    l = await fsp.readdir(d, { withFileTypes: true });
  } catch {
    return a;
  }
  for (const e of l) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) await walk(p, depth - 1, a);
    else if (e.isFile()) a.push(p);
  }
  return a;
}
/* Gives a file field of the page real files from disk, the way choosing them by hand would. */
on('setFiles', async (id, list) => {
  if (!/^desk-in-\d+$/.test(id)) return false;
  const fl = list.map(str).filter((p) => real(p)),
    g = win.webContents.debugger;
  if (!fl.length) return false;
  const mine = !g.isAttached();
  if (mine) g.attach('1.3');
  try {
    const { root } = await g.sendCommand('DOM.getDocument', { depth: 0 }),
      { nodeId } = await g.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: '#' + id });
    if (!nodeId) return false;
    await g.sendCommand('DOM.setFileInputFiles', { files: fl, nodeId });
    return true;
  } finally {
    if (mine && g.isAttached()) g.detach();
  }
});
on('plugins', async () => {
  const d = path.join(ROOT, 'plugins'),
    V = /\.vs$/i,
    l = await fsp.readdir(d).catch(() => []),
    has = new Set(l.map((f) => f.toLowerCase())),
    o = [];
  for (const f of l)
    if (/\.fs$/i.test(f)) {
      const n = f.slice(0, -3),
        v = has.has(n.toLowerCase() + '.vs')
          ? l.find((x) => V.test(x) && x.slice(0, -3).toLowerCase() === n.toLowerCase())
          : null;
      o.push({
        name: n,
        fs: await fsp.readFile(path.join(d, f), 'utf8'),
        vs: v ? await fsp.readFile(path.join(d, v), 'utf8') : '',
      });
    }
  return o;
});
on('ready', () => {
  up = true;
  const f = waiting;
  waiting = [];
  if (f.length) win.webContents.send('open', f);
});
