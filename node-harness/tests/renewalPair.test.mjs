import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {renewalPair} from '../../sim-server/public/observatory/renewalPair.mjs';
import {shedDisconnected} from '../../sim-server/public/full-sim/js/classes/connectivity.mjs';

function body(wear=[100,150,130,125,125],edges=[[0,2],[2,3],[0,1],[1,4]]) {
  const massPoints=wear.map(w=>({ageTicks:5000,maxAgeTicks:5000+w}));
  const springs=edges.map(([i,j])=>({p1:massPoints[i],p2:massPoints[j]}));
  return {id:8,absoluteAgeTicks:5000,creatureEnergy:120,surfaceGenes:{renewal:.35},massPoints,springs};
}

// Only the private, shallow body copy can be charged. No tissue scatter.
function actualDrop(b,i) {
  const points=b.massPoints,removed=new Set(i<0?[]:[points[i]]);
  shedDisconnected({...b},removed,100);
  return [...removed].slice(i<0?0:1).map(p=>points.indexOf(p));
}

test('preserve the earliest wear index, keep the first largest group and match the solver’s exact output order',()=>{
  // Two groups of two remain after 0, with 1 in the kept group.
  const b=body(),before=structuredClone(b);
  const expected={pivot:0,other:3,drop:[2,3],lifeLeft:100,contrast:25,amount:.2};
  assert.deepEqual(renewalPair(b),expected);
  const serialized=runInNewContext('('+renewalPair.toString()+')');
  assert.deepEqual(JSON.parse(JSON.stringify(serialized(b))),expected);
  assert.deepEqual(b,before);
  b.springs.reverse();
  for(const s of b.springs)[s.p1,s.p2]=[s.p2,s.p1];
  assert.deepEqual(renewalPair(b),expected);
  assert.deepEqual(actualDrop(b,0),expected.drop);
  assert.deepEqual(actualDrop(b,3),[]);
  const c=body([151,99,100,100,100,100,150,150],[[1,4],[4,6],[1,3],[3,5],[1,2],[2,7],[7,0]]);
  assert.deepEqual(renewalPair(c).drop,[3,4,5,6]); // interleaved smaller groups
  assert.deepEqual(renewalPair(c).drop,actualDrop(c,1));
});

test('same age, no disconnection, closest wear difference, then lowest index',()=>{
  const b=body([100,102,101,110,116]);
  // 1 and 2 are closer but removing either strands a leaf.
  assert.equal(renewalPair(b).other,3);
  b.massPoints[3].ageTicks--;
  assert.equal(renewalPair(b).other,4);
  b.massPoints[4].ageTicks--;
  assert.equal(renewalPair(b),null);
  assert.equal(renewalPair(body([100,102,101,115,110])).other,4);
  assert.equal(renewalPair(body([100,100,100,100,100])).other,3);
  // Do not search for a more dramatic pivot after the earliest choice fails.
  assert.equal(renewalPair(body([100,102,101,99,116])),null);
});

test('include exact limits, fractional renewal, and room on both sides without selecting for saturation',()=>{
  const b=body([999,1100,1210,1300,1301]);
  b.massPoints[0].renewedTicks=1;
  assert.deepEqual(renewalPair(b),{pivot:0,other:3,drop:[2,3],lifeLeft:1000,contrast:300,amount:.2});
  b.massPoints[0].renewedTicks+=.125;
  assert.equal(renewalPair(b),null);
  b.massPoints[0].renewedTicks-=.25;
  assert.equal(renewalPair(b),null); // outside control window
  b.massPoints[3].maxAgeTicks--;
  assert.equal(renewalPair(b).lifeLeft,999.875);
  assert.equal(renewalPair(b).contrast,299.125);
  for(const trait of [.001,.15,.5,.92,.999]){
    b.surfaceGenes.renewal=trait;
    assert.equal(renewalPair(b).amount,Math.min(.2,trait,1-trait));
  }
  for(const trait of [0,1,-.2,1.01,NaN,Infinity,undefined]){
    b.surfaceGenes.renewal=trait;
    assert.equal(renewalPair(b),null);
  }
});

test('reject an ineligible body and a cut with fewer than two additional losses',()=>{
  const changes=[
    b=>{b.creatureEnergy=0},b=>{b.isUnstable=true},b=>{b.massPoints[2].detached=true},
    b=>{b.massPoints[0].maxAgeTicks=5000},b=>{b.massPoints[4].renewedTicks=NaN},
    b=>{b.massPoints[2]=b.massPoints[1]},b=>{b.massPoints[4].ageTicks=-1},
    b=>{b.springs.pop()},b=>{b.springs[0].p2={}},b=>{b.springs[2].detached=true},
    b=>{b.springs.push({p1:b.massPoints[3],p2:b.massPoints[4]})}
  ];
  for(const change of changes){const b=body();change(b);assert.equal(renewalPair(b),null,String(change))}
  assert.equal(renewalPair(body([10,20,30,40],[[0,1],[0,2],[2,3]])),null);
  assert.equal(renewalPair(null),null);
});

test('all connected four- and five-cell meshes agree with physical disconnection, including four-cell stars',()=>{
  let eligible=0;
  for(const n of [4,5]){
    const edges=[];
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)edges.push([i,j]);
    for(let mask=1;mask<2**edges.length;mask++){
      const b=body(Array(n).fill(100),edges.filter((_,k)=>mask&(1<<k)));
      // No removal is a connectedness check with all cells still present.
      if(actualDrop(b,-1).length)continue;
      const drop=actualDrop(b,0),other=b.massPoints.findIndex((_,i)=>i>0&&!actualDrop(b,i).length);
      const expect=drop.length>=2&&other>0?{pivot:0,other,drop,lifeLeft:100,contrast:0,amount:.2}:null;
      assert.deepEqual(renewalPair(b),expect);
      if(expect)eligible++;
    }
  }
  assert(eligible>0);
});
