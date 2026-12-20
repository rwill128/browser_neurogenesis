import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { validCommandColumns, validCommands } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { TRACE_RULES, TRACE_SLOT } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { ORGAN_INPUTS, sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { MEMBRANE, RAY_DYE, coreColumns, createTemporal, temporalColumns } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { grow, withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';

const data = body => body.brain.brainNode.neuronData;
const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, {gpu:false, captureReview});
async function basin(t, seed = 5417, rules = TRACE_RULES) {
  const w = await createBasin({seed, rules, scale:1, habitat:'archipelago', gpu:false});
  t.after(() => w.dispose());
  return w;
}

test('trace receptors preserve other founder draws, eye pigments and unrelated policy columns', async t => {
  const old = await basin(t, 5417, 130), w = await basin(t);
  const founder = mulberry32(w.seed ^ 0x54524345);
  assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
  for (const b of w.population) {
    const prior = old.living.get(b.id), {chemoreception, ...other} = b.surfaceGenes;
    assert.equal(chemoreception, founder());
    assert.deepEqual(prior.surfaceGenes, other);
    assert.deepEqual(prior.dispersalGenes, b.dispersalGenes);
    assert.deepEqual(prior.temporalGene, b.temporalGene);
    const d = data(b), l = d.policyLayout, previous = data(prior);
    assert.ok(validCommands(b, 131) && validCommands(prior, 130));
    assert.ok(!validCommands(b, 130) && !validCommands(prior, 131));
    const core = new Set(coreColumns(l));
    const history = mask => new Set(temporalColumns(l, {...b.temporalGene, mask}));
    const chemical = history(MEMBRANE), vision = history(RAY_DYE);
    const names = previous.policyLayout.inputs.slice(), zero = [];
    for (const [i, p] of b.massPoints.entries()) {
      const j = names.length - (b.massPoints.length - i) * ORGAN_INPUTS + TRACE_SLOT;
      const eye = p.nodeType === N.EYE;
      assert.ok(names[j].endsWith('/Target G'));
      assert.ok(core.has(j));
      assert.equal(chemical.has(j), !eye);
      assert.equal(chemical.has(j-1), !eye);
      assert.equal(vision.has(j), eye);
      if (!eye) {
        names[j] = 'organ/' + p.policyOrigin + '/' + p.nodeType + '/Food trace';
        zero.push(j);
      }
    }
    assert.deepEqual(l.inputs, names);
    for (const [h, row] of previous.weightsIH.entries()) {
      const expected = row.slice();
      for (const j of zero) expected[j] = 0;
      assert.deepEqual(d.weightsIH[h], expected);
      assert.deepEqual(d.innatePolicy.weightsIH[h], expected);
    }
  }
});

test('the density allele assorts and mutates independently of direct and sexual birth draws', async t => {
  const w = await basin(t), [a,b] = w.population;
  a.surfaceGenes.chemoreception = 0;
  b.surfaceGenes.chemoreception = 1;
  const bases = new Set(), draws = organismDraws(w.seed);
  for (const channel of [draws.reproduce, draws.fertilize]) {
    const donor = channel === draws.fertilize ? b : null;
    const others = d => [d(), d.membrane(), d.directionality(), d.recycling(), d.coreInputs()];
    for (let tick=1; tick<=32; tick++) {
      const d = channel(7,tick), from = donor && d.trace() < .5 ? 1 : 0;
      const expected = from + (d.trace()-d.trace()) * .09 * (w.controls.mutation / 100);
      if (donor) bases.add(from + '/' + (d.packing() < .5));
      assert.deepEqual(others(d), others(channel(7,tick)));
      const child = {};
      w.dispersal.inherit(child, a, donor, channel(7,tick));
      assert.equal(child.surfaceGenes.chemoreception, Math.max(0, Math.min(1, expected)));
    }
  }
  assert.equal(bases.size, 4);
});

test('a non-eye reads local scent through its coating, independently of light, dye and age', async t => {
  const w = await basin(t), b = w.living.get(3), f = w.fluid;
  const p = {nodeType:N.EATER, pos:{x:.5*f.scaleX,y:.5*f.scaleY}, ageTicks:0};
  const read = () => sampleOrganSenses(b,p,f,w.state.lightField,[],0,0);
  b.surfaceGenes.chemoreception = .5;
  w.state.lightField[0] = 1;
  f.foodTrace[0] = .25;
  const bare = read();
  assert.equal(bare[4], .125 / (.012 + .125));
  p.ageTicks = 700;
  w.state.lightField[0] = 0;
  f.densityG[0] = 255;
  b.nutrientField[0] = 0;
  assert.equal(read()[4], bare[4]);
  assert.equal(read()[3], 0);
  p.shell = 1;
  const bound = .125 * (1-.8);
  assert.equal(read()[4], bound / (.012 + bound));
  b.surfaceGenes.chemoreception = 0;
  assert.equal(read()[4], 0);
  Object.assign(p, {nodeType:N.EYE, seesTarget:true, eyeDyeIndex:0, eyeTransmission:.625});
  assert.equal(read()[4], .625);
  b.surfaceGenes.chemoreception = 1;
  f.foodTrace[0] = 1;
  assert.equal(read()[4], .625);
});

function offspring(parent, policy) {
  const child = withRandomSource(mulberry32(2314), () => new SoftBody(-1, 300, 215, parent, false, policy));
  child.id = 77;
  setOrganLoci(child, true);
  return child;
}

test('an ordinary food trace trains neutral weights, partially transmitted without a sensory history', async t => {
  const w = await basin(t), b = w.living.get(3), d = data(b);
  const name = 'organ/locus/3/1/3/Food trace';
  const j = d.policyLayout.inputs.indexOf(name), slot = d.temporal.slots.indexOf(j);
  assert.ok(j >= 0 && slot >= 0);
  assert.equal(d.temporal.weights[slot], 0);
  while (w.tick < 4) w.step();
  assert.equal(d.pendingState[j], 0);
  w.step();
  assert.ok(d.pendingState[j] > 0 && d.pendingState[j] < 1);
  while (w.tick < 24) w.step();
  assert.ok(d.learningUpdates > 0 && d.weightsIH[0][j] && d.temporal.weights[slot]);
  assert.equal(d.innatePolicy.weightsIH[0][j], 0);
  const mutation = config.GLOBAL_MUTATION_RATE_MODIFIER;
  try {
    config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
    for (const via of [undefined, unpackPolicy(snapshotPolicy(d))]) {
      const child = offspring(b, via), nd = data(child);
      const col = nd.policyLayout.inputs.indexOf(name), s = nd.temporal.slots.indexOf(col);
      assert.ok(col >= 0 && s >= 0);
      assert.equal(nd.innatePolicy.weightsIH[0][col], 0);
      assert.equal(nd.weightsIH[0][col], child.temporalGene.keepCore * d.weightsIH[0][j]);
      assert.equal(nd.temporal.weights[s], child.temporalGene.keepDirect * d.temporal.weights[slot]);
      assert.equal(nd.temporal.received[s], nd.temporal.weights[s]);
      assert.equal(nd.temporal.senses[s], 0);
      assert.equal(nd.pendingState, null);
      assert.ok(nd.temporal.trace.every(x => x === 0));
    }
  } finally { config.GLOBAL_MUTATION_RATE_MODIFIER = mutation; }
});

test('a new organ starts neutral and its learned links wait for the same material in a descendant', () =>
  withDevelopmentFamily(() => {
    config.EVOLUTION_RULES = TRACE_RULES;
    const b = withRandomSource(mulberry32(6), () => new Founder(65,300,215));
    b.growthGenome.growthProgram.find(g => g.op === 'GROW').site.fidelity = 1;
    const d = data(b);
    Object.assign(b.temporalGene, {mask:MEMBRANE, mix:0});
    d.temporal = createTemporal(d.policyLayout,b.temporalGene,{recordReceipt:true});
    const prior = d.policyLayout.inputs.find(k => k.endsWith('/Food trace'));
    d.weightsIH[0][d.policyLayout.inputs.indexOf(prior)] = .125;
    const p = grow(b,3283);
    assert.ok(p.policyOrigin.startsWith('dev/') && p.nodeType !== N.EYE);
    assert.equal(d.weightsIH[0][d.policyLayout.inputs.indexOf(prior)], .125);
    const key = 'organ/' + p.policyOrigin + '/' + p.nodeType + '/Food trace';
    const j = d.policyLayout.inputs.indexOf(key), slot = d.temporal.slots.indexOf(j);
    assert.ok(slot >= 0 && d.weightsIH.every(row => row[j] === 0));
    d.weightsIH[0][j] = .5;
    d.temporal.weights[slot] = .375;
    const child = decodeBody(encodeBody(offspring(b)), {}), next = data(child);
    assert.ok(next.pendingGrowth.inputs.has(key) && !next.policyLayout.inputs.includes(key));
    assert.equal(grow(child,426).policyOrigin, p.policyOrigin);
    const col = next.policyLayout.inputs.indexOf(key);
    assert.equal(next.weightsIH[0][col], child.temporalGene.keepCore * .5);
    assert.equal(next.temporal.weights[next.temporal.slots.indexOf(col)], child.temporalGene.keepDirect * .375);
    assert.ok(!next.pendingGrowth?.inputs.has(key));
  }));

test('direct offspring inherit their own recipe at admission, with no pending observation', async t => {
  const w = await basin(t,11);
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.step();
  const children = w.population.filter(b => b.generation === 1 && b.pollenParentId == null);
  assert.ok(children.length);
  for (const b of children) {
    const parent = w.living.get(b.parentBodyId);
    assert.notEqual(b.surfaceGenes, parent.surfaceGenes);
    assert.equal(b.surfaceGenes.chemoreception, parent.surfaceGenes.chemoreception);
    assert.equal(data(b).pendingState, null);
    assert.ok(validCommands(b, 131));
  }
});

test('a real pollen allele survives storage, crosses into a different frame and is fixed before germination', async t => {
  const w = await basin(t,11);
  w.controls.mutation = 0;
  // Set parental readiness and contact geometry. Let the engine release,
  // fertilize, store the embryo and admit it to a suitable clearing.
  for (const id of [7,3]) {
    const b = w.living.get(id);
    b.surfaceGenes.chemoreception = Number(id === 7);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = .3;
    b.dispersalGenes.allocation = Number(id === 7);
  }
  w.step();
  const [m] = w.dispersal.motes;
  assert.equal(m.kind, 'pollen');
  assert.equal(m.donor.record.id, 7);
  const template = m.policy.template;
  assert.ok(validCommandColumns(template,true,undefined,131));
  assert.ok(!validCommandColumns(template,true,undefined,130));
  const col = template.inputs.findIndex(k => k.endsWith('/Food trace'));
  const eye = template.inputs.findIndex(k => k.endsWith('/Target G'));
  assert.ok(col >= 0 && eye >= 0);
  [template.inputs[col],template.inputs[eye]] = [template.inputs[eye],template.inputs[col]];
  assert.ok(!validCommandColumns(template,true));
  assert.ok(!validCommandColumns(template,true,undefined,131));
  [template.inputs[col],template.inputs[eye]] = [template.inputs[eye],template.inputs[col]];
  const donor = m.donor.genome.surfaceGenes;
  assert.equal(donor.chemoreception, 1);
  donor.chemoreception = .5;
  await assert.rejects(restore(w), /Invalid/);
  donor.chemoreception = 1;
  const pollen = await restore(w);
  t.after(() => pollen.dispose());
  Object.assign(pollen.dispersal.motes[0], {...pollen.living.get(3).massPoints[1].pos, vx:0, vy:0});
  pollen.step();
  const saved = await restore(pollen);
  t.after(() => saved.dispose());
  const [seed] = saved.dispersal.motes;
  assert.equal(seed.kind, 'seed');
  assert.equal(seed.embryo.surfaceGenes.chemoreception, 1);
  assert.equal(data(seed.embryo).pendingState, null);
  assert.ok(data(seed.embryo).policyLayout.inputs.some(k => k.startsWith('organ/locus/3/') && k.endsWith('/Food trace')));
  Object.assign(seed,{x:165, y:315, vx:0, vy:0, readyAt:0, settleAt:0, leaving:null});
  saved.state.lightField.fill(1);
  saved.state.nutrientField.fill(1);
  saved.step();
  const child = saved.population.at(-1);
  assert.deepEqual([child.parentBodyId,child.pollenParentId], [3,7]);
  assert.equal(child.surfaceGenes.chemoreception, 1);
  assert.ok(validCommands(child,131));
});

test('legacy and current specimens reject misplaced genes, invalid density and impossible sensory values', async t => {
  const old = await basin(t,5417,130), prior = old.living.get(3);
  const w = await basin(t), b = w.living.get(3);
  assert.doesNotThrow(() => decodeBody(encodeBody(prior),old.state));
  prior.surfaceGenes.chemoreception = 0;
  assert.throws(() => decodeBody(encodeBody(prior),old.state,130), /Invalid/);
  w.step();
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  assert.doesNotThrow(() => read());
  const bad = (o,key,values) => {
    const was = o[key];
    for (const v of values) {
      o[key] = v;
      assert.throws(() => read(131), /Invalid/);
      assert.throws(() => read(), /Invalid/);
    }
    if (was === undefined) delete o[key];
    else o[key] = was;
  };
  bad(b.surfaceGenes,'chemoreception',[undefined, -1e-6,1.001,NaN,'0']);
  for (const o of [b,b.blueprintPoints[0],b.massPoints[0],b.dispersalGenes]) bad(o,'chemoreception',[0]);
  const d = data(b), j = d.policyLayout.inputs.findIndex(k => k.endsWith('/Food trace'));
  bad(d.pendingState,j,[-.01,1,Infinity,NaN,'0']);
  bad(d.policyLayout.inputs,j,[d.policyLayout.inputs[j].replace('Food trace','Target G')]);
});
