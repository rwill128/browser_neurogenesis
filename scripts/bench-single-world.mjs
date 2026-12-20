// Compare schedules in the same Chrome process, one complete world at a time.
// All measurements include water, transport, worker messaging and publication.
// Each variant has its own population and fluid device, never a shared step.
import { startChrome } from './webgpu-world.mjs';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';

async function trial(reference, { resume, modes, ticks, warmup, block }) {
  const { createBasin } = await import('./observatory/world.mjs');
  const { loadStream, checkpointFrames } = await import('./observatory/checkpoints.mjs');
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { habitat, scale, seed, rules } = reference;
  const worlds = [reference];
  const rows = modes.map(mode => ({ mode, times: [], waits: [], blocks: [] }));

  // Compare actual bytes with bounded memory. A mismatch invalidates timing.
  async function compare(other, mode) {
    const a = checkpointFrames(reference).getReader(), b = checkpointFrames(other).getReader();
    let bytes = 0;
    for (;;) {
      const left = await a.read(), right = await b.read();
      if (left.done && right.done) return bytes;
      if (left.done || right.done || left.value.length !== right.value.length)
        throw Error(mode + ' changed checkpoint layout after byte ' + bytes);
      const x = left.value, y = right.value;
      for (let i = 0; i < x.length; i++)
        if (x[i] !== y[i]) throw Error(mode + ' differs at tick ' + other.tick + ', byte ' + (bytes + i));
      bytes += x.length;
    }
  }
  async function advance(index, count, record) {
    const w = worlds[index], row = rows[index], start = performance.now();
    for (let i = 0; i < count; i++) {
      const a = performance.now();
      w.step();
      const b = performance.now();
      await w.fluid.settled();
      const c = performance.now();
      if (!w.fluid.solver) throw Error('Lost WebGPU at tick ' + w.tick);
      if (record) {
        row.times.push(c - a);
        row.waits.push(c - b);
      }
    }
    if (record) row.blocks.push(performance.now() - start);
  }
  try {
    for (const mode of modes.slice(1)) {
      const w = resume ? await loadStream((await fetch('resume')).body)
        : await createBasin({ seed, habitat, rules, scale, controller: reference.controller, gpu: true });
      worlds.push(w);
      if (!w.fluid.solver) throw Error('Missing hardware WebGPU');
      if (mode[0] === 'w' && !(await enableParallelFlow(w))) throw Error('No water worker');
      const lanes = Number(mode.slice(1));
      if (lanes && !(await enableParallelDrift(w, lanes))) throw Error('No drift workers');
    }
    for (const timed of [false, true]) {
      const limit = timed ? ticks : warmup;
      for (let t = 0, round = 0; t < limit; t += block, round++) {
        // Rotate which world runs first. Each receives exactly the same ticks.
        for (let j = 0; j < modes.length; j++)
          await advance((round + j) % modes.length, Math.min(block, limit - t), timed);
      }
    }
    const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
    const totals = [];
    for (const [index, { mode, times, waits, blocks }] of rows.entries()) {
      const w = worlds[index];
      times.sort((a, b) => a - b);
      const ms = blocks.reduce((s, x) => s + x, 0) / ticks;
      // The live worker count drops to zero at dispose(), before Playwright
      // serializes the returned result. Freeze it while the world is active.
      const stats = w.state.drift && { ...w.state.drift.stats };
      if (stats && (!stats.predicted || stats.workers !== Number(mode.slice(1))))
        throw Error('Requested particle workers did not complete the comparison');
      totals.push({ mode, ms, tps: 1000 / ms, median: times[ticks >> 1], p95: times[Math.ceil(.95*ticks)-1],
        wait: mean(waits), stats, blocks, bytesCompared: index ? await compare(w, mode) : undefined });
    }
    return { habitat, seed, rules, scale, tick: reference.tick, living: reference.population.length,
      particles: reference.state.particles.length, warmup, ticks, block, totals };
  } finally {
    for (const w of worlds.slice(1)) w.dispose();
  }
}

const { values } = parseArgs({ options: {
  resume: { type: 'string' },
  controller: { type: 'string' },
  expected: { type: 'string' },
  habitat: { type: 'string', default: 'archipelago' },
  seed: { type: 'string', default: '1321' },
  scale: { type: 'string', default: '4' },
  warmup: { type: 'string', default: '80' },
  ticks: { type: 'string', default: '200' },
  block: { type: 'string', default: '10' },
  modes: { type: 'string', default: 'w2' },
} });
const { resume, habitat, expected, controller } = values;
if (controller && resume) throw Error('Use the controller from the checkpoint when resuming.');
const [seed, scale, warmup, ticks, block] = ['seed', 'scale', 'warmup', 'ticks', 'block'].map(key => Number(values[key]));
const modes = ['original', ...values.modes.split(',')];
if (![seed, scale, warmup, ticks, block].every(Number.isSafeInteger) || scale < 1 || warmup < 0 ||
    ticks < 1 || block < 1 || modes.slice(1).some(s => !/^[dw]([0-9]|1[0-6])$/.test(s)) ||
    (expected !== undefined && !/^[a-f0-9]{64}$/.test(expected)))
  throw Error('Use --resume SAVE.ngz or --habitat archipelago --scale 4 --seed 1321, then --modes w0,d2,w2 --warmup 80 --ticks 200 --block 10 [--expected SHA256]');
const w = await startChrome({ resume, seed, habitat, scale, controller }, { intervene: trial });
try {
  const result = await w.intervene({ resume: !!resume, modes, warmup, ticks, block });
  if (expected) {
    // The browser has already checked each candidate byte against the
    // reference. Also check that reference against a prior build's archive.
    const hash = createHash('sha256');
    for await (const part of w.stream(false)) hash.update(part);
    result.sha256 = hash.digest('hex');
    if (result.sha256 !== expected) throw Error('Prior checkpoint differs at tick ' + result.tick + '. Discard timing.');
  }
  console.log(JSON.stringify({ adapter: w.adapter, controller: w.controller, start: w.tick, ...result }));
} finally {
  await w.dispose();
}
