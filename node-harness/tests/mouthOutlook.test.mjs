import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { priorFringe, issueOutlook, settleOutlook, validOutlook, clearOutlook, OUTLOOK_RULES, HORIZON } from '../../sim-server/public/full-sim/js/classes/mouthOutlook.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { expectationPanel, inspectExpectation } from '../../sim-server/public/observatory/expectationView.mjs';
import { completedOutlook } from '../../sim-server/public/observatory/fringeView.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { auditOutlook } from '../../scripts/audit-outlook.mjs';

const brain=b=>b.brain?.brainNode?.neuronData;
const world=async(t,rules=OUTLOOK_RULES)=>{
  const w=await createBasin({scale:1,habitat:'basin',seed:1321,rules,gpu:false});
  t.after(()=>w.dispose());
  return w;
};

test('read the earlier value on the strongest current mouth, not the previous winner or an eye',()=>{
  const points=[N.EATER,N.EATER,N.EYE].map(nodeType=>({nodeType}));
  const input=Array(52).fill(0), previous=input.slice();
  input[17]=.25; input[33]=.75; input[49]=.75;
  previous[17]=1; previous[33]=.125; previous[49]=.9;
  assert.equal(priorFringe(points,input,previous,16,.75),.125);
  input[17]=.75;
  assert.equal(priorFringe(points,input,previous,16,.75),.5625);
  assert.equal(priorFringe(points,input,null,16,.75),.75);
});

test('a choice forecasts exactly the next twelve excess rewards, ignoring its own payoff and the thirteenth',()=>{
  const e={count:0, room:40, fringe:{}};
  function step(value,signal=0) {
    e.fringe.pending=signal;
    issueOutlook(e,.25,.8);
    assert.ok(validOutlook(e,.8,true));
    e.fringe.signal=signal;
    e.count++;
    settleOutlook(e,value,.5);
  }
  step(-800,.5);
  for(let i=1;i<HORIZON;i++) step(i===1?8:0,.5);
  assert.equal(e.outlook.count,0);
  assert.equal(e.outlook.queue.length,12);
  step(4096,.5);
  const o=e.outlook;
  assert.equal(o.recent.observed,5);
  assert.equal(o.recent.predicted,0);
  assert.equal(o.recent.credit,0);
  assert.equal(o.count,1);
  assert.ok(o.level>0 && o.change>0);
  assert.equal(o.queue.length,12);
  // The other predictions were issued before this lesson arrived.
  assert.ok(o.queue.every(r=>r.predicted===0));
  const old=o.recent;
  step(9,.5);
  assert.equal(old.observed,5);
  assert.equal(o.lastCredit,o.queue.at(-1).predicted*.8);
  assert.ok(o.lastCredit>0);
  clearOutlook(o);
  assert.ok(!o.queue.length && !o.pending && o.level>0);
});

test('the direction of the association is learned and both signs are possible',()=>{
  for (const sign of [-1,1]) {
    const e={count:0,room:100,fringe:{}};
    for(let i=0;i<80;i++) {
      const rising=i%2===0;
      for(let j=0;j<=HORIZON;j++) {
        e.fringe.pending=j===0 ? .6 : 0;
        issueOutlook(e,rising ? .4 : .8,1);
        e.count++;
        settleOutlook(e,j===2?(rising?sign:-sign)*30:0,.98);
      }
    }
    const o=e.outlook;
    e.fringe.pending=.6;
    issueOutlook(e,.4,1);
    const rising=o.pending.predicted;
    issueOutlook(e,.8,1);
    assert.ok(sign*rising>15 && sign*o.pending.predicted< -15);
    e.fringe.pending=1;
    issueOutlook(e,.8,1);
    assert.equal(o.pending,undefined);
    e.fringe.pending=.6;
    e.room=0;
    issueOutlook(e,.4,1);
    assert.equal(Math.abs(o.pending.predicted),0);
  }
});

