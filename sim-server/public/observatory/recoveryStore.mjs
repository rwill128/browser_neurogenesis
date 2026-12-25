import { featureRecord, validFeatures } from './worldFeatures.mjs';
import { loadStream, saveStream } from './checkpoints.mjs';
import { maxBrowserScale, EYE_SPAWN_RULES, validEyeSetting } from './dimensions.mjs';

// Never open storage at module import. The worker calls openRecoveryStore
// only on request. In particular, some browsers share one IndexedDB across
// unrelated file:// pages. A namespace only prevents accidental collisions.
const name = 'neurogenesis.observatory.recovery.v1';
const blockSize = 1024 * 1024;
const uuid = () => crypto.randomUUID();
const validId = (id) => typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const busy = 'This recovery is in use. Close its other session first.';

function checkId(id) {
  if (!validId(id)) throw new Error('Invalid recovery ID.');
  return id;
}

// The catalogue is a journal of two immutable payloads and at most one
// incomplete or retired payload. No operation chooses an ID from a path.
function validRun(row) {
  return (
    validId(row?.id) &&
    ['OPFS', 'IndexedDB'].includes(row.storage) &&
    Array.isArray(row.versions) &&
    row.versions.length <= 2 &&
    [...row.versions].every(
      (v, i) =>
        validId(v?.key) &&
        count(v.sequence) &&
        Number.isSafeInteger(v.seed) &&
        count(v.tick) &&
        count(v.rules) &&
        count(v.scale) &&
        (v.bodyScale === undefined || v.bodyScale === .5) &&
        validEyeSetting(v.spawnEyes,v.rules) && validFeatures(v) &&
        ['CPU', 'WebGPU'].includes(v.backend) &&
        typeof v.habitat === 'string' &&
        /^[a-z0-9-]{1,64}$/.test(v.habitat) &&
        count(v.updatedAt) &&
        count(v.size) &&
        v.size > 0 &&
        (!i || (v.key !== row.versions[0].key && v.sequence < row.versions[0].sequence)),
    ) &&
    (row.pending == null || (validId(row.pending) && !row.versions.some((v) => v.key === row.pending)))
  );
}

function summary(row, selected = 0) {
  const generations = row.versions.map(
    ({ sequence, seed, tick, scale, bodyScale, spawnEyes, dyes, fieldOrgans, planKinds, rules, backend, habitat, updatedAt, size }) => ({
      sequence,
      seed,
      tick,
      scale,
      ...(bodyScale === .5 && {bodyScale}),
      ...(rules >= EYE_SPAWN_RULES && {spawnEyes}),
      ...featureRecord({dyes,fieldOrgans,planKinds}),
      rules,
      backend,
      habitat,
      updatedAt,
      size,
    }),
  );
  return {
    id: row.id,
    storage: row.storage,
    ...generations[selected],
    generations,
    totalSize: generations.reduce((size, v) => size + v.size, 0),
  };
}

function database() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('runs').put(name, 'format');
      open.result.createObjectStore('chunks');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
}

// Wait for commit, including writeback errors reported after request success.
// A transaction never spans a pause for compression or another filesystem.
function access(db, table, write, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(table, write ? 'readwrite' : 'readonly', write ? { durability: 'strict' } : {});
    tx.onabort = () => reject(tx.error ?? new Error('Recovery transaction aborted.'));
    const request = action(tx.objectStore(table));
    tx.oncomplete = () => resolve(request.result);
  });
}

// Acquire without waiting behind another tab. The callback stays pending
// until release(), including throughout streaming, restore and cleanup.
function acquire(id) {
  return new Promise((resolve, reject) => {
    let unlock;
    const held = new Promise((done) => {
      unlock = done;
    });
    const finished = navigator.locks.request(name + '/' + checkId(id), { ifAvailable: true }, (lock) => {
      if (!lock) return resolve(null);
      resolve(() => {
        unlock();
        return finished;
      });
      return held;
    });
    finished.catch(reject);
  });
}

async function writeSnapshot(world, onProgress, write) {
  const block = new Uint8Array(blockSize);
  let bytes = 0,
    used = 0,
    index = 0;
  // Bound temporary storage even for a very wide plane. Reuse the block
  // only after OPFS or the corresponding IndexedDB transaction finishes.
  await saveStream(world, onProgress).pipeTo(
    new WritableStream({
      async write(chunk) {
        for (let i = 0; i < chunk.length; ) {
          const n = Math.min(blockSize - used, chunk.length - i);
          block.set(chunk.subarray(i, i + n), used);
          i += n;
          used += n;
          bytes += n;
          if (used === blockSize) {
            await write(block, index++);
            used = 0;
          }
        }
      },
      async close() {
        if (used) await write(block.slice(0, used), index);
      },
    }),
  );
  if (!bytes) throw new Error('Empty recovery snapshot.');
  return bytes;
}

