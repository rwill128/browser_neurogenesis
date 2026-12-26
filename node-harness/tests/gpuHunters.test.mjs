import test from 'node:test';
import assert from 'node:assert/strict';
import { hunterCensus } from '../../scripts/bench-gpu-hunters.mjs';

function frame(tick,...bodies) {
  const data=new Float32Array(28*bodies.length),u=new Uint32Array(data.buffer);
  for(const [i,b] of bodies.entries()) {
    const offset=28*i;
    u.set([b.id??0xffffffff,b.parent??0xffffffff,b.gen??0,b.born??0,
      b.fangs??1,b.mouths??0,b.leaves??0,b.activeFangs??1],offset);
    data.set([b.reserve??b.start??100,b.start??0],offset+8);
    u.set([b.births??0,tick],offset+10);
    data.set(b.audit??[],offset+12);
    data.set(b.retired??[],offset+20);
  }
  return data;
}

test('Hunters require income beyond the initial endowment and preserve births across slot reuse',()=>{
  const c=hunterCensus();
  const parent={id:0};
  const first={id:1,parent:0,gen:1,start:40,born:8};
  const second={id:2,parent:0,gen:1,start:40,born:16};
  const grandchild={id:3,parent:2,gen:2,start:20,born:24};
  c.visit(frame(0,parent,{},{}),0);
  // An earlier bite alone does not prove that this child required prey.
  c.visit(frame(8,{...parent,births:1,reserve:55,audit:[2]},first,{}),8);
  c.visit(frame(16,{...parent,births:2,reserve:60,audit:[60,3,1,2,5]},first,second),16);
  // The parent dies and its slot is recycled in the same lifecycle visit.
  c.visit(frame(24,{...grandchild,retired:[65,5,2,2,7]},first,
    {...second,births:1,reserve:35,audit:[30,3,1,1,4]}),24);
  const r=c.report();
  assert.equal(r.births,3);
  assert.equal(r.living,3);
  assert.equal(r.strictFounders.gross,65);
  assert.equal(r.strictFounders.paidFangTicks,7);
  assert.equal(r.strictFounders.birthsAfterFeeding,2);
  assert.equal(r.strictFounders.confirmedBirths,1);
  assert.equal(r.strictDescendants.confirmedBirths,1);
  assert.equal(r.consecutiveConfirmedParents,2);
  assert.deepEqual(r.lineage.map(b=>[b.id,b.child,b.requiredIncome]),[[0,2,40],[2,3,15]]);
  assert.equal(r.confirmedOffspring.reproduced,1);
  assert.equal(r.confirmedOffspring.survival[600].eligible,0);
});

test('An unpaid predator cannot gain reserves even if it never reproduces',()=>{
  const c=hunterCensus();
  c.visit(frame(0,{id:1}),0);
  assert.throws(()=>c.visit(frame(8,{id:1,reserve:101}),8),/Unexplained income/);
});

test('Scheduled or inherited mouths and leaves exclude a plan even when only a fang fed',()=>{
  const c=hunterCensus();
  const a={id:42,mouths:1},b={id:9,leaves:1};
  c.visit(frame(0,a,b,{}),0);
  c.visit(frame(8,{...a,reserve:100,births:1,audit:[120]},b,
    {id:43,parent:42,gen:1,born:8,start:40,activeFangs:0}),8);
  const r=c.report();
  assert.equal(r.becameStrict,1);
  assert.equal(r.strictFounders.individuals,0);
  assert.equal(r.strictDescendants.expressed,0);
  assert.equal(r.mixed.individuals,2);
  assert.equal(r.mixed.birthsAfterFeeding,1);
  assert.equal(r.consecutiveConfirmedParents,0);
});

test('A world without fangs can still reproduce, and a missed lifecycle birth fails the census',()=>{
  const c=hunterCensus(), plant={id:0,leaves:1,fangs:0,activeFangs:0};
  c.visit(frame(0,plant,{}),0);
  c.visit(frame(8,{...plant,births:1},{...plant,id:1,parent:0,gen:1,born:8,start:40}),8);
  const r=c.report();
  assert.equal(r.births,1);
  assert.equal(r.strictDescendants.individuals,0);
  assert.equal(r.mixed.individuals,0);
  assert.throws(()=>c.visit(frame(16,{...plant,id:2,born:12},{}),16),/Missed/);
});
