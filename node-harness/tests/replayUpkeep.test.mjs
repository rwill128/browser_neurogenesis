import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { followUpkeep, replayUpkeep } from '../../scripts/replay-upkeep.mjs';
import { transport } from '../../sim-server/public/full-sim/js/classes/membrane.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const id = 33;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);

async function fixture(t, rules = 117) {
  const w = await createBasin({ seed: 1321, gpu: false, scale: 1, habitat: 'basin', rules });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'upkeep-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'start.ngz');
  const save = async () => writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  return { w, source, save, b: w.living.get(id) };
}

test('four whole-world continuations match the opening decision, local samples and unobserved control', async t => {
  const { w, source, save, b } = await fixture(t);
  await save();
  const initial = await digest(w), tuned = b.tunedDepth;
  w.step();
  const firstReserve = b.creatureEnergy;
  while (w.tick < 8) w.step();
  const expect = await digest(w);
  const result = await replayUpkeep({ source, id, ticks: 8, expect });
  const { organic, unitN, fitted } = result.arms;
  assert.equal(result.initial, initial);
  assert.equal(result.reference, expect);
  assert.equal(organic.end, expect);
  assert.equal(organic.quotes.changed, 0);
  assert.equal(organic.first.finalReserve, firstReserve);
  assert.equal(organic.finalReserve, b.creatureEnergy);
  assert.equal(organic.bites, 2);
  assert.equal(organic.gross.plankton, b.energyGainedFromEating);
  assert.ok(organic.first.gross.plankton > 0);
  assert.ok(organic.first.decision.choices.length > 0);
  assert.notEqual(organic.first.tunedDepth, tuned);
  assert.equal(organic.quotes.samples, 8 * b.massPoints.length);
  // These two counters already break down the organ costs.
  assert.ok(b.energyCostFromActuationEvents > 0 && b.energyCostFromActuationUpkeep > 0);
  near(organic.upkeep, b.energyCostFromBaseNodes + b.energyCostFromNeuronNodes +
    b.energyCostFromEyeNodes + b.energyCostFromActuationEvents + b.energyCostFromActuationUpkeep);
  for (const arm of [unitN, fitted]) {
    assert.notEqual(arm.end, expect);
    assert.ok(arm.quotes.changed > 0);
    assert.deepEqual(arm.first.decision, organic.first.decision);
    assert.deepEqual(arm.first.cells, organic.first.cells);
    assert.deepEqual(arm.first.gross, organic.first.gross);
    assert.equal(arm.first.tunedDepth, organic.first.tunedDepth);
    near(arm.first.finalReserve - firstReserve, organic.first.upkeep - arm.first.upkeep);
  }
  for (const [i, { depth, nutrient, organic: price }] of organic.first.cells.entries()) {
    const g = b.surfaceGenes;
    assert.equal(organic.first.prices[i], price);
    assert.equal(price, 1 / transport(g, tuned, depth, nutrient));
    assert.equal(unitN.first.prices[i], 1 / transport(g, tuned, depth, 1));
    assert.equal(fitted.first.prices[i], 1 / transport(g, depth, depth, nutrient));
  }
});

test('a contracting spring pays for tension and positive work once each', async t => {
  const { w, b } = await fixture(t, 118);
  const s = b.springs.find(s => !s.isRigid && s.restLength > s.p1.radius + s.p2.radius);
  Object.assign(s, { contractility: .2, activation: .75 });
  b.brain.initialize();
  const opening = b.creatureEnergy;
  const a = await followUpkeep(w, { id, ticks: 1 });
  assert.ok(a.costs.MuscleTension > 0 && a.costs.MuscleWork > 0);
  assert.equal(a.costs.MuscleTension, b.energyCostFromMuscleTension);
  assert.equal(a.costs.MuscleWork, b.energyCostFromMuscleWork);
  near(a.finalReserve, opening + a.gross.plankton - a.upkeep - a.otherInvestment);
});

test('only the focal animal pays a different rate, including before visual telemetry existed', async t => {
  const controls = [];
  for (const mode of ['organic', 'unitN', 'fitted']) {
    const { w, b } = await fixture(t, 106);
    const next = await followUpkeep(w, { id, ticks: 1, mode });
    assert.ok(next.gross.plankton > 0);
    assert.equal(next.quotes.samples, b.massPoints.length);
    assert.ok(!('quoteMaintenance' in w.state.spatialGrid));
    assert.ok(!('observeExchange' in w.state.spatialGrid));
    assert.ok(!('onParticleBite' in b));
    controls.push({
      neighbors: w.population.filter(other => other !== b).map(other => [other.id, other.creatureEnergy, other.tunedDepth]),
      nutrients: w.state.nutrientField.slice(), light: w.state.lightField.slice(), gross: next.gross,
    });
  }
  assert.deepEqual(controls[1], controls[0]);
  assert.deepEqual(controls[2], controls[0]);
});

