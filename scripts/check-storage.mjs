#!/usr/bin/env node
// Run with Chrome and the project's existing playwright-core dependency.
// Only the disposable profile created below is opened or modified.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
const root = new URL('../sim-server/public/', import.meta.url);
const artifacts = fileURLToPath(new URL('../artifacts/', import.meta.url));
await mkdir(artifacts, { recursive: true });
const scratch = await mkdtemp(join(artifacts, 'check-storage-'));
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/')
    return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Recovery test</title>');
  // The file-origin worker imports the same modules as the hosted one.
  if (!/^\/(observatory|full-sim\/js)\/[a-zA-Z0-9_/-]+\.m?js$/.test(path)) return res.writeHead(404).end();
  try {
    const data = await readFile(new URL(path.slice(1), root));
    res
      .writeHead(200, { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': 'null' })
      .end(data);
  } catch {
    res.writeHead(404).end();
  }
});
let context, base;
const launch = () =>
  chromium.launchPersistentContext(join(scratch, 'profile'), {
    channel: 'chrome',
    headless: true,
    downloadsPath: scratch,
    serviceWorkers: 'block',
  });
async function tab(url) {
  const page = await context.newPage();
  await page.goto(url);
  const started = page.waitForEvent('worker');
  await page.evaluate(() => {
    window.worker = new Worker(
      URL.createObjectURL(new Blob(['self.onmessage = () => {}'], { type: 'text/javascript' })),
    );
  });
  const worker = await started;
  const storage = await worker.evaluate(async (base) => {
    const { openRecoveryStore } = await import(base + 'observatory/recoveryStore.mjs');
    const { createBasin } = await import(base + 'observatory/world.mjs');
    const { checkpointFrames } = await import(base + 'observatory/checkpoints.mjs');
    self.store = await openRecoveryStore();
    self.start = async () => {
      self.world = await createBasin({ seed: 1321, scale: 1, gpu: false });
      self.run = await store.create();
      return run.save(world);
    };
    // Only the tiny test world is buffered for the independent digest.
    self.digest = async (w) => {
      const data = await new Response(checkpointFrames(w)).arrayBuffer();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
    };
    return store.storage;
  }, base);
  return { storage, page, worker };
}

// Deliberately corrupt only our own newest payload. The run and all its
// storage were created by this invocation in an isolated browser profile.
async function damage(id) {
  const name = 'neurogenesis.observatory.recovery.v1';
  function result(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  const db = await result(indexedDB.open(name, 1));
  const row = await result(db.transaction('runs').objectStore('runs').get(id));
  const key = row.versions[0].key;
  if (row.storage === 'OPFS') {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(name);
    const f = await dir.getFileHandle(id + '.' + key + '.ngz');
    const writer = await f.createWritable({ keepExistingData: true });
    await writer.seek(row.versions[0].size - 10);
    await writer.write(new Uint8Array(10));
    await writer.close();
  } else {
    await result(db.transaction('chunks', 'readwrite').objectStore('chunks').delete([id, key, 0]));
  }
  db.close();
}

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/';
  const file = join(scratch, 'test.html');
  await writeFile(file, '<title>Recovery test</title>');
  const results = [];
  context = await launch();
  for (const url of [base, pathToFileURL(file).href]) {
    const a = await tab(url),
      b = await tab(url);
    const first = await a.worker.evaluate(() => start());
    const other = await b.worker.evaluate(() => start());
    assert.notEqual(first.id, other.id);
    assert.equal(first.storage, url === base ? 'OPFS' : 'IndexedDB');
    await assert.rejects(
      b.worker.evaluate((id) => store.restore(id), first.id),
      /in use/,
    );
    await assert.rejects(
      b.worker.evaluate((id) => store.remove(id), first.id),
      /in use/,
    );
    const expected = await a.worker.evaluate(async () => {
      world.step();
      await run.save(world);
      const older = await digest(world);
      world.brush('feed', 200, 150);
      world.controls.light = 62;
      const latest = await run.save(world);
      return { older, latest, hash: await digest(world) };
    });
    assert.deepEqual(
      expected.latest.generations.map((v) => v.sequence),
      [3, 2],
    );
    results.push({ url, first, other, expected });
    await a.page.close();
    await b.page.close();
  }

  await context.close();
  context = await launch();
  for (const { url, first, other, expected } of results) {
    const { page, worker } = await tab(url);
    const restore = async (id) =>
      worker.evaluate(async (id) => {
        const result = await store.restore(id);
        self.run = result.run;
        self.world?.dispose();
        self.world = result.world;
        return { hash: await digest(world), fallback: result.fallback };
      }, id);
    assert.deepEqual(await restore(first.id), { hash: expected.hash, fallback: false });
    await worker.evaluate(damage, first.id);
    assert.deepEqual(await restore(first.id), { hash: expected.older, fallback: true });
    const saved = await worker.evaluate(() => run.save(world));
    assert.deepEqual(
      saved.generations.map((v) => v.sequence),
      [4, 2],
    );
    await worker.evaluate(async () => {
      await run.close();
      await store.remove(run.id);
    });
    assert.deepEqual(await worker.evaluate(async () => (await store.list()).map((v) => v.id)), [other.id]);
    await page.close();
    console.log(first.storage, 'passed rotation, independent tabs, restart, fallback and deletion');
  }
} finally {
  await context?.close();
  server.close();
  await rm(scratch, { force: true, recursive: true, maxRetries: 3 });
}
