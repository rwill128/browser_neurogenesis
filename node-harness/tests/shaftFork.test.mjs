import assert from 'node:assert/strict';
import test from 'node:test';
import { star,config } from '../fixtures/shaftStar.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { forkShaft,varyShaftFork } from '../../sim-server/public/full-sim/js/engine/forkMutation.mjs';
import { forkStats,validForkSite } from '../../sim-server/public/full-sim/js/engine/shaftForks.mjs';
import { rowOf } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { validFrame } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { clearGeometry } from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';

const first={link:1,angle:-1.35,length:.78};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
const sum=(b,fn)=>b.blueprintPoints.reduce((total,p)=>total+fn(p),0);
function connected(b,i,j) {
  return b.blueprintSprings.find(s=>s.p1Index===i && s.p2Index===j || s.p1Index===j && s.p2Index===i);
}
function express(b) {
  const live=b.massPoints=b.blueprintPoints.map((p,i)=>({policyOrigin:(p.policyLocus ??= 'locus/101/'+i)}));
  b.springs=b.blueprintSprings.map(e=>({p1:live[e.p1Index],p2:live[e.p2Index]}));
  live.reverse(); // Material loci, not cell slots, identify a living pivot.
}

test('a long shaft splits on every fifth-turn copy without replacing either original thorn',()=>{
  const b=star(), old=structuredClone(b);
  // Reverse an edge to exercise orientation by radial coordinates.
  Object.assign(b.blueprintSprings[4],{p1Index:5,p2Index:4});
  assert.ok(forkShaft(b,config,first));
  assert.deepEqual(b.planChange.shaftFork,{group:1,copies:5,sides:1,depth:1});
  assert.equal(b.blueprintPoints.length,26);
  assert.equal(b.blueprintSprings.length,30);
  assert.ok(clearGeometry(b.blueprintPoints,b.blueprintSprings));
  assert.ok(validFrame(b,201));
  assert.ok(!validFrame(b,200));
  for (const fn of [p=>p.mass,p=>p.radius**2]) close(sum(b,fn),sum(old,fn));
  const points=b.blueprintPoints;
  for (let k=0;k<5;k++) {
    const a=1+3*k, j=16+2*k, tip=points[j+1], original=connected(old,a,a+1);
    assert.ok(!connected(b,a,a+1) && connected(b,a,a+2) && connected(b,j,j+1));
    const left=connected(b,a,j),right=connected(b,j,a+1);
    close(left.restLength+right.restLength,original.restLength);
    close(1/left.stiffness+1/right.stiffness,1/original.stiffness);
    for (const e of [left,right,connected(b,j,j+1)])
      for (const name of ['barb','photo','mouth','contractility']) assert.equal(e[name],original[name]);
    assert.equal(points[a+1].policyLocus,old.blueprintPoints[a+1].policyLocus);
    assert.equal(tip.nodeType,N.PREDATOR);
    assert.ok(tip.thorn && tip.organRepeat);
    assert.equal(tip.policyLocus,undefined);
    assert.notEqual(rowOf(tip),rowOf(points[a+1]));
    const angle=2*Math.PI*k/5, proto=points[17];
    close(tip.relX,proto.relX*Math.cos(angle)-proto.relY*Math.sin(angle));
    close(tip.relY,proto.relY*Math.cos(angle)+proto.relX*Math.sin(angle));
  }
});

test('three generations can subdivide their own lateral shafts, up to real tissue and space limits',()=>{
  const b=star();
  for (const p of b.blueprintPoints) { p.radius*=1.12; p.mass=1; }
  for (const [i,angle] of [-1.35,1.5,-1.5].entries()) {
    b.planChange=null;
    assert.ok(forkShaft(b,config,{link:i ? 11+10*i : 1,angle,length:.78}));
    assert.ok(validFrame(b,201));
    assert.equal(b.planChange.shaftFork.depth,i+1);
    assert.equal(b.blueprintPoints.length,16+10*(i+1));
  }
  const saved=structuredClone(b);
  assert.equal(forkShaft(b,config,{link:41,angle:1}),false);
  assert.deepEqual(b,saved);
  express(b);
  assert.deepEqual(forkStats(b),{forks:15,depth:3,live:15,liveDepth:3});
  // Cut the first lateral on each spoke. The deeper structures remain
  // in the genome, but live connections no longer span all three levels.
  for (let k=0;k<5;k++) {
    const e=connected(b,16+k*2,26+k*2);
    b.springs[b.blueprintSprings.indexOf(e)].detached=true;
  }
  assert.deepEqual(forkStats(b),{forks:15,depth:3,live:5,liveDepth:1});
});

