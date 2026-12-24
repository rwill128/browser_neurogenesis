import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { tissuePlan, seedTissues, initTissues, packTissues, readTissues,
  writeTissues, commitTissues } from '../../sim-server/public/observatory/ownerTissues.mjs';

const start = 3;
function model(n, dry = false) {
  const body = {
    absoluteAgeTicks:17, springs:[],
    massPoints:Array.from({length:n},(_,i)=>({
      nodeType:N.EATER, localReserve:8+i, reclaim:i*.2, ageTicks:10+i, shell:.4,
    })),
  };
  const plan=tissuePlan(body), draft=structuredClone(body);
  const worker=initTissues(draft,seedTissues(body));
  const end=start+plan.size;
  const d=new Float64Array(new SharedArrayBuffer(8*(end+1))).fill(-157);
  let reads=0, writes=0;
  const observed=new Proxy(d,{
    get(target,key) { if (key!=='length') ++reads; return target[key]; },
    set(target,key,value) { ++writes; target[key]=value; return true; },
  });
  function pack(carry) {
    writes=0;
    assert.equal(packTissues(body,observed,start,carry,plan,dry),end);
    assert.equal(d[end],-157);
    assert.equal(readTissues(draft,d,start,worker),end);
    return writes;
  }
  function settle(shell=false,accept=true) {
    assert.equal(writeTissues(draft,d,start,worker,shell),end);
    assert.equal(d[end],-157);
    reads=0;
    if (accept) assert.equal(commitTissues(body,observed,start,plan,shell),end);
    ++body.absoluteAgeTicks;
    for (const p of body.massPoints) ++p.ageTicks;
    return reads;
  }
  return { live:body.massPoints, owned:draft.massPoints, pack, settle };
}

test('passive residents transfer just two changing balances and commit a contiguous reserve column',()=>{
  const n=64, {live,owned,pack,settle}=model(n);
  pack(false);
  assert.equal(settle(),n+2);
  for (const p of live) { p.reclaim+=.25; p.localReserve-=.5; }
  assert.equal(pack(true),2*n+2);
  for (const [i,p] of owned.entries()) {
    assert.equal(p.reclaim,live[i].reclaim);
    assert.equal(p.localReserve,live[i].localReserve);
    p.localReserve-=1;
  }
  assert.equal(settle(),n+2);
  assert.equal(live.at(-1).localReserve,owned.at(-1).localReserve);
  pack(true);
  // Coating provides the entire reserve column in its separate receipt.
  assert.equal(settle(true),2);
});

test('only changed power, renewal and recycled stock return with a shell receipt',()=>{
  const {live,owned,pack,settle}=model(48,true);
  pack(false);
  settle();
  live[1].localPower=.5;
  live[7].reclaim=.03;
  live[16].shell=.77;
  pack(true);
  assert.equal(owned[1].localPower,.5);
  assert.equal(owned[7].reclaim,.03);
  assert.equal(owned[16].shell,.77);
  owned[1].localPower=.25;
  owned[7].reclaim=.01;
  Object.assign(owned[47],{localReserve:0,reclaim:.04,localPower:0,renewedTicks:3.5,renewalStep:.03});
  assert.ok(settle(true)<16);
  assert.equal(live[1].localPower,.25);
  assert.equal(live[7].reclaim,.01);
  assert.equal(live[47].localReserve,55);
  for (const key of ['localPower','reclaim','renewedTicks','renewalStep'])
    assert.equal(live[47][key],owned[47][key]);
});

test('carried power follows depletion, restored supply, and a rejected motor charge',()=>{
  const {live,owned,pack,settle}=model(8);
  pack(false);
  owned[3].localPower=.3;
  settle();
  assert.equal(live[3].localPower,.3);
  for (const [opening,after] of [[.3,.3],[1,.9],[0,0],[1,1],[.4,0]]) {
    live[3].localPower=opening;
    pack(true);
    assert.equal(owned[3].localPower,opening);
    owned[3].localPower=after;
    settle();
    assert.equal(live[3].localPower,after);
    assert.equal(live[2].localPower,undefined);
  }
  live[3].localPower=.8;
  pack(true);
  owned[3].localPower=.1;
  settle(false,false);
  assert.equal(live[3].localPower,.8);
  pack(false);
  assert.equal(owned[3].localPower,.8);
  settle();
  pack(true);
  assert.equal(owned[3].localPower,.8);
});

test('commands and impairments clear after acceptance or fallback, including a maximally populated cold frame',()=>{
  const {live,owned,pack,settle}=model(37,true);
  const active={
    __actuationEvaluatedThisTick:7,currentExertionLevel:.4,isGrabbing:true,
    reefContact:{gripped:true},dyeLoad:.3,fouling:0,reactionArmor:.2,senescenceScale:.7,
  };
  for (const p of live) Object.assign(p,active,{renewedTicks:1,renewalStep:.02});
  pack(false);
  settle();
  for (const p of live) for (const key in active) delete p[key];
  Object.assign(live[32],active);
  pack(true);
  for (const [i,p] of owned.entries()) {
    assert.equal(p.currentExertionLevel,i===32 ? .4 : 0);
    assert.equal(p.__actuationEvaluatedThisTick,i===32?7:0);
    assert.equal(p.fouling,i===32?0:undefined);
    assert.equal(!!p.reefContact,i===32);
  }
  Object.assign(owned[32],{localPower:0,localReserve:0,reclaim:0,renewedTicks:17});
  settle(false,false);
  for (const key in active) delete live[32][key];
  pack(false);
  assert.equal(owned[32].localReserve,live[32].localReserve);
  assert.equal(owned[32].localPower,1);
  assert.equal(owned[32].reclaim,live[32].reclaim);
  assert.equal(owned[32].renewedTicks,1);
  assert.equal(owned[32].currentExertionLevel,0);
  assert.equal(owned[32].isGrabbing,false);
  assert.equal(owned[32].reefContact,undefined);
  assert.equal(owned[32].reactionArmor,undefined);
});
