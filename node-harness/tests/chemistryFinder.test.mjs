import assert from 'node:assert/strict';
import test from 'node:test';
import { chemistryFinder, chemistryLabels } from '../../sim-server/public/observatory/chemistryView.mjs';
import { pairTracker } from '../../sim-server/public/observatory/pairTracker.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { POINT } from '../../sim-server/public/observatory/displayGeometry.mjs';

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

test('the two labels use this wash, preserve the direction on reversal and read a packed thorn without expanding it',()=>{
  const pulse={...wash(1,2,99),i:0,wash:{dyeBefore:.6,dyeAfter:.5},
    series:{first:.9,before:.172,after:.191}};
  const {w}=setup(pulse);
  const points=new Float32Array(3*POINT);
  points[2*POINT+3]=N.PREDATOR<<2;
  const target={cellCount:2,source:{points},pointOffset:POINT,get massPoints(){throw Error('Expanded mesh')}};
  w.living=new Map([[1,{massPoints:[{nodeType:N.JET}]}],[2,target]]);
  const read=()=>chemistryLabels(w,{a:2,b:1});
  assert.deepEqual(read().tags,['Fang 17 → 19% active','Jet removed dye']);
  assert.deepEqual(read().slots,[1,0]);
  target.weaponState=[5,1,0,true,.5,0,0];
  pulse.series.before=.994; pulse.series.after=1;
  assert.equal(read().tags[0],'Thorn >99 → 100% active');
  pulse.series.before=pulse.series.after=0;
  assert.equal(read().tags[0],'Thorn 0% active');
  pulse.wash={dyeBefore:.85,dyeAfter:.81};
  assert.equal(read().tags[0],'Thorn blocked at wash');
  w.tick=99;
  assert.equal(read().tags[0],'Thorn still blocked');
  w.tick=123;
  assert.equal(read(),undefined);
});

test('follow the site of the named event even if another cell cleaned later',()=>{
  const earlier={...wash(1,2,95),i:4,j:2,lift:95};
  const {w}=setup(earlier,wash(1,2,100));
  const read=()=>chemistryLabels(w,{a:1,b:2});
  assert.deepEqual(read().slots,[4,2]);
  earlier.bite={tick:98,washed:95,removed:1};
  assert.deepEqual(read().slots,[4,2]);
  w.surfacePulses=[sting(1,2,99),wash(1,2,100)];
  assert.equal(read().slots,null);
});

test('the label points to the actual cells and drops both pins on rewind',t=>{
  const markers=[0,1].map(()=>{
    const attrs={};
    return {attrs,firstElementChild:{style:{},setAttribute(){}},
      classList:{remove(){},toggle(name,v){attrs[name]=v}},
      querySelector:()=>({setAttribute(k,v){attrs[k]=v}})};
  });
  const root={querySelectorAll:()=>markers};
  const before=globalThis.document;
  globalThis.document={getElementById:id=>id==='pairFocus'?root:{}};
  t.after(()=>{if(before)globalThis.document=before;else delete globalThis.document});
  const camera={view:{w:640,h:400,z:2},framePair(){},screenPos:p=>p};
  const {w}=setup(wash(0,1,100));
  const cell=(x,y)=>({pos:{x,y},radius:4,nodeType:N.JET});
  w.living=new Map([0,1].map(id=>[id,{id,massPoints:[cell(210,40+320*id),cell(300+20*id,190+20*id)],
    getAveragePosition:()=>({x:220,y:100+40*id})}]));
  const pair=pairTracker(()=>{});
  pair.startChemistry(1,0);
  pair.update(w,camera);
  assert.deepEqual(markers.map(m=>[m.attrs.cx,m.attrs.cy,m.attrs.foundPosition]),[[320,210,true],[300,190,true]]);
  w.tick=99;w.version++;
  pair.update(w,camera);
  assert.deepEqual(markers.map(m=>m.attrs.foundPosition),[false,false]);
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

test('a thorn piercing its cleaner retains both exact cells through a later wash elsewhere',()=>{
  const first={...wash(1,2,74),i:3,j:6,bite:{tick:95,washed:74,removed:3,thorn:true}};
  const {w,button,b,span,small,calls,notices}=setup(first,wash(1,2,100));
  assert.equal(b.textContent,'Watch cleaning');
  assert.equal(span.textContent,'#2 pierced #1');
  assert.equal(small.textContent,'Thorn pierced its cleaner · 5 ticks ago');
  const labels=chemistryLabels(w,{a:2,b:1});
  assert.deepEqual(labels.tags,['Pierced its cleaner','Cleaner pierced']);
  assert.deepEqual(labels.slots,[6,3]);
  assert.equal(labels.source,1);
  assert.equal(labels.tone,'#ffefcb');
  button.onclick();
  assert.deepEqual(calls,[{a:1,b:2}]);
  // A new fang interaction between the same animals is a different event.
  w.surfacePulses=[{...wash(1,2,98),bite:{tick:100,washed:98,removed:1}}];
  w.version++;button.onclick();
  assert.equal(calls.length,1);
  assert.equal(notices.length,1);
  assert.equal(small.textContent,'Fang bit its cleaner this tick');
  w.surfacePulses=[first];
  for (const tick of [94,119]) {
    w.tick=tick;
    assert.ok(!chemistryLabels(w,{a:1,b:2})?.tags.includes('Cleaner pierced'));
  }
});
