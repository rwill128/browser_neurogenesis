// Observe complete WebGPU worlds after each tick, without changing their inputs.
// Example: node scripts/bench-eyes.mjs --seed 1321,1322 --scale 4 --ticks 2400 --compare
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';

async function study(world, { ticks, compare }) {
  const { createBasin } = await import('./observatory/world.mjs');
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { inspectEyeResponses } = await import('./full-sim/js/classes/eyeResponses.mjs');
  const { NodeType } = await import('./full-sim/js/classes/constants.js');
  const { NODE_EVALUATED } = await import('./full-sim/js/classes/gripLatch.mjs');
  const { habitat, controller, seed, scale } = world;
  const counts = {
    eyes: new Set(), multiple: new Set(), mixedTargets: new Set(),
    differentDrive: new Set(), differentSteer: new Set(), changed: new Set(),
    distinctChanges: new Set(), simultaneous: new Set(), simultaneousMixed: new Set(),
    mixedFreshMotor: new Set(), mixedPositiveMotor: new Set(),
  };
  let decisions = 0, firstDecision, firstDistinct;
  const delta = (eye, i) => eye.learned[i] - (eye.inherited?.[i] ?? 0);
  const changed = eye => eye.learned?.some((_, i) => Math.abs(delta(eye, i)) > 1e-9);

  // Count an organism once per category over the whole run. A change
  // from birth is a weight update, not evidence that it helped the animal.
  function observe() {
    for (const b of world.population) {
      if (!b.numEyeNodes) continue;
      const eyes = inspectEyeResponses(b);
      if (!eyes) throw Error('Missing eye responses for #' + b.id);
      if (!eyes.length) continue; // Detached eyes have no live sensory channel.
      const { id } = b;
      counts.eyes.add(id);
      if (eyes.some(changed)) counts.changed.add(id);
      if (eyes.length < 2) continue;
      counts.multiple.add(id);
      const a = eyes[0];
      if (eyes.some(e => e.target !== a.target)) counts.mixedTargets.add(id);
      if (eyes.some(e => e.drive !== a.drive)) counts.differentDrive.add(id);
      if (eyes.some(e => e.steer !== a.steer)) counts.differentSteer.add(id);
      if (a.learned && eyes.some(e => e.learned?.some((_, i) => Math.abs(delta(a, i) - delta(e, i)) > 1e-9))) {
        counts.distinctChanges.add(id);
        firstDistinct ??= { id, tick: world.tick, eyes };
      }
      const seen = eyes.filter(e => e.signal > 0);
      if (seen.length < 2) continue;
      counts.simultaneous.add(id);
      if (!seen.some(e => e.target !== seen[0].target)) continue;
      counts.simultaneousMixed.add(id);
      // Held commands and a fresh grip on a jet are not new thrust decisions.
      const motors = b.massPoints.filter(p => (p.nodeType === NodeType.JET || p.nodeType === NodeType.SWIMMER) &&
        (p.__actuationEvaluatedThisTick & NODE_EVALUATED));
      if (!motors.length) continue;
      counts.mixedFreshMotor.add(id);
      if (motors.some(p => p.currentExertionLevel > 0)) counts.mixedPositiveMotor.add(id);
      decisions++;
      firstDecision ??= { id, tick: world.tick, eyes };
    }
  }

  // Rotate the order of ten-tick blocks. Count only step + GPU settlement
  // in the timing window. The two rules can produce different populations.
  const warmup = Math.min(120, Math.floor(ticks / 4));
  const runs = [{ w: world, ms: 0 }];
  try {
    if (compare) runs.push({ w: await createBasin({ habitat, controller, seed, scale, rules: 147 }), ms: 0 });
    for (const { w } of runs) {
      if (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w, 2))) throw Error('Parallel WebGPU required');
    }
    observe();
    for (let start = 0; start < ticks; start += 10) {
      for (const row of runs) {
        const { w } = row;
        while (w.tick < Math.min(ticks, start + 10)) {
          const before = performance.now();
          w.step();
          await w.fluid.settled();
          if (w.tick > warmup) row.ms += performance.now() - before;
          if (!w.fluid.solver) throw Error('Lost WebGPU');
          if (w === world) observe();
        }
      }
      runs.reverse();
    }
    return {
      seed, scale, habitat, controller, ticks, rules: world.rules, warmup,
      timing: runs.sort((a, b) => b.w.rules - a.w.rules).map(({ w, ms }) => ({
        rules: w.rules, ticksPerSecond: 1000 * (ticks - warmup) / ms,
        living: w.population.length, births: w.births, deaths: w.deaths })),
      unique: Object.fromEntries(Object.entries(counts).map(([key, ids]) => [key, ids.size])),
      mixedFreshMotorBodyTicks: decisions, firstDecision, firstDistinct,
    };
  } finally {
    for (const { w } of runs) w.dispose();
  }
}

const { values } = parseArgs({ options: {
  seed: { type: 'string', default: '1321' }, scale: { type: 'string', default: '4' },
  ticks: { type: 'string', default: '2400' }, compare: { type: 'boolean', default: false },
} });
const seeds = values.seed.split(',').map(Number), scale = Number(values.scale), ticks = Number(values.ticks);
if (!/^\d+(,\d+)*$/.test(values.seed) || !seeds.every(Number.isSafeInteger) ||
    ![4, 8, 12, 16, 24].includes(scale) || !Number.isSafeInteger(ticks) || ticks < 1)
  throw Error('Expected --seed 1321,1322 --scale 4 --ticks 2400 [--compare]');
for (const seed of seeds) {
  const host = await startChrome({ seed, scale, habitat: 'archipelago', controller: 'adaptive', spawnEyes: true }, { intervene: study });
  try {
    console.log(JSON.stringify(await host.intervene({ ticks, compare: values.compare })));
  } finally {
    await host.dispose();
  }
}
