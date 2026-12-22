import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseWashes } from '../../scripts/wash-placebo.mjs';

const world={tick:12,width:100,height:80,sites:[
  [0,1,1],[1,2,3],[2,99,1],[3,98,1],[4,4,3],[5,5,4],[6,51,40],[7,52,41],
]};
const pay=(a,b,c=1,t=13)=>[t,a,4,b,0,c];

test('nearest alternative uses wrapped centers, excludes shared partners and breaks ties by IDs',()=>{
  const rows=[pay(0,1),pay(6,7),pay(1,2),pay(5,4),pay(2,3),pay(3,2),pay(4,1),pay(7,8)];
  const x=chooseWashes(world,rows,[0,1]);
  assert.equal(x.alternatives,3);
  assert.deepEqual(x.choices.nearest,{ids:[2,3],distance:2,cost:2});
  assert.deepEqual(x.choices.farthest.ids,[6,7]);
  assert.deepEqual(x,chooseWashes(world,rows.reverse(),[0,1]));
});

test('only positive paid washes on the first tick are eligible and a sole comparison runs once',()=>{
  const r=chooseWashes(world,[pay(0,1),pay(2,3)],[0,1]);
  assert.deepEqual(Object.keys(r.choices),['nearest']);
  for(const rows of [[pay(0,1)],[pay(2,3)],[pay(0,1),pay(3,4,0)],[pay(0,1),pay(2,3,1,14)]])
    assert.throws(()=>chooseWashes(world,rows,[0,1]));
});
