// Headless hardware fluid driver. Chrome owns the entire world. Playwright
// carries only small commands, counters and census results, never a save.
import { randomUUID } from 'node:crypto';
import { chromeInspectors } from './inspection-groups.mjs';
import { supervisedChrome } from './supervise-chrome.mjs';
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
// select a path on disk. Only active writers and requested views accept data.
async function bridge(resume) {
  const prefix = '/' + randomUUID() + '/';
  const receivers = new Map();
  let origin;
  const server = createServer(async (req, res) => {
    const reject = () => res.writeHead(404).end();
    const path = req.url.slice(prefix.length);
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    if (!req.url.startsWith(prefix) || 'http://' + req.headers.host !== origin) return reject();
    try {
      if (req.method === 'POST' && req.headers.origin === origin && receivers.has(path)) {
        const receive = receivers.get(path);
        const length = Number(req.headers['content-length']);
        if (!(length > 0 && length <= blockBytes)) return reject();
        const block = await buffer(req);
        if (block.length !== length || receivers.get(path) !== receive) return reject();
        // Acknowledge only after the output stream accepts the block. The
        // sender never has more than one HTTP request outstanding.
        receive(block, error => res.writeHead(error ? 500 : 204).end());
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
      receivers.set('save', (block, done) => target.write(block, done));
      world.evaluate(sendCheckpoint, { compressed, blockBytes }).then(
        () => target.end(), error => target.destroy(error),
      );
      try {
        yield* target;
      } finally {
        receivers.delete('save');
        target.destroy();
      }
    },
    snapshot: (world, selectedId, recording) => snapshot(world, selectedId, receivers, recording),
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

// Only an active viewer pays the packing cost. Freeze the small metadata
// together with the geometry, so later steps cannot change an in-flight view.
async function snapshot(world, selectedId, receivers, recording) {
  const frame = await world.evaluateHandle(async (w, [id, fullGripHistory]) => {
    const { packView } = await import('./observatory/viewPacket.mjs');
    await w.fluid.settled();
    if (!w.fluid.solver) throw new Error('WebGPU device lost before snapshot.');
    // Bridge buffers are single-use. Avoid uploading capacity reserved for
    // future births across both loopback connections.
    const { packet, transfer } = packView(w, id, undefined, { exactGeometry: true, fullGripHistory });
    return structuredClone(packet, { transfer });
  }, [selectedId, recording]);
  const path = 'view/' + randomUUID();
  try {
    const packet = await frame.evaluate(({ buffers, ...data }) => ({
      ...data, buffers: buffers.map(b => b.byteLength),
    }));
    packet.buffers = packet.buffers.map(length => new ArrayBuffer(length));
    let index = 0, offset = 0;
    receivers.set(path, (block, done) => {
      const dest = packet.buffers[index];
      if (!dest || offset + block.length > dest.byteLength) return done(new Error('Invalid view size.'));
      new Uint8Array(dest, offset, block.length).set(block);
      offset += block.length;
      if (offset === dest.byteLength) {
        index++;
        offset = 0;
      }
      done();
    });
    await frame.evaluate(async ({ buffers }, { path, blockBytes }) => {
      for (const b of buffers) {
        for (let offset = 0; offset < b.byteLength; offset += blockBytes) {
          const block = new Uint8Array(b, offset, Math.min(blockBytes, b.byteLength - offset));
          const response = await fetch(path, { method: 'POST', body: new Blob([block]) });
          if (!response.ok) throw new Error('View transfer failed.');
        }
      }
    }, { path, blockBytes });
    if (index !== packet.buffers.length) throw new Error('Incomplete view.');
    return packet;
  } finally {
    receivers.delete(path);
    await frame.dispose();
  }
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

export async function startChrome({ resume, seed, habitat, scale, bodyScale, spawnEyes, dyes, fieldOrgans, planKinds, controller, rules, planFloorEnabled }, { census, intervene }) {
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
      channel: 'chrome', headless: true, ...supervisedChrome(),
      // The runner owns these signals so it can finish its last save.
      handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
      args: ['--enable-gpu', '--enable-precise-memory-info', '--js-flags=--max-old-space-size=8192'],
    });
    const page = await browser.newPage();
    await page.goto(bridgeServer.url);
    const world = await page.evaluateHandle(async ({ resume, seed, habitat, scale, bodyScale, spawnEyes, dyes, fieldOrgans, planKinds, controller, rules, planFloorEnabled }) => {
      const { createBasin, maxBrowserScale } = await import('./observatory/world.mjs');
      if (!resume && scale > maxBrowserScale(habitat)) throw new Error('World exceeds the Chrome heap limit. Use the Node runner.');
      const { loadStream } = await import('./observatory/checkpoints.mjs');
      const w = resume ? await loadStream((await fetch('resume')).body, undefined, { maxScale: maxBrowserScale }) :
        await createBasin({ seed, habitat, scale, bodyScale, spawnEyes, dyes, fieldOrgans, planKinds, controller, rules, planFloorEnabled, gpu: true });
      if (!w.fluid.solver) throw new Error(resume ?
        'Expected a WebGPU checkpoint. Omit --webgpu to open CPU saves.' : 'Hardware WebGPU is unavailable.');
      const info = w.fluid.solver.device.adapterInfo;
      if (info.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test(info.description)) {
        throw new Error('A hardware WebGPU adapter is required.');
      }
      return w;
    }, { resume: Boolean(resume), seed, habitat, scale, bodyScale, spawnEyes, dyes, fieldOrgans, planKinds, controller, rules, planFloorEnabled });
    const info = await world.evaluate(w => {
      const { tick, seed, habitat, scale, width, height } = w;
      const { vendor, architecture, description } = w.fluid.solver.device.adapterInfo;
      return { tick, seed, habitat, scale, bodyScale:w.bodyScale, spawnEyes:w.spawnEyes, dyes:w.dyes, fieldOrgans:w.fieldOrgans, planKinds:w.planKinds, width, height, controller: w.controller, rules: w.rules, bodyCount: w.population.length, backend: w.fluid.backend,
        adapter: { vendor, architecture, description } };
    });
    return {
      ...info, dispose,
      async step() {
        const [tick, bodies] = await world.evaluate(async w => {
          if (!w.fluid.solver) throw new Error('WebGPU device lost.');
          w.step();
          await w.fluid.settled();
          if (!w.fluid.solver) throw new Error('WebGPU device lost during tick ' + w.tick);
          return [w.tick, w.population.length];
        });
        this.tick = tick;
        this.bodyCount = bodies;
      },
      async contactProbe() {
        // Keep the complete mesh and previous pair map in the browser.
        // Only small counters and examples cross the Playwright bridge.
        const probe = await world.evaluateHandle(async w => {
          const { contactAudit } = await import('./observatory/contactAudit.mjs');
          return contactAudit(w);
        });
        return () => probe.evaluate(sample => sample());
      },
      async census() {
        const data = await world.evaluate(census);
        data.chromeHeapBytes = await page.evaluate(() => performance.memory?.usedJSHeapSize);
        return data;
      },
      intervene: command => world.evaluate(intervene, command),
      startPassages: () => world.evaluate(w => w.startPassages()),
      pinAncestry: () => world.evaluate(w => { w.pinAncestry(); }),
      clearAncestry: () => world.evaluate(w => { w.clearAncestry(); }),
      stream: compressed => bridgeServer.stream(world, compressed),
      snapshot: (selectedId, recording = false) => bridgeServer.snapshot(world, selectedId, recording),
      recordedTissue: () => world.evaluate(async w => {
        const { extractTissue } = await import('./observatory/recordedTissue.mjs');
        const data = extractTissue(w.population, w.rules);
        if (data.toBase64) return data.toBase64();
        let binary = '';
        for (let i = 0; i < data.length; i += 32768)
          binary += String.fromCharCode(...data.subarray(i, i + 32768));
        return btoa(binary);
      }),
      inspectGroup: chromeInspectors(world),
      inspectView: selectedId => world.evaluate(async (w, id) => {
        if (!w.fluid.solver) throw new Error('WebGPU device lost before inspection.');
        const { inspectView } = await import('./observatory/viewPacket.mjs');
        return inspectView(w, id);
      }, selectedId),
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}
