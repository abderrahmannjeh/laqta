// Serves the editor to an ordinary browser (Chrome or Edge): npm run web [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readPlugins from '../plugins.cjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const port = Number(process.argv[2] ?? 8123); // 0: any free port
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
};

const server = http
  .createServer(async (req, res) => {
    const send = (data, type) => res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(data);
    let name;
    try {
      name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      return res.writeHead(400).end();
    }
    /* Made on request, so that a .fs file added to the folder shows up on the next reload. */
    if (name === '/plugins/index.json')
      return send(JSON.stringify(await readPlugins(path.join(root, 'plugins'))), types['.json']);
    const file = path.normalize(path.join(root, name.endsWith('/') ? name + 'index.html' : name));
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    fs.readFile(file, (error, data) => {
      if (error) return res.writeHead(404).end();
      send(data, types[path.extname(file)] || 'application/octet-stream');
    });
  })
  .on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${port} is taken. Try another one: npm run web 8200` : e.message);
    process.exitCode = 1;
  })
  .listen(port, '127.0.0.1', () => console.log(`Laqta: http://localhost:${server.address().port}`));