/**
 * Local-only automatic recovery. Call save() in the simulation command
 * queue, with the world stationary. Each create() or successful restore()
 * owns its run until run.close() or store.close(). Closing keeps both saves.
 */
export async function openRecoveryStore() {
  if (!globalThis.navigator?.locks?.request || !globalThis.indexedDB || !globalThis.crypto?.randomUUID)
    throw new Error('Browser recovery is unavailable. Use a checkpoint file instead.');
  const db = await database();
  const runs = (write, fn) => access(db, 'runs', write, fn);
  const chunks = (write, fn) => access(db, 'chunks', write, fn);
  try {
    if (!db.objectStoreNames.contains('chunks') || (await runs(false, (s) => s.get('format'))) !== name)
      throw new Error('Incompatible recovery storage.');
  } catch (e) {
    db.close();
    throw e;
  }
  let directory;
  try {
    const root = await navigator.storage.getDirectory();
    directory = await root.getDirectoryHandle(name, { create: true });
  } catch {
    // Chrome exposes getDirectory() on file:// but rejects the actual call.
  }
  const storage = directory ? 'OPFS' : 'IndexedDB';
  const leases = new Map();
  let queue = Promise.resolve(),
    closed = false,
    closing;
  function serial(job) {
    const result = queue.then(() => {
      if (closed) throw new Error('Recovery storage is closed.');
      return job();
    });
    queue = result.catch(() => {});
    return result;
  }
  function close() {
    return (closing ??= serial(async () => {
      closed = true;
      db.close();
      await Promise.all([...leases.values()].map((lease) => lease.release()));
      leases.clear();
    }));
  }
  db.onclose = db.onversionchange = () => {
    close().catch(() => {});
  };

  const put = (row) => runs(true, (s) => s.put(row, row.id));
  async function get(id, optional = false) {
    const row = await runs(false, (s) => s.get(checkId(id)));
    if (row === undefined && optional) return;
    if (!validRun(row) || row.id !== id) throw new Error('Recovery unavailable or damaged.');
    if (row.storage === 'OPFS' && !directory) throw new Error('This recovery requires private file storage.');
    return row;
  }

  function file(id, key, create = false) {
    return directory.getFileHandle(checkId(id) + '.' + checkId(key) + '.ngz', { create });
  }
  async function erase(row, key) {
    const id = checkId(row.id);
    checkId(key);
    if (row.storage === 'OPFS') {
      try {
        await directory.removeEntry(id + '.' + key + '.ngz');
      } catch (e) {
        if (e.name !== 'NotFoundError') throw e;
      }
    } else {
      const range = IDBKeyRange.bound([id, key], [id, key, []]);
      await chunks(true, (s) => s.delete(range));
    }
  }
  async function clean(row) {
    if (!row.pending) return;
    await erase(row, row.pending);
    delete row.pending;
    if (row.versions.length) await put(row);
    else await runs(true, (s) => s.delete(row.id));
  }

  async function stream(row, v) {
    if (row.storage === 'OPFS') {
      const data = await (await file(row.id, v.key)).getFile();
      if (data.size !== v.size) throw new Error('Incomplete recovery file.');
      return data.stream();
    }
    let index = 0;
    return new ReadableStream({
      async pull(controller) {
        const remaining = v.size - index * blockSize;
        if (remaining <= 0) return controller.close();
        const part = await chunks(false, (s) => s.get([row.id, v.key, index]));
        if (!(part instanceof Uint8Array) || part.length !== Math.min(remaining, blockSize))
          throw new Error('Missing recovery data.');
        index++;
        controller.enqueue(part);
      },
    });
  }

  async function save(lease, world, onProgress) {
    const { id, base } = lease;
    if (leases.get(id) !== lease) throw new Error('This recovery session is closed.');
    if (lease.owner && !lease.owner.has(world)) throw new Error('Create a separate recovery for this world.');
    const row = (await get(id, !base)) ?? { id, storage, versions: [] };
    if (base ? !row.versions.some((v) => v.key === base.key) : row.versions.length)
      throw new Error('Recovery changed in another session.');
    await clean(row);
    const key = uuid();
    if (row.versions.some((v) => v.key === key)) throw new Error('Duplicate recovery generation.');
    row.pending = key;
    // An interrupted first save is discoverable for cleanup, never for load.
    await put(row);
    let sink, next;
    try {
      const handle = row.storage === 'OPFS' && (await file(id, key, true));
      if (handle) sink = await handle.createWritable();
      const size = await writeSnapshot(world, onProgress, (data, index) =>
        sink ? sink.write(data) : chunks(true, (s) => s.put(data, [id, key, index])),
      );
      if (sink) {
        await sink.close();
        if ((await handle.getFile()).size !== size) throw new Error('Incomplete recovery file.');
      }
      const generation = {
        key,
        sequence: (row.versions[0]?.sequence ?? 0) + 1,
        seed: world.seed,
        scale: world.scale,
        ...(world.bodyScale === .5 && {bodyScale:world.bodyScale}),
        ...(world.rules >= EYE_SPAWN_RULES && {spawnEyes:world.spawnEyes}),
        ...featureRecord(world),
        tick: world.tick,
        rules: world.rules,
        habitat: world.habitat,
        backend: world.fluid.backend,
        updatedAt: Date.now(),
        size,
      };
      // Keep the last generation that actually loaded, even when the
      // newest failed. Publication is a single atomic catalogue update.
      next = {
        id,
        storage: row.storage,
        versions: base ? [generation, base] : [generation],
        pending: row.versions.find((v) => v.key !== base?.key)?.key,
      };
      if (!validRun(next)) throw new Error('Invalid recovery metadata.');
      await put(next);
    } catch (error) {
      await sink?.abort().catch(() => {});
      await clean(row).catch(() => {});
      throw error;
    }
    lease.base = next.versions[0];
    // Never replace an unrelated world, even if two simulations share a
    // seed. The recovery handle itself must not keep a retired world alive.
    lease.owner ??= new WeakSet([world]);
    // A failed retirement must never turn a committed write into a
    // reported failure. The journal allows retry on the next visit.
    await clean(next).catch(() => {});
    return summary(next);
  }

  function own(id, storage, release, base) {
    const lease = { id, base, release };
    lease.run = {
      id,
      storage,
      save: (world, onProgress) => serial(() => save(lease, world, onProgress)),
      close: () =>
        serial(async () => {
          if (leases.get(id) !== lease) return;
          leases.delete(id);
          await release();
        }),
    };
    leases.set(id, lease);
    return lease;
  }
  async function create() {
    const id = uuid();
    const release = await acquire(id);
    if (!release) throw new Error(busy);
    return own(id, storage, release).run;
  }
  async function restore(id, onProgress, { maxScale = maxBrowserScale, gpu = true } = {}) {
    const existing = leases.get(id);
    const release = existing ? null : await acquire(id);
    if (!existing && !release) throw new Error(busy);
    try {
      const row = await get(id);
      let failure;
      for (const [index, v] of row.versions.entries()) {
        let world;
        try {
          world = await loadStream(await stream(row, v), onProgress, { maxScale, gpu });
        } catch (error) {
          failure ??= error;
          continue;
        }
        const lease = existing ?? own(id, row.storage, release, v);
        lease.base = v;
        lease.owner = new WeakSet([world]);
        return {
          world,
          run: lease.run,
          summary: summary(row, index),
          fallback: index > 0,
          warning: failure?.message,
        };
      }
      throw failure ?? new Error('No completed recovery available.');
    } catch (error) {
      await release?.();
      throw error;
    }
  }

  async function list() {
    const rows = await runs(false, (s) => s.getAll());
    const results = [];
    for (const row of rows) {
      if (!validRun(row)) continue;
      if (row.pending && !leases.has(row.id)) {
        const release = await acquire(row.id);
        if (release) {
          try {
            // A newer commit may have won the race between list and lock.
            await clean(await get(row.id));
          } catch {
            /* Keep valid generations visible if cleanup must wait. */
          } finally {
            await release();
          }
        }
      }
      if (row.versions.length) results.push(summary(row));
    }
    return results.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async function remove(id) {
    const release = await acquire(id);
    if (!release) throw new Error(busy);
    try {
      const row = await get(id);
      for (const v of row.versions) await erase(row, v.key);
      if (row.pending) await erase(row, row.pending);
      await runs(true, (s) => s.delete(id));
    } finally {
      await release();
    }
  }
  return {
    storage,
    create: () => serial(create),
    list: () => serial(list),
    restore: (...args) => serial(() => restore(...args)),
    remove: (id) => serial(() => remove(id)),
    close,
  };
}
