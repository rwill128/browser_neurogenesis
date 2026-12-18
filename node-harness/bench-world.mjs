#!/usr/bin/env node
// Use one fresh process per measurement. The old and new implementations can
// be run directly from separate git archives without editing either tree.
import { headlessScales } from '../sim-server/public/observatory/dimensions.mjs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    habitat: { type: 'string' },
    scale: { type: 'string', default: '8' },
    seed: { type: 'string', default: '1321' },
    ticks: { type: 'string', default: '42' },
    resume: { type: 'string' },
    'native-gpu': { type: 'boolean' },
    'parallel-water': { type: 'boolean' },
    'hash-checkpoint': { type: 'boolean' },
    warmup: { type: 'string', default: '0' },
    'check-every': { type: 'string', default: '0' },
  },
});
const [root = '.'] = positionals;
const scale = Number(values.scale),
  seed = Number(values.seed),
  ticks = Number(values.ticks);
const interval = Number(values['check-every']),
  warmup = Number(values.warmup);
if (
  positionals.length > 1 ||
  (values['native-gpu'] && values['parallel-water']) ||
  (values.resume && values.habitat !== undefined) ||
  !headlessScales.includes(scale) ||
  !Number.isSafeInteger(seed) ||
  !Number.isSafeInteger(ticks) ||
  ticks < 1 ||
  !Number.isSafeInteger(interval) ||
  interval < 0 ||
  !Number.isSafeInteger(warmup) ||
  warmup < 0
)
  throw new Error(
    `Use [--scale ${headlessScales.join('|')}] [--habitat NAME] [--seed N] [--resume FILE.ngz] [--native-gpu | --parallel-water] [--warmup N] [--ticks N] [--check-every N] [--hash-checkpoint] [source directory]`,
  );
const { createBasin, habitats } = await import(pathToFileURL(resolve(root, 'sim-server/public/observatory/world.mjs')));
const habitat = values.habitat ?? 'basin';
if (!Object.hasOwn(habitats, habitat)) throw new Error('Unknown habitat.');
const init = performance.now();
async function restore(file, onProgress, options) {
  const { loadStream } = await import(
    pathToFileURL(resolve(root, 'sim-server/public/observatory/checkpoints.mjs'))
  );
  return loadStream(Readable.toWeb(createReadStream(file)), onProgress, options);
}
async function openWorld() {
  if (values['native-gpu']) {
    const { openNativeWorld } = await import(pathToFileURL(resolve(root, 'scripts/native-flow.mjs')));
    return openNativeWorld({ scale, seed, habitat, resume: values.resume }, restore);
  }
  const w = values.resume ? await restore(values.resume) : await createBasin({ scale, seed, habitat, gpu: false });
  if (values['parallel-water']) {
    try {
      const { enableParallelWater } = await import(pathToFileURL(resolve(root, 'scripts/parallel-water.mjs')));
      await enableParallelWater(w);
    } catch (error) {
      w.dispose();
      throw error;
    }
  }
  return w;
}
const w = await openWorld();
const setupMs = performance.now() - init;
const ms = [];
const round = (x) => Math.round(x * 100) / 100;
async function checkpointDigest() {
  const { checkpointBlocks } = await import(
    pathToFileURL(resolve(root, 'sim-server/public/observatory/checkpoints.mjs'))
  );
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const block of checkpointBlocks(w)) {
    bytes += block.byteLength;
    hash.update(block);
  }
  return { checkpointBytes: bytes, checkpointSHA256: hash.digest('hex') };
}
function report(checkpoint) {
  const hash = createHash('sha256');
  let points = 0,
    springs = 0,
    trained = 0;
  const sequence = (a) => (ArrayBuffer.isView(a) ? Array.from(a) : a);
  for (const b of w.population) {
    points += b.massPoints.length;
    springs += b.springs.length;
    const brain = b.brain?.brainNode?.neuronData;
    if (brain?.learningUpdates) trained++;
    hash.update(
      JSON.stringify([
        b.id,
        b.parentBodyId,
        b.pollenParentId,
        b.creatureEnergy,
        brain?.learningUpdates,
        sequence(brain?.biasesH),
        sequence(brain?.hiddenState),
        brain?.lastReward,
        b.massPoints.map((p) => [p.nodeType, p.pos.x, p.pos.y, p.currentExertionLevel, p.isGrabbing]),
      ]),
    );
  }
  for (const p of w.state.particles) hash.update(JSON.stringify([p.pos.x, p.pos.y, p.life, p.isEaten]));
  for (const m of w.dispersal.motes)
    hash.update(JSON.stringify([m.kind, m.x, m.y, m.age, m.donor?.record.id]));
  for (const field of [
    w.fluid.Vx,
    w.fluid.Vy,
    w.fluid.densityR,
    w.fluid.densityG,
    w.fluid.densityB,
    w.state.nutrientField,
    w.state.lightField,
  ])
    hash.update(field);
  const ordered = ms.slice().sort((a, b) => a - b);
  const duration = ms.reduce((a, b) => a + b, 0);
  const q = (f) => round(ordered[Math.ceil(f * ordered.length) - 1]);
  console.log(
    JSON.stringify({
      root,
      node: process.version,
      backend: w.fluid.backend,
      ...(w.fluid.overlap && { parallelWater: true }),
      rules: w.rules ?? 1,
      peakRssKiB: process.resourceUsage().maxRSS,
      scale: w.scale,
      habitat: w.habitat,
      seed: w.seed,
      setupMs: round(setupMs),
      warmup,
      measured: ms.length,
      tick: w.tick,
      bodies: w.population.length,
      points,
      springs,
      trained,
      births: w.births,
      deaths: w.deaths,
      particles: w.state.particles.length,
      motes: w.dispersal.motes.length,
      fieldCells: w.fluid.size ** 2,
      elapsedMs: round(duration),
      meanMs: round(duration / ms.length),
      ticksPerSecond: round((ms.length * 1000) / duration),
      p50ms: q(0.5),
      p95ms: q(0.95),
      sampledStateSHA256: hash.digest('hex'),
      ...checkpoint,
    }),
  );
}
try {
  for (let i = 0; i < warmup; i++) await w.step();
  for (let i = 1; i <= ticks; i++) {
    const start = performance.now();
    await w.step();
    ms.push(performance.now() - start);
    if (i === ticks || (interval && i % interval === 0))
      report(i === ticks && values['hash-checkpoint'] ? await checkpointDigest() : undefined);
  }
} finally {
  w.dispose();
}
