import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { commandPlan, seedCommands, initCommands, packCommands, readCommands, writeCommands, commitCommands }
  from '../../sim-server/public/observatory/ownerCommands.mjs';
import { tissuePlan, seedTissues, initTissues, packTissues, readTissues }
  from '../../sim-server/public/observatory/ownerTissues.mjs';
import { lastTouch } from '../../sim-server/public/full-sim/js/classes/touchResponse.mjs';
import { lastLocalResponse } from '../../sim-server/public/full-sim/js/classes/localMotor.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { toothAxis } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';

const options={scale:4,seed:1467904446,habitat:'archipelago',controller:'genetic',rules:221,spawnEyes:false,gpu:false};
const dt=1/60;
function commands(b) {
  const points=b.massPoints.map(p=>[
    p.actuationCooldownByChannel,p.__actuationEvaluatedThisTick,p.isGrabbing,
    p.currentExertionLevel,p.jawCommand,p.jetData?.currentAngle,p.jetData?.currentMagnitude,
    p.footActuation,p.swimmerActuation,p.dyeColor,lastTouch(p),lastLocalResponse(p),
  ]);
  const edges=b.muscles?.map(s=>[s.actuationCooldownByChannel,s.__actuationEvaluatedThisTick,s.excitation]);
  return structuredClone([points,edges,b.actuationEvaluations,b.actuationSkips,b.actuationIntervalSamples,
    b.actuationIntervalTotal,b.actuationEvaluationsByNodeType,b.actuationSkipsByNodeType,b.depthSense,
    b.preyTargetId,b.observation.experience.choices]);
}

test('worker clocks, grip, color, socket and observations commit once even across a discarded turn',async t=>{
  const w=await createBasin(options);
  t.after(()=>w.dispose());
  const live=w.population.find(b=>b.id===7);
  const control=decodeBody(encodeBody(live),w.state,w.rules);
  const draft=decodeBody(encodeBody(live),w.state,w.rules);
  for (const b of [live,control,draft]) {
    b.spatialGrid={};
    b.observation={experience:{choices:0}};
    Object.assign(b.motionGene,{drive:1,pulse:.5,touch:.5,spacingSense:false,foodSense:false,
      sunSense:false,waterSense:false,landSense:false,preySense:true,preyApproach:1,preyCross:.5});
    for (const p of b.massPoints) p.activationIntervalGene=2;
    for (const s of b.muscles) s.activationIntervalGene=3;
  }
  const fang=live.massPoints.findIndex(p=>p.nodeType===N.PREDATOR&&!p.thorn);
  const outlet=live.massPoints.findIndex(p=>p.canBeGrabber && [N.SWIMMER,N.JET].includes(p.nodeType));
  assert.ok(fang>=0 && outlet>=0 && live.muscles.length);
  const plan=commandPlan(live), worker=initCommands(draft,structuredClone(seedCommands(live,plan)));
  assert.equal(plan.size,worker.size);
  const row=new Float64Array(new SharedArrayBuffer(8*(plan.size+2))).fill(-100);
  let carry=false, jaw=false, missed=false, held=false;
  for (let tick=1;tick<=11;tick++) {
    for (const b of [live,control,draft]) {
      b.absoluteAgeTicks=tick;
      b.spatialGrid.surfaceTick=tick;
    }
    for (const b of [live,control]) b.massPoints[outlet].impactLoad=tick%4===1 ? .4 : undefined;
    const prior=commands(live);
    assert.ok(packCommands(live,plan,row,1,carry));
    assert.equal(plan.turning,!(live.massPoints[outlet].actuationCooldownByChannel.node>0));
    assert.equal(plan.fang,!(live.massPoints[fang].actuationCooldownByChannel.node>0));
    readCommands(draft,worker,row,1);
    function prepare(b) {
      const p=b.massPoints[fang];
      const axis=toothAxis(b,p,.5,true,221);
      const sign=tick>6 ? -1 : 1;
      const match={fang:p,dx:axis.ux*2,dy:axis.uy*2,nearest:4,target:{
        bodyRef:{id:40+sign},preyVX:.4,preyVY:.3,shell0:.2,reserve0:40,
      }};
      const cells={courses:{prey:()=>tick>8 ? null : match},index:()=>0};
      b._prepareCommands(dt,w.fluid,cells,true);
    }
    prepare(draft);
    writeCommands(draft,worker,row,1);
    assert.deepEqual(commands(live),prior);
    prepare(control);
    if (tick===4) {
      prepare(live);
      draft.massPoints[fang].actuationCooldownByChannel.node=99;
      draft.preyTargetId=1001;
      missed=true;
      carry=false;
    } else {
      commitCommands(live,plan,row,1);
      carry=true;
    }
    assert.deepEqual(commands(live),commands(control),'turn '+tick);
    assert.deepEqual(Object.keys(live.actuationEvaluationsByNodeType),Object.keys(control.actuationEvaluationsByNodeType));
    assert.deepEqual(Object.keys(live.actuationSkipsByNodeType),Object.keys(control.actuationSkipsByNodeType));
    jaw ||= live.massPoints[fang].jawCommand!==undefined;
    held ||= !plan.turning;
    assert.equal(row[0],-100);
    assert.equal(row.at(-1),-100);
  }
  assert.ok(held && missed && jaw && lastTouch(live.massPoints[outlet]));
  assert.equal(live.preyTargetId,undefined);
  assert.ok(live.depthSense.age>0);
});

