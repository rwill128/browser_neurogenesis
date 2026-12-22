import test from 'node:test';
import assert from 'node:assert/strict';
import {claspPanel, transferSites} from '../../sim-server/public/observatory/claspView.mjs';
import {pairTracker} from '../../sim-server/public/observatory/pairTracker.mjs';
import {recordGrips} from '../../sim-server/public/observatory/gripHistory.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';

function actors(){
  const make=(id,roles)=>({id,observation:{},massPoints:roles.map((nodeType,i)=>({
    pos:{x:75+15*i,y:80+id*20},nodeType,radius:1
  })),getAveragePosition(){return this.massPoints[0].pos}});
  const a=make(0,[N.NEURON,N.REPULSOR]),b=make(3,[N.EYE,N.PHOTOSYNTHETIC]);
  const world={rules:159,version:0,living:new Map([[0,a],[3,b]]),tick:4};
  const link={a:0,b:3,i:0,j:0,age:1,flow:.02,scrubA:0,scrubB:0};
  return {world,link,a,b};
}

test('one flowing grip names its actual cells in either orientation, two flowing grips suppress the claim',()=>{
  const {world:w,link:r,a}=actors();
  const links=[r,{...r,i:1,j:1,flow:0},{...r,b:5}];
  const forward=transferSites(w,links,0,3);
  assert.deepEqual(forward.names,['Neuron 1','Eye 1']);
  assert.ok(forward.forward);
  const back=transferSites(w,links,3,0);
  assert.deepEqual(back.names,['Eye 1','Neuron 1']);
  assert.ok(!back.forward);
  links[1].flow=-.01;
  assert.equal(transferSites(w,links,0,3),undefined);
  r.flow=0;
  assert.equal(transferSites(w,links,0,3).forward,false);
  a.massPoints[1].detached=true;
  assert.equal(transferSites(w,links,0,3),undefined);
});

test('the encounter list offers one camera button per surviving pair even after release',()=>{
  const {world:w,link,a,b}=actors();
  const read=(k,v)=>k+v;
  const panel=()=>claspPanel(w,a,null,read,read);
  for(const tick of [1,3])recordGrips([{a,b,p:a.massPoints[0],q:b.massPoints[0],row:link}],tick);
  assert.equal(panel().html.match(/data-visit-partner="3" data-owner="0"/g).length,1);
  w.living.delete(3);
  assert.doesNotMatch(panel().html,/data-visit-partner/);
  w.living.set(3,b);
  w.living.delete(0);
  assert.doesNotMatch(panel().html,/data-visit-partner/);
});

test('watching repeat visits survives release and rewind, ends on death and never substitutes a new partner',t=>{
  const markers=[0,1].map(()=>({firstElementChild:{style:{},setAttribute(){}},querySelector:()=>({setAttribute(){}})}));
  const root={querySelectorAll:()=>markers},before=globalThis.document;
  globalThis.document={getElementById:id=>id==='pairFocus'?root:{}};
  t.after(()=>{if(before)globalThis.document=before;else delete globalThis.document});
  const camera={view:{w:640,h:400,z:1},framePair(){},screenPos:p=>p};
  const {world:w,link:r}=actors();
  const seen=[],tracker=pairTracker((body,id,visits)=>seen.push([body.id,id,visits]));
  tracker.startVisits(0,3);
  const show=(tick,...links)=>{
    w.tick=tick;w.clasps=links;w.version++;
    tracker.update(w,camera);
    return markers.map(m=>m.firstElementChild.textContent);
  };
  assert.deepEqual(show(5,r),['#0 · Neuron 1 · Sending','#3 · Eye 1 · Receiving']);
  assert.deepEqual(show(10,{...r,b:5}),['#0 · No grip','#3 · No grip']);
  markers[1].firstElementChild.onclick();
  assert.deepEqual(seen,[[3,0,true]]);
  assert.equal(tracker.bitePair,null);
  assert.deepEqual(show(12,{...r,i:1,j:1,flow:-.01}),
    ['#0 · Repulsor 2 · Receiving','#3 · Chloroplast 2 · Sending']);
  assert.deepEqual(show(4),['#0 · No grip','#3 · No grip']);
  w.living.delete(0);show(15);
  assert.ok(!tracker.active && root.hidden);
});
