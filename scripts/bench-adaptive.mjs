// Same adaptive anatomy, heredity and worker schedule in every arm.
// Interventions are private to the experiment. No dropped ticks or reseeding.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';

async function study(reference, { ticks }) {
  const { createBasin } = await import('./observatory/world.mjs');
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { checkpointFrames } = await import('./observatory/checkpoints.mjs');
  const { activeModulation, neuronCount } = await import('./full-sim/js/classes/modulation.mjs');
  const { TRIAL } = await import('./full-sim/js/classes/trialControl.mjs');
  const { seed, habitat, scale, rules, controller } = reference;

  async function run(w, mode) {
    const control = { silenceModulation: mode === 'silent', freezeModulation: mode === 'frozen',
      noTransmission: mode === 'untransmitted' };
    const births = new Map();
    let next = 0, gains = 0, losses = 0, inherited = 0, changedLimit = 0;
    function register() {
      for (; next < w.state.nextSoftBodyId; next++) {
        const b = w.living.get(next);
        if (!b) continue;
        const m = b.modulation;
        if (!m || b.brain.brainNode) throw Error('Mixed controller population');
        if (mode !== 'ordinary') {
          b[TRIAL] = control;
          m[TRIAL] = control;
        }
        const neural = neuronCount(b) > 0;
        const parent = births.get(b.parentBodyId);
        if (parent && b.pollenParentId == null) {
          gains += Number(!parent.neural && neural);
          losses += Number(parent.neural && !neural);
          changedLimit += Number(parent.limit !== m.gene.reliance);
        }
        if (m.inherited) inherited++;
        births.set(b.id, { neural, limit: m.gene.reliance });
      }
    }
    if (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w, 2))) throw Error('No parallel WebGPU');
    register();
    const snapshots = [];
    for (;;) {
      if (w.tick % 600 === 0 || w.tick === ticks) {
        let active = 0, noNeurons = 0, updates = 0, samples = 0, influence = 0, limit = 0;
        for (const b of w.population) {
          const m = b.modulation;
          if (activeModulation(b)) { active++; limit += m.gene.reliance; }
          if (!neuronCount(b)) noNeurons++;
          updates += m.updates;
          samples += m.samples;
          influence += m.total;
        }
        if ((mode === 'silent' && influence) || (mode === 'frozen' && updates) ||
            (mode === 'untransmitted' && inherited)) throw Error('Failed intervention');
        snapshots.push({ tick: w.tick, living: w.population.length, births: w.births, deaths: w.deaths,
          generation: w.maxGeneration, active, noNeurons, meanLimit: limit / (active || 1),
          meanCorrection: influence / (samples || 1), samples, updates, inherited, gains, losses, changedLimit });
      }
      if (w.tick === ticks) break;
      w.step();
      await w.fluid.settled();
      if (!w.fluid.solver) throw Error('Lost WebGPU');
      register();
    }
    return { mode, snapshots };
  }
  const results = [];
  // Use one device at a time. A full opening state digest catches an
  // accidental difference even when all starting population counts match.
  let initial;
  for (const mode of ['ordinary', 'frozen', 'silent', 'untransmitted']) {
    const w = mode === 'ordinary' ? reference : await createBasin({ seed, scale, habitat, rules, controller });
    try {
      const bytes = await new Response(checkpointFrames(w)).arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).join('.');
      if (initial && initial !== hash) throw Error('Different initial states');
      initial = hash;
      results.push(await run(w, mode));
    } finally { w.dispose(); }
  }
  return results;
}

const { values } = parseArgs({ options: {
  seed: { type: 'string', default: '1321' }, scale: { type: 'string', default: '4' },
  habitat: { type: 'string', default: 'archipelago' }, ticks: { type: 'string', default: '2400' },
} });
for (const key of ['seed', 'scale', 'ticks']) {
  const n = Number(values[key]);
  if (!Number.isSafeInteger(n) || n < (key === 'seed' ? 0 : 1)) throw Error('Invalid --' + key);
  values[key] = n;
}
const host = await startChrome({ ...values, controller: 'adaptive' }, { intervene: study });
try {
  console.log(JSON.stringify({ ...values, rules: host.rules, results: await host.intervene(values) }));
} finally {
  await host.dispose();
}