test('a planted foot and obstructed fang keep their separate commands and touch observations',async t=>{
  const w=await createBasin({...options,habitat:'tidelands'});
  t.after(()=>w.dispose());
  const b=w.population.find(b=>b.massPoints.some(p=>p.nodeType===N.FOOT) &&
    b.massPoints.some(p=>p.nodeType===N.PREDATOR && !p.thorn));
  const control=decodeBody(encodeBody(b),w.state,w.rules);
  const draft=decodeBody(encodeBody(b),w.state,w.rules);
  const foot=b.massPoints.findIndex(p=>p.nodeType===N.FOOT);
  const fang=b.massPoints.findIndex(p=>p.nodeType===N.PREDATOR && !p.thorn);
  for (const body of [b,control,draft]) {
    body.spatialGrid={surfaceTick:10};
    body.observation={experience:{choices:0}};
    Object.assign(body.motionGene,{drive:1,touch:.6,spacingSense:false,foodSense:false,
      sunSense:false,waterSense:false,landSense:false,preySense:false});
    const tooth=body.massPoints[fang];
    tooth.foldGain=1;
    tooth.fangBias=.5;
    const blocker=body.massPoints.find(p=>p!==tooth && p.nodeType!==N.FOOT);
    Object.assign(blocker.pos,{x:tooth.pos.x+.05,y:tooth.pos.y+.05});
    if (body!==draft) body.massPoints[foot].reefContact={gripped:true};
  }
  const plan=commandPlan(b), worker=initCommands(draft,structuredClone(seedCommands(b,plan)));
  const row=new Float64Array(plan.size);
  assert.ok(packCommands(b,plan,row,0,false));
  readCommands(draft,worker,row,0);
  draft._prepareCommands(dt,w.fluid,null,true);
  writeCommands(draft,worker,row,0);
  commitCommands(b,plan,row,0);
  control._prepareCommands(dt,w.fluid,null,true);
  assert.deepEqual(commands(b),commands(control));
  assert.ok(lastTouch(b.massPoints[foot]));
  assert.ok(lastLocalResponse(b.massPoints[fang])?.fold);
});

test('rejected proposals and sparse tissue refreshes cannot retain a new stroke or contact',async t=>{
  const w=await createBasin(options);
  t.after(()=>w.dispose());
  const b=w.population.find(b=>b.id===7), draft=decodeBody(encodeBody(b),w.state,w.rules);
  for (const body of [b,draft]) {
    body.spatialGrid={surfaceTick:10};
    Object.assign(body.motionGene,{drive:1,pulse:.5,touch:.8,spacingSense:false,
      foodSense:false,preySense:false,sunSense:false,waterSense:false,landSense:false});
  }
  const layout=tissuePlan(b), workerLayout=initTissues(draft,structuredClone(seedTissues(b)));
  const plan=commandPlan(b), worker=initCommands(draft,structuredClone(seedCommands(b,plan)));
  const row=new Float64Array(layout.size+plan.size);
  const i=b.massPoints.findIndex(p=>p.canBeGrabber && [N.SWIMMER,N.JET].includes(p.nodeType));
  const p=b.massPoints[i], q=draft.massPoints[i];
  p.touchBias=0;
  q.touchBias=0;
  function send(resident) {
    assert.equal(packTissues(b,row,0,resident,layout),layout.size);
    assert.equal(readTissues(draft,row,0,workerLayout),layout.size);
  }
  for (const accepted of [false,true]) {
    p.impactLoad=.4;
    p.isGrabbing=false;
    p.currentExertionLevel=0;
    p.__actuationEvaluatedThisTick=false;
    send(false);
    assert.ok(packCommands(b,plan,row,layout.size,false));
    readCommands(draft,worker,row,layout.size);
    draft._prepareCommands(dt,w.fluid,null,true);
    writeCommands(draft,worker,row,layout.size);
    assert.ok(q.feedingContact && q.currentExertionLevel>0 && q.__actuationEvaluatedThisTick);
    assert.equal(p.currentExertionLevel,0);
    if (accepted) {
      commitCommands(b,plan,row,layout.size);
      layout.acceptedAge=b.absoluteAgeTicks;
      // The coordinator has silenced the motor before the next snapshot.
      p.isGrabbing=false;
      p.currentExertionLevel=0;
      p.__actuationEvaluatedThisTick=false;
    }
    p.impactLoad=undefined;
    b.absoluteAgeTicks++;
    send(accepted);
    assert.ok(!q.feedingContact && !q.reefContact && !q.isGrabbing);
    assert.equal(q.currentExertionLevel,0);
    assert.ok(!q.__actuationEvaluatedThisTick);
  }
});

test('optional brain, eye, missing genes and intervention hooks retain ordinary command preparation',async t=>{
  const w=await createBasin(options);
  t.after(()=>w.dispose());
  const b=w.population[0], plan=commandPlan(b),row=new Float64Array(plan.size);
  const first=b.massPoints[0];
  assert.ok(packCommands(b,plan,row,0,false));
  b.spatialGrid.observeLocalMotor=()=>{};
  assert.equal(packCommands(b,plan,row,0,false),false);
  first.nodeType=N.EYE;
  assert.equal(commandPlan(b),undefined);
  first.nodeType=N.NEURON;
  assert.equal(commandPlan(b),undefined);
  first.nodeType=N.SWIMMER;
  first.activationIntervalGene=undefined;
  assert.equal(commandPlan(b),undefined);
});
