import { pollenDraws, tractDraws } from '../../sim-server/public/observatory/pollenDraws.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';
import {
  recordSource,
  validSource,
  TRACTS,
  roleMask,
  inspectCross,
} from '../../sim-server/public/observatory/alleleSource.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { restSeed, seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import {
  checkpointFrames,
  loadStream,
  saveStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';

const nd = (b) => b.brain.brainNode.neuronData;
const hash = async (w) => {
  const h = createHash('sha256');
  for await (const bytes of checkpointFrames(w)) h.update(bytes);
  return h.digest('hex');
};
const blob = (w) => new Response(saveStream(w)).blob();
const resume = (b) => loadStream(b.stream(), undefined, { gpu: false });
const cold = (m) => typeof Object.getOwnPropertyDescriptor(m, 'embryo').get === 'function';

// Deliberately constructed homologs. This verifies a source receipt and
// mechanics, not the prevalence or spontaneous occurrence of this cross.
async function setup(t, passesPolicy = true, rules = TRACTS) {
  const w = await createBasin({ scale: 1, rules, gpu: false, seed: 1321 });
  t.after(() => w.dispose());
  const prior = config.GLOBAL_MUTATION_RATE_MODIFIER;
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  try {
    const mother = w.population[0],
      gid = w.state.nextSoftBodyId++;
    const base = structuredClone(mother.exportBlueprint());
    Object.assign(base, { id: mother.id, lineageRootId: mother.id, shapeType: mother.shapeType });
    const locus = base.blueprintPoints[1].policyLocus;
    assert.equal(base.blueprintPoints[1].nodeType, 2);
    base.blueprintPoints[1].nodeType = 1;
    const father = withRandomSource(mulberry32(911), () => new SoftBody(gid, 300, 200, base));
    assert.equal(father.massPoints[1].nodeType, 1);
    father.observation = structuredClone(mother.observation);
    const state = { ...w.state, softBodyPopulation: [father, mother] };
    const input = nd(father).policyLayout.inputs.findIndex((s) => s.startsWith('organ/' + locus + '/1/'));
    assert.ok(input >= 0);
    nd(father).weightsIH[0][input] += 0.5;
    nd(father).hiddenState[0] = 0.85;
    nd(mother).biasesH[0] += 0.5;
    for (const b of state.softBodyPopulation) {
      b.ticksSinceBirth = Math.ceil(0.65 * b.effectiveReproductionCooldown);
      b.creatureEnergy = b.currentMaxEnergy;
      b.dispersalGenes = { allocation: +(b === father), affinity: 0.3, tolerance: 0.2, dormancy: 0.5 };
    }
    const draws = [0, 0.2, 0.2, 0.3, 0.1, passesPolicy ? 0.2 : 0.8, 0.5],
      rng = mulberry32(88);
    const sys = createDispersal({ state, config, rng: () => (draws.length ? draws.shift() : rng()) });
    sys.step(DT, 1);
    const [grain] = sys.motes;
    assert.equal(grain.passesPolicy, passesPolicy);
    state.softBodyPopulation.shift(); // no living pollen parent at germination
    Object.assign(grain, { ...mother.massPoints[0].pos, vx: 0, vy: 0 });
    // The real crossing operator receives a deterministic sequence for
    // the scaffold, eight quantitative traits, tract length and start.
    const order = base.blueprintPoints.map((p) => p.policyLocus).sort();
    draws.push(0.25, ...Array(8).fill(0.5));
    if (rules >= TRACTS) draws.push(0.6, (order.indexOf(locus) + 0.5) / order.length);
    sys.step(DT, 1);
    const [m] = sys.motes;
    assert.equal(m.kind, 'seed');
    assert.equal(cold(m), true);
    const child = decodeBody(seedFrame(m, encodeBody), {});
    assert.equal(child.pollenParentId, gid);
    assert.equal(child.parentBodyId, mother.id);
    assert.equal(child.policyParentId, passesPolicy ? gid : mother.id);
    assert.equal(mother.blueprintPoints[1].nodeType, 2);
    assert.equal(father.blueprintPoints[1].nodeType, 1);
    assert.equal(draws.length, 0);
    if (rules >= TRACTS) {
      assert.equal(child.massPoints[1].policyOrigin, locus);
      assert.equal(child.massPoints[1].nodeType, 1);
      const j = nd(child).policyLayout.inputs.indexOf(nd(father).policyLayout.inputs[input]);
      assert.ok(j >= 0);
      const difference = nd(child).weightsIH[0][j] - nd(child).innatePolicy.weightsIH[0][j];
      assert.equal(
        difference > 0,
        passesPolicy,
        'matched learned input comes only from the independently selected policy',
      );
      assert.ok(nd(child).hiddenState.every((v) => v === 0));
      assert.deepEqual(child.alleleSource, { frame: mother.id, loci: [locus], choices: [1, 2, 1] });
      assert.equal(roleMask(child), 1);
      assert.deepEqual(inspectCross(child).shared, [[1, 2, 1, 1]]);
      assert.equal(child.exportBlueprint().alleleSource, undefined);
      assert.equal(
        nd(child).policyLayout.inputs.some((s) => s.startsWith('organ/' + locus + '/2/')),
        false,
      );
    } else {
      assert.equal(child.alleleSource, undefined);
      assert.equal(child.massPoints[1].nodeType, 2);
    }
    // A free, lit emergence site in this tiny controlled fixture.
    Object.assign(m, { x: 300, y: 205, landed: true, readyAt: 0, settleAt: 0, vx: 0, vy: 0 });
    const nursery = createBirthSpace(config, state.fluidField.reefs);
    const center = child.getAveragePosition();
    let max = -1;
    for (let y = 50; y < 400; y += 25)
      for (let x = 50; x < 550; x += 25) {
        const f = state.fluidField,
          i = f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY));
        const quality = Math.min(state.lightField[i], state.nutrientField[i]);
        if (quality > max && nursery.canPlace(child, null, w.population, null, x - center.x, y - center.y)) {
          max = quality;
          Object.assign(m, { x, y });
        }
      }
    assert.ok(max > 0);
    w.dispersal.motes.push(m);
    return { w, child, m, mother, gid, locus };
  } finally {
    config.GLOBAL_MUTATION_RATE_MODIFIER = prior;
  }
}

