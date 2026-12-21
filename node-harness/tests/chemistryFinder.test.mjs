import assert from 'node:assert/strict';
import test from 'node:test';
import { chemistryFinder, chemistryLabels } from '../../sim-server/public/observatory/chemistryView.mjs';
import { pairTracker } from '../../sim-server/public/observatory/pairTracker.mjs';

const sting=(a,b,tick)=>({tick,a,i:0,b,j:0,sting:.12,clean:0,venomRemoved:0});
const wash=(a,b,tick,venomRemoved=0)=>({tick,a,i:1,b,j:1,sting:0,clean:.1,venomRemoved});
function setup(...surfacePulses){
  const w={tick:100,rules:158,version:1,living:new Set([0,1,2,3,4,5]),surfacePulses};
  const nodes={b:{},span:{},small:{}};
  const button={dataset:{},hidden:true,querySelector:k=>nodes[k],matches:()=>button.pressed};
  const calls=[],notices=[];
  const ctl=chemistryFinder(button,{
    current:()=>w, tracking:()=>calls.at(-1),track:(a,b)=>calls.push({a,b}),notify:x=>notices.push(x),
  });
  ctl.refresh();
  return {w,button,...nodes,...ctl,calls,notices};
}

test('an earlier dye threshold crossing keeps its own age through another wash and takes priority',()=>{
  const dye={...wash(1,2,100),wash:{dyeBefore:.79,dyeAfter:.78},lift:97};
  const {w,small,b,span}=setup(sting(0,1,100),wash(0,1,100),dye);
  assert.equal(b.textContent,'Watch cleaning');
  assert.equal(span.textContent,'#1 → #2');
  assert.equal(small.textContent,'Dye block lifted · 3 ticks ago');
  assert.deepEqual(chemistryLabels(w,{a:2,b:1}).tags,['Dye block lifted','Washed off dye']);
  delete dye.lift;
  assert.deepEqual(chemistryLabels(w,{a:1,b:2}).tags,['Removed dye','Dye reduced']);
});

test('watch prioritizes a sting and wash from the same source across cells, then venom removal, sting, wash',()=>{
  const {w,b,span,small,button,calls}=setup(
    sting(0,1,80),wash(2,3,93,.05),sting(4,5,98),wash(2,3,99),wash(0,1,100),wash(4,2,100));
  assert.equal(b.textContent,'Watch sting');
  assert.equal(span.textContent,'#0 → #1');
  assert.equal(small.textContent,'Stung and cleaned · last 24 ticks');
  button.onclick();
  assert.deepEqual(chemistryLabels(w,calls[0]).tags,['Stung and cleaned','Received both']);
  assert.equal(small.textContent,'Removed venom · 7 ticks ago');
  button.onclick();button.onclick();button.onclick();
  assert.deepEqual(calls,[{a:0,b:1},{a:2,b:3},{a:4,b:5},{a:4,b:2}]);
  assert.equal(span.textContent,'#0 → #1');
});

test('one direction cannot claim the opposite wash, and self stings, expired and future contacts never qualify',()=>{
  const {w,button,span,small}=setup(sting(1,2,76),wash(2,1,77),sting(1,2,98),sting(0,0,100),wash(1,2,101));
  assert.equal(span.textContent,'#1 → #2');
  assert.equal(small.textContent,'Venom bound · 2 ticks ago');
  assert.deepEqual(chemistryLabels(w,{a:2,b:1}).tags,['Was stung','Stung partner']);
  button.onclick();
  assert.equal(span.textContent,'#1 → #2');
});

test('press and release across a death, rewind or legacy load cannot follow the wrong event',()=>{
  const {w,button,calls,notices,span,refresh,reset}=setup(wash(1,2,99),sting(0,1,100));
  button.pressed=true;
  w.living.delete(0);
  w.version++;refresh();
  assert.equal(span.textContent,'#0 → #1');
  button.pressed=false;button.onclick();
  assert.equal(span.textContent,'#1 → #2');
  w.version++;w.tick=80;w.surfacePulses=[wash(1,2,79)];button.onclick();
  assert.deepEqual(calls,[]);
  assert.equal(notices.length,2);
  reset();w.rules=157;refresh();
  assert.ok(button.hidden && button.disabled);
  w.rules=158;delete w.surfacePulses;refresh();
  assert.ok(button.hidden && button.disabled);
});

test('chemistry tracking survives separation and fading and never activates a bite watch',t=>{
  const markers=[0,1].map(()=>({
    firstElementChild:{style:{},setAttribute(){}},querySelector:()=>({setAttribute(){}}),
  }));
  const root={querySelectorAll:()=>markers};
  const before=globalThis.document;
  globalThis.document={getElementById:id=>id==='pairFocus'?root:{}};
  t.after(()=>{if(before)globalThis.document=before;else delete globalThis.document});
  const camera={view:{w:640,h:400,z:1},framePair(){},screenPos:p=>p};
  const {w}=setup(sting(0,1,100));
  w.living=new Map([0,1].map(id=>[id,{id,massPoints:[],getAveragePosition:()=>({x:220,y:100+40*id})}]));
  const pair=pairTracker(()=>{});
  pair.startChemistry(0,1);
  pair.update(w,camera);
  assert.equal(pair.bitePair,null);
  assert.equal(pair.chemistryPair.a,0);
  assert.equal(markers[0].firstElementChild.textContent,'#0 · Stung partner');
  w.version++;w.tick+=24;
  pair.update(w,camera);
  assert.equal(markers[0].firstElementChild.textContent,'#0');
  assert.ok(pair.active && !root.hidden);
  pair.start(0,1,null,null,true);
  assert.ok(pair.chemistryPair);
  pair.update(w,camera);
  assert.ok(!pair.active);
  pair.start(0,1);
  assert.ok(pair.bitePair && !pair.chemistryPair);
});

test('a cleaned fang can wound the cleaner, and a later one-way wash leaves earlier mutual timing intact',()=>{
  const first={...wash(1,2,74),bite:{tick:95,washed:74,removed:3}};
  const {button,span,small,calls}=setup(first,{...wash(3,4,91),mutual:91},{...wash(4,3,99),mutual:91});
  assert.equal(span.textContent,'#2 bit #1');
  assert.equal(small.textContent,'Fang bit its cleaner · 5 ticks ago');
  button.onclick();
  assert.deepEqual(calls,[{a:1,b:2}]);
  assert.ok(['#3 ↔ #4','#4 ↔ #3'].includes(span.textContent));
  assert.equal(small.textContent,'Washed each other · 9 ticks ago');
});
