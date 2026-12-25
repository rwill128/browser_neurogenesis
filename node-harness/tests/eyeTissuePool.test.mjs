import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { growthNodeTypes, growthPairs, writePackedPairs } from '../../sim-server/public/full-sim/js/classes/growthPairs.mjs';
import { validGrowthTiming } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { varyAnatomy } from '../../sim-server/public/full-sim/js/engine/foraging.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const options = { seed:1321, rules:220, scale:1, habitat:'tidelands', controller:'adaptive', gpu:false };
const eye = p => p.nodeType === N.EYE;
function checkPlan(body, tidal) {
  assert.ok(!body.blueprintPoints.some(eye) && !body.massPoints?.some(eye));
  assert.ok(validGrowthTiming(body,220,tidal,false));
}

for (const habitat of ['archipelago','tidelands']) {
  test(habitat+' founders retain the old draws when enabled, and exclude eyes from all growth stages when disabled', async t=>{
    const settings = {...options, habitat, scale:4};
    const prior = await createBasin({...settings, rules:219});
    t.after(()=>prior.dispose());
    const on = await createBasin({...settings, spawnEyes:true});
    t.after(()=>on.dispose());
    const off = await createBasin(settings);
    t.after(()=>off.dispose());
    assert.ok(prior.population.some(b=>b.massPoints.some(eye)));
    assert.equal(prior.population.length,on.population.length);
    for (const [i,b] of on.population.entries()) assert.deepEqual(encodeBody(b),encodeBody(prior.population[i]));
    for (const b of off.population) checkPlan(b,habitat==='tidelands');

    // A tidal profile without eyes has as many pairs as a marine profile
    // with eyes. Each schema must survive lazy expansion and archive reads.
    for (const w of [on,off]) {
      const pool = growthNodeTypes(w.fluid.config);
      assert.equal(pool.includes(N.EYE),w.spawnEyes);
      assert.equal(pool.includes(N.FOOT),habitat==='tidelands');
      const pairs = pool.flatMap((a,i)=>pool.slice(i).map(b=>[a,b]));
      const genome = w.population[0].growthGenome;
      for (const g of [genome,...genome.growthStages.map(s=>s.profile)]) {
        assert.deepEqual(g.newNodeTypeWeights.map(e=>e.nodeType),pool);
        const copy = growthPairs(g);
        assert.deepEqual(copy.map(e=>[e.nodeTypeA,e.nodeTypeB]),pairs);
        assert.ok(writePackedPairs(g,(order,values)=>{
          assert.deepEqual(order.map((p,i)=>({...p,weight:values[i]})),copy);
        }));
      }
    }
  });
}

test('functional mutations can still reach every permitted type, including jets after the eye slot', t=>{
  for (const key of ['SPAWN_EYES','DRY_LAND','EVOLUTION_RULES']) {
    const present = Object.hasOwn(config,key), value = config[key];
    t.after(()=>{ if (present) config[key]=value; else delete config[key]; });
  }
  for (const spawnEyes of [false,true]) {
    Object.assign(config,{SPAWN_EYES:spawnEyes,DRY_LAND:true,EVOLUTION_RULES:220});
    const allowed = Object.values(N).filter(type=>type!==N.EATER && (spawnEyes || type!==N.EYE));
    for (const [i,type] of allowed.entries()) {
      const p = {nodeType:N.EATER};
      const draws = [0,0,(i+.5)/allowed.length];
      withRandomSource(()=>draws.shift(),()=>varyAnatomy({blueprintPoints:[p],_bumpMutationStat(){}},1));
      assert.equal(p.nodeType,type);
    }
  }
});

const reload = w => loadFrames(checkpointFrames(w),undefined,{gpu:false});
test('direct offspring, floor introductions and new growth stay eye-free before and after reload',async t=>{
  const w = await createBasin(options);
  t.after(()=>w.dispose());
  w.setPlanFloor(true,50);
  w.controls.mutation=1;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  w.state.depthField.fill(0);
  for (const b of w.population) {
    b.ticksSinceBirth=b.effectiveReproductionCooldown+1;
    b.creatureEnergy=b.currentMaxEnergy;
    b.canReproduce=true;
  }
  let growth=false;
  while (w.tick<180) {
    w.step();
    if (w.tick===13) w.setPlanFloor(false,10);
    for (const b of w.population) {
      assert.equal(b.numEyeNodes,0);
      if (b.maturation?.active) growth=true;
    }
  }
  assert.ok(growth && w.births && w.planFloor.introduced);
  const restored = await reload(w);
  t.after(()=>restored.dispose());
  for (const b of restored.population) checkPlan(b,true);
  const genome = restored.population[0].growthGenome;
  genome.growthStages[0].profile.newNodeTypeWeights[0].nodeType=N.EYE;
  await assert.rejects(reload(restored),/Invalid/);
});

test('pollen and dormant offspring preserve the restriction during a cross',async t=>{
  const w = await createBasin({...options, habitat:'basin'});
  t.after(()=>w.dispose());
  for (const b of w.population) {
    b.ticksSinceBirth=Math.ceil(.68*b.effectiveReproductionCooldown);
    b.creatureEnergy=b.currentMaxEnergy;
    b.canReproduce=false;
    Object.assign(b.dispersalGenes,{allocation:1,affinity:.3,tolerance:.2});
  }
  while (!w.dispersal.motes.length && w.tick<10) w.step();
  const copy = await reload(w);
  t.after(()=>copy.dispose());
  const [grain] = copy.dispersal.motes;
  assert.equal(grain.kind,'pollen');
  checkPlan(grain.donor.genome,false);
  const receiver=copy.living.get(grain.donor.record.id===0?1:0);
  receiver.dispersalGenes.allocation=0;
  Object.assign(grain,receiver.massPoints[0].pos,{vx:0,vy:0,threshold:0});
  copy.step();
  const restored = await reload(copy);
  t.after(()=>restored.dispose());
  const child = restored.dispersal.motes.find(m=>m.kind==='seed').embryo;
  assert.equal(child.pollenParentId,grain.donor.record.id);
  checkPlan(child,false);
});
