import assert from 'node:assert/strict';
import test from 'node:test';
import { gripSample } from '../gripSample.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

// Script only the solver output. A positive flow goes from a to b,
// scrubB means a cleaned b. Every new link needs real disk contact.
const link=(a,b,flow,scrubB=0,age=1)=>({a,b,flow,scrubB,age,scrubA:0,i:0,j:0});
function fixture(frames,prior=[]){
  const pass={forwarded:0,consider(){this.forwarded++}};
  return {tick:10,seed:1,scale:8,population:[],rules:156,clasps:prior,
    state:{claspPass:pass,nextSoftBodyId:50},
    step(){
      this.clasps=frames[this.tick++-10];
      for(const {a,b,age} of this.clasps)if(age===1)pass.consider({id:a},null,{id:b},null);
      // Two hits between the same non-attaching animals count as one pair tick.
      for(let i=0;i<2;i++)pass.consider({id:48},null,{id:49},null);
    }};
}

test('selection admits delayed reversal on split sites and orders ties independently of flow size',async()=>{
  const w=fixture([
    [link(10,20,6),link(4,7,2,.2)],
    [link(10,20,-4,.5,2),link(4,7,0,.1,2),link(7,4,.01),link(4,9,-5,.4)],
    [link(1,2,-5,.1)],
  ]);
  const {primaryFound,selected,opportunities}=await gripSample(w,{ticks:3,parallel:false});
  assert.ok(primaryFound);
  assert.deepEqual([selected.actor,selected.partner,selected.start,selected.tick],[4,7,11,12]);
  assert.equal(selected.clean,.1);
  assert.equal(selected.received,.01);
  assert.equal(selected.links.length,2);
  for(const control of Object.values(selected.controls))assert.equal(control.actor,10);
  assert.deepEqual(opportunities,{diskPairs:5,diskPairTicks:8,newDiskPairs:5,eligibleAttachments:4,transferring:4,joint:4});
  assert.equal(w.state.claspPass.forwarded,11);
});

test('earliest receipt is the fallback, excluding a prior grip, second visit and new birth',async()=>{
  const w=fixture([
    [link(2,3,-1,.1,5),link(4,5,-1),link(9,50,-1,.3)],
    [link(3,2,0,.2,6)],
    [link(4,5,-3,.1),link(6,8,.2,.3)],
  ],[link(2,3,0,.2,4)]);
  const {primaryFound,selected,opportunities}=await gripSample(w,{ticks:3,parallel:false});
  assert.equal(primaryFound,false);
  assert.deepEqual([selected.actor,selected.partner,selected.tick],[4,5,11]);
  assert.equal(selected.controls.joint.actor,2);
  assert.equal(opportunities.joint,0);
  assert.equal(opportunities.eligibleAttachments,2);
});

test('do not mix services from unrelated partners or require the existence of a control',async()=>{
  const w=fixture([[link(0,2,0,.1),link(0,1,-.1)]]);
  const {primaryFound,selected}=await gripSample(w,{ticks:1,parallel:false});
  assert.equal(primaryFound,false);
  assert.deepEqual(selected.controls,{joint:null,cleaning:null,exchange:null});
  const empty=await gripSample(fixture([[link(0,3,0,.5)]]),{ticks:1,parallel:false});
  assert.equal(empty.selected,null);
});

test('an unsuccessful collision can precede a grip and kinship is only inspected at replay',async()=>{
  const w=fixture([[],[link(48,49,-1,.1)]]);
  const {selected}=await gripSample(w,{ticks:2,parallel:false});
  assert.equal(selected.firstHit,11);
  assert.equal(selected.start,12);
  assert.equal(selected.frame.subjects,undefined);
  const before=fixture([[]]);
  const family=id=>({id,observation:{tick:1,regionId:2,ancestors:[{id:5}]},
    parentBodyId:5,pollenParentId:id===48?7:undefined,lineageRootId:0});
  before.living=new Map([48,49,2].map(id=>[id,family(id)]));
  const replay={ticks:1,replay:true,parallel:false,subjects:[48,49],comparators:[2,3,2]};
  const checkpoint=await gripSample(before,replay);
  assert.equal(checkpoint.tick,selected.start-1);
  assert.deepEqual(checkpoint.subjects.map(x=>x.id),[48,49,2,3]);
  assert.deepEqual(checkpoint.subjects[0],{id:48,present:true,born:1,region:2,parent:5,donor:7,root:0,ancestors:[5]});
  assert.deepEqual(checkpoint.subjects[3],{id:3,present:false});
  await assert.rejects(gripSample(before,{...replay,ticks:0,subjects:[48,3]}),/absent/);
});

test('an organism born on the first hit cannot qualify on a later attachment',async()=>{
  const w=fixture([[],[link(48,49,-1,.1),link(47,46,-1)]]);
  w.state.nextSoftBodyId=49;
  const step=w.step;
  w.step=function(){step.call(this);this.state.nextSoftBodyId=50};
  const sample=await gripSample(w,{ticks:2,parallel:false});
  assert.equal(sample.primaryFound,false);
  assert.deepEqual([sample.selected.actor,sample.selected.partner],[47,46]);
  assert.equal(sample.opportunities.eligibleAttachments,1);
});

test('a prospective census leaves the same rules 156 checkpoint bytes as a plain continuation',async t=>{
  const config={seed:1321,scale:2,habitat:'archipelago',rules:156,gpu:false,controller:'adaptive'};
  const a=await createBasin(config), b=await createBasin(config);
  t.after(()=>{a.dispose();b.dispose()});
  const opts={ticks:200,parallel:false};
  const out=await gripSample(a,opts);
  await gripSample(b,{...opts,replay:true});
  assert.ok(out.opportunities.diskPairs>0 && out.opportunities.eligibleAttachments>0);
  assert.equal(await digest(a),await digest(b));
});