test('scraps, death and a same-tick admission are measured independently of the replay horizon', async t => {
  const { w, b, source, save } = await fixture(t);
  const particle = w.state.particles.find(p => p.walkKey === 32606880067058);
  delete particle.planktonEnergy;
  particle.detritusEnergy = 2;
  w.state.nutrientField.fill(1);
  b.creatureEnergy = b.currentMaxEnergy - 140;
  b.reproductionEnergyThreshold = b.currentMaxEnergy * .6;
  b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
  b.canReproduce = true;
  await save();
  const birth = await replayUpkeep({ source, id, ticks: 1 });
  for (const arm of Object.values(birth.arms)) {
    assert.ok(arm.gross.detritus > 0);
    assert.equal(arm.gross.plankton, 0);
    assert.ok(arm.transferred > 0);
    assert.deepEqual(arm.children, [{ id: 44, tick: 1, mother: id, donor: null, aliveAtEnd: true }]);
  }
  assert.equal(birth.arms.unitN.end, birth.reference);
  b.creatureEnergy = .001;
  await save();
  const depleted = await replayUpkeep({ source, id, ticks: 3 });
  assert.equal(depleted.until, 3);
  for (const arm of Object.values(depleted.arms)) {
    assert.equal(arm.death, 1);
    assert.equal(arm.observedAge, 1);
    assert.equal(arm.cause, 'energy_depleted');
    assert.equal(arm.finalReserve, null);
    assert.equal(arm.upkeep, arm.first.upkeep);
    assert.equal(arm.bites, 0);
  }
});

test('failed controls release both listeners and reject older or ambiguous inputs', async t => {
  const { w, b, source, save } = await fixture(t);
  await save();
  await assert.rejects(replayUpkeep({ source, id, ticks: 1, expect: 'wrong' }), /reference digest/);
  await assert.rejects(followUpkeep(w, { id, ticks: 0 }), /positive tick/);
  await assert.rejects(followUpkeep(w, { id: 99999, ticks: 1 }), /living animal/);
  await assert.rejects(followUpkeep(w, { id, ticks: 1, mode: 'other' }), /Unknown upkeep/);
  const grid = w.state.spatialGrid;
  grid.quoteMaintenance = () => 1;
  await assert.rejects(followUpkeep(w, { id, ticks: 1 }), /dedicated replay/);
  assert.equal(grid.quoteMaintenance(), 1);
  delete grid.quoteMaintenance;
  t.mock.method(w, 'step', () => {
    assert.equal(Object.getOwnPropertyDescriptor(grid, 'quoteMaintenance').enumerable, false);
    throw Error('abort replay');
  });
  await assert.rejects(followUpkeep(w, { id, ticks: 1, mode: 'unitN' }), /abort replay/);
  assert.ok(!('quoteMaintenance' in grid || 'observeExchange' in grid || 'onParticleBite' in b));
  const old = await fixture(t, 105);
  await assert.rejects(followUpkeep(old.w, { id, ticks: 1 }), /predates membrane/);
});

test('bed pricing keeps the actual decision, pose and membrane but quotes the matching terrain cell', async t=>{
  const {w,source,save,b}=await fixture(t,127);
  const locations=b.massPoints.map(p=>w.fluid.IX(Math.floor(p.pos.x/w.fluid.scaleX), Math.floor(p.pos.y/w.fluid.scaleY)));
  w.state.nutrientField.fill(.17);
  await save();
  const result=await replayUpkeep({source,id,ticks:12,bed:true});
  assert.deepEqual(Object.keys(result.arms),['organic','bed']);
  const {organic,bed}=result.arms;
  assert.equal(organic.end,result.reference);
  assert.ok(bed.quotes.changed>0);
  assert.deepEqual(organic.first.cells,bed.first.cells);
  for(const [i,p] of bed.first.cells.entries()){
    const n=w.targetNutrients[locations[i]];
    near(bed.first.prices[i],1/transport(b.surfaceGenes,b.tunedDepth,p.depth,n));
  }
  const old=await fixture(t,126);
  await assert.rejects(followUpkeep(old.w,{id,ticks:1,mode:'bed'}), /terrain target/);
});
