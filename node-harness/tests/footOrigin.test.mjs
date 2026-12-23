import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N, MovementType as M } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { growthNodeTypes, growthPairs, writePackedPairs } from '../../sim-server/public/full-sim/js/classes/growthPairs.mjs';
import { FOOT_RULES } from '../../sim-server/public/full-sim/js/engine/land.mjs';
import { rowOf, validPattern } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { varyAnatomy } from '../../sim-server/public/full-sim/js/engine/foraging.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { severSpring } from '../../sim-server/public/full-sim/js/engine/sever.mjs';
import { rememberCut, tryRegeneration, validRegeneration } from '../../sim-server/public/full-sim/js/engine/regeneration.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { distances, profile } from '../../sim-server/public/observatory/formProfile.mjs';

const foot = p=>p.nodeType===N.FOOT;
async function basin(t, rules=FOOT_RULES, habitat='tidelands') {
  const w = await createBasin({rules,habitat,seed:1321,scale:4,controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  return w;
}

test('tidal founders express feet on repeated, segmented and independent sites with separate actuators', async t=>{
  const w = await basin(t);
  const withFeet = w.population.filter(b=>b.massPoints.some(foot));
  assert.ok(withFeet.length>0 && withFeet.length<w.population.length);
  const plans = new Set();
  for (const b of withFeet) {
    const feet = b.massPoints.filter(foot);
    assert.equal(b.numFootNodes,feet.length);
    assert.ok(validPattern(b.blueprintPoints,FOOT_RULES));
    assert.equal(new Set(feet.map(p=>p.footActuation)).size,feet.length);
    for (const p of feet) {
      assert.equal(p.movementType,M.NEUTRAL);
      assert.deepEqual(p.footActuation,{angle:0,magnitude:0});
      const plan = b.blueprintPoints.find(q=>q.policyLocus===p.policyOrigin);
      assert.ok(foot(plan));
      if (!plan.organRepeat) plans.add('independent');
      else if (b.blueprintPoints.some(q=>q!==plan && q.organRepeat && rowOf(q)===rowOf(plan)))
        plans.add(plan.segmentSite ? 'segment' : 'arm');
    }
  }
  assert.deepEqual(plans,new Set(['arm','segment','independent']));
});

test('feet enter a shared row through one mutation and can mutate away without moving the independent site', t=>{
  const before = {EVOLUTION_RULES:config.EVOLUTION_RULES,DRY_LAND:config.DRY_LAND};
  t.after(()=>Object.assign(config,before));
  function change(points,choice) {
    const draws = [.01,0,choice,.99];
    withRandomSource(()=>draws.shift(),()=>varyAnatomy({
      blueprintPoints:points,blueprintSprings:[],_bumpMutationStat(){},
    },1));
    assert.equal(draws.length,0);
  }
  for (const [rules,land] of [[FOOT_RULES-1,true],[FOOT_RULES,false],[FOOT_RULES,true]]) {
    config.EVOLUTION_RULES=rules;
    config.DRY_LAND=land;
    const points = [18,-18,26,-26].map((segmentSite,i)=>({
      nodeType:N.EATER, movementType:M.FLOATING, segmentSite, segmentGroup:2,
      ...(i<3 && {organRepeat:true}), policyLocus:'locus/42/'+i,
    }));
    change(points,.9999);
    const role = land && rules>=FOOT_RULES ? N.FOOT : N.REPULSOR;
    assert.deepEqual(points.map(p=>p.nodeType),[role,role,role,N.EATER]);
    if (role===N.FOOT) assert.ok(points.slice(0,3).every(p=>p.movementType===M.NEUTRAL));
    change(points,0);
    assert.deepEqual(points.map(p=>p.nodeType),[N.PREDATOR,N.PREDATOR,N.PREDATOR,N.EATER]);
  }
});

test('growth tables and the mutation pool retain historical order outside the new tidal habitat', async t=>{
  for (const [rules,habitat,size] of [[FOOT_RULES-1,'tidelands',10],[FOOT_RULES,'archipelago',10],[FOOT_RULES,'tidelands',11]]) {
    const w = await basin(t,rules,habitat);
    const pool = growthNodeTypes(w.fluid.config);
    assert.deepEqual(pool,Array.from({length:size},(_,i)=>i));
    if (size===10) assert.ok(!w.population.some(b=>b.massPoints.some(foot)));
    const b = w.population[0], g = b.growthGenome;
    assert.deepEqual(g.newNodeTypeWeights.map(e=>e.nodeType),pool);
    assert.deepEqual(g.anchorNodeTypeWeights.map(e=>e.nodeType),pool);
    const copy = growthPairs(g);
    assert.equal(copy.length,size*(size+1)/2);
    assert.ok(writePackedPairs(g,(order,values)=>{
      assert.deepEqual(order.map((pair,i)=>({...pair,weight:values[i]})),copy);
    }));
    if (size===11) {
      assert.equal(copy.filter(e=>e.nodeTypeB===N.FOOT).length,11);
      const changed = b._applyGrowthInstructionPatch(g,{newNodeType:N.FOOT});
      assert.equal(changed.newNodeTypeWeights.at(-1).weight,g.newNodeTypeWeights.at(-1).weight*3);
      assert.notEqual(changed.anchorEdgeNodePairWeights.at(-1),g.anchorEdgeNodePairWeights.at(-1));
    }
  }
});

test('offspring keep their parent’s foot pattern and have independent growth weights', async t=>{
  const w = await basin(t);
  w.controls.mutation=0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.ticksSinceBirth=b.effectiveReproductionCooldown+1;
    b.creatureEnergy=b.currentMaxEnergy;
    b.canReproduce=true;
  }
  w.step();
  const plan = b=>b.blueprintPoints.filter(foot).map(p=>[p.policyLocus,p.segmentSite,p.frameSite,p.organRepeat]);
  let repeated=0;
  for (const b of w.population) {
    if (!b.generation || b.pollenParentId!=null) continue;
    const parent = w.living.get(b.parentBodyId);
    if (!parent?.blueprintPoints.some(foot)) continue;
    assert.deepEqual(plan(b),plan(parent));
    assert.ok(b.numFootNodes>0);
    assert.notEqual(b.growthGenome.anchorEdgeNodePairWeights.at(-1),parent.growthGenome.anchorEdgeNodePairWeights.at(-1));
    if (b.blueprintPoints.some(p=>foot(p)&&p.organRepeat)) repeated++;
  }
  assert.ok(repeated>0);
});

test('a footless animal grows a foot and can regenerate it with no stored stroke', async t=>{
  const w = await createBasin({rules:FOOT_RULES,habitat:'tidelands',seed:21,scale:1,controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  const cfg = w.fluid.config;
  let b;
  while (!b && w.tick<40) {
    w.step();
    b = w.population.find(b=>b.maturation?.active?.point.nodeType===N.FOOT && !b.blueprintPoints.some(foot));
  }
  assert.ok(b);
  const {point:p,rods,grownRadius} = b.maturation.active, n = b.numFootNodes;
  assert.equal(rods.length,1);
  assert.match(p.policyOrigin,/^dev\//);
  const edge = rods[0].s;
  p.footActuation.magnitude=1;
  b.creatureEnergy=b.currentMaxEnergy;
  const loss = severSpring(b,edge,w.state,cfg);
  assert.ok(loss.removed.has(p));
  assert.equal(b.numFootNodes,n-1);
  rememberCut(b,edge,loss.removed,loss.lostSprings,cfg);
  assert.ok(foot(b.regeneration.jobs[0].bud.recipe));
  assert.equal(b.regeneration.jobs[0].bud.recipe.radius,grownRadius);
  assert.ok(validRegeneration(b,FOOT_RULES));
  assert.ok(!validRegeneration(b,FOOT_RULES-1));
  const space = w.state.spatialGrid.growthSpace=createBirthSpace(cfg);
  const index = buildReproductionIndex(w.population,w.population,cfg);
  space.clearLiveLinks=(...args)=>index.isBudClear(...args);
  // Clear the queued sibling and cooldown to isolate the repair.
  b.maturation=null;
  b.growthCooldownRemaining=0;
  b.regeneration.ready=0;
  assert.ok(withRandomSource(mulberry32(17),()=>tryRegeneration(b,cfg)));
  const healed=b.maturation.active.point;
  assert.equal(healed.policyOrigin,p.policyOrigin);
  assert.ok(foot(healed));
  assert.equal(b.numFootNodes,n);
  assert.deepEqual(healed.footActuation,{angle:0,magnitude:0});
});

test('form distances include both foot shares without displacing older growth or tissue slots', ()=>{
  const body = nodeType=>({blueprintPoints:[{nodeType}],growthGenome:{newNodeTypeWeights:[{nodeType,weight:1}]}});
  const marine=body(N.SWIMMER), tidal=body(N.FOOT);
  const a=profile(marine,FOOT_RULES), b=profile(tidal,FOOT_RULES);
  assert.deepEqual(a.slice(0,56),profile(marine,FOOT_RULES-1));
  assert.deepEqual(a.slice(56),[0,0]);
  assert.deepEqual(b.slice(56),[2.5,2]);
  assert.deepEqual(distances(a,b),[0,5,4,0]);
});
