// One driver per local runner process. Each backend uses the same checkpoint
// loader, step and save implementation as the corresponding interactive world.
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { setImmediate as yieldToHost } from 'node:timers/promises';
import { startChrome } from './webgpu-world.mjs';

// Route the file using only its first record. The selected loader must still
// validate the entire file, including its backend and gzip trailer.
async function backendOf(path) {
  const input = Readable.toWeb(createReadStream(path)).pipeThrough(new DecompressionStream('gzip'));
  const chunks = [];
  let bytes = 0, length;
  for await (const chunk of input) {
    chunks.push(chunk);
    bytes += chunk.length;
    if (length === undefined && bytes >= 4) {
      length = Buffer.concat(chunks, 4).readUInt32LE();
      if (!length || length > 32 * 1024 * 1024) throw Error('Invalid checkpoint header.');
    }
    if (length !== undefined && bytes >= 4 + length) {
      const { backend } = JSON.parse(Buffer.concat(chunks, 4 + length).toString('utf8', 4));
      if (backend === 'WebGPU' || backend === 'CPU') return backend;
      throw Error('Unknown checkpoint backend.');
    }
  }
  throw Error('Incomplete checkpoint header.');
}

// This function also executes inside the isolated Chrome page. Batch a few
// full steps to amortize the process boundary, then yield to saves and stops.
async function advance(world, { gpu, initialize, count }) {
  if (initialize && gpu) {
    const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
    world.fluid.waterWorker = await enableParallelFlow(world);
    const workers = Math.max(1, Math.min(2, (navigator.hardwareConcurrency || 4) - 2));
    await enableParallelDrift(world, workers);
  }
  const viable = () => world.population.length > 0 || world.dispersal.motes.some(m => m.kind === 'seed');
  const deadline = performance.now() + 125;
  for (let i = 0; i < count && viable(); i++) {
    if (gpu && !world.fluid.solver) throw Error('Background WebGPU device lost.');
    world.step();
    await world.fluid.settled();
    if (gpu && !world.fluid.solver) throw Error('Background WebGPU device lost during a step.');
    if (performance.now() >= deadline) break;
  }
  return {
    tick: world.tick, population: world.population.length, viable: viable(),
    helpers: Number(!!world.fluid.waterWorker) + (world.state.drift?.stats.workers ?? 0),
  };
}

export async function openBackgroundEngine(path) {
  const backend = await backendOf(path), gpu = backend === 'WebGPU';
  let world, saveStream;
  if (gpu) {
    world = await startChrome({ resume: path }, { intervene: advance });
  } else {
    const { readWorld } = await import('./run-world.mjs');
    const { maxBrowserScale } = await import('../sim-server/public/observatory/world.mjs');
    ({ saveStream } = await import('../sim-server/public/observatory/checkpoints.mjs'));
    world = await readWorld(path, undefined, { gpu: false, maxScale: maxBrowserScale });
  }
  let closing, busy = false;
  function dispose() {
    return closing ??= Promise.resolve().then(() => world.dispose());
  }
  function begin() {
    if (closing) throw Error('Background engine is closed.');
    if (busy) throw Error('Wait for the previous step or save to finish.');
    busy = true;
  }
  async function run(count, initialize = false) {
    begin();
    try {
      const command = { gpu, initialize, count };
      const state = gpu ? await world.intervene(command) : await advance(world, command);
      Object.assign(engine, state);
      // CPU water resolves synchronously. Without this turn, back-to-back
      // batches can starve the launcher's stop request on the stdin pipe.
      if (!gpu && count) await yieldToHost();
    } catch (error) {
      // A failed step may have partially mutated the world. Never save it.
      await dispose().catch(() => {});
      throw error;
    } finally {
      busy = false;
    }
  }
  const engine = {
    backend, seed: world.seed, scale: world.scale, habitat: world.habitat, dispose,
    async step(limit = Infinity) {
      if (limit !== Infinity && (!Number.isSafeInteger(limit) || limit < 0)) throw Error('Invalid tick limit.');
      await run(Math.min(limit, 64));
    },
    async *stream() {
      begin();
      try {
        yield* (gpu ? world.stream(true) : saveStream(world));
      } finally {
        busy = false;
      }
    },
  };
  await run(0, true);
  return engine;
}