test('a legacy side twig can carry a new repeated organ or a single independent exception',()=>{
  const b=star();
  assert.ok(forkShaft(b,config,{link:2,angle:1.38,differentiate:N.EATER}));
  assert.equal(b.planChange.shaftFork.copies,5);
  assert.ok(b.blueprintPoints.filter(p=>p.fork?.role).every(p=>p.nodeType===N.EATER && p.organRepeat));
  const c=star();
  assert.ok(forkShaft(c,config,{...first,repeat:false,at:.41,bend:.1}));
  assert.equal(c.blueprintPoints.length,18);
  assert.equal(c.planChange.shaftFork.copies,1);
  close(connected(c,1,16).restLength,11*Math.hypot(.41,.1));
  assert.equal(c.blueprintPoints.at(-1).organRepeat,undefined);
  assert.ok(validFrame(c,201));
});

test('bilateral limbs bud two opposing branches in local coordinates even on reversed springs',()=>{
  const b=star(), [a,u,v]=b.blueprintPoints;
  b.blueprintPoints=[{...a,frameSite:undefined,segmentSite:8,segmentGroup:1},
    ...[1,-1].flatMap(sign=>[u,v].map((p,i)=>({...p,frameSite:undefined,relX:0,relY:sign*(6+10*i),
      segmentSite:sign*(9+i),segmentGroup:1,fangAngle:.2*sign})))];
  b.blueprintSprings=[[0,1],[1,2],[0,3],[4,3]].map(([p1Index,p2Index],i)=>({
    ...b.blueprintSprings[0],p1Index,p2Index,restLength:i%2 ? 10 : 6}));
  assert.ok(forkShaft(b,config,{link:1,at:.6,angle:1.25,sides:2}));
  assert.equal(b.planChange.shaftFork.copies,2);
  assert.ok(validFrame(b,201));
  for(let i=5;i<8;i++) {
    const left=b.blueprintPoints[i],right=b.blueprintPoints[i+3];
    close(left.relX,right.relX);
    close(left.relY,-right.relY);
    close(left.fangAngle,-right.fangAngle);
  }
  assert.notEqual(rowOf(b.blueprintPoints[6]),rowOf(b.blueprintPoints[7]));
});

test('no partial change on a blocked last arm, a crowded plan, short shaft or insufficient tissue',()=>{
  for(const fault of ['blocked','capacity','short','light','small']) {
    const b=star(), settings={...config};
    if(fault==='blocked') {
      const future=star();
      assert.ok(forkShaft(future,config,first));
      b.blueprintPoints.push({...future.blueprintPoints.at(-1),fork:undefined,organRepeat:undefined});
    }
    if(fault==='capacity') settings.GROWTH_MAX_POINTS_PER_CREATURE=25;
    if(fault==='short') b.blueprintSprings[13].restLength=2;
    if(fault==='light') b.blueprintPoints[14].mass=.12;
    if(fault==='small') b.blueprintPoints[14].radius=.6;
    const old=structuredClone(b);
    assert.equal(forkShaft(b,settings,first),false,fault);
    assert.deepEqual(b,old);
  }
});

test('old saves and disabled mutation consume no branching draws, invalid receipts fail closed',()=>{
  const b=star(), fail=()=>assert.fail('unexpected mutation draw');
  for (const [options,chance] of [[{EVOLUTION_RULES:200},.2],[{VARY_ANATOMY:false},.2],[{},0]])
    assert.equal(varyShaftFork(b,{...config,...options},chance,.999,fail),false);
  assert.ok(forkShaft(b,config,first));
  for (const alter of [
    c=>c.blueprintPoints.at(-1).fork.copy=4,
    c=>c.blueprintPoints.at(-1).fork.role=0,
    c=>c.blueprintPoints.at(-1).frameSite=20,
    c=>c.planChange.shaftFork.depth=2,
    c=>c.blueprintSprings.pop(),
    c=>c.planChange.division=5,
  ]) {
    const bad=structuredClone(b);
    alter(bad);
    assert.equal(validFrame(bad,201),false);
  }
  assert.ok(!validForkSite({group:2,copy:1,role:0,on:'49'}));
});
