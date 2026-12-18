// Compare the same established WebGPU population in two trusted source trees.
// Separate Chrome processes keep both worlds within the per-isolate heap limit.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const usage =
  'Usage: node scripts/bench-restored-worlds.mjs WORLD.ngz BASE [CANDIDATE] [--warmup 60] [--ticks 160] [--block 20]';

async function launch(root, resume) {
  const module = pathToFileURL(resolve(root, 'scripts/webgpu-world.mjs'));
  const { startChrome } = await import(module.href);
  return startChrome(
    { resume },
    {
      census: (w) => ({ tick: w.tick, living: w.population.length }),
      // The timer runs inside Chrome. It includes GPU completion but excludes
      // Playwright calls, context switches between runs and checkpoint I/O.
      intervene: async (w, n) => {
        const times = [];
        for (let i = 0; i < n; i++) {
          const start = performance.now();
          w.step();
          await w.fluid.settled();
          times.push(performance.now() - start);
          if (!w.fluid.solver) throw new Error('Lost WebGPU during comparison.');
        }
        return times;
      },
    },
  );
}

async function finish(world, samples) {
  let bytes = 0;
  const hash = createHash('sha256');
  for await (const part of world.stream(false)) {
    bytes += part.byteLength;
    hash.update(part);
  }
  const { tick, living } = await world.census();
  const n = samples.length;
  samples.sort((a, b) => a - b);
  return {
    tick,
    living,
    bytes,
    sha256: hash.digest('hex'),
    meanMs: samples.reduce((s, v) => s + v, 0) / n,
    medianMs: (samples[(n - 1) >> 1] + samples[n >> 1]) / 2,
    p95Ms: samples[Math.ceil(0.95 * n) - 1],
  };
}

export async function compareRestored(
  { resume, base, candidate = '.', warmup = 60, ticks = 160, block = 20 },
  open = launch,
) {
  if (
    !resume ||
    !base ||
    !Number.isSafeInteger(warmup) ||
    warmup < 0 ||
    !Number.isSafeInteger(ticks) ||
    ticks < 1 ||
    !Number.isSafeInteger(block) ||
    block < 1
  )
    throw new Error(usage);
  const worlds = [],
    samples = [[], []];
  try {
    for (const root of [base, candidate]) worlds.push(await open(root, resolve(resume)));
    const [a, b] = worlds;
    for (const k of ['tick', 'scale', 'rules', 'seed', 'bodyCount', 'backend']) {
      if (a[k] !== b[k]) throw new Error('Different starting worlds at ' + k);
    }
    // Reverse the order after matched blocks. A full training cycle then
    // samples both orders. Complete each pair before scheduling another.
    for (const measure of [false, true]) {
      const count = measure ? ticks : warmup;
      for (let i = 0; i < count; i += block) {
        const first = (i / block) % 2;
        for (const index of [first, 1 - first]) {
          const times = await worlds[index].intervene(Math.min(block, count - i));
          if (measure) samples[index].push(...times);
        }
      }
    }
    const baseline = await finish(a, samples[0]);
    const comparison = await finish(b, samples[1]);
    if (
      baseline.tick !== a.tick + warmup + ticks ||
      comparison.tick !== baseline.tick ||
      baseline.bytes !== comparison.bytes ||
      baseline.sha256 !== comparison.sha256
    )
      throw new Error('Final checkpoints differ or replay is incomplete. Discard timing.');
    return {
      start: a.tick,
      scale: a.scale,
      seed: a.seed,
      rules: a.rules,
      warmup,
      ticks,
      block,
      baseline,
      candidate: comparison,
    };
  } finally {
    await Promise.all(worlds.map((w) => w.dispose()));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      warmup: { type: 'string', default: '60' },
      ticks: { type: 'string', default: '160' },
      block: { type: 'string', default: '20' },
    },
  });
  if (positionals.length < 2 || positionals.length > 3) throw new Error(usage);
  const [resume, base, candidate] = positionals;
  const report = await compareRestored({
    resume,
    base,
    candidate,
    warmup: Number(values.warmup),
    ticks: Number(values.ticks),
    block: Number(values.block),
  });
  console.log(JSON.stringify(report, null, 2));
}
