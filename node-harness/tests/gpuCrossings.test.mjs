import test from 'node:test';
import assert from 'node:assert/strict';
import { crossingCensus } from '../../scripts/bench-gpu-crossings.mjs';

function scene(bodies) {
  const records=new Uint32Array(32*bodies.length), positions=[], edges=[], live=[];
  for(const [i,[id,...links]] of bodies.entries()) {
    records.set([positions.length/4,2*links.length,edges.length/4,links.length,id],32*i);
    for(const [x,y,u,v,off] of links){
      const p=positions.length/4;
      edges.push(p,p+1,1,1);
      positions.push(x,y,0,0,u,v,0,0);
      live.push(10,10,1,0,10,10,+!off,0);
    }
  }
  return {records,positions,edges,live};
}

test('Strict crossings wrap both axes, exclude touches, collinear links, self and inactive tissue',()=>{
  const state=scene([
    [1,[94,94,6,6],[97,0,3,0]], // two links of the same owner cross at the corner
    [2,[6,94,94,6]],
    [3,[0,0,3,0]],             // touches the corner and overlaps another segment
    [4,[0,95,0,5,true]],       // dormant endpoint
    [5,[50,25,50,75]],         // midpoint of the wrong periodic image
  ]);
  const s=crossingCensus().snapshot(state,100,100);
  assert.equal(s.population,5);
  assert.equal(s.links,5);
  assert.deepEqual([...s.pairs.keys()],['1/2']);
  assert.deepEqual([...s.crossings.keys()].sort(),['1/2:0/0','1/2:1/0']);
  assert.equal(s.affected,2);
});

test('Periodic binning agrees with all-pairs orientation checks against nine explicit images',()=>{
  const w=179,h=229;
  let seed=881;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const coordinate=(x,n)=>Math.fround(x*n);
  const bodies=Array.from({length:56},(_,i)=>[i,...Array.from({length:2},()=>
    [coordinate(random(),w),coordinate(random(),h),coordinate(random(),w),coordinate(random(),h)])]);
  function unwrap([x,y,u,v]){
    return [[x,y],[u-w*Math.round((u-x)/w),v-h*Math.round((v-y)/h)]];
  }
  const sign=([x,y],[u,v],[p,q])=>Math.sign((u-x)*(q-y)-(v-y)*(p-x));
  function intersects([a,b],[c,d]){
    for(const x of [-w,0,w])for(const y of [-h,0,h]){
      const image=([u,v])=>[x+u,y+v];
      const m=image(c),n=image(d);
      if(sign(a,b,m)*sign(a,b,n)<0 && sign(m,n,a)*sign(m,n,b)<0)return true;
    }
    return false;
  }
  const expected=new Set();
  for(let a=0;a<bodies.length;a++)for(let b=a+1;b<bodies.length;b++)
    for(let i=0;i<2;i++)for(let j=0;j<2;j++)
      if(intersects(unwrap(bodies[a][i+1]),unwrap(bodies[b][j+1])))expected.add(a+'/'+b+':'+i+'/'+j);
  const observed=crossingCensus().snapshot(scene(bodies),w,h);
  assert.ok(expected.size>500);
  assert.deepEqual(new Set(observed.crossings.keys()),expected);
});

test('Pair episodes distinguish opening tangles, new links, re-entry, and recycled arena slots',()=>{
  const count=crossingCensus();
  function pose(tick,id,x,off=false) {
    return count.sample(scene([[0,[20,50,80,50]],[id,[x,30,x,70],[60,30,60,70,off]]]),240,140,tick);
  }
  assert.equal(pose(100,1,40,true).preexisting,1);
  assert.equal(pose(101,1,42).preexisting,1); // a second spring starts crossing
  assert.equal(pose(102,1,100,true).pairs,0);
  assert.equal(pose(103,1,40,true).preexisting,0);
  assert.equal(pose(104,4,40).newPairs,1);
  assert.equal(pose(105,4,40).newCrossings,0);
  const r=count.report();
  assert.deepEqual(r.openingExits,{bothAlive:1,missingOrganism:0});
  assert.equal(r.freshCrossings,4);
  assert.equal(r.newPairEpisodes,2);
  assert.equal(r.firstSeenPairs,1);
  assert.deepEqual(r.linkStarts,{existingLinks:1,newlyActiveLink:1,newOrganism:2});
  assert.deepEqual(r.pairStarts,{existingLinks:1,newlyActiveLink:0,newOrganism:1});
  assert.equal(r.censoredNewEpisodes,1);
  assert.equal(r.newEpisodesLastingAtLeastSamples[2],1);
});

test('A dead organism does not count as a living pair escaping a crossing',()=>{
  const count=crossingCensus();
  for(const id of [1,2]){
    count.sample(scene([[0,[20,50,80,50]],[id,[40,30,40,70]]]),240,140,id);
  }
  const r=count.report();
  assert.deepEqual(r.openingExits,{bothAlive:0,missingOrganism:1});
  assert.equal(r.last.preexisting,0);
  assert.equal(r.last.pairs,1);
});
