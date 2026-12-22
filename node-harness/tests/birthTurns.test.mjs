import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleBalance} from '../../sim-server/public/full-sim/js/engine/gripBalance.mjs';
import {startBirthTurns,beginBirthTurns,admitGripBirth,birthPartners,BIRTH_TURN_TICKS} from '../../sim-server/public/observatory/birthTurns.mjs';
import {observeLife} from '../../sim-server/public/observatory/activity.mjs';
import {createBasin} from '../../sim-server/public/observatory/world.mjs';
import {packView,unpackDisplay,unpackRecording} from '../../sim-server/public/observatory/viewPacket.mjs';
import {recordGrips} from '../../sim-server/public/observatory/gripHistory.mjs';
import {packClasp,readClasps} from '../../sim-server/public/observatory/claspState.mjs';

const birth=(id,parentBodyId=0,pollenParentId=null)=>({id,parentBodyId,pollenParentId,
  birthOrigin:'reproduction_offspring',absoluteAgeTicks:0});
function fixture(rules=168){
  const body=id=>({id,observation:{},massPoints:[{},{}],currentMaxEnergy:200});
  const a=body(0),b=body(1),w={rules,tick:4,living:new Map([[0,a],[1,b]])};
  startBirthTurns(w);
  const row={a:0,b:1,i:1,j:0,age:4,flow:.25,forward:.25,backward:0,match:1,conductance:.02,tension:0,
    scrubA:0,scrubB:0,cleanA:0,cleanB:0};
  function frame(flow,children=[],r=row){
    const {i,j}=r,p=a.massPoints[i],q=b.massPoints[j];
    w.tick++;
    for(const child of w.living.values())if(child.id>=2)child.absoluteAgeTicks++;
    a.ticksSinceLastReproduction=b.ticksSinceLastReproduction=0; // even a pollen event may reset it
    r.age++;
    p.localReserve=flow>0?70:30;
    q.localReserve=50;
    sampleBalance(r,w.tick,.5,a,p,b,q,0);
    r.flow=flow;
    if(flow>0)r.forward+=flow;
    else r.backward-=flow;
    const saved=structuredClone(r);
    recordGrips([{a,p,b,q,row:r}],w.tick,beginBirthTurns(w,1));
    for(const child of children){
      w.living.set(child.id,child);
      admitGripBirth(w,child);
    }
    assert.deepEqual(r,saved);
    const packet=packClasp(r,w.tick,false,false,w);
    assert.deepEqual(readClasps([packet],w,4),[packet]);
    return packet;
  }
  return {w,row,frame};
}

test('a direct brood is confirmed at admission, even on the first step after restoring a grip',()=>{
  const {w,frame,row}=fixture();
  const first=frame(-.03,[birth(2),birth(3),birth(4,1)]);
  assert.deepEqual(first.birthTurn,{tick:5,age:5,before:.25,after:-.03,a:[2,3],b:[4]});
  const copy=structuredClone(first.birthTurn);
  first.birthTurn.a.length=0;
  row.i=0; // the same link survived compaction
  w.living.delete(3);
  assert.deepEqual(frame(-.02).birthTurn,copy);
  assert.equal(frame(.01).birthTurn,undefined);
  assert.equal(frame(-.01).birthTurn,undefined);
  assert.deepEqual(frame(.02,[birth(5,1)]).birthTurn,{tick:9,age:9,before:-.01,after:.02,b:[5]});
  assert.equal(frame(0).birthTurn,undefined);
  assert.equal(frame(-.01,[birth(6)]).birthTurn,undefined);
});

test('an imported brood beyond the ordinary limit is not silently truncated',()=>{
  const {frame}=fixture();
  const kids=Array.from({length:6},(_,i)=>birth(i+2));
  assert.equal(frame(-.03,kids).birthTurn,undefined);
});

test('older frames and older rules do not offer the birth reversal finder',async t=>{
  for(const rules of [161,168]){
    const w=await createBasin({rules,scale:1,seed:1321,gpu:false,controller:'adaptive'});
    t.after(()=>w.dispose());
    const {packet}=packView(w);
    const {birthTurns,...older}=packet;
    const live=unpackDisplay(packet);
    assert.equal(live.hasBirthTurns,rules===168);
    assert.equal(unpackDisplay(older,live).hasBirthTurns,false);
    assert.equal(unpackRecording(packet).hasBirthTurns,rules===168);
    assert.throws(()=>unpackRecording({...older,birthTurns:rules===168?1:true}),/birth turn marker/);
  }
});

