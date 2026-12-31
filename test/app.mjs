// Starts the real program and uses it: every effect is drawn, films are exported, a project is saved and opened again.
//   npm run test:app                                        the program in this folder
//   node test/app.mjs dist/Laqta-win32-x64/Laqta.exe        a program made by npm run build
// Words that begin with -- go to Electron. On a Linux computer without a screen or a graphics card:
//   xvfb-run -a node test/app.mjs --no-sandbox --use-gl=angle --use-angle=swiftshader
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  given = process.argv.slice(2),
  built = given.find((a) => !a.startsWith('-')),
  flags = given.filter((a) => a.startsWith('-')),
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'laqta-test-')),
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  LONG = { timeout: 15 * 60e3 };
let program, page;
const faults = [];

/* ---------- talking to the window, through Chromium's own debugging door ---------- */
async function connect(port) {
  for (let i = 0; i < 120; i++) {
    const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json().catch(() => []),
      t = l.find((q) => q.type === 'page' && q.url.startsWith('laqta://'));
    if (t) return t.webSocketDebuggerUrl;
    await wait(250);
  }
  throw new Error('the window did not open');
}
async function open(url) {
  const ws = new WebSocket(url),
    calls = new Map();
  let id = 0;
  ws.addEventListener('message', (m) => {
    const q = JSON.parse(m.data);
    if (q.id) {
      calls.get(q.id)?.(q);
      calls.delete(q.id);
    } else if (q.method === 'Runtime.exceptionThrown')
      faults.push(q.params.exceptionDetails.exception?.description || q.params.exceptionDetails.text);
    else if (q.method === 'Runtime.consoleAPICalled' && q.params.type === 'error')
      faults.push(q.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  await new Promise((r, f) => {
    ws.addEventListener('open', r);
    ws.addEventListener('error', () => f(new Error('no answer from the window')));
  });
  const send = (method, params = {}) =>
    new Promise((r) => {
      calls.set(++id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send('Runtime.enable');
  return { send, close: () => ws.close() };
}
/* Runs a function inside the window; `M`, `P` and the others below are the program's own modules. */
async function inside(f, ...args) {
  const expression = `(async () => {
      const at = (n) => import('laqta://app/js/' + n + '.js');
      const L = { M: await at('model'), P: await at('play'), F: await at('files'), V: await at('viewer'), FX: (await at('effects')).FX, at };
      return (${f})(L, ...${JSON.stringify(args)});
    })()`,
    { result, error } = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
    bad = result?.exceptionDetails;
  if (error || bad) throw new Error(error?.message || bad.exception?.description || bad.text);
  return result.result.value;
}
async function ready() {
  for (let i = 0; i < 480; i++) {
    const { result } = await page.send('Runtime.evaluate', {
      expression: '!!document.querySelector("#app.up") && !!window.laqta?.R',
    });
    if (result?.result?.value) return wait(500);
    await wait(250);
  }
  throw new Error('the editor did not start');
}
async function setLanguage(v) {
  await page.send('Runtime.evaluate', {
    expression: `localStorage.setItem('laqta.lang', ${JSON.stringify(v)}); setTimeout(() => location.reload(), 50)`,
  });
  await wait(1500);
  await ready();
}

before(async () => {
  const exe = built ? path.resolve(built) : createRequire(import.meta.url)('electron');
  program = spawn(exe, [...(built ? [] : [root]), ...flags, '--remote-debugging-port=0', `--user-data-dir=${home}`], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const port = await new Promise((done, fail) => {
    let said = '';
    const hear = (d) => {
      said += d;
      const m = /DevTools listening on ws:\/\/[^:]+:(\d+)\//.exec(said);
      if (m) done(m[1]);
    };
    program.stdout.on('data', hear);
    program.stderr.on('data', hear);
    program.on('error', fail);
    program.on('exit', (c) => fail(new Error(`the program stopped (${c}):\n${said.slice(-1500)}`)));
  });
  page = await open(await connect(port));
  await ready();
}, LONG);
after(async () => {
  page?.close();
  if (program && program.exitCode === null) {
    const gone = new Promise((r) => program.on('exit', r));
    program.kill();
    await Promise.race([gone, wait(5000)]);
  }
  try {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
  } catch {
    /* Windows can hold on to a file for a while; it is only a temporary folder */
  }
});

/* ---------- the tests ---------- */
test('starts in English with 192 effects and 320 plugins', LONG, async () => {
  const r = await inside(({ FX }) => ({
    lang: document.documentElement.lang,
    built: Object.values(FX).filter((F) => !F.plugin).length,
    plugins: Object.values(FX).filter((F) => F.plugin).length,
    version: window.laqtaDesk.version,
    layers: laqta.comp().layers.length,
  }));
  assert.equal(r.lang, 'en');
  assert.equal(r.built, 192);
  assert.equal(r.plugins, 320);
  assert.equal(r.version, JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version);
  assert.ok(r.layers > 10, 'the sample project is open');
});

test('draws every effect and every plugin', LONG, async () => {
  const r = await inside(async ({ M, V, FX }) => {
    V.view.hold = true;
    const C = M.comp(),
      L = M.newLayer('adjust', C, {}),
      G = laqta.R.G,
      bad = [];
    C.layers.unshift(L);
    let n = 0;
    for (const id in FX) {
      if (FX[id].audio) continue;
      try {
        L.fx = [M.newFx(id, L, C, {})];
        laqta.R.draw(C, 5.6, 192, 108, { bg: true });
        n++;
      } catch (e) {
        bad.push(`${FX[id].n}: ${e.message}`);
      }
      const e = G.gl.getError();
      if (e) bad.push(`${FX[id].n}: WebGL ${e}`);
      if (n % 25 === 0) await new Promise((k) => setTimeout(k));
    }
    C.layers.shift();
    V.view.hold = false;
    return { n, bad };
  });
  assert.deepEqual(r.bad, []);
  assert.ok(r.n > 480, `${r.n} drawn`);
});

test('every starting point makes a picture', LONG, async () => {
  const r = await inside(async ({ M, P, V, at }) => {
    const { TEMPLATES } = await at('presets'),
      out = {};
    for (const id in TEMPLATES) {
      M.setProject(M.newProject({ w: 1080, h: 1920, fps: 30, dur: 6 }));
      await TEMPLATES[id][1](M.comp());
      M.commit();
      await laqta.media.allFonts();
      V.view.hold = true;
      const b = await createImageBitmap(await P.still(laqta.R, M.comp(), 3.2, false)),
        c = new OffscreenCanvas(54, 96),
        x = c.getContext('2d');
      x.drawImage(b, 0, 0, 54, 96);
      const d = x.getImageData(0, 0, 54, 96).data;
      let low = 255,
        high = 0;
      for (let i = 0; i < d.length; i += 4) {
        const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
        low = Math.min(low, v);
        high = Math.max(high, v);
      }
      V.view.hold = false;
      out[id] = [b.width, b.height, high - low];
    }
    return out;
  });
  for (const [id, [w, h, spread]] of Object.entries(r)) {
    assert.deepEqual([w, h], [1080, 1920], id);
    if (id !== 'blank') assert.ok(spread > 40, `${id} is empty (${spread})`);
  }
});

test('exports MP4, WebM, GIF, PNG and WAV', LONG, async () => {
  const r = await inside(async ({ M, P, V, at }) => {
    M.setProject(M.newProject({ w: 640, h: 360, fps: 24, dur: 3 }));
    await (await at('presets')).TEMPLATES.title[1](M.comp());
    const rate = 48000,
      sound = new AudioBuffer({ length: rate, numberOfChannels: 1, sampleRate: rate }),
      x = sound.getChannelData(0);
    for (let i = 0; i < x.length; i++) x[i] = Math.sin(i / 18) * 0.3;
    const A = await laqta.media.add(new File([P.wav(sound)], 'tone.wav', { type: 'audio/wav' }));
    M.addLayer(M.newLayer('audio', M.comp(), { src: A.id }));
    M.commit();
    V.view.hold = true;
    const out = {};
    for (const format of ['mp4', 'webm', 'gif', 'png', 'wav']) {
      const o = { format, w: 320, h: 180, fps: 12, from: 0.5, to: 1.5, quality: 'mid', audio: true },
        q = await P.exportComp(laqta.R, o, () => {}, new AbortController().signal),
        b = new Uint8Array(await q.blob.arrayBuffer());
      out[format] = { size: b.length, head: [...b.slice(0, 12)], frames: q.frames, note: q.note };
    }
    V.view.hold = false;
    return out;
  });
  const text = (f, a, b) => String.fromCharCode(...r[f].head.slice(a, b));
  assert.equal(text('mp4', 4, 8), 'ftyp');
  assert.deepEqual(r.webm.head.slice(0, 4), [0x1a, 0x45, 0xdf, 0xa3]);
  assert.equal(text('gif', 0, 6), 'GIF89a');
  assert.equal(text('png', 0, 2), 'PK');
  assert.equal(text('wav', 0, 4) + text('wav', 8, 12), 'RIFFWAVE');
  for (const f of ['mp4', 'webm', 'gif', 'png']) assert.equal(r[f].frames, 12, f);
  for (const f in r) assert.ok(r[f].size > 1500, `${f}: ${r[f].size} bytes`);
});

test('a project that is saved and opened again gives the same picture', LONG, async () => {
  const far = await inside(async ({ M, P, F, V }) => {
    const look = async () => {
      V.view.hold = true;
      const b = await createImageBitmap(await P.still(laqta.R, M.comp(), 1.5, false)),
        c = new OffscreenCanvas(160, 90),
        x = c.getContext('2d');
      x.drawImage(b, 0, 0, 160, 90);
      V.view.hold = false;
      return x.getImageData(0, 0, 160, 90).data;
    };
    const p = new OffscreenCanvas(400, 300),
      x = p.getContext('2d');
    x.fillStyle = '#d43';
    x.fillRect(0, 0, 400, 300);
    x.fillStyle = '#2bd';
    x.fillRect(120, 60, 200, 140);
    M.setProject(M.newProject({ w: 640, h: 360, fps: 24, dur: 3 }));
    const A = await laqta.media.add(new File([await p.convertToBlob()], 'picture.png', { type: 'image/png' })),
      L = M.addLayer(M.newLayer('image', M.comp(), { src: A.id }));
    L.p.rotation.v = 12;
    L.fx.push(M.newFx('blur', L, M.comp(), {}));
    M.commit();
    const a = await look(),
      file = new File([await F.packProject(true)], 'test.laqta');
    M.setProject(M.newProject({ w: 100, h: 100, fps: 24, dur: 1 }));
    await F.openProject(file);
    const b = await look();
    let d = 0;
    for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
    return d;
  });
  assert.ok(far <= 2, `the pictures differ by ${far}`);
});

test('makes a film from a voice and pictures', LONG, async () => {
  const r = await inside(async ({ M, P, V, at }) => {
    const { buildFilm, hear } = await at('autofilm'),
      rate = 24000,
      said = [
        [0.4, 2.4],
        [3.1, 5.6],
        [6.4, 8.9],
      ],
      sound = new AudioBuffer({ length: rate * 9.6, numberOfChannels: 1, sampleRate: rate }),
      x = sound.getChannelData(0);
    for (let i = 0; i < x.length; i++) {
      const t = i / rate;
      if (said.some(([a, b]) => t > a && t < b)) x[i] = Math.sin(t * 900) * (0.25 + 0.15 * Math.sin(t * 25));
    }
    const voice = await laqta.media.add(new File([P.wav(sound)], 'voice.wav', { type: 'audio/wav' })),
      pics = [];
    for (const [i, colour] of ['#c33', '#3a3', '#36c'].entries()) {
      const c = new OffscreenCanvas(900 + i * 200, 700),
        q = c.getContext('2d');
      q.fillStyle = colour;
      q.fillRect(0, 0, 1300, 700);
      pics.push(await laqta.media.add(new File([await c.convertToBlob()], `${i}.png`, { type: 'image/png' })));
    }
    const { P: film } = buildFilm({
      voice,
      pics,
      form: [1080, 1920],
      pace: 'normal',
      strong: false,
      cut: 'mixed',
      look: 'modern',
      title: 'A test',
      words: 'The first words. Then the second ones. And the last words.',
      big: true,
    });
    M.setProject(film);
    await laqta.media.allFonts();
    const C = M.comp(),
      seen = [];
    V.view.hold = true;
    for (const [a, b] of said) {
      const st = C.layers.find((l) => l.type === 'audio').st,
        f = await createImageBitmap(await P.still(laqta.R, C, st + (a + b) / 2, false)),
        c = new OffscreenCanvas(9, 16),
        q = c.getContext('2d');
      q.drawImage(f, 0, 0, 9, 16);
      const d = q.getImageData(1, 1, 1, 1).data;
      seen.push(['red', 'green', 'blue'][[0, 1, 2].sort((m, n) => d[n] - d[m])[0]]);
    }
    V.view.hold = false;
    return {
      spans: hear(voice).spans.length,
      size: [C.w, C.h],
      dur: C.dur,
      kinds: C.layers.map((l) => l.type),
      words: C.layers.filter((l) => l.p.text?.k).flatMap((l) => l.p.text.k.map((k) => k.v).filter(Boolean)),
      seen,
    };
  });
  assert.equal(r.spans, 3);
  assert.deepEqual(r.size, [1080, 1920]);
  assert.ok(r.dur > 9 && r.dur < 11, `${r.dur} s`);
  assert.equal(r.kinds.filter((k) => k === 'image').length, 3);
  assert.equal(r.kinds.filter((k) => k === 'trans').length, 2);
  assert.equal(r.kinds.filter((k) => k === 'audio').length, 1);
  assert.equal(r.words.join(' '), 'The first words. Then the second ones. And the last words.');
  assert.deepEqual(r.seen, ['red', 'green', 'blue'], 'each picture is there while its words are said');
});

test('speaks Arabic when asked, and English again', LONG, async () => {
  const look = () =>
    inside(({ M }) => ({
      lang: document.documentElement.lang,
      button: document.querySelector('.top .pri').innerText.trim(),
      side: getComputedStyle(document.querySelector('.lib')).direction,
      time: getComputedStyle(document.querySelector('.tl')).direction,
      layers: M.comp().layers.length,
    }));
  const first = await look();
  await setLanguage('ar');
  const ar = await look();
  assert.deepEqual([ar.lang, ar.button, ar.side, ar.time], ['ar', 'تصدير', 'rtl', 'ltr']);
  await setLanguage('en');
  const en = await look();
  assert.deepEqual([en.lang, en.button, en.side], ['en', first.button, 'ltr']);
});

test('nothing went wrong along the way', () => assert.deepEqual(faults, []));
