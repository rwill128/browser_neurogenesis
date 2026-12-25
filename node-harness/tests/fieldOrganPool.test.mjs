import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { growthNodeTypes, growthPairs } from '../../sim-server/public/full-sim/js/classes/growthPairs.mjs';
import { validGrowthTiming } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin, CURRENT_RULES } from '../../sim-server/public/observatory/world.mjs';

const field = type => type === N.ATTRACTOR || type === N.REPULSOR;
const options = {seed:1321, habitat:'tidelands', scale:1, controller:'genetic', dyes:false, gpu:false};

test('excluding force organs preserves each other tissue choice, including feet after both removed roles', () => {
  for (const DRY_LAND of [true,false]) for (const SPAWN_EYES of [true,false])
  for (const SPAWN_NEURONS of [true,false]) for (const DYES_ENABLED of [true,false]) {
    const cfg = {EVOLUTION_RULES:CURRENT_RULES, DRY_LAND, SPAWN_EYES, SPAWN_NEURONS, DYES_ENABLED};
    const original = growthNodeTypes(cfg);
    assert.deepEqual(original.filter(field), [N.ATTRACTOR,N.REPULSOR]);
    assert.equal(growthNodeTypes({...cfg, FIELD_ORGANS_ENABLED:true}), original);
    const types = growthNodeTypes({...cfg, FIELD_ORGANS_ENABLED:false});
    assert.deepEqual(types,original.filter(t=>!field(t)));
    assert.equal(types.includes(N.FOOT),DRY_LAND);
  }
});

test('inherited development rejects a field organ in a dormant stage or a later growth instruction', () => {
  const stage = {age:250, from:-1, role:N.FOOT, angle:0, length:6, scale:1, rigidLink:false};
  const sequence = {stages:[stage], plastic:false, spread:0, offset:0, copies:2};
  const op = {op:'GROW', site:{sequence}};
  const weight = {nodeType:N.FOOT,weight:1};
  const body = {growthGenome:{growthProgram:[op],newNodeTypeWeights:[{nodeType:N.JET,weight:1}],
    growthStages:[{profile:{newNodeTypeWeights:[weight]}}]}};
  const allowed = fields => validGrowthTiming(body,CURRENT_RULES,true,false,false,false,fields);
  assert.ok(allowed(false));
  for (const type of [N.ATTRACTOR,N.REPULSOR]) {
    for (const [record,key] of [[op,'newNodeType'],[stage,'role'],[weight,'nodeType']]) {
      record[key] = type;
      assert.ok(allowed(true));
      assert.equal(allowed(false),false);
      record[key] = N.FOOT;
    }
  }
});

test('founders, mutations, introductions and restored bodies respect the force organ setting', async t => {
  const on = await createBasin({...options,fieldOrgans:true});
  t.after(()=>on.dispose());
  assert.ok(on.population.some(b=>b.numAttractorNodes));
  assert.ok(on.population.some(b=>b.numRepulsorNodes));
  const w = await createBasin({...options,fieldOrgans:false});
  t.after(()=>w.dispose());
  const types = growthNodeTypes(w.fluid.config);
  assert.equal(types.some(field),false);
  function verify(body) {
    assert.ok(!body.numAttractorNodes && !body.numRepulsorNodes);
    assert.ok(!body.energyCostFromAttractorNodes && !body.energyCostFromRepulsorNodes);
    for (const points of [body.massPoints,body.blueprintPoints])
      assert.ok(points.every(p=>!field(p.nodeType)));
    assert.ok(validGrowthTiming(body,w.rules,true,false,false,false,false));
    const g = body.growthGenome;
    for (const profile of [g,...g.growthStages.map(s=>s.profile)]) {
      assert.deepEqual(profile.newNodeTypeWeights.map(e=>e.nodeType),types);
      assert.ok(growthPairs(profile).every(p=>!field(p.nodeTypeA) && !field(p.nodeTypeB)));
    }
  }
  for (const b of w.population) {
    verify(b);
    b.ticksSinceBirth = b.effectiveReproductionCooldown+1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.setPlanFloor(true,50);
  w.controls.mutation = 1;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  w.state.depthField.fill(0);
  while (w.tick<60) {
    w.step();
    if (w.tick===13) w.setPlanFloor(false,10);
    assert.ok(w.population.every(b=>!b.numAttractorNodes && !b.numRepulsorNodes));
  }
  assert.ok(w.births && w.planFloor.introduced);
  const restored = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>restored.dispose());
  assert.equal(restored.fluid.config.FIELD_ORGANS_ENABLED,false);
  restored.step();
  for (const b of restored.population) verify(b);
});

test('a pollen cross keeps the same tissue restriction in a dormant embryo across a checkpoint', async t => {
  const w = await createBasin({...options,habitat:'basin',fieldOrgans:false});
  t.after(()=>w.dispose());
  for (const b of w.population) {
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.ceil(.68*b.effectiveReproductionCooldown);
    b.canReproduce = false;
    Object.assign(b.dispersalGenes,{allocation:1,affinity:.3,tolerance:.2});
  }
  while (!w.dispersal.motes.length && w.tick<20) w.step();
  const grain = w.dispersal.motes.find(m=>m.kind==='pollen');
  assert.ok(grain);
  const allowed = body => !body.blueprintPoints.some(p=>field(p.nodeType)) &&
    validGrowthTiming(body,w.rules,false,false,false,false,false);
  assert.ok(allowed(grain.donor.genome));
  const recipient = w.population.find(b=>b.id!==grain.donor.record.id);
  recipient.dispersalGenes.allocation = 0;
  Object.assign(grain,recipient.massPoints[0].pos,{vx:0,vy:0,threshold:0});
  w.step();
  const restored = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>restored.dispose());
  const seed = restored.dispersal.motes.find(m=>m.kind==='seed');
  assert.ok(seed && allowed(seed.embryo));
  seed.embryo.growthGenome.newNodeTypeWeights[0].nodeType = N.ATTRACTOR;
  await assert.rejects(loadFrames(checkpointFrames(restored),undefined,{gpu:false}),/Invalid/);
});
