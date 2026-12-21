import assert from 'node:assert/strict';
import test from 'node:test';
import { claspMatch, claspIndex, claspPanel, claspRulesFor, gripInjuries, showClaspWatch } from '../../sim-server/public/observatory/claspView.mjs';
import { recordGrips, recordPartnerWound } from '../../sim-server/public/observatory/gripHistory.mjs';
import { pairTracker } from '../../sim-server/public/observatory/pairTracker.mjs';

const line = (label,value)=>label+' '+value+'\n';
function fixture() {
  const [a,b,c]=[0,1,2].map(id=>({id,observation:{},massPoints:[{radius:2}]}));
  const world={tick:0,rules:158,living:new Map([a,b,c].map(x=>[x.id,x]))};
  const grip=(x,y,clean=0)=>({a:x,b:y,p:x.massPoints[0],q:y.massPoints[0],
    row:{a:x.id,b:y.id,i:0,j:0,age:1,flow:-.25,forward:0,backward:.25,scrubB:clean,scrubA:0,
      cleanB:clean,cleanA:0,tension:.1,match:.3,conductance:.001}});
  const step=(...links)=>{
    recordGrips(links,++world.tick);
    world.clasps=links.map(l=>l.row);
  };
  const filter=(body,key)=>claspMatch(world,body,key,claspIndex(world));
  const panel=body=>claspPanel(world,body,null,line,line).html;
  return {a,b,c,world,step,grip,filter,panel};
}

test('energy bars distinguish pore income, usable bite credit and losses on one scale',()=>{
  const {a,b,world,step,grip,filter,panel}=fixture();
  step(grip(a,b,.125));
  recordPartnerWound(2,b,a,4,1.5,false);
  recordPartnerWound(2,b,a,2,0,true);
  step(grip(a,b));
  assert.match(panel(a),/From grips.*?width:12.5%.*?\+0.500/);
  assert.match(panel(a),/Cleaning cost.*?width:25%.*?−1.00/);
  assert.match(panel(a),/Lost to 1 bite.*?width:100%.*?−4.00/);
  assert.match(panel(a),/Lost to 1 thorn hit.*?width:50%.*?−2.00/);
  assert.match(panel(a),/#1 gained 1.50 from biting/);
  assert.match(panel(a),/Cleaned an attacker in 1 encounter/);
  assert.doesNotMatch(panel(a),/From bites/);
  assert.match(panel(b),/From bites.*?\+1.50/);
  assert.match(panel(b),/1 bite drained 4.00 from #0\. #0 lost 2.00 to 1 thorn hit/);
  assert.ok(filter(a,'gripCleanedAttacker'));
  assert.ok(!filter(b,'gripCleanedAttacker'));
  assert.ok(filter(b,'gripNetSent'));
  assert.ok(filter(a,'gripWounds') && filter(b,'gripWounds'));
  world.rules=157;
  for (const key of ['gripWounds','gripCleanedAttacker']) {
    assert.equal(claspRulesFor(key),158);
    assert.equal(filter(a,key),false);
  }
});

test('release tick leaves an injury in the old encounter, never on a new grip or another partner',()=>{
  const {a,b,c,world,step,grip,filter,panel}=fixture();
  step(grip(a,b,.25));
  recordPartnerWound(2,b,a,3,0,true);
  step(grip(a,c));
  assert.equal(gripInjuries(world,a.id,b.id),undefined);
  assert.equal(gripInjuries(world,a.id,c.id),undefined);
  assert.ok(!filter(a,'gripWounds'));
  assert.ok(filter(a,'gripCleanedAttacker'));
  assert.match(panel(a),/Tick 1 1\n.*Cleaned this attacker.*Lost to 1 thorn hit/);
  assert.doesNotMatch(panel(b),/From bites|NaN|Infinity/);
  step(grip(a,b));
  assert.ok(!filter(b,'gripWounds'));
  assert.equal(gripInjuries(world,a.id,b.id),undefined);
  for (let i=0;i<4;i++) {step();step(grip(a,c))}
  assert.doesNotMatch(panel(a),/Cleaned this attacker/);
  assert.ok(filter(a,'gripCleanedAttacker'));
});

test('watch picks the cleaner first and can read the opposite account when live history is abbreviated',()=>{
  const {a,b,c,world,step,grip}=fixture();
  step(grip(a,b,.125));
  recordPartnerWound(2,b,a,3,1,false);
  step(grip(b,a),grip(a,c));
  world.buffers={};
  world.clasps[0].wounded=true;
  a.observation.gripHistory.recent.length=1;
  assert.deepEqual(gripInjuries(world,0,1),['Bitten','Bit partner']);
  assert.deepEqual(gripInjuries(world,1,0),['Bit partner','Bitten']);
  assert.equal(gripInjuries(world,0,2),undefined);
  const label={},names={};
  const button={dataset:{},querySelector:k=>k==='span'?names:label};
  showClaspWatch(button,world);
  assert.equal(names.textContent,'#0 & #1');
  assert.equal(label.textContent,'2 grips · Cleaned attacker');
  delete b.observation.gripHistory;
  assert.deepEqual(gripInjuries(world,0,1),['Hit recorded','Hit recorded']);
});

test('a paused selection can reveal who bit whom, and releasing hides both camera tags',t=>{
  const markers=[0,1].map(()=>({
    firstElementChild:{style:{},setAttribute(){}}, querySelector:()=>({setAttribute(){}}),
  }));
  const root={querySelectorAll:()=>markers};
  const before=globalThis.document;
  globalThis.document={getElementById:id=>id==='pairFocus'?root:{}};
  t.after(()=>{if (before) globalThis.document=before;else delete globalThis.document});
  const camera={view:{w:640,h:400,z:1},framePair(){},screenPos:p=>p};
  const {a,b,world,step,grip}=fixture();
  for(const body of [a,b]) {
    body.massPoints[0].pos={x:220,y:140+body.id*40};
    body.getAveragePosition=()=>body.massPoints[0].pos;
  }
  step(grip(a,b));
  recordPartnerWound(2,b,a,3,1,false);
  step(grip(a,b));
  world.buffers={};
  world.version=1;
  world.clasps[0].wounded=true;
  const detail=b.observation.gripHistory;
  a.observation.gripHistory=b.observation.gripHistory={recent:[]};
  const tracker=pairTracker(()=>{});
  tracker.start(0,1,null,null,true);
  tracker.update(world,camera);
  assert.match(markers[0].firstElementChild.textContent,/Hit recorded/);
  b.observation.gripHistory=detail;
  tracker.update(world,camera);
  assert.equal(markers[0].firstElementChild.textContent,'#0 · Receiving · Bitten');
  assert.equal(markers[1].firstElementChild.textContent,'#1 · Sending · Bit partner');
  world.version++;
  step();
  tracker.update(world,camera);
  assert.ok(root.hidden && !tracker.active);
});