test('save, continue and review a live sequence with unresolved outcomes and reject impossible credit',async t=>{
  const w=await world(t);
  while(w.tick<103)w.step();
  const b=w.living.get(42), nd=brain(b), e=nd.expectation, o=e.outlook;
  assert.ok(o.pending && o.queue.length && o.count);
  const decode=()=>decodeBody(encodeBody(b),w.state,w.rules);
  assert.ok(decode());
  for(const [obj,key,value] of [[o.pending,'prior',-1],[o.pending,'predicted',12],[o.pending,'credit',NaN],
    [o.queue[0],'at',e.count-12],[o.queue[0],'observed',Infinity],[o.recent,'at',e.count],
    [o,'single',-129],[o,'change',129],[o,'lastCredit',129],[o,'queue',Array(13).fill(o.queue[0])]]) {
    const prev=obj[key]; obj[key]=value;
    assert.throws(decode,/Invalid/); obj[key]=prev;
  }
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  assert.equal(await digest(w),await digest(copy));
  const observed = inspectExpectation(nd,w.rules);
  assert.deepEqual(Object.keys(observed.outlook).sort(),['count','recent']);
  assert.doesNotMatch(JSON.stringify(observed),/pending|queue/);
  const panel=()=>expectationPanel({...nd,expectation:observed},w.rules,(k,v)=>k+' '+v,.5);
  assert.match(panel(),/12-step forecast.*Strength only.*With change.*Actual outcome/s);
  const view=unpackDisplay(packView(w,42).packet);
  assert.ok(view.hasMouthOutlook);
  assert.equal(view.living.get(42).mouthOutlook,completedOutlook(b));
  const recent=observed.outlook.recent;
  recent.at=e.count;
  assert.ok(!panel().includes('12-step forecast'));
  assert.notEqual(recent.at,o.recent.at);
  for(let i=0;i<35;i++){w.step();copy.step()}
  assert.equal(await digest(w),await digest(copy));
});

test('the independent audit reproduces outcomes, counts held decisions and never changes physics',async t=>{
  const w=await world(t), ref=await world(t);
  for(let i=0;i<160;i++)ref.step();
  const r=await auditOutlook(w,{ticks:160,expect:await digest(ref)});
  assert.ok(r.completed>10);
  assert.equal(r.completed,r.groups.all.n);
  assert.equal(r.completed,r.groups.fresh.n+r.groups.held.n);
  assert.equal(r.completed+r.incomplete,r.issued);
  assert.ok(!('observeFood' in w.state.spatialGrid));
  const old=await world(t,135);
  old.step();
  assert.ok(!unpackDisplay(packView(old).packet).hasMouthOutlook);
  await assert.rejects(auditOutlook(old,{ticks:40}));
});

test('delayed baseline is charged once on the sampled action and never changes the older eligibility trace',async t=>{
  const {trainRecurrentPolicy}=await import('../../sim-server/public/full-sim/js/classes/recurrentLearning.mjs');
  const w=await world(t);
  while(w.tick<104)w.step();
  const nd=brain(w.living.get(42));
  assert.ok(nd.eligibility && nd.experienceBuffer.at(-1).outlookCredit>0);
  const training=mode=>{
    const copy=structuredClone(nd);
    for(const r of copy.experienceBuffer) {
      if (mode==='equivalent') r.immediateForecast+=r.outlookCredit/2;
      if (mode!=='ordinary') delete r.outlookCredit;
    }
    trainRecurrentPolicy(copy);
    return copy;
  };
  const normal=training('ordinary'), no=training('off'), equivalent=training('equivalent');
  assert.equal(normal.rewardBaseline,no.rewardBaseline);
  assert.equal(normal.returnPower,no.returnPower);
  assert.deepEqual(normal.eligibility,no.eligibility);
  assert.notDeepEqual(normal.biasesO,no.biasesO);
  for(const key of ['biasesO','biasesH','weightsIH','weightsHH','weightsHO']) {
    const values=rows=>Array.from(rows,r=>typeof r==='number'?r:Array.from(r)).flat();
    const a=values(normal[key]),b=values(equivalent[key]);
    assert.equal(a.length,b.length);
    assert.ok(a.every((x,i)=>Math.abs(x-b[i])<=1e-12),key);
  }
});

test('the meal comparison advances private delayed returns without changing a live pending fit',async t=>{
  const {noteMeal,settleMeal}=await import('../../sim-server/public/observatory/mealLesson.mjs');
  const w=await world(t);
  while(w.tick<103)w.step();
  const b=w.living.get(42),nd=brain(b),before=structuredClone(nd.expectation.outlook),row={};
  noteMeal(row,b,w.tick,5);
  settleMeal(row,b.brain,w.tick+1);
  const alternate=row.lessonPending.shadow.expectation.outlook;
  assert.notDeepEqual(alternate.queue,before.queue);
  assert.deepEqual(nd.expectation.outlook,before);
});
