import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import {
  WEAPON_RULES, isThorn, mutateWeapons, seedWeapons, setWeaponGenes, validWeaponGenes,
} from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { duplicateArm } from '../../sim-server/public/full-sim/js/engine/duplicateArm.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const genes = p => [p.fangAngle, p.thorn, p.venom];
const preset = { fangAngle: 1.3, thorn: true, venom: .7 };
const seeded = (seed, work) => withRandomSource(mulberry32(seed), work);

async function world(t, controller = 'neural', rules = WEAPON_RULES) {
  const w = await createBasin({ seed: 11, scale: 1, habitat: 'archipelago', rules, controller, gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('founders vary weapon geometry without changing earlier anatomy, surface traits or world draws', async t => {
  const before = await world(t, 'adaptive', WEAPON_RULES - 1);
  const after = await world(t, 'adaptive');
  assert.equal(before.checkpoint.rng.getState(), after.checkpoint.rng.getState());
  for (const b of after.population) {
    const prior = before.living.get(b.id);
    assert.deepEqual(b.blueprintPoints.map(({ fangAngle, thorn, venom, ...rest }) => rest), prior.blueprintPoints);
    assert.deepEqual(b.surfaceGenes, prior.surfaceGenes);
    assert.deepEqual(b.motionGene, prior.motionGene);
    assert.ok(b.massPoints.every(validWeaponGenes));
    assert.deepEqual(b.massPoints.map(genes), b.blueprintPoints.map(genes));
    assert.ok(prior.massPoints.every(p => p.thorn === undefined && p.fangAngle === undefined && p.venom === undefined));
  }
  const all = after.population.flatMap(b => b.massPoints);
  assert.ok(all.some(p => p.thorn && !isThorn(p)));
  const weapons = all.filter(p => p.nodeType === N.PREDATOR);
  assert.ok(weapons.some(isThorn) && weapons.some(p => !isThorn(p)));
  assert.ok(weapons.some(p => Math.abs(p.fangAngle) < .16));
  assert.ok(weapons.some(p => Math.abs(p.fangAngle) > Math.PI / 2));
});

test('bilateral expression reverses local angle, rotational copies preserve it and neither copies a toxin store', () => {
  const body = { id: 2, blueprintPoints: [17, -33, 49].map(frameSite => ({ frameSite })) };
  seedWeapons(body, 13);
  const [a, b, c] = body.blueprintPoints;
  assert.notEqual(a.fangAngle, 0);
  assert.deepEqual(genes(b), [-a.fangAngle, a.thorn, a.venom]);
  assert.deepEqual(genes(c), genes(a));
  assert.deepEqual(setWeaponGenes({}, { ...preset, venomStock: .5, venomLoad: .4, fangExtension: .2 }), preset);
  const hand = {
    blueprintPoints: [[0, 0], [6, 0], [3, 5], [4, 10]].map(([relX, relY], i) => ({
      ...preset, relX, relY, radius: 1, mass: 1, policyLocus: 'locus/5/' + i,
    })),
    blueprintSprings: [[0, 1], [0, 2], [1, 2], [2, 3]].map(([p1Index, p2Index]) => ({
      p1Index, p2Index, restLength: 5, damping: 2, stiffness: 135,
    })),
    growthGenome: { growthPlan: { branchDepthCap: 2, continuation: 1 } },
  };
  assert.ok(duplicateArm(hand, { GROWTH_MAX_POINTS_PER_CREATURE: 24, GROWTH_MIN_POINT_CLEARANCE_FACTOR: 1.4,
    NEW_SPRING_REST_LENGTH_MAX: 14 }, () => 0));
  assert.deepEqual(hand.blueprintPoints.map(p => p.fangAngle), [1.3, 1.3, 1.3, 1.3, -1.3, -1.3]);
});

test('a locus can mutate each trait independently and a turn wraps across the angular seam', () => {
  const bp = [0, 1, 2].map(() => ({ fangAngle: Math.PI - .1, thorn: false, venom: .9 }));
  const b = { blueprintPoints: bp, massPoints: structuredClone(bp) };
  mutateWeapons(b, 0, () => assert.fail('zero mutation must not sample'));
  const draws = [0, .75, .5, .9, .9, .9, 0, .9, .9, .9, 0, .9];
  mutateWeapons(b, .5, () => draws.shift());
  assert.equal(draws.length, 0);
  assert.ok(Math.abs(bp[0].fangAngle - (-Math.PI + .1)) < 1e-12);
  assert.deepEqual(bp.map(p => p.thorn), [false, true, false]);
  assert.deepEqual(bp.map(p => p.venom), [.9, .9, 1]);
  assert.deepEqual(b.massPoints, bp);
  for (const event of ['reproduce', 'fertilize']) {
    const seq = organismDraws(47)[event];
    const rng = seq(13, 17);
    const expected = [rng(), rng.toxin(), rng.retraction(), rng.resistance()];
    seq(13, 17);
    const first = rng.weapon();
    mutateWeapons(b, .5, rng.weapon);
    assert.deepEqual([rng(), rng.toxin(), rng.retraction(), rng.resistance()], expected);
    assert.equal(seq(13, 17).weapon(), first);
    assert.notEqual(seq(13, 18).weapon(), first);
  }
});

test('a pollen tract transfers the weapon into a dormant seed after donor removal', async t => {
  const w = await world(t), mother = w.population[2], initial = config.GLOBAL_MUTATION_RATE_MODIFIER;
  t.after(() => { config.GLOBAL_MUTATION_RATE_MODIFIER = initial; });
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  const donor = seeded(87, () => new SoftBody(w.state.nextSoftBodyId++, 300, 300, mother));
  donor.observation = structuredClone(mother.observation);
  assert.deepEqual(donor.massPoints.map(genes), mother.massPoints.map(genes));
  const locus = mother.blueprintPoints[1].policyLocus;
  assert.equal(mother.massPoints[1].nodeType, N.PREDATOR);
  for (const p of [donor.massPoints[1], donor.blueprintPoints[1]]) setWeaponGenes(p, preset);
  for (const b of [mother, donor]) {
    b.ticksSinceBirth = Math.ceil(.65 * b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.dispersalGenes = { ...mother.dispersalGenes, allocation: Number(b === donor), affinity: .4, tolerance: .2 };
  }
  const state = { ...w.state, softBodyPopulation: [donor, mother] };
  const draws = [0, .2, .2, .3, .1, .2, .5], random = mulberry32(412);
  const sys = createDispersal({ state, config, rng: () => draws.length ? draws.shift() : random() });
  sys.step(DT, 1);
  assert.equal(sys.motes[0].kind, 'pollen');
  state.softBodyPopulation.shift();
  Object.assign(sys.motes[0], { ...mother.massPoints[0].pos, vx: 0, vy: 0 });
  // Maternal frame, quantitative traits, then exactly one homologous site.
  const order = mother.blueprintPoints.map(p => p.policyLocus).sort();
  draws.push(.25, ...Array(9).fill(.5), .6, (order.indexOf(locus) + .5) / order.length);
  sys.step(DT, 1);
  assert.equal(sys.motes[0].kind, 'seed');
  const child = sys.motes[0].embryo;
  assert.equal(child.pollenParentId, donor.id);
  assert.deepEqual(child.alleleSource, { frame: mother.id, loci: [locus] });
  assert.deepEqual(genes(child.blueprintPoints[1]), genes(preset));
  assert.deepEqual(child.massPoints.map(genes), child.blueprintPoints.map(genes));
  assert.notDeepEqual(genes(mother.massPoints[1]), genes(preset));
});

test('a new thorn grows from a nonweapon anchor and the pending mirror reflects its angle', async t => {
  const w = await world(t), b = w.population[1];
  assert.ok(b.massPoints.every(p => p.nodeType !== N.PREDATOR));
  for (const p of [...b.massPoints, ...b.blueprintPoints]) setWeaponGenes(p, preset);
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
  assert.ok(seeded(14, () => b._attemptGrowthStep(DT)));
  const bud = b.maturation.active.point, reflected = b.maturation.pending[0].point;
  assert.ok(isThorn(bud) && isThorn(reflected));
  assert.deepEqual(genes(bud), genes(preset));
  assert.deepEqual(genes(reflected), [-1.3, true, .7]);
});

test('a passive spine has a local maintenance cost and cannot run a retraction motor', async t => {
  async function spend(thorn, retraction) {
    const w = await world(t, 'genetic'), b = w.living.get(2), p = b.massPoints[1];
    for (const q of [p, b.blueprintPoints[1]]) setWeaponGenes(q, { thorn, fangAngle: 0, venom: 0 });
    b.surfaceGenes.retraction = retraction;
    Object.assign(b.motionGene, { drive: .5, pulse: 0, touch: .5, sight: .5 });
    for (const e of b.eyeResponses) e.drive = e.steer = 0;
    w.step();
    return { energy: b.creatureEnergy, local: p.localReserve, cost: b.energyCostFromPredatorNodes,
      extension: p.fangExtension, actuation: b.energyCostFromActuationEvents };
  }
  const open = await spend(false, 0), thorn = await spend(true, 0);
  assert.deepEqual(await spend(true, 1), thorn);
  assert.equal(thorn.extension, undefined);
  assert.equal(open.actuation, thorn.actuation);
  assert.equal(open.cost, 0);
  assert.ok(thorn.cost > 0 && thorn.local < open.local);
  assert.ok(Math.abs(open.energy - thorn.energy - thorn.cost) < 1e-10);
});
