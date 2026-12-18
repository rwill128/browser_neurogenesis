// Serve only the Observatory modules and live protocol on a random loopback
// port. An independent thread keeps asset loading and socket writes responsive
// during a long CPU tick. File paths and saved worlds are never exposed.
import { parentPort } from 'node:worker_threads';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { geometryBytes } from '../sim-server/public/observatory/viewPacket.mjs';

const root = new URL('../sim-server/public/', import.meta.url);
const token = randomUUID();
const active = new Map();
let serial = 0,
  origin,
  sending = false;
const mime = {
  html: 'text/html',
  css: 'text/css',
  svg: 'image/svg+xml',
  js: 'text/javascript',
  mjs: 'text/javascript',
};

const server = createServer(async (req, res) => {
  const reject = (code) => res.writeHead(code).end();
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  );
  if ('http://' + req.headers.host !== origin) return reject(404);
  const path = req.url;
  try {
    if (req.method === 'GET') {
      if (!/^\/(?:observatory\/(?:[\w-]+\.(?:m?js|svg|html|css))?|full-sim\/js\/[\w/-]+\.m?js)$/.test(path))
        return reject(404);
      const file = path.endsWith('/') ? path + 'index.html' : path;
      const data = await readFile(new URL('.' + file, root));
      res.setHeader('Content-Type', mime[file.split('.').at(-1)]);
      return res.end(data);
    }
    if (
      path !== '/live' ||
      req.method !== 'POST' ||
      req.headers.origin !== origin ||
      req.headers.authorization !== 'Bearer ' + token ||
      req.headers['content-type'] !== 'application/json'
    )
      return reject(403);
    if (active.size >= 128) return reject(429);
    let length = 0;
    const parts = [];
    for await (const chunk of req) {
      length += chunk.length;
      if (length > 4096) return reject(413);
      parts.push(chunk);
    }
    const command = JSON.parse(Buffer.concat(parts).toString());
    if (!command || typeof command.op !== 'string') return reject(400);
    const frame = command.op === 'frame';
    if (frame && sending) return reject(204);
    if (frame) sending = true;
    const id = ++serial;
    active.set(id, res);
    parentPort.postMessage({ id, command });
  } catch (e) {
    reject(e.code === 'ENOENT' ? 404 : 400);
  }
});
parentPort.on('message', ({ id, result, status, buffers, frame }) => {
  const res = active.get(id);
  active.delete(id);
  if (!res) return;
  if (!buffers) {
    if (frame) sending = false;
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(status === 204 ? undefined : JSON.stringify(result));
    return;
  }
  // Do not recycle a transferable while the socket still owns its bytes.
  let released = false;
  function release() {
    if (released) return;
    released = true;
    sending = false;
    parentPort.postMessage({ recycle: buffers }, buffers);
  }
  if (res.destroyed) return release();
  // Keep allocation headroom local. Buffer.from with offset and length
  // borrows the used prefix until the socket releases the transferables.
  const { cells } = result.packet.counts;
  const maps = result.depthOnly ? cells : result.omitWater ? 0 : result.omitLabels ? cells * 8 : buffers[0].byteLength;
  const geometry = geometryBytes(result.packet.counts);
  const meta = Buffer.from(JSON.stringify(result));
  const header = Buffer.alloc(12);
  header.writeUInt32LE(meta.length, 0);
  header.writeUInt32LE(maps, 4);
  header.writeUInt32LE(geometry, 8);
  res.on('close', release);
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': 12 + meta.length + maps + geometry,
  });
  res.write(header);
  res.write(meta);
  if (maps) res.write(Buffer.from(buffers[0], 0, maps));
  res.end(Buffer.from(buffers[1], 0, geometry), release);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
origin = 'http://127.0.0.1:' + server.address().port;
parentPort.postMessage({ url: origin + '/observatory/#watch=' + token });
