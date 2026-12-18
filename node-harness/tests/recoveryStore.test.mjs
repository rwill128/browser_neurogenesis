import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { openRecoveryStore } from '../../sim-server/public/observatory/recoveryStore.mjs';
import { checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function digest(world) {
  const hash = createHash('sha256');
  for await (const bytes of checkpointFrames(world)) hash.update(bytes);
  return hash.digest('hex');
}

// Small transaction double for commit-time failures. The Chrome smoke test
// in scripts/check-storage.mjs exercises the actual two browser backends.
function browser(t) {
  const runs = new Map(),
    chunks = new Map(),
    held = new Set();
  const state = { runs, chunks };
  const keyOf = (key) => (Array.isArray(key) ? key.join('/') : key);
  const db = {
    objectStoreNames: { contains: (k) => k === 'chunks' },
    close() {},
    transaction(table) {
      const map = state[table];
      const tx = {
        objectStore: () => ({
          get: (key) => ({ result: structuredClone(map.get(keyOf(key))) }),
          getAll: () => ({ result: structuredClone([...map.values()]) }),
          put(value, key) {
            const copy = structuredClone(value);
            tx.commit = () => {
              if (state.reject?.(table, key, copy)) throw new DOMException('No space', 'QuotaExceededError');
              map.set(keyOf(key), copy);
            };
            return {};
          },
          delete(key) {
            tx.commit = () => {
              if (key.prefix) {
                for (const k of map.keys()) if (k.startsWith(key.prefix)) map.delete(k);
              } else map.delete(key);
            };
            return {};
          },
        }),
      };
      queueMicrotask(() => {
        try {
          tx.commit?.();
        } catch (e) {
          tx.error = e;
          tx.onabort();
          return;
        }
        tx.oncomplete();
      });
      return tx;
    },
  };
  const locks = {
    async request(name, options, callback) {
      assert.equal(options.ifAvailable, true);
      if (held.has(name)) return callback(null);
      held.add(name);
      try {
        return await callback({ name });
      } finally {
        held.delete(name);
      }
    },
  };
  const globals = {
    navigator: { locks },
    IDBKeyRange: { bound: (key) => ({ prefix: keyOf(key) + '/' }) },
    indexedDB: {
      open(name) {
        if (!runs.has('format')) runs.set('format', name);
        const request = { result: db };
        queueMicrotask(() => request.onsuccess());
        return request;
      },
    },
  };
  for (const [key, value] of Object.entries(globals)) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => (saved ? Object.defineProperty(globalThis, key, saved) : delete globalThis[key]));
  }
  return state;
}

async function fixture(t) {
  const memory = browser(t);
  const store = await openRecoveryStore();
  const other = await openRecoveryStore();
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(async () => {
    await store.close();
    await other.close();
    w.dispose();
  });
  return { ...memory, memory, store, other, w };
}

test('recovery refuses unsupported storage and unrelated databases without altering them', async (t) => {
  const { runs } = browser(t);
  runs.set('format', 'another application');
  await assert.rejects(openRecoveryStore(), /Incompatible/);
  assert.deepEqual([...runs.values()], ['another application']);
  delete globalThis.navigator.locks;
  await assert.rejects(openRecoveryStore(), /unavailable/);
});

test('equal seeds get independent leases. Readers and explicit deletion respect the owner', async (t) => {
  const { w, store, other } = await fixture(t);
  const a = await store.create(),
    b = await other.create();
  assert.notEqual(a.id, b.id);
  assert.deepEqual(await store.list(), []);
  const saved = await a.save(w);
  await b.save(w);
  assert.equal(saved.seed, w.seed);
  assert.equal(saved.backend, 'CPU');
  assert.equal(saved.habitat, w.habitat);
  assert.equal(saved.storage, 'IndexedDB');
  assert.equal(saved.rules, w.rules);
  assert.equal(saved.scale, 1);
  assert.ok(saved.size > 1024 * 1024 && saved.updatedAt > 0);
  assert.equal((await store.list()).length, 2);
  await assert.rejects(other.restore(a.id), /in use/);
  await assert.rejects(other.remove(a.id), /in use/);
  await assert.rejects(store.remove(), /Invalid recovery ID/);
  await assert.rejects(store.remove('../' + a.id), /Invalid recovery ID/);
  await a.close();
  await assert.rejects(a.save(w), /closed/);
  const copy = await other.restore(a.id);
  t.after(() => copy.world.dispose());
  await assert.rejects(store.remove(a.id), /in use/);
  await copy.run.close();
  await store.remove(a.id);
  assert.deepEqual(
    (await other.list()).map((s) => s.id),
    [b.id],
  );
});

