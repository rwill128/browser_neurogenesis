import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { recentBites } from '../../sim-server/public/observatory/exchangePanel.mjs';
import { collectCommand, bestBiteCommands } from '../../sim-server/public/observatory/biteCommands.mjs';
import { snapshotBiteFlow, startBiteFlow } from '../../sim-server/public/observatory/biteFlow.mjs';
import { packView, unpackDisplay, validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';
import { UPTAKE_SLOT } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { PRESSURE_FORWARD, PRESSURE_LATERAL } from '../../sim-server/public/full-sim/js/classes/pressureBearing.mjs';

async function basin(t, to=75) {
  const w=await createBasin({seed:4093,scale:1,rules:136,habitat:'basin',gpu:false});
  t.after(()=>w.dispose());
  while(w.tick<to) w.step();
  return w;
}
const pair = flow => flow.rows.find(r=>r.a===25 && r.b===26);

test('preview matches a second full-world decision with one pressure direction removed',async t=>{
  const w=await basin(t), ref=await basin(t), muted=await basin(t);
  assert.ok(startBiteFlow(w));
  w.step(); ref.step(); muted.step();
  assert.equal(await digest(w),await digest(muted));
  const grid=muted.state.spatialGrid;
  let changed=0;
  grid.observeFood={sight(){},bite(){},decision(brain,input){
    if(brain.softBody.id!==25) return;
    const j=input.length-(brain.softBody.massPoints.length-9)*ORGAN_INPUTS;
    assert.ok(Math.hypot(input[j+PRESSURE_FORWARD],input[j+PRESSURE_LATERAL])>0);
    input[j+PRESSURE_FORWARD]=input[j+PRESSURE_LATERAL]=0;
    changed++;
  }};
  let impulse;
  ref.state.spatialGrid.observeRecoil=(b,p,x,y)=>{
    if(b.id===25 && p===b.massPoints[11]) impulse=[x,y];
  };
  w.step();ref.step();muted.step();
  assert.equal(changed,1);
  assert.equal(await digest(w),await digest(ref));
  const flow=snapshotBiteFlow(w), r=pair(flow), a=r.fangTest;
  assert.ok(validBiteFlow(flow,w));
  assert.equal(a.tick,76);
  assert.equal(a.source,10);
  assert.equal(a.cell,12);
  assert.equal(a.intake,false);
  assert.ok(a.shift>.02);
  for(const [world,strength,angle] of [[ref,a.actual,a.angle],[muted,a.muted,a.mutedAngle]]){
    const p=world.living.get(25).massPoints[11];
    assert.equal(strength,p.currentExertionLevel);
    assert.equal(angle,a.jet?p.jetData.currentAngle+Math.PI:p.swimmerActuation.angle);
  }
  assert.deepEqual([a.x,a.y],impulse);
  assert.equal(r.targetTest.actual,0);
  assert.equal(r.targetTest.shift,0);
  const view=unpackDisplay(packView(w,25).packet);
  assert.ok(view.hasBiteCommands);
  assert.match(recentBites(view,view.living.get(25)),/After the bite · #25.*Tick 77.*57.1%.*55.0%/s);
  assert.ok(observeLife(view,'biteCommands').count>=2);
  const copy=structuredClone(flow);
  a.pose.cells[0]=999;
  a.x=NaN;
  assert.deepEqual(snapshotBiteFlow(w),copy);
  for(const bad of [{tick:77},{source:0},{toward:null},{cell:1000},{muted:2},{shift:0},{later:100},{gain:1e8},
    {x:NaN},{pose:{cells:[],links:[]}},{pose:{...a.pose,links:[0,999]}}]){
    const altered=structuredClone(copy);
    Object.assign(pair(altered).fangTest,bad);
    assert.equal(validBiteFlow(altered,w),false,JSON.stringify(bad));
  }
  assert.ok(!validBiteFlow(copy,{rules:125,tick:77}));
  delete pair(copy).fangTest;delete pair(copy).targetTest;
  assert.ok(validBiteFlow(copy,w));
  assert.equal(bestBiteCommands(copy,w.rules,w.tick).size,0);
});

test('only strictly later strikes accrue and a new largest comparison restarts the count',()=>{
  const row={}, trial={shift:.1,pose:{cells:[1,0,0,1],links:[]}};
  collectCommand(row,'targetTest',trial,3,4);
  collectCommand(row,'targetTest',undefined,3,9);
  collectCommand(row,'targetTest',undefined,4,0);
  collectCommand(row,'targetTest',{...trial,shift:.01},5,2);
  assert.equal(row.targetTest.later,2);
  assert.equal(row.targetTest.gain,2);
  collectCommand(row,'targetTest',{...trial,shift:.2},6,3);
  assert.equal(row.targetTest.later,0);
  assert.equal(row.targetTest.gain,0);
  assert.equal(row.targetTest.tick,6);
});

test('a sparse recording preserves the physical cell, idle decisions and later commands through seeks',async t=>{
  const w=await basin(t,53);
  const dir=await mkdtemp(join(tmpdir(),'ng-command-')), path=join(dir,'test.ngv');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const movie=await openReviewWriter(path);
  t.after(()=>movie.abort());
  for(const tick of [53,55,77,137]){
    while(w.tick<tick) w.step();
    await movie.capture(w);
  }
  await movie.finish();
  const review=await openReview(new Blob([await readFile(path)]));
  for(const i of [2,0,1,3,2]){
    const {view}=await review.frame(i);
    assert.ok(view.hasBiteCommands);
    const responses=bestBiteCommands(view.biteFlow,view.rules,view.tick);
    if(i===0) assert.equal(responses.size,0);
    if(i===1) assert.equal(responses.get(25).test.shift,0);
    if(i===2) assert.equal(responses.get(25).test.tick,76);
    if(i===3) for(const {test} of responses.values()) assert.ok(test.tick>77);
    assert.ok(view.population.every(b=>b.shape===null));
  }
});

test('a separate intake trial keeps pressure intact and reports the push opposite jet exhaust',async t=>{
  const w=await basin(t,77), muted=await basin(t,77);
  startBiteFlow(w);
  w.step();muted.step();
  const grid=muted.state.spatialGrid;
  let receipt, pressure;
  grid.observeFood={sight(){},bite(){},decision(brain,input){
    if(brain.softBody.id!==25) return;
    const j=input.length-(brain.softBody.massPoints.length-9)*ORGAN_INPUTS;
    receipt=input[j+UPTAKE_SLOT];
    pressure=[input[j+PRESSURE_FORWARD],input[j+PRESSURE_LATERAL]];
    input[j+UPTAKE_SLOT]=0;
  }};
  w.step();muted.step();
  const flow=snapshotBiteFlow(w), trial=pair(flow).fangTest;
  assert.ok(validBiteFlow(flow,w));
  assert.equal(trial.tick,78);
  assert.ok(trial.intake && trial.jet && trial.shift>.05);
  assert.equal(trial.signal,receipt);
  assert.ok(Math.hypot(...pressure)>0);
  assert.equal(trial.toward,null);
  assert.equal(trial.later,1);
  assert.equal(trial.gain,pair(flow).paid);
  for(const [b,effort,angle] of [[w,trial.actual,trial.angle],[muted,trial.muted,trial.mutedAngle]]){
    const p=b.living.get(25).massPoints[trial.cell-1];
    assert.equal(p.currentExertionLevel,effort);
    assert.equal(p.jetData.currentAngle+Math.PI,angle);
  }
  const view=unpackDisplay(packView(w,25).packet);
  const panel=recentBites(view,view.living.get(25));
  assert.match(panel,/Felt intake.*Fang 10.*Jet 7.*10.2%.*15.6%/s);
  assert.doesNotMatch(panel,/Gold points toward the pressure/);
});