test('no event from a seed, pollen, a reset clock, steady flow or a new grip on the same cells',()=>{
  for(const kids of [[],[birth(2,1,0)],[birth(2,0,1)],[{...birth(2),birthOrigin:'unknown'}]])
    assert.equal(fixture().frame(-.03,kids).birthTurn,undefined);
  assert.equal(fixture(161).frame(-.03,[birth(2)]).birthTurn,undefined);
  assert.equal(fixture().frame(.02,[birth(2)]).birthTurn,undefined);
  const {row,frame}=fixture();
  assert.ok(frame(-.02,[birth(2)]).birthTurn);
  const replacement={...row,age:0,flow:0,forward:0,backward:0};
  assert.equal(frame(.02,[birth(3)],replacement).birthTurn,undefined);
});

test('a still-reversed link expires on simulation ticks and cannot cross a restore',()=>{
  const {row,frame,w}=fixture();
  assert.ok(frame(-.02,[birth(2)]).birthTurn);
  const restored={...w};
  startBirthTurns(restored);
  assert.equal(packClasp(row,w.tick,false,false,restored).birthTurn,undefined);
  for(let i=1;i<BIRTH_TURN_TICKS;i++)assert.ok(frame(-.01).birthTurn);
  assert.equal(frame(-.01).birthTurn,undefined);
});

test('the finder follows only parents and chooses distinct partners by the strongest live reversal',()=>{
  const {w,frame}=fixture();
  const r=frame(-.03,[birth(2)]);
  w.population=[...w.living.values()];
  w.clasps=[r];
  const match=()=>observeLife(w,'birthTurn');
  assert.equal(match().count,1);
  assert.equal(match().body.id,0);
  assert.equal(observeLife(w,'claspGiving',null,null,false,'birthTurn').count,0);
  assert.equal(observeLife(w,'claspReceiving',null,null,false,'birthTurn').body.id,0);
  assert.deepEqual(birthPartners(w,0),[1]);
  assert.deepEqual(birthPartners(w,1),[]);
  w.living.set(3,{id:3});
  w.living.set(4,{id:4});
  w.clasps.push({...r,i:0,flow:-.04},
    {b:0,a:4,flow:.05,birthTurn:{b:[2]}},{a:0,b:3,flow:-.05,birthTurn:{a:[2]}});
  assert.deepEqual(birthPartners(w,0),[3,4]);
  w.clasps.reverse();
  assert.deepEqual(birthPartners(w,0),[3,4]);
  w.living.delete(3);
  assert.deepEqual(birthPartners(w,0),[4,1]);
  w.clasps=[{...r,birthTurn:undefined}];
  assert.equal(match().count,0);
  assert.deepEqual(birthPartners(w,0),[]);
});

test('recorded reversals validate elapsed age, direction, direct parent and IDs without mesh reads',()=>{
  const {w,frame}=fixture();
  const packet=frame(-.03,[birth(2)]),{birthTurn,...legacy}=packet;
  for(const body of w.living.values()){
    body.cellCount=2;
    Object.defineProperty(body,'massPoints',{get(){throw Error('mesh read');}});
  }
  assert.ok(readClasps([legacy],w,4));
  for(const bad of [null,{...birthTurn,a:[]},{...birthTurn,a:[2,2]},{...birthTurn,a:[9]},
    {...birthTurn,tick:w.tick+1},{...birthTurn,age:1},{...birthTurn,before:0},
    {...birthTurn,after:-.01},{...birthTurn,before:-.3},{...birthTurn,b:[2]}])
    assert.throws(()=>readClasps([{...packet,birthTurn:bad}],w,4),/birth reversal/);
  w.living.get(2).pollenParentId=1;
  assert.throws(()=>readClasps([packet],w,4),/birth reversal/);
});

test('a later reversal receipt cannot spend the same transfer twice',()=>{
  const {frame,w}=fixture(162);
  const birthFrame=frame(-.03,[birth(2)]);
  assert.ok(birthFrame.birthTurn);
  const row=frame(-.02);
  // Each observation fits 0.04 separately. Together they require 0.05.
  assert.throws(()=>readClasps([{...row,backward:.04}],w,4),/birth reversal/);
  const later=frame(.03,[birth(3,1)]);
  assert.ok(later.birthTurn);
  const other=frame(.02);
  assert.throws(()=>readClasps([{...other,forward:.04}],w,4),/birth reversal/);
});

test('birth turns need recording support and a consistent brood and death count',()=>{
  const {frame,w}=fixture();
  frame(-.02,[birth(2),birth(3),birth(4,1)]);
  const row=frame(-.01);
  w.living.get(0).observation.offspring=2;
  w.living.get(1).observation.offspring=1;
  const view={...w,births:3,deaths:0,hasBirthTurns:true};
  assert.ok(readClasps([row],view,4));
  const bad=fields=>assert.throws(()=>readClasps([row],{...view,...fields},4),/birth reversal/);
  bad({hasBirthTurns:false});
  bad({births:2});
  w.living.get(0).observation.offspring=1;
  bad({});
  w.living.get(0).observation.offspring=2;
  w.living.delete(2);
  bad({});
  w.living.delete(4);
  bad({deaths:1});
  assert.ok(readClasps([row],{...view,deaths:2},4));
});
