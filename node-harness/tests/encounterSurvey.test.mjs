import assert from 'node:assert/strict';
import test from 'node:test';
import {observeEncounters} from '../../scripts/survey-encounters.mjs';
import {createBasin} from '../../sim-server/public/observatory/world.mjs';
import {checkpointFrames} from '../../sim-server/public/observatory/checkpoints.mjs';
import {NodeType as N,EyeTargetType} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {NODE_EVALUATED,GRIP_EVALUATED} from '../../sim-server/public/full-sim/js/classes/gripLatch.mjs';

test('normal encounter census observes visible decisions without changing any checkpoint bytes',async t=>{
  const options={seed:1321,rules:190,habitat:'tidelands',controller:'adaptive',scale:4,gpu:false};
  const watched=await createBasin(options),plain=await createBasin(options);
  t.after(()=>{watched.dispose();plain.dispose()});
  const study=observeEncounters(watched);
  for(let tick=0;tick<5;tick++){study.step();plain.step()}
  const q=study.report();
  assert.ok(q.all.decisionTicks>0 && q.all.decisionTicks<=q.all.sightTicks);
  assert.equal(q.withDecision.n,q.all.decided);
  study.close();
  assert.ok(!('observeFood' in watched.state.spatialGrid));
  const frames=async w=>{
    const chunks=[];
    for await (const frame of checkpointFrames(w))chunks.push(frame);
    return Buffer.concat(chunks);
  };
  assert.ok((await frames(watched)).equals(await frames(plain)));
});

test('independent observers count fresh motor samples, both parents and distinct prey through deaths',()=>{
  const grid={},state={spatialGrid:grid,nextSoftBodyId:4,instabilityTelemetry:{totalPhysicsRemoved:0},
    globalEnergyGains:{photosynthesis:0,eating:0,predation:0}};
  const body=(id,parents={})=>({id,...parents,energyGainedFromPredation:0,energyGainedFromEating:0,
    energyGainedFromPhotosynthesis:0,massPoints:[{nodeType:N.PREDATOR}],numPredatorNodes:1,blueprintPoints:[]});
  const [mother,donor,u,v]=[0,1,2,3].map(i=>body(i));
  const w={state,tick:0,births:0,population:[mother,donor,u,v],living:new Map(),step(){
    const child=body(state.nextSoftBodyId++,this.tick===2?{parentBodyId:4}:{parentBodyId:0,pollenParentId:1});
    this.tick++;this.births++;this.population.push(child);this.living.set(child.id,child);
  }};
  const study=observeEncounters(w,'neither');
  assert.ok(grid.omitLocalSight && grid.omitFoldSense);
  study.step();study.step();study.step();
  const [a,sibling,child]=[4,5,6].map(i=>w.living.get(i));
  const jet={nodeType:N.JET,__actuationEvaluatedThisTick:GRIP_EVALUATED};
  const eye={nodeType:N.EYE,eyeTargetType:EyeTargetType.FOREIGN_BODY_POINT,seesTarget:true,
    eyeTransmission:0,nearestTargetMagnitude:.2};
  a.massPoints.push(jet,eye);
  grid.observeFood.genetic(a);
  eye.eyeTransmission=1;
  grid.observeFood.genetic(a);
  jet.__actuationEvaluatedThisTick=NODE_EVALUATED;
  a.massPoints.push({...jet},{...eye});
  grid.observeFood.genetic(a);
  const eat=(b,prey)=>{b.energyGainedFromPredation++;grid.observeExchange(b,prey,1)};
  for(const q of [mother,donor,sibling,child,u,u])eat(a,q);
  assert.equal(study.report().all.multiple,0);
  eat(a,v);eat(child,u);
  state.globalEnergyGains.predation+=a.energyGainedFromPredation;
  w.population=w.population.filter(b=>b!==a);
  const q=study.report();
  assert.equal(q.trioBirths,0);
  assert.equal(q.fangBirths.n,3);
  assert.equal(q.fangBirths.sightTicks,2);
  assert.equal(q.fangBirths.decisionTicks,1);
  assert.equal(q.pred,8);
  assert.equal(q.all.other,4);
  assert.equal(q.all.multipleWithFeedingChild,1);
  assert.deepEqual(q.best[0].victims,[2,3]);
  study.close();
  assert.deepEqual(grid,{});
});
