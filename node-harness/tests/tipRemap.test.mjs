import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { MassPoint } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { MovementType, NodeType as N, RLRewardStrategy } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { expression } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import { validInvestment } from '../../sim-server/public/full-sim/js/classes/investment.mjs';
import { finishGrowthSupports } from '../../sim-server/public/full-sim/js/engine/tipSupport.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

// One embryonic muscle, a swimmer and a working core. The grown tip
// has a single stem. A closing spring will insert a strain input before
// fluid and organ signals, with no matching contractile output.
class Fork extends SoftBody {
  createShape(x,y) {
    this.blueprintPoints = [N.NEURON,N.SWIMMER].map((nodeType,i)=>({
      nodeType, relX:4*i, relY:4*i, mass:1, radius:1,
      movementType:MovementType.NEUTRAL, dyeColor:[0,0,0], canBeGrabber:false,
      neuronDataBlueprint:i ? null : {hiddenLayerSize:6}, activationIntervalGene:1, predatorRadiusGene:2,
    }));
    this.blueprintSprings = [{p1Index:0,p2Index:1,restLength:Math.hypot(4,4),
      isRigid:false,activationIntervalGene:1,contractility:.16}];
    this._instantiatePhenotypeFromBlueprint(x,y);
    this._calculateBlueprintRadius();
  }
}
function prepare(t) {
  const settings = {
    EVOLUTION_RULES:161, EXPLORATION_SEED:1322, WORLD_WIDTH:600, WORLD_HEIGHT:440,
    GRID_CELL_SIZE:24, BODY_REPULSION_RADIUS_FACTOR:1.65, GROWTH_DISTANCE_MIN:4, GROWTH_DISTANCE_MAX:9,
    TRANSMIT_LEARNING:true, RECURRENT_LEARNING:true, SENSORY_CONTROL:true, NUMERIC_POLICY_INPUTS:true,
    CONTRACTILE_SPRINGS:true, FORCE_ALL_SPRINGS_RIGID:false, ADAPTIVE_RHYTHMS:false,
    TRAINING_INTERVAL_FRAMES:10, GLOBAL_MUTATION_RATE_MODIFIER:0, VARY_ANATOMY:false,
  };
  const old = {...config};
  Object.assign(config,settings);
  t.after(()=>{
    for(const key in settings) if(!(key in old)) delete config[key];
    Object.assign(config,old);
  });
  return withRandomSource(mulberry32(742),()=>{
    const body = new Fork(11,100,100);
    const site = {id:'site-11-0',seed:31,fidelity:0,closingReach:8};
    body.growthGenome.growthProgram = [{op:'GROW',site}];
    return mature(body,site);
  });
}

function mature(body,site,role=N.PHOTOSYNTHETIC) {
  const [side,root] = body.massPoints;
  body.growthProgramState = {ip:1};
  const tip = new MassPoint(108,100,1,1);
  tip.nodeType = role;
  tip.activationIntervalGene = 1;
  tip.actuationCooldownByChannel = {node:0,grabber:0,default_pattern:0};
  const visit = expression(body,site);
  visit.mark(tip,root,side,0,'tip');
  visit.commit();
  const stem = new Spring(root,tip,180,6,Math.hypot(4,4));
  stem.activationIntervalGene = 3;
  stem.actuationCooldownByChannel = {edge:0};
  body.massPoints.push(tip);
  body.springs.push(stem);
  body._recountNodeTypeCaches();
  body.calculateCurrentMaxEnergy();
  body.creatureEnergy = 72;
  for(const p of body.massPoints) p.localReserve = 24;
  body.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
  const nd = body.brain.brainNode.neuronData;
  const grid = body.spatialGrid = {growthSpace:createBirthSpace(config)};
  const index = buildReproductionIndex([body],[body],config);
  grid.growthSpace.clearLiveLinks = (...args)=>index.isBudClear(...args);
  const w = {population:[body],living:new Map([[body.id,body]]),fluid:{config},state:{spatialGrid:grid},
    tick:9000,seed:1322,rules:161};
  body.maturation = {pending:[],active:{point:tip,rods:[{s:stem,start:3,end:stem.restLength}],
    elapsed:.5,seconds:1,startMass:.5,grownMass:1,radius:.4,grownRadius:1}};
  body.initializeBrain();
  const think = ()=>body.brain.process(1/60,null,null,null);
  for(let i=0;i<15;i++) {
    body.absoluteAgeTicks++;
    body.creatureEnergy += i%2 ? 1 : -1;
    think();
  }
  body._attemptGrowthStep(.5,null);
  grid.growthSpace = null;
  assert.equal(body.maturation,null);
  assert.equal(body.springs.length,2);
  assert.ok(nd.pendingState && nd.currentFrameActionDetails.length && nd.experienceBuffer.length);
  assert.ok(nd.learningUpdates && nd.hiddenState.some(Boolean));
  const settle = ()=>finishGrowthSupports(w);
  const close = ()=>withRandomSource(()=>assert.fail('spent another event’s draws'),()=>{
    settle();
    settle();
    assert.equal(body.springs.length,3);
    assert.equal(body.springs[2].closingSite,site.id);
  });
  return {body,nd,tip,think,close,settle};
}