test('live and dormant checkpoint round trips retain the source and exact physical continuation', async (t) => {
  const { w, child, m, gid } = await setup(t);
  const bytes = await blob(w),
    before = await hash(w);
  assert.ok(cold(m));
  const r = await resume(bytes);
  t.after(() => r.dispose());
  assert.equal(await hash(r), before);
  const [restored] = r.dispersal.motes;
  assert.ok(cold(restored));
  assert.deepEqual(seedFrame(restored, encodeBody), encodeBody(child));
  for (let i = 0; i < 3; i++) {
    w.step();
    r.step();
    assert.equal(await hash(w), await hash(r));
  }
  const born = r.population.find((b) => b.pollenParentId === gid);
  assert.ok(born, 'seed must have germinated');
  assert.deepEqual(born.alleleSource, child.alleleSource);
  assert.equal(born.massPoints[1].nodeType, 1);
  const again = await resume(await blob(r));
  t.after(() => again.dispose());
  assert.deepEqual(again.living.get(born.id).alleleSource, child.alleleSource);
  again.step();
  r.step();
  assert.equal(await hash(again), await hash(r));
  const direct = withRandomSource(mulberry32(521), () => new SoftBody(970, 300, 200, born));
  assert.equal(direct.alleleSource, undefined);
  assert.equal(direct.pollenParentId, undefined);
});

test('policy supplier can be the seed frame while a changed role comes from pollen', async (t) => {
  await setup(t, false);
});

test('legacy rules never draw for crossover or write an organ source', async (t) => {
  const { w } = await setup(t, true, TRACTS - 1);
  const r = await resume(await blob(w));
  t.after(() => r.dispose());
  w.step();
  r.step();
  assert.equal(await hash(w), await hash(r));
});

test('malformed dormant receipt is rejected on restore, including an absent receipt', async (t) => {
  const { w, child, locus } = await setup(t);
  for (const source of [
    undefined,
    { frame: 7, loci: [] },
    { frame: 0, loci: [locus, locus] },
    { frame: 0, loci: ['locus/0/88'] },
    { frame: 0, loci: [locus], choices: [1, 2, 1, 1, 3, 4] },
    { frame: 0, loci: [locus], choices: [1, 2, 11] },
  ]) {
    child.alleleSource = source;
    assert.equal(validSource(child, TRACTS), false);
    w.dispersal.motes[0] = restSeed({ ...w.dispersal.motes[0] }, child);
    await assert.rejects(resume(await blob(w)));
  }
});

test('receipt follows surviving named positions after remodeling, never newly allocated sites', () => {
  const [A, B, C] = ['locus/1/0', 'locus/1/1', 'locus/1/2'];
  const bp = (...keys) => keys.map((policyLocus) => ({ policyLocus }));
  const child = { id: -1, parentBodyId: 3, pollenParentId: 5, blueprintPoints: bp(null, C, A) };
  const from = (id) => ({ record: { id }, genome: { blueprintPoints: bp(A, B, C) } });
  recordSource(child, from(5), from(3), [A, B, C]);
  assert.deepEqual(child.alleleSource, { frame: 5, loci: [C, A] });
  assert.equal(validSource(child, TRACTS), true);
  assert.equal(validSource(child, TRACTS - 1), false);
  for (const loci of [[A, A], ['locus/1/4'], [null], [A, C]]) {
    child.alleleSource.loci = loci;
    assert.equal(validSource(child, TRACTS), false);
  }
});

test('tract size cannot shift mutation, placement, controller choice or other grains', () => {
  const seed = 7319,
    at = tractDraws(seed),
    f = organismDraws(seed);
  const sequence = (next, length = 6) => Array.from({ length }, () => next());
  const id = 21,
    tick = 143,
    word = 2 ** 32;
  const a = sequence(at(id, tick));
  const cases = [
    a,
    sequence(at(id + word, tick)),
    sequence(at(id, tick + word)),
    sequence(at(id, tick + 1)),
    sequence(pollenDraws(seed)(id, tick)),
    sequence(f.fertilize(id, tick)),
    sequence(tractDraws(seed + 1)(id, tick)),
  ];
  assert.equal(new Set(cases.map((v) => v.join(','))).size, cases.length);
  const draw = f.fertilize(id, tick),
    first = sequence(draw);
  const long = at(id, tick);
  sequence(long, 8192);
  assert.notDeepEqual(sequence(long), a);
  const next = sequence(draw);
  assert.deepEqual(sequence(f.fertilize(id, tick), 12), [...first, ...next]);
  assert.deepEqual(sequence(at(id, tick)), a);
});

test('either parent may supply a foot at a disputed locus in a tidal cross',()=>{
  const child={id:369,parentBodyId:316,pollenParentId:317,blueprintPoints:[{policyLocus:'locus/10/2'}]};
  for(const choices of [[0,10,2],[0,2,10]]){
    child.alleleSource={frame:316,loci:['locus/10/2'],choices};
    assert.equal(validSource(child,197),false);
    assert.equal(validSource(child,198),true);
    choices[1]=11;
    assert.equal(validSource(child,198),false);
  }
});
