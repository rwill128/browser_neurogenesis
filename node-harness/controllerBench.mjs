// Run with node node-harness/controllerBench.mjs [scale] [measured ticks].
// All actors use real organs, physics and learning. Hashing occurs after timing.
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { encodeBody } from '../sim-server/public/observatory/specimens.mjs';
import { Brain } from '../js/classes/Brain.js';

const scale = Number(process.argv[2] ?? 3);
const ticks = Number(process.argv[3] ?? 80);
if (!Number.isSafeInteger(ticks) || ticks < 1) throw new RangeError('Expected a positive integer tick count');
const world = await createBasin({ scale, seed: 1321, gpu: false });
const methods = process.env.CONTROLLER_PROFILE
  ? ['process', '_gatherBrainInputs', '_propagateBrainOutputs', '_applyBrainActionsToPoints',
    '_updateBrainTrainingBuffer', '_trainRecurrentPolicy']
  : ['process'];
const totals = {}, originals = {};
let calls = 0;
try {
  for (const name of methods) {
    const original = Brain.prototype[name];
    originals[name] = original;
    totals[name] = 0;
    Brain.prototype[name] = function(a, b, c, d) {
      const start = performance.now();
      const result = original.call(this, a, b, c, d);
      totals[name] += performance.now() - start;
      if (name === 'process') calls++;
      return result;
    };
  }
  for (let i = 0; i < 20; i++) world.step();
  calls = 0;
  for (const name of methods) totals[name] = 0;
  const start = performance.now();
  for (let i = 0; i < ticks; i++) world.step();
  const elapsed = performance.now() - start;
  const hash = createHash('sha256');
  for (const body of world.population) hash.update(encodeBody(body));
  const times = Object.fromEntries(methods.map(name => [name, +(1000 * totals[name] / calls).toFixed(3)]));
  console.log(JSON.stringify({ scale, ticks, calls, bodies: world.population.length,
    tickMs: +(elapsed / ticks).toFixed(3), microsecondsPerDecision: times,
    digest: hash.digest('hex') }));
} finally {
  for (const name of methods) Brain.prototype[name] = originals[name];
  world.dispose();
}