test('a real neural tip closure retains learned inputs, live muscle and recent decisions', t=>{
  const {body,nd,tip,think,close} = prepare(t);
  const before = structuredClone(nd);
  const plan = structuredClone(body.exportBlueprint());
  const [muscle] = body.muscles;
  const command = [muscle.excitation,muscle.activation,muscle.actuationCooldownByChannel.edge];
  const {rlBufferRemapsDueToTopology:remaps,rlBufferResetsDueToTopology:resets,nnTopologyVersion:version} = body;
  close();
  assert.deepEqual(body.exportBlueprint(),plan);
  assert.equal(body.brain.brainNode.neuronData,nd);
  assert.equal(body.rlBufferResetsDueToTopology,resets);
  assert.equal(body.rlBufferRemapsDueToTopology,remaps+1);
  assert.equal(body.nnTopologyVersion,version+1);
  assert.equal(body.muscles.length,1);
  assert.equal(body.muscles[0],muscle);
  assert.deepEqual([muscle.excitation,muscle.activation,muscle.actuationCooldownByChannel.edge],command);
  assert.equal(nd.inputVectorSize,before.inputVectorSize+1);
  assert.deepEqual(nd.policyLayout.outputs,before.policyLayout.outputs);
  const at = config.NEURAL_INPUT_SIZE_BASE+2;
  assert.ok(nd.policyLayout.inputs[at].startsWith('strain/') && nd.policyLayout.inputs[at].includes(tip.policyOrigin));
  const omit = row=>[...row.slice(0,at),...row.slice(at+1)];
  assert.deepEqual(omit(nd.policyLayout.inputs),before.policyLayout.inputs);
  for(const [now,old] of [[nd,before],[nd.innatePolicy,before.innatePolicy]]) {
    assert.deepEqual(now.weightsIH.map(omit),old.weightsIH.map(row=>[...row]));
    for(const key of ['biasesH','biasesO','weightsHH','weightsHO']) assert.deepEqual(now[key],old[key]);
  }
  for(const key of ['hiddenState','previousHiddenState','currentFrameActionDetails','previousEnergyForReward',
    'learningUpdates','rewardBaseline','framesSinceLastTrain','returnPower']) assert.deepEqual(nd[key],before[key]);
  const insert = row=>[...row.slice(0,at),0,...row.slice(at)];
  assert.deepEqual(nd.pendingState,insert(before.pendingState));
  assert.deepEqual(nd.experienceBuffer,before.experienceBuffer.map(s=>({...s,state:insert(s.state)})));
  tip.pos.x += 1;
  withRandomSource(mulberry32(45),think);
  assert.equal(nd.pendingState[at],Math.tanh(9/8-1));
  const decision = nd.experienceBuffer.at(-1);
  assert.deepEqual(decision.state,insert(before.pendingState));
  // Growth is paid, but this autonomous expense does not penalize the
  // motor action sampled while the new tip was still maturing.
  assert.ok(validInvestment(body));
  assert.ok(nd.lastInvestment.cost>0);
  assert.equal(nd.lastInvestment.change,body.creatureEnergy-before.previousEnergyForReward);
  assert.equal(nd.lastInvestment.cost,body.autonomousInvestment-before.previousInvestment);
  assert.ok(Math.abs(decision.reward)<1e-12);
});

