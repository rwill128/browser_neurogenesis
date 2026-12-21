import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import {
  CLASP_RULES, CLASP_FIELDS, seedClaspGenes, setClaspGenes, sameClaspGenes, mutateClaspGenes, validClaspGenes,
} from '../../sim-server/public/full-sim/js/classes/claspGenes.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const genes = p => CLASP_FIELDS.map(key => p[key]);
const recipe = { adhesion: 1, permeability: 0, signature: .95, preference: .05,
  selectivity: .73, cleaning: .2, hardening: .5 };

async function basin(t, rules = CLASP_RULES) {
  const w = await createBasin({ seed: 11, scale: 1, habitat: 'archipelago', rules, gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('initial tissues vary independently of weapons, body plan, ancestry and the main draw stream', async t => {
  const prior = await basin(t, 154);
  const w = await basin(t);
  assert.equal(w.checkpoint.rng.getState(), prior.checkpoint.rng.getState());
  const combinations = new Set();
  for (const b of w.population) {
    const old = prior.living.get(b.id);
    const original = structuredClone(b.blueprintPoints);
    for (const p of original) for (const key of CLASP_FIELDS) delete p[key];
    assert.deepEqual(original, old.blueprintPoints);
    assert.deepEqual(b.massPoints.map(genes), b.blueprintPoints.map(genes));
    for (const p of b.massPoints) {
      assert.ok(validClaspGenes(p));
      combinations.add(Number(p.adhesion > 0) + 2 * Number(p.permeability > 0));
    }
    for (const p of old.massPoints) {
      assert.ok(CLASP_FIELDS.every(key => !Object.hasOwn(p, key)));
      assert.ok(!Object.hasOwn(p, 'reactionArmor'));
    }
  }
  assert.equal(combinations.size, 4);
  const pattern = { id: 2, blueprintPoints: [17, -33, 49].map(frameSite => ({ frameSite })) };
  seedClaspGenes(pattern, 123);
  assert.ok(pattern.blueprintPoints.every(p => sameClaspGenes(p, pattern.blueprintPoints[0])));
});

test('a single allele can reopen or seal a pore without changing adhesion, and markers wrap at the seam', () => {
  const plan = CLASP_FIELDS.map(() => ({ ...recipe }));
  const b = { blueprintPoints: plan, massPoints: structuredClone(plan) };
  mutateClaspGenes(b, 0, () => assert.fail('Mutation disabled'));
  const draws = [];
  for (const field of CLASP_FIELDS) for (const key of CLASP_FIELDS) {
    if (key === field) draws.push(0, ['signature', 'permeability'].includes(field) ? .9 : .1, .5);
    else draws.push(.9);
  }
  mutateClaspGenes(b, 1, () => draws.shift());
  assert.equal(draws.length, 0);
  assert.deepEqual(b.massPoints, plan);
  for (const [i, p] of plan.entries()) {
    assert.deepEqual(CLASP_FIELDS.filter(k => p[k] !== recipe[k]), [CLASP_FIELDS[i]]);
    assert.ok(validClaspGenes(p));
  }
  assert.ok(plan[1].permeability > 0 && plan[2].signature < .2 && plan[3].preference > .8);
  mutateClaspGenes(b, 3, () => 0);
  assert.ok(b.massPoints.every(p => !p.adhesion && !p.permeability && !p.cleaning && !p.hardening));
  for (const phase of ['reproduce', 'fertilize']) {
    const sequence = organismDraws(123)[phase], first = sequence(2, 301);
    const expected = [first(), first.weapon(), first.motion(), first.chemistry()];
    const rng = sequence(2, 301), sample = rng.clasp();
    mutateClaspGenes(b, .6, rng.clasp);
    assert.deepEqual([rng(), rng.weapon(), rng.motion(), rng.chemistry()], expected);
    assert.equal(sequence(2, 301).clasp(), sample);
    assert.notEqual(sequence(2, 302).clasp(), sample);
  }
});

test('a surface passes through a homologous tract in pollen and a dormant seed without acquired armor', async t => {
  const w = await basin(t), mother = w.population[2], original = config.GLOBAL_MUTATION_RATE_MODIFIER;
  t.after(() => { config.GLOBAL_MUTATION_RATE_MODIFIER = original; });
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  mother.massPoints[1].reactionArmor = .7;
  const donor = withRandomSource(mulberry32(87), () => new SoftBody(w.state.nextSoftBodyId++, 300, 300, mother));
  donor.observation = structuredClone(mother.observation);
  assert.deepEqual(donor.massPoints.map(genes), mother.massPoints.map(genes));
  assert.ok(donor.massPoints.every(p => p.reactionArmor === undefined));
  const locus = mother.blueprintPoints[1].policyLocus;
  for (const p of [donor.massPoints[1], donor.blueprintPoints[1]]) setClaspGenes(p, recipe);
  donor.massPoints[1].reactionArmor = .35;
  for (const b of [mother, donor]) {
    b.ticksSinceBirth = Math.ceil(.65 * b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.dispersalGenes = { ...mother.dispersalGenes, allocation: Number(b === donor), affinity: .4, tolerance: .2 };
  }
  const state = { ...w.state, softBodyPopulation: [donor, mother] };
  const draws = [0, .2, .2, .3, .1, .2, .5], random = mulberry32(412);
  const sys = createDispersal({ state, config, rng: () => draws.length ? draws.shift() : random() });
  sys.step(DT, 1);
  const [pollen] = sys.motes;
  assert.equal(pollen.kind, 'pollen');
  const frame = encodeGamete(pollen.donor);
  assert.throws(() => decodeGamete(frame, 154), /Invalid/);
  const plan = decodeGamete(frame, CLASP_RULES).genome.blueprintPoints;
  assert.ok(sameClaspGenes(plan[1], recipe));
  assert.ok(plan.every(p => p.reactionArmor === undefined));
  state.softBodyPopulation.shift();
  Object.assign(pollen, { ...mother.massPoints[0].pos, vx: 0, vy: 0 });
  const order = mother.blueprintPoints.map(p => p.policyLocus).sort();
  draws.push(.25, ...Array(9).fill(.5), .6, (order.indexOf(locus) + .5) / order.length);
  sys.step(DT, 1);
  assert.equal(sys.motes[0].kind, 'seed');
  const child = sys.motes[0].embryo;
  assert.deepEqual(child.alleleSource, { frame: mother.id, loci: [locus] });
  assert.deepEqual(child.massPoints.map(genes), child.blueprintPoints.map(genes));
  assert.ok(sameClaspGenes(child.massPoints[1], recipe));
  assert.ok(child.massPoints.every(p => p.reactionArmor === undefined));
  assert.ok(!sameClaspGenes(mother.massPoints[1], recipe));
});

test('postnatal growth and its pending mirror copy the recipe while leaving the current armor behind', async t => {
  const w = await basin(t), b = w.population[1];
  for (const p of [...b.massPoints, ...b.blueprintPoints]) setClaspGenes(p, recipe);
  for (const p of b.massPoints) p.reactionArmor = .5;
  Object.assign(b.growthGenome, {
    growthStages: [], growthProgram: [{ op: 'GROW' }], growthChancePerTick: 1,
    growthPlan: { symmetryMode: 'bilateral', symmetryCoupling: 1, appendageBias: 1,
      branchDepthCap: 3, bend: 0, extension: 1, taper: .94, continuation: 1 },
    nodesPerGrowthWeights: [{ count: 3, weight: 1 }],
    distanceRangeWeights: [{ min: 6, max: 9, key: 'near', weight: 1 }],
    edgeTypeWeights: [{ weight: 1, type: 'soft' }],
    newNodeTypeWeights: [{ nodeType: N.PREDATOR, weight: 1 }],
  });
  b.creatureEnergy = b.currentMaxEnergy;
  b.growthCooldownRemaining = 0;
  for (const s of b.springs) { s.isRigid = false; s.contractility = .16; }
  assert.ok(withRandomSource(mulberry32(14), () => b._attemptGrowthStep(DT)));
  for (const item of [b.maturation.active, b.maturation.pending[0]]) {
    assert.ok(sameClaspGenes(item.point, recipe));
    assert.equal(item.point.reactionArmor, undefined);
  }
});

test('current armor and site recipes restore exactly, rejecting incomplete, misplaced or inconsistent alleles', async t => {
  const w = await basin(t), b = w.living.get(4), p = b.massPoints[2], site = b.blueprintPoints[2];
  setClaspGenes(site, recipe);
  setClaspGenes(p, recipe);
  p.reactionArmor = .45;
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.equal(copy.living.get(4).massPoints[2].reactionArmor, .45);
  assert.equal(await digest(copy), await digest(w));
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  assert.throws(() => read(154), /Invalid/);
  assert.deepEqual(encodeBody(read()), encodeBody(b));
  for (const key of CLASP_FIELDS) {
    const old = p[key];
    p[key] = 1 - old;
    if (p[key] === old) p[key] = .25;
    assert.throws(() => read(), /Invalid/);
    delete p[key];
    assert.throws(() => read(CLASP_RULES), /Invalid/);
    p[key] = old;
  }
  for (const value of [-.1, .51, 1.1, Infinity, '1', null]) {
    p.reactionArmor = value;
    assert.throws(() => read(), /Invalid/);
  }
  p.reactionArmor = .45;
  site.reactionArmor = 0;
  assert.throws(() => read(), /Invalid/);
  delete site.reactionArmor;
  assert.ok(read(CLASP_RULES));
});

test('cold pollen must match its living donor and an embryo cannot carry a parental reaction', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [7,3]) {
    const b = w.living.get(id);
    Object.assign(b.dispersalGenes,{ affinity:.3, allocation:Number(id===7), mobilization:1 });
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
  }
  w.step();
  const [m] = w.dispersal.motes;
  assert.equal(m.kind,'pollen');
  Object.assign(m, { ...w.living.get(3).massPoints[1].pos, vx:0, vy:0 });
  const plan = m.donor.genome.blueprintPoints[0], saved = plan.adhesion;
  const reload = () => loadFrames(checkpointFrames(w), undefined, { gpu:false });
  plan.adhesion = saved === 0 ? .5 : 0;
  await assert.rejects(reload(), /Invalid/);
  plan.adhesion = saved;
  for (const key of ['adhesion', 'reactionArmor']) {
    m[key] = 0;
    await assert.rejects(reload(), /Invalid/);
    delete m[key];
  }
  const copy = await reload();
  t.after(() => copy.dispose());
  w.step();
  copy.step();
  assert.equal(await digest(w), await digest(copy));
  const [seed] = w.dispersal.motes;
  assert.equal(seed.kind,'seed');
  assert.ok(seed.embryo.blueprintPoints.every(validClaspGenes));
  seed.embryo.massPoints[0].reactionArmor = 0;
  await assert.rejects(reload(), /Invalid/);
});
