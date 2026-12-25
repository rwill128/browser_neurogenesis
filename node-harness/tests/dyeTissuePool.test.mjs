import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { chemistryMaintenance, dyeTarget, validExposure } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { growthNodeTypes, growthPairs } from '../../sim-server/public/full-sim/js/classes/growthPairs.mjs';
import { validGrowthTiming } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const options = {seed:1321, rules:221, habitat:'tidelands', scale:1, controller:'adaptive', spawnEyes:true, gpu:false};

function checkClear(body) {
  assert.equal(body.numEmitterNodes,0);
  assert.equal(body.dyeResponseGain,0);
  assert.equal(body.dyePreferredHue,0);
  for (const points of [body.blueprintPoints,body.massPoints]) for (const p of points) {
    assert.notEqual(p.nodeType,N.EMITTER);
    assert.equal(p.dyeAffinity,0);
    assert.ok(!p.dyeLoad && !p.dyeSignal && !p.dyeStock);
  }
  assert.equal(body.energyCostFromEmitterNodes,0);
  assert.equal(chemistryMaintenance(body),0);
  assert.ok(body.dyeReceptors.every(r=>!r.enabled));
  assert.ok(validGrowthTiming(body,options.rules,true,true,true,false));
}

test('disabling dye removes emitters from founders and developmental stages, retaining optical eyes and propulsion',async t=>{
  const on = await createBasin({...options,dyes:true});
  t.after(()=>on.dispose());
  assert.ok(on.population.some(b=>b.numEmitterNodes && chemistryMaintenance(b)>0));
  assert.ok(growthNodeTypes({}).includes(N.EMITTER));
  const w = await createBasin({...options,dyes:false});
  t.after(()=>w.dispose());
  const types = growthNodeTypes(w.fluid.config);
  assert.ok(!types.includes(N.EMITTER));
  for (const role of [N.EYE,N.NEURON,N.JET,N.SWIMMER,N.FOOT]) assert.ok(types.includes(role));
  assert.ok(w.population.some(b=>b.eyeResponses.length));
  for (const b of w.population) {
    checkClear(b);
    const g = b.growthGenome;
    for (const profile of [g,...g.growthStages.map(s=>s.profile)]) {
      assert.deepEqual(profile.newNodeTypeWeights.map(r=>r.nodeType),types);
      assert.deepEqual(growthPairs(profile).map(r=>[r.nodeTypeA,r.nodeTypeB]),
        types.flatMap((a,i)=>types.slice(i).map(b=>[a,b])));
    }
  }
  // Venom belongs to the attacking tissue. Turning off free pigment must
  // not also skip the tick's power calculation for stunned or drained cells.
  const stunned = w.population[0].massPoints[0];
  stunned.venomLoad=1;
  w.step();
  assert.equal(stunned.localPower,0);
  const b = w.population.find(b=>b.massPoints.some(p=>dyeTarget(p.nodeType)));
  b.massPoints.find(p=>dyeTarget(p.nodeType)).dyeLoad=.5;
  assert.ok(validExposure(b,true,true));
  assert.ok(!validExposure(b,true,false));
});

test('clear water needs no RGB reads through mutations, growth, floor introductions and continued play',async t=>{
  const w = await createBasin({...options,dyes:false});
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
  // Exposure, line of sight, contact recognition, brain inputs and feeding
  // must all work without touching even the zero planes kept for archives.
  const planes = ['densityR','densityG','densityB'].map(key=>[key,Object.getOwnPropertyDescriptor(w.fluid,key)]);
  for (const [key] of planes) Object.defineProperty(w.fluid,key,{configurable:true,get(){assert.fail(key);}});
  let growing=false;
  while (w.tick<120) {
    w.step();
    if (w.tick===13) w.setPlanFloor(false,10);
    if (w.population.some(b=>b.maturation?.active)) growing=true;
    assert.ok(w.population.every(b=>!b.numEmitterNodes));
  }
  assert.ok(growing && w.births && w.planFloor.introduced);
  for (const [key,desc] of planes) Object.defineProperty(w.fluid,key,desc);
  const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  assert.equal(copy.dyes,false);
  copy.step();
  for (const b of copy.population) checkClear(b);
});
