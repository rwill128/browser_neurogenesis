// One cold process per world. Hash the complete canonical state outside the
// timed interval so timing comparisons can reject altered initial conditions.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    root: { type: 'string', default: '.' },
    habitat: { type: 'string' },
    scale: { type: 'string', default: '4' },
    seed: { type: 'string', default: '1321' },
  },
});
const seed = Number(values.seed);
const scale = Number(values.scale);
const modulePath = (name) => pathToFileURL(resolve(values.root, 'sim-server/public/observatory', name));
const { createBasin, headlessScales, habitats } = await import(modulePath('world.mjs'));
const { checkpointBlocks } = await import(modulePath('checkpoints.mjs'));
if (!headlessScales.includes(scale) || !values.seed.trim() || seed !== seed >>> 0)
  throw new Error('Supply a supported --scale and an unsigned 32-bit --seed.');

const habitat = values.habitat ?? 'basin';
if (!Object.hasOwn(habitats, habitat)) throw new Error('Unknown habitat.');
const start = performance.now();
const world = await createBasin({ seed, scale, habitat, gpu: false });
try {
  const startupMs = performance.now() - start;
  const rssBytes = process.memoryUsage().rss;
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const block of checkpointBlocks(world)) {
    bytes += block.length;
    hash.update(block);
  }
  console.log(
    JSON.stringify({
      runtime: process.version,
      rules: world.rules,
      scale,
      habitat: world.habitat,
      seed,
      startupMs,
      rssBytes,
      bodies: world.population.length,
      regions: world.regions.areas.length,
      bytes,
      sha256: hash.digest('hex'),
    }),
  );
} finally {
  world.dispose();
}