// A single controlled change in a parental strain weight lets us test
// the ordinary core inheritance fraction without assuming its value.
function family(t,run) {
  const {body,nd,close} = prepare(t);
  close();
  const at = config.NEURAL_INPUT_SIZE_BASE+2;
  const key = nd.policyLayout.inputs[at];
  const base = nd.innatePolicy.weightsIH[0][at];
  nd.weightsIH[0][at] = base+.2;
  withRandomSource(mulberry32(129),()=>{
    const child = new SoftBody(12,100,100,body);
    const cn = child.brain.brainNode.neuronData;
    const [initial,trained] = cn.pendingGrowth.inputs.get(key);
    assert.equal(initial,base);
    assert.notEqual(trained,base);
    assert.equal(child.springs.length,1);
    assert.equal(cn.policyLayout.inputs.includes(key),false);
    run({child,cn,at,key,base,trained,site:child.growthGenome.growthProgram[0].site});
  });
}

test('a child receives a deferred learned strain only on the matching, paid link', t=>{
  family(t,({child,cn,at,key,base,trained,site})=>{
    // An alternative motor with the same endpoints cannot be expressed.
    const motors = [0,1].map(i=>'muscle/' + key.slice(7) + '/' + i);
    for (const m of motors) cn.pendingGrowth.outputs.set(m,Array((cn.pendingGrowth.width+1)*2).fill(0));
    const childTip = mature(child,site);
    assert.equal(cn.policyLayout.inputs.includes(key),false);
    assert.ok(cn.pendingGrowth.inputs.has(key));
    for (const m of motors) assert.equal(cn.pendingGrowth.outputs.has(m),false);
    childTip.close();
    assert.equal(cn.policyLayout.inputs[at],key);
    assert.equal(cn.innatePolicy.weightsIH[0][at],base);
    assert.equal(cn.weightsIH[0][at],trained);
    assert.ok(!cn.pendingGrowth?.inputs.has(key));
  });
});

test('a canceled final offer retires the pending strain without remapping or waiting for a retry', t=>{
  family(t,({child,cn,key,site})=>{
    const {settle} = mature(child,site);
    const layout = cn.policyLayout;
    assert.ok(cn.pendingGrowth.inputs.has(key));
    child.creatureEnergy = 0;
    settle();
    assert.ok(!cn.pendingGrowth?.inputs.has(key));
    child.creatureEnergy = 72;
    settle();
    assert.equal(child.springs.length,2);
    assert.equal(cn.policyLayout,layout);
    assert.equal(cn.policyLayout.inputs.includes(key),false);
  });
});

test('a silent reach retires the deferred strain on the final maturation itself', t=>{
  family(t,({child,cn,key,site})=>{
    site.closingReach = 0;
    const {settle} = mature(child,site);
    assert.ok(!cn.pendingGrowth?.inputs.has(key));
    settle();
    assert.equal(child.springs.length,2);
    assert.equal(cn.policyLayout.inputs.includes(key),false);
  });
});

test('one silent parent preserves the dormant innate strain through final maturation, without its learned offset', t=>{
  family(t,({child,at,key,base,trained})=>{
    const descendant = new SoftBody(13,100,100,child);
    const nd = descendant.brain.brainNode.neuronData;
    assert.ok(nd.dormantCore.inputs.has(key));
    const bud = mature(descendant,descendant.growthGenome.growthProgram[0].site);
    assert.ok(nd.dormantCore.inputs.has(key));
    bud.close();
    assert.equal(nd.policyLayout.inputs[at],key);
    assert.equal(nd.innatePolicy.weightsIH[0][at],base);
    assert.equal(nd.weightsIH[0][at],base);
    assert.notEqual(nd.weightsIH[0][at],trained);
    assert.ok(!nd.dormantCore?.inputs.has(key));
  });
});

test('the same site growing a different tissue cannot claim its parent’s strain input', t=>{
  family(t,({child,cn,site,at,key,trained})=>{
    const bud = mature(child,site,N.EATER);
    assert.ok(!cn.pendingGrowth?.inputs.has(key));
    bud.close();
    assert.notEqual(cn.policyLayout.inputs[at],key);
    assert.notEqual(cn.weightsIH[0][at],trained);
    assert.ok(!cn.pendingGrowth?.inputs.has(key));
  });
});
