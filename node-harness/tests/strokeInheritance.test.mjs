import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { restDonor, donorForCross, donorFrame } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { restSeed, seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { dormantDonors } from '../../sim-server/public/observatory/donor-state.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const rules = 79;
const dt = 1 / 60;
const run = (seed, work) => withRandomSource(mulberry32(seed), work);
const controller = (b) => b.brain.brainNode.neuronData;
const stroke = {
  enabled: true, reflect: true, order: 1, angle: 0, spread: 0.75, turn: 0.11, segments: 3,
  variant: 0, offset: 0, pitch: 7, width: 0.4, taper: 0.91, onset: 1, duration: 1,
};

// Isolate serial construction and policy remaps on a fed, asymmetric founder.
// Continue the real free mechanics without foraging, decisions or new rewards.
function finish(body) {
  return run(12354, () => {
    while (body.maturation && body.absoluteAgeTicks < 1200) {
      body.absoluteAgeTicks++;
      body._performPhysicalUpdates(dt, null, {});
      body._attemptGrowthStep(dt, null);
      assert.ok(!body.isUnstable);
    }
    assert.equal(body.maturation, null);
    return encodeBody(body);
  });
}

function build(body) {
  body.absoluteAgeTicks = 1;
  const start = body.massPoints.length;
  body.creatureEnergy = body.currentMaxEnergy;
  const energy = body.creatureEnergy;
  const chance = body.growthGenome.growthChancePerTick;
  body.growthGenome.growthChancePerTick = 1;
  assert.ok(run(8831, () => body._attemptGrowthStep(dt, null)));
  body.growthGenome.growthChancePerTick = chance;
  const { active, pending } = body.maturation;
  const origins = [active.point, ...pending.map((item) => item.point)].map((p) => p.policyOrigin);
  assert.equal(origins.length, 6);
  assert.equal(new Set(origins).size, 6);
  assert.equal(body.massPoints.length, start + 1);
  // Six buds and six seven-unit links at the saturated size multiplier.
  const paid = 0.55 * 4 * (6 * 6 + 6 * 2 + 42 * 0.03);
  assert.ok(Math.abs(energy - body.creatureEnergy - paid) < 1e-9);
  const resumed = decodeBody(encodeBody(body), {}, rules);
  assert.deepEqual(finish(body), finish(resumed));
  assert.equal(body.growthEventsCompleted, 1);
  assert.ok(Math.abs(body.totalGrowthEnergySpent - paid) < 1e-9);
  assert.ok(body.massPoints.length >= start + 3);
  return origins;
}

test('a paid stroke resumes exactly and a learned row follows its own later bud through direct and cold inheritance', () => {
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = rules;
    const parent = run(107, () => new Founder(9, 300, 215));
    const genome = parent.growthGenome;
    const first = genome.growthProgram[0];
    genome.growthProgram = [first];
    genome.growthStages = [];
    first.site.stroke = { ...stroke };
    first.site.fidelity = 1;
    genome.newNodeTypeWeights = [{ nodeType: NodeType.JET, weight: 1 }];
    genome.edgeTypeWeights = [{ type: 'soft', weight: 1 }];
    genome.growthPlan.bending = 0.55;
    genome.growthPlan.branchDepthCap = 3;
    const origins = build(parent);
    const source = controller(parent);
    const key = source.policyLayout.outputs.find((s) => s.startsWith(origins[2] + '/') && s.endsWith('/JET/0'));
    assert.ok(key);
    const row = source.policyLayout.outputs.indexOf(key);
    const base = source.innatePolicy.weightsHO[row][0];
    // A recognizable acquired residual tests delivery independently of fitness.
    source.weightsHO[row][0] = base + 0.125;
    const expected = base + 0.25 * (source.weightsHO[row][0] - base);
    const policy = snapshotPolicy(source);
    const blueprint = parent.exportBlueprint();
    blueprint.shapeType = parent.shapeType;
    const cold = restDonor({ genome: blueprint, record: { id: parent.id }, genes: {} });
    assert.ok(dormantDonors.has(cold));
    const donor = donorForCross(restDonor(decodeGamete(donorFrame(cold, encodeGamete))));
    assert.deepEqual(donor.genome.growthGenome.growthProgram[0].site.stroke, stroke);

    for (const pollen of [false, true]) {
      const embryo = run(559, () => new SoftBody(-1, 300, 215,
        pollen ? donor.genome : parent, false, pollen ? unpackPolicy(policy) : undefined));
      const held = restSeed({ kind: 'seed' }, embryo, rules);
      assert.ok(dormantSeeds.has(held));
      const child = decodeBody(seedFrame(held, encodeBody), {}, rules);
      child.id = 16;
      setOrganLoci(child, true);
      const gene = child.growthGenome.growthProgram[0].site.stroke;
      assert.notEqual(gene, first.site.stroke);
      assert.deepEqual(gene, stroke);
      assert.ok(!controller(child).policyLayout.outputs.includes(key));
      const deferred = controller(child).pendingGrowth.outputs.get(key);
      assert.equal(deferred[0], base);
      assert.equal(deferred[1], expected);
      assert.deepEqual(build(child), origins);
      const target = controller(child);
      const index = target.policyLayout.outputs.indexOf(key);
      assert.ok(index >= 0);
      assert.equal(target.innatePolicy.weightsHO[index][0], base);
      assert.equal(target.weightsHO[index][0], expected);
      assert.ok(!target.pendingGrowth?.outputs.has(key));
    }

    // Same drawing, program and role, but replace one inherited support.
    // Neither deferred storage nor the new output may claim its old address.
    const frame = donor.genome;
    const root = frame.blueprintPoints.find((bp) => bp.policyLocus === 'locus/9/9');
    assert.ok(key.includes(root.policyLocus));
    root.policyLocus = 'locus/19/9';
    const other = run(559, () => new SoftBody(-1, 300, 215, frame, false, unpackPolicy(policy)));
    other.id = 17;
    setOrganLoci(other, true);
    assert.ok(!controller(other).pendingGrowth?.outputs.has(key));
    const changed = build(other);
    assert.notEqual(changed[2], origins[2]);
    assert.equal(changed[1], origins[1]);
    const replaced = controller(other);
    assert.ok(!replaced.policyLayout.outputs.includes(key));
    const fresh = replaced.policyLayout.outputs.indexOf(changed[2] + key.slice(origins[2].length));
    assert.ok(fresh >= 0);
    assert.deepEqual(replaced.weightsHO[fresh], replaced.innatePolicy.weightsHO[fresh]);
  });
});

test('a checkpoint cannot smuggle an oversized stroke into a living program', async (t) => {
  const world = await createBasin({ seed: 7319, gpu: false, rules });
  t.after(() => world.dispose());
  const op = world.population[0].growthGenome.growthProgram.find((o) => o.site);
  op.site.stroke = { ...stroke, segments: 7 };
  await assert.rejects(loadFrames(checkpointFrames(world), undefined, { gpu: false }), /checkpoint/);
});
