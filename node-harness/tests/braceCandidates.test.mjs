import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {braceCandidate} from '../../sim-server/public/observatory/braceCandidates.mjs';

// Cell 0 joins a triangle missing its 1–4 side to a two-cell arm.
// Removing it would leave components [1,3,4] and [2,5].
function fixture() {
  const massPoints=[[0,0],[-3,4],[3,4],[-9,4],[-3,10],[9,4]].map(([x,y],i)=>({
    pos:{x,y},radius:1,ageTicks:5000,maxAgeTicks:i?5800:5400,
    nodeType:3,policyOrigin:'locus/11/'+i,
  }));
  massPoints[0].renewedTicks=100;
  const blueprintPoints=massPoints.map(p=>({policyLocus:p.policyOrigin}));
  const springs=[[0,1],[0,2],[1,3],[3,4],[2,5]].map(([i,j])=>({p1:massPoints[i],p2:massPoints[j]}));
  return {id:11,absoluteAgeTicks:5000,massPoints,springs,blueprintPoints};
}

test('the serialized selector is pure and returns current indices, wear and a length-matched control',()=>{
  const b=fixture(),before=structuredClone(b);
  const expected={id:11,age:5000,size:6,first:0,left:500,gap:300,natal:true,
    origin:'locus/11/0',nodeType:3,degree:2,psize:[3,2],drop:2,
    nearest:{i:1,j:2,d:6,rescued:2},control:{i:1,j:4,d:6}};
  assert.deepEqual(braceCandidate(b),expected);
  const replay=runInNewContext('('+braceCandidate.toString()+')');
  assert.deepEqual(JSON.parse(JSON.stringify(replay(b))),expected);
  assert.deepEqual(b,before);
  b.springs.reverse();
  for(const edge of b.springs)[edge.p1,edge.p2]=[edge.p2,edge.p1];
  assert.deepEqual(braceCandidate(b),expected);
});

test('wear includes paid renewal and requires a birth cell clearly ahead of its peers',()=>{
  const b=fixture(),[joint,peer]=b.massPoints;
  peer.maxAgeTicks=5620;
  assert.equal(braceCandidate(b).gap,120);
  peer.maxAgeTicks--;
  assert.equal(braceCandidate(b),null);
  for(const p of b.massPoints)p.maxAgeTicks=6400;
  joint.maxAgeTicks=6100;
  assert.equal(braceCandidate(b).left,1200);
  joint.renewedTicks+=.01;
  assert.equal(braceCandidate(b),null);
  joint.maxAgeTicks=4800;
  assert.equal(braceCandidate(b),null);
  joint.maxAgeTicks=5600;
  joint.policyOrigin='dev/site-1';
  assert.equal(braceCandidate(b),null);
});

test('no brace on a detached or disconnected body, dangling spring, existing span or existing control',()=>{
  const changes=[
    b=>{b.massPoints[4].detached=true},
    b=>{b.springs.pop()},
    b=>{b.springs[2].p1={...b.massPoints[1]}},
    b=>{b.springs.push({p1:b.massPoints[1],p2:b.massPoints[2]})},
    b=>{b.springs.push({p1:b.massPoints[4],p2:b.massPoints[1]})},
    b=>{b.massPoints[0].radius=NaN},
    b=>{b.massPoints[2].pos.x=Infinity},
    b=>{b.massPoints[1].radius=5},
    b=>{b.massPoints[0].pos.y=3}, // tangent to the proposed span
    b=>{b.massPoints[4].pos.y=10.51}, // control exceeds the allowed mismatch
  ];
  for(const change of changes){
    const b=fixture();
    change(b);
    assert.equal(braceCandidate(b),null,String(change));
  }
});

test('reject rods crossing the brace or overlapping it from a shared pin',()=>{
  const b=fixture(),p=b.massPoints;
  // Neither new disk touches the span but the spring between them crosses it.
  p.push({...p[1],pos:{x:0,y:6}},{...p[1],pos:{x:0,y:2}});
  b.springs.push({p1:p[2],p2:p[6]},{p1:p[6],p2:p[7]});
  assert.equal(braceCandidate(b),null);
  const c=fixture(),q=c.massPoints;
  q.push({...q[1],pos:{x:6,y:4}});
  c.springs.push({p1:q[6],p2:q[1]});
  assert.equal(braceCandidate(c),null);
});

test('one discarded tip is insufficient and a control must not bypass the joint',()=>{
  const b=fixture();
  b.springs.pop();
  b.massPoints.pop();
  assert.equal(braceCandidate(b),null);
  const c=fixture();
  c.massPoints[4].pos={x:-9,y:10};
  // A second span of equal length between distant tips is not a control.
  c.massPoints[5].pos={x:-3,y:10};
  assert.equal(braceCandidate(c),null);
});

test('a shorter span between two tiny components cannot improve largest-piece retention',()=>{
  const b=fixture(),p=b.massPoints;
  // Neighbors 2 and 6 are now closer to each other than either is to 1.
  // Bridging these two groups would retain 2+1 cells, tying the existing 3.
  p.push({...p[1],pos:{x:4,y:-1}});
  b.springs.push({p1:p[0],p2:p[6]});
  p[4].pos.y=4+Math.sqrt(26);
  assert.equal(braceCandidate(b),null);
});
