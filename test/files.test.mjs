// The plugins that come with Laqta, and the small server behind npm run web.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import readPlugins from '../plugins.cjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('reads the 320 plugins, with their vertex shaders', async () => {
  const l = await readPlugins(path.join(root, 'app', 'plugins'));
  assert.equal(l.length, 320);
  assert.equal(new Set(l.map((p) => p.name)).size, 320);
  for (const p of l) assert.ok(p.fs.length > 40, p.name);
  assert.ok(l.some((p) => p.vs.length > 20));
});

test('pairs a .vs file whatever its capitals, and an absent folder is an empty list', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laqta-plugins-'));
  try {
    fs.writeFileSync(path.join(dir, 'Glow Lines.fs'), 'fragment');
    fs.writeFileSync(path.join(dir, 'glow lines.VS'), 'vertex');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'not a plugin');
    assert.deepEqual(await readPlugins(dir), [{ name: 'Glow Lines', fs: 'fragment', vs: 'vertex' }]);
    assert.deepEqual(await readPlugins(path.join(dir, 'nowhere')), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('npm run web serves the editor and its plugins, and nothing outside app/', async () => {
  const server = spawn(process.execPath, [path.join(root, 'build', 'serve.mjs'), '0'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const url = await new Promise((done, fail) => {
      server.on('exit', () => fail(new Error('the server stopped')));
      server.stdout.on('data', (d) => {
        const port = /localhost:(\d+)/.exec(d)?.[1];
        if (port) done(`http://127.0.0.1:${port}`);
      });
    });
    const page = await fetch(url + '/');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.match(await page.text(), /js\/main\.js/);
    assert.match((await fetch(url + '/js/main.js')).headers.get('content-type'), /text\/javascript/);
    assert.equal((await (await fetch(url + '/plugins/index.json')).json()).length, 320);
    assert.equal((await fetch(url + '/nowhere.js')).status, 404);
    assert.notEqual((await fetch(url + '/..%2fpackage.json')).status, 200);
    assert.notEqual((await fetch(url + '/%2e%2e%2fmain.cjs')).status, 200);
  } finally {
    server.kill();
  }
});
