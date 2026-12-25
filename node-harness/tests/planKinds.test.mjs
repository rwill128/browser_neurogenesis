import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { introduceBody } from '../../sim-server/public/observatory/introduceBody.mjs';
import { planClass } from '../../sim-server/public/observatory/planClass.mjs';
import { PLAN_KINDS, defaultPlanKinds, validPlanKinds, planCounts } from '../../sim-server/public/observatory/planFloor.mjs';

const options = {seed:17, habitat:'tidelands', scale:1, controller:'genetic', gpu:false};

test('the new default omits freeform and all nonempty canonical mixes are valid', () => {
  assert.deepEqual(defaultPlanKinds(221),['segmented','radial','bilateral']);
  assert.deepEqual(defaultPlanKinds(220),PLAN_KINDS);
  for (let mask=1; mask<16; mask++) {
    assert.ok(validPlanKinds(PLAN_KINDS.filter((_,i)=>mask & (1<<i))));
  }
  for (const bad of [null,'free',[],['unknown'],['radial','radial'],['free','radial']])
    assert.equal(validPlanKinds(bad),false);
});

test('every single-plan start has varied founders and only that plan can return after extinction', async t => {
  for (const kind of PLAN_KINDS) {
    const w = await createBasin({...options, planKinds:[kind]});
    t.after(()=>w.dispose());
    assert.equal(planCounts(w.population)[kind],w.founders);
    assert.ok(new Set(w.population.map(b=>b.blueprintPoints.length)).size>1);
    const other = PLAN_KINDS.find(k=>k!==kind);
    assert.equal(introduceBody(w,other,mulberry32(1)),null);
    for (const b of w.population) b.creatureEnergy = -10000;
    w.step();
    assert.equal(w.population.length,0);
    w.setPlanFloor(true,2);
    while (w.tick<26) w.step();
    assert.equal(w.planFloor.introduced,2);
    assert.equal(planCounts(w.population)[kind],2);
    assert.equal(w.births,0);
  }
});

test('a mixed floor replenishes only eligible plans after a checkpoint', async t => {
  const kinds = ['segmented','bilateral'];
  const w = await createBasin({...options, planKinds:kinds});
  t.after(()=>w.dispose());
  assert.deepEqual(new Set(w.population.map(planClass)), new Set(kinds));
  for (const b of w.population) b.creatureEnergy = -10000;
  w.step();
  w.setPlanFloor(true,2);
  const restored = await loadFrames(checkpointFrames(w));
  t.after(()=>restored.dispose());
  assert.deepEqual(restored.planKinds,kinds);
  while (restored.tick<26) restored.step();
  assert.deepEqual(planCounts(restored.population), {segmented:2,radial:0,bilateral:2,free:0});
  assert.equal(restored.planFloor.introduced,4);
});

test('pollen recombination and dormancy preserve the selected plan with dyes off', async t => {
  for (const kind of PLAN_KINDS) {
    const w = await createBasin({...options, habitat:'basin', dyes:false, planKinds:[kind]});
    t.after(()=>w.dispose());
    const {state,dispersal} = w;
    const [donor,recipient] = w.population;
    // Keep the two parents stationary. Give them matching pollen chemistry
    // and bring one real grain to the recipient to isolate inheritance.
    for (const b of [donor,recipient]) {
      b.creatureEnergy = b.currentMaxEnergy;
      b.ticksSinceBirth = Math.ceil(.6*b.effectiveReproductionCooldown);
      Object.assign(b.dispersalGenes,{allocation:Number(b===donor),affinity:.02,tolerance:.25});
    }
    for (let i=0; i<2000 && !dispersal.motes.length; i++) {
      state.simulationStep++;
      dispersal.step(DT,1);
    }
    const grain = dispersal.motes[0];
    assert.equal(grain?.kind,'pollen');
    donor.ticksSinceBirth = 0;
    const {x,y} = recipient.massPoints[0].pos;
    grain.x = x;
    grain.y = y;
    state.simulationStep++;
    dispersal.step(DT,1);
    assert.equal(dispersal.motes[0]?.kind,'seed');
    assert.equal(planClass(dispersal.motes[0].embryo),kind);
  }
});

test('a class-changing mutation keeps the original template while changes within a plan still occur', async t => {
  // Two real mutation draws break a spinal link and recruit a new spine,
  // respectively. Compare each draw with the identical unrestricted birth.
  // Keep the original tissue pool and 75% mutation setting for those seeded draws.
  const child = (parent,seed) => withRandomSource(mulberry32(seed),()=>new SoftBody(-1,150,150,parent));
  for (const [kind,index,seed,other] of [['segmented',9,108,'free'],['free',0,33,'segmented']]) {
    const w = await createBasin({...options, planKinds:[kind], rules:222, fieldOrgans:true});
    t.after(()=>w.dispose());
    const parent = w.population[index];
    const restricted = child(parent,seed);
    assert.equal(planClass(restricted),kind);
    assert.equal(restricted.planChange,null);
    assert.notEqual(restricted.blueprintPoints,parent.blueprintPoints);
    const growing = child(w.population[2],2);
    assert.equal(planClass(growing),kind);
    assert.ok(growing.blueprintPoints.length>w.population[2].blueprintPoints.length);
    try {
      config.PLAN_KINDS = PLAN_KINDS;
      assert.equal(planClass(child(parent,seed)),other);
    } finally {
      config.PLAN_KINDS = w.planKinds;
    }
  }
});

test('explicitly allowing every plan keeps the historical random stream', async t => {
  const run = async settings => {
    const w = await createBasin({...options,...settings});
    t.after(()=>w.dispose());
    w.setPlanFloor(true,3);
    while (w.tick<14) w.step();
    return digest(w);
  };
  assert.equal(await run({planKinds:PLAN_KINDS}), await run({}));
});
