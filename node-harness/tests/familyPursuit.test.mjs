import assert from 'node:assert/strict';
import test from 'node:test';
import { familyRows, summarize } from '../../scripts/family-pursuit.mjs';

function audit() {
  const owner=(id,born=0,parentBodyId=null,pollenParentId=null)=>({
    id,born,parentBodyId,pollenParentId,last:20,children:0
  });
  const owners=[owner(0),owner(1),owner(2),owner(3,2,1,0),owner(4,4,3)];
  // Reorder owners to ensure the pollen parent survives joining by birth.
  owners.reverse();
  const rows=[{key:0,id:4,ticks:15,prey:11,preyKin:0,base:4,embedded:3,
    motor:1,self:1,point:0,protection:0,drive:0,resistance:0,venom:0,clean:0,repair:0}];
  const episodes=[{key:0,victim:0,loss:4},{key:0,victim:2,loss:1},{key:0,victim:2,loss:3}];
  return {tick:21,seed:17,owners,rows,episodes};
}

test('a pollen grandparent shares ancestry, repeated strikes count one pair, older holds only set bounds',()=>{
  const rows=familyRows(audit()), b=rows[0], s=summarize(rows);
  assert.equal(b.meals.find(m=>m.id===0).shared,true);
  assert.deepEqual([s.pairs,s.strictPairs,s.strictPrey,s.unassigned],[2,1,4,3]);
  assert.deepEqual([s.coveredOutside,s.strictCovered,s.maxStrictCovered],[1,0,1]);
  assert.equal(s.priorSight,null);
});

test('new receipts include embedded income once, sight must strictly precede first payment to that victim',()=>{
  const w=audit();
  const o=w.owners.find(o=>o.id===4);
  o.victims=[{id:0,energy:4,seen:6,first:7},{id:2,energy:7,seen:9,first:9}];
  const measure=()=>summarize(familyRows(w));
  const s=measure();
  assert.deepEqual([s.pairs,s.strictPairs,s.strictPrey,s.unassigned],[2,1,7,0]);
  assert.deepEqual([s.strictCovered,s.maxStrictCovered],[1,1]);
  assert.equal(s.priorSight.pairs,1);
  assert.equal(s.priorSight.strictPairs,0);
  assert.equal(s.priorSight.strictCoveredFromSight,0);
  o.victims[1].seen=null;
  assert.equal(measure().priorSight.strictPairs,0);
  o.victims[1].seen=8;
  assert.equal(measure().priorSight.strictCoveredFromSight,1);
});

test('incomplete pedigrees and missing victim receipts cannot inflate unrelated prey counts',()=>{
  const w=audit();
  w.owners.pop();
  assert.throws(()=>familyRows(w),/pedigree/);
  const v=audit();
  v.owners[0].victims=[];
  assert.throws(()=>familyRows(v),/receipts/);
});
