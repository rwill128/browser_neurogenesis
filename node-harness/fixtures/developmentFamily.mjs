import assert from 'node:assert/strict';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
export function grow(b, rng, reefs) {
  const initial = b.massPoints.length;
  b.creatureEnergy = b.currentMaxEnergy;
  return withRandomSource(mulberry32(rng), () => {
    for (let i = 1; i <= 1100; i++) {
      b.absoluteAgeTicks = i;
      if (b._attemptGrowthStep(1 / 60, reefs ? { reefs } : null)) break;
    }
    return b.massPoints[initial];
  });
}
// This reduced fixture isolates expression and inheritance on stationary,
// initially fed scaffolds. Its synthetic trace is not a performance reward.
export function family(seed, mode) {
  return withDevelopmentFamily(() => exerciseFamily(seed, mode));
}

export function withDevelopmentFamily(work) {
  const previous = { ...config };
  try {
    configure();
    return work();
  } finally {
    for (const k of Object.keys(config)) if (!(k in previous)) delete config[k];
    Object.assign(config, previous);
  }
}

function configure() {
  Object.assign(config, {
    EVOLUTION_RULES: 24,
    TRANSMIT_LEARNING: true,
    RECURRENT_LEARNING: true,
    SENSORY_CONTROL: true,
    NUMERIC_POLICY_INPUTS: true,
    CONTRACTILE_SPRINGS: true,
    FORCE_ALL_SPRINGS_RIGID: false,
    GROWTH_MAX_POINTS_PER_CREATURE: 24,
    GROWTH_SIZE_COST_REFERENCE: 14,
    GROWTH_ENERGY_COST_SCALAR: 0.55,
    GROWTH_DISTANCE_MIN: 4,
    GROWTH_DISTANCE_MAX: 9,
    GROWTH_BASE_CHANCE_MIN: 0.0007,
    GROWTH_BASE_CHANCE_MAX: 0.004,
    GLOBAL_MUTATION_RATE_MODIFIER: 0,
    BODY_REPULSION_RADIUS_FACTOR: 1.65,
    WORLD_WIDTH: 600,
    WORLD_HEIGHT: 440,
  });
}

function exerciseFamily(seed, mode) {
  const a = withRandomSource(mulberry32(seed), () => new Founder(65, 300, 215));
  const instruction = a.growthGenome.growthProgram.find((g) => g.op === 'GROW');
  const site = instruction.site;
  site.fidelity = 1;
  const p = grow(a, seed + 3277);
  if (!p?.policyOrigin?.startsWith('dev/')) return null;
  const source = a.brain.brainNode.neuronData;
  const j = source.policyLayout.inputs.findIndex((k) => k.startsWith('organ/dev/'));
  assert(j >= 0);
  const key = source.policyLayout.inputs[j],
    base = source.innatePolicy.weightsIH[0][j];
  source.weightsIH[0][j] = base + 0.008;
  const b = withRandomSource(mulberry32(seed + 2308), () => new SoftBody(-1, 300, 215, a));
  assert.deepEqual(b.growthGenome.growthProgram.find((g) => g.op === 'GROW').site, site);
  assert.notEqual(b.growthGenome.growthProgram.find((g) => g.op === 'GROW').site, site);
  b.id = 77;
  setOrganLoci(b, true);
  const child = b.brain.brainNode?.neuronData;
  if (!child?.pendingGrowth?.inputs.has(key)) return null;
  assert(!child.policyLayout.inputs.includes(key));
  const stats = { seed, original: site.id, anchor: p.policyOrigin, ageA: a.absoluteAgeTicks };
  const bytes = encodeBody(b);
  source.weightsIH[0][j] += 0.2;
  if (mode === 'blocked') {
    let n = 0;
    const r = grow(b, seed + 420, {
      visible() {
        n++;
        return [{ x: 300, y: 215, radius: 1000 }];
      },
    });
    assert(!r);
    assert(n > 0);
    assert.equal(b.totalGrowthEnergySpent, 0);
    assert.equal(b.growthProgramState.siteUses.size, 0);
    assert(child.pendingGrowth.inputs.has(key));
    return { ...stats, n };
  }
  let q = grow(b, seed + 420);
  if (!q || q.policyOrigin !== p.policyOrigin || q.nodeType !== p.nodeType) return null;
  const k = child.policyLayout.inputs.indexOf(key);
  if (k < 0) return null;
  assert.equal(child.weightsIH[0][k], base + 0.25 * (base + 0.008 - base));
  assert.equal(child.innatePolicy.weightsIH[0][k], base);
  assert.equal(b.growthProgramState.siteUses.get(site.id), 1);
  assert(!child.pendingGrowth?.inputs.has(key));
  const reloaded = decodeBody(bytes, {});
  grow(reloaded, seed + 420);
  assert.deepEqual(encodeBody(reloaded), encodeBody(b));
  const after = decodeBody(encodeBody(b), {});
  assert.equal(after.growthProgramState.siteUses.get(site.id), 1);
  assert.equal(after.maturation.active.point, after.massPoints.at(-1));
  return { ...stats, ageB: b.absoluteAgeTicks, transferred: child.deferredTransfers };
}