test('two generations include same-tick edits. A fallback remains protected at the next commit', async (t) => {
  const { w, store, runs, chunks } = await fixture(t);
  const run = await store.create();
  await run.save(w);
  w.step();
  await run.save(w);
  const expected = await digest(w);
  w.brush('feed', 210, 200);
  w.controls.light = 74;
  const summary = await run.save(w);
  assert.deepEqual(
    summary.generations.map((v) => v.sequence),
    [3, 2],
  );
  assert.deepEqual(
    summary.generations.map((v) => v.tick),
    [1, 1],
  );
  assert.equal(
    summary.totalSize,
    [...chunks.values()].reduce((sum, a) => sum + a.length, 0),
  );
  const latest = await store.restore(run.id);
  t.after(() => latest.world.dispose());
  assert.equal(latest.fallback, false);
  assert.equal(latest.run, run);
  await assert.rejects(run.save(w), /separate recovery/);
  assert.equal(await digest(latest.world), await digest(w));
  const bad = runs.get(run.id).versions[0];
  chunks.delete([run.id, bad.key, 1].join('/'));
  const prior = await store.restore(run.id);
  t.after(() => prior.world.dispose());
  assert.equal(prior.fallback, true);
  assert.equal(prior.summary.sequence, 2);
  assert.match(prior.warning, /Missing/);
  assert.equal(await digest(prior.world), expected);
  prior.world.step();
  const next = await prior.run.save(prior.world);
  assert.deepEqual(
    next.generations.map((v) => v.sequence),
    [4, 2],
  );
  assert.ok([...chunks.keys()].every((k) => !k.includes(bad.key)));
});

test('a quota failure during streaming or publication cleans staged data and preserves committed bytes', async (t) => {
  const { memory, store, runs, chunks, w } = await fixture(t);
  const run = await store.create();
  const before = await run.save(w);
  const oldKeys = [...chunks.keys()];
  w.step();
  for (const reject of [
    (table, key) => table === 'chunks' && key[2] === 1,
    (table, key, row) => table === 'runs' && row.versions[0]?.sequence === 2,
  ]) {
    memory.reject = reject;
    await assert.rejects(run.save(w), { name: 'QuotaExceededError' });
    assert.deepEqual([...chunks.keys()], oldKeys);
    assert.deepEqual(await store.list(), [before]);
    assert.equal(runs.get(run.id).pending, undefined);
  }
  memory.reject = null;
  assert.equal((await run.save(w)).sequence, 2);
});

test('a crashed first writer leaves no visible snapshot. Invalid manifests cannot select deletion targets', async (t) => {
  const { store, chunks, runs } = await fixture(t);
  const id = crypto.randomUUID(),
    pending = crypto.randomUUID();
  runs.set(id, { id, storage: 'IndexedDB', versions: [], pending });
  chunks.set([id, pending, 0].join('/'), new Uint8Array(2));
  const other = crypto.randomUUID();
  runs.set(other, { id: other, storage: 'IndexedDB', versions: [], pending: '../unsafe' });
  assert.deepEqual(await store.list(), []);
  assert.equal(chunks.size, 0);
  assert.equal(runs.has(id), false);
  await assert.rejects(store.remove(other), /damaged/);
  assert.ok(runs.has(other));
});

test('an unsuccessful read releases its lock, preserves both records and leaves the running world intact', async (t) => {
  const { store, other, w, chunks } = await fixture(t);
  const run = await store.create();
  await run.save(w);
  w.step();
  await run.save(w);
  await run.close();
  const prior = await store.list();
  const before = await digest(w);
  await assert.rejects(other.restore(run.id, undefined, { maxScale: 0 }), /headless runner/);
  chunks.clear();
  await assert.rejects(store.restore(run.id), /Missing/);
  assert.deepEqual(await store.list(), prior);
  assert.equal(await digest(w), before);
  await other.remove(run.id);
  assert.deepEqual(await store.list(), []);
});
