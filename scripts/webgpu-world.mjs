// Headless hardware fluid driver. Chrome owns the entire world. Playwright
// carries only small commands, counters and census results, never a save.
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { access } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { PassThrough } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { pipeline } from 'node:stream/promises';

const blockBytes = 2 * 1024 * 1024;
const root = new URL('../sim-server/public/', import.meta.url);

// Loopback only, with an unguessable path per invocation. The page cannot
// select a path on disk. Its only upload target is the current writer.
async function bridge(resume) {
  const prefix = '/' + randomUUID() + '/';
  let sink, origin;
  const server = createServer(async (req, res) => {
    const reject = () => res.writeHead(404).end();
    const path = req.url.slice(prefix.length);
    if (!req.url.startsWith(prefix) || 'http://' + req.headers.host !== origin) return reject();
    try {
      if (req.method === 'POST' && path === 'save' && req.headers.origin === origin && sink) {
        const target = sink;
        const length = Number(req.headers['content-length']);
        if (!(length > 0 && length <= blockBytes)) return reject();
        const block = await buffer(req);
        if (block.length !== length || sink !== target) return reject();
        // Acknowledge only after the output stream accepts the block. The
        // sender never has more than one HTTP request outstanding.
        target.write(block, error => res.writeHead(error ? 500 : 204).end());
        return;
      }
      if (req.method !== 'GET') return reject();
      if (!path) {
        res.setHeader('Content-Type', 'text/html');
        return res.end('<!doctype html><title>Headless basin</title>');
      }
      if (path === 'resume' && resume) {
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store');
        return await pipeline(createReadStream(resume), res);
      }
      if (!/^[\w/-]+\.m?js$/.test(path) || path.startsWith('/')) return reject();
      res.setHeader('Content-Type', 'text/javascript');
      await pipeline(createReadStream(new URL(path, root)), res);
    } catch (error) {
      res.destroy(error);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
  return {
    url: origin + prefix,
    async *stream(world, compressed) {
      const target = new PassThrough({ highWaterMark: blockBytes });
      sink = target;
      world.evaluate(sendCheckpoint, { compressed, blockBytes }).then(
        () => target.end(), error => target.destroy(error),
      );
      try {
        yield* target;
      } finally {
        sink = null;
        target.destroy();
      }
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

// Chrome requires HTTP/2 for streaming request bodies. Send bounded POSTs
// over HTTP/1.1 instead, preserving the exact frame order and backpressure.
async function sendCheckpoint(w, { compressed, blockBytes }) {
  const { checkpointFrames, saveStream } = await import('./observatory/checkpoints.mjs');
  const block = new Uint8Array(blockBytes);
  let used = 0;
  async function flush() {
    if (!used) return;
    // A Blob keeps the binary payload out of Playwright's request events
    // and snapshots this block before the next iteration reuses its storage.
    const result = await fetch('save', { method: 'POST', body: new Blob([block.subarray(0, used)]) });
    if (!result.ok) throw new Error('Checkpoint transfer failed.');
    used = 0;
  }
  if (!w.fluid.solver) throw new Error('WebGPU device lost before saving.');
  const stream = (compressed ? saveStream : checkpointFrames)(w);
  for await (const bytes of stream) {
    let offset = 0;
    while (offset < bytes.length) {
      const n = Math.min(blockBytes - used, bytes.length - offset);
      block.set(bytes.subarray(offset, offset + n), used);
      used += n;
      offset += n;
      if (used === blockBytes) await flush();
    }
  }
  await flush();
  if (!w.fluid.solver) throw new Error('WebGPU device lost while saving.');
}

export async function startChrome({ resume, seed, habitat, scale }, { census, intervene }) {
  if (resume) await access(resume);
  const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
  const bridgeServer = await bridge(resume);
  let browser;
  const dispose = async () => {
    bridgeServer.close();
    await browser?.close();
  };
  try {
    browser = await chromium.launch({
      channel: 'chrome', headless: true, handleSIGINT: false, handleSIGTERM: false,
      args: ['--enable-gpu', '--enable-precise-memory-info', '--js-flags=--max-old-space-size=8192'],
    });
    const page = await browser.newPage();
    await page.goto(bridgeServer.url);
    const world = await page.evaluateHandle(async ({ resume, seed, habitat, scale }) => {
      const { createBasin } = await import('./observatory/world.mjs');
      const { loadStream } = await import('./observatory/checkpoints.mjs');
      const w = resume ? await loadStream((await fetch('resume')).body) :
        await createBasin({ seed, habitat, scale, gpu: true });
      if (!w.fluid.solver) throw new Error(resume ?
        'Expected a WebGPU checkpoint. Omit --webgpu to open CPU saves.' : 'Hardware WebGPU is unavailable.');
      const info = w.fluid.solver.device.adapterInfo;
      if (info.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(info.description)) {
        throw new Error('A hardware WebGPU adapter is required.');
      }
      return w;
    }, { resume: Boolean(resume), seed, habitat, scale });
    const info = await world.evaluate(w => {
      const { tick, seed, habitat, scale, width, height } = w;
      const { vendor, architecture, description } = w.fluid.solver.device.adapterInfo;
      return { tick, seed, habitat, scale, width, height, backend: w.fluid.backend,
        adapter: { vendor, architecture, description } };
    });
    return {
      ...info, dispose,
      async step() {
        this.tick = await world.evaluate(async w => {
          if (!w.fluid.solver) throw new Error('WebGPU device lost.');
          w.step();
          await w.fluid.settled();
          if (!w.fluid.solver) throw new Error('WebGPU device lost during tick ' + w.tick);
          return w.tick;
        });
      },
      async census() {
        const data = await world.evaluate(census);
        data.chromeHeapBytes = await page.evaluate(() => performance.memory?.usedJSHeapSize);
        return data;
      },
      intervene: command => world.evaluate(intervene, command),
      stream: compressed => bridgeServer.stream(world, compressed),
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}
