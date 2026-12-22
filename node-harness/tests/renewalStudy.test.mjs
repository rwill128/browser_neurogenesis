import test from 'node:test';
import assert from 'node:assert/strict';
import {createBasin} from '../../sim-server/public/observatory/world.mjs';
import {receiveMeal} from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import {digest} from '../../scripts/replay-world.mjs';
import {studyRenewal,checkRenewalClip} from '../../scripts/renewal-choices.mjs';

const options=(mode='ordinary')=>({mode,only:0,ticks:7,parallel:false});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' vs '+b);

// Same-age pivot 0 connects two six-cell halves. Control 5 is on the
// first half. If 5 expires first, removing 0 retains the opposite half.
async function fixture(t){
  const w=await createBasin({seed:1321,scale:1,rules:165,gpu:false,controller:'adaptive'});
  t.after(()=>w.dispose());
  const b=w.living.get(0),opening=b.massPoints.slice();
  assert.equal(opening.length,13);
  b.absoluteAgeTicks=5000;
  Object.assign(b.surfaceGenes,{renewal:.5,recycling:1});
  opening.forEach((p,i)=>Object.assign(p,{
    ageTicks:5000,maxAgeTicks:i===0||i===5?5002:6000,reclaim:1,
  }));
  return {w,b,opening,grid:w.state.spatialGrid};
}

test('the ordinary clip preserves the complete unobserved CPU checkpoint, including a double expiry',async t=>{
  const {w:control}=await fixture(t);
  for(let i=0;i<7;i++)control.step();
  const expected=await digest(control);
  const {w}=await fixture(t);
  const r=await studyRenewal(w,options());
  checkRenewalClip(r,0,7);
  assert.equal(await digest(w),expected);
  assert.deepEqual(r.results[0].points.map(p=>p.expressed),[.5,.5]);
  assert.deepEqual(r.clip.cuts[0].expired,[0,5]);
  assert.deepEqual(r.clip.cuts[0].shed,[1,2,3,4,6]);
  close(r.clip.sites.reduce((n,p)=>n+p.renewalCost,0),r.results[0].renewalCost);
});

test('a transfer ends on the first loss in either direction and never changes the inherited genes',async t=>{
  for(const mode of ['pivot','other']){
    const {w,b,opening,grid}=await fixture(t);
    const genes=structuredClone(b.surfaceGenes),step=w.step;
    const rates=mode==='pivot'?[.7,.3]:[.3,.7];
    w.step=()=>{
      const map=grid.renewalTrial.allocation;
      if(w.tick<3){
        assert.equal(map.size,2);
        assert.deepEqual([map.get(opening[0]),map.get(opening[5])],rates);
      }else assert.equal(map.size,0);
      assert.deepEqual(b.surfaceGenes,genes);
      step();
    };
    const r=await studyRenewal(w,options(mode)),[q]=r.results;
    checkRenewalClip(r,0,7);
    assert.deepEqual(b.surfaceGenes,genes);
    assert.equal(q.applied,3);
    assert.deepEqual(q.points.map(p=>p.gone),mode==='pivot'?[4,3]:[3,4]);
    const boosted=q.points[mode==='pivot'?0:1];
    // Three steps at 0.7 and the final step at the original 0.5.
    close(boosted.paid,(3*.7+.5)*2/3);
    assert.deepEqual(q.drop,[7,8,9,10,11,12]);
    assert.deepEqual(q.splits[0].shed,mode==='pivot'?[1,2,3,4,6]:q.drop);
    assert.deepEqual(r.clip.cuts[0].shed,q.splits[0].shed);
    assert.equal(q.limb.remaining,mode==='pivot'?6:0);
    assert.equal('renewalTrial' in grid,false);
  }
});

test('geometry, meals and limb measurements follow cell objects after compaction',async t=>{
  const {w,b,opening}=await fixture(t);
  const step=w.step;
  w.step=()=>{
    step();
    if(w.tick===4){
      assert.equal(b.massPoints[0],opening[7]);
      // One controlled receipt in the newly reused slot.
      receiveMeal(b.massPoints[0],2,w.tick,'prey');
    }
  };
  const r=await studyRenewal(w,options()),c=r.clip,limb=r.results[0].limb;
  checkRenewalClip(r,0,7);
  const at=tick=>c.frames.find(f=>f.t===tick);
  assert.equal(at(2).cells.length,13);
  assert.deepEqual(at(3).cells.map(p=>p[0]),[7,8,9,10,11,12]);
  assert(at(3).links.every(([a,z])=>a>=7&&z>=7));
  assert.equal(c.sites[0].lost,3);
  assert.equal(c.sites[7].lost,null);
  assert.equal(c.sites[7].origin,opening[7].policyOrigin);
  assert.equal(c.meals.find(e=>e.t===4).i,7);
  assert.equal(at(4).cells[0][c.fields.indexOf('intake')],2);
  assert.equal(limb.cells[0].prey,2);
  assert.equal(limb.cells[0].cellTicks,7);
});

test('observer conflicts and failed advances restore existing grid descriptors',async t=>{
  const {w,grid}=await fixture(t);
  const prior=()=>{};
  Object.defineProperty(grid,'observeSurfacePulse',{configurable:true,value:prior});
  const before=Object.getOwnPropertyDescriptors(grid);
  w.step=()=>{
    assert.notEqual(grid.observeSurfacePulse,prior);
    assert.equal(typeof grid.observeBranchLoss,'function');
    throw Error('interrupted');
  };
  await assert.rejects(studyRenewal(w,options('pivot')),/interrupted/);
  assert.deepEqual(Object.getOwnPropertyDescriptors(grid),before);
  grid.observeStrike=prior;
  await assert.rejects(studyRenewal(w,options()),/Conflicting receipt observer/);
  assert.equal(grid.observeStrike,prior);
  assert.equal('renewalTrial' in grid,false);
  delete grid.observeStrike;
  grid.renewalTrial={allocation:new Map()};
  const occupied=grid.renewalTrial;
  await assert.rejects(studyRenewal(w,options()),/Conflicting renewal experiment/);
  assert.equal(grid.renewalTrial,occupied);
});

test('reject bad commands, missing samples, duplicate cells, dangling links and unbalanced receipts',async t=>{
  const {w}=await fixture(t);
  for(const bad of [{ticks:0},{ticks:2.5},{mode:'both'},{only:999999}]){
    await assert.rejects(studyRenewal(w,{...options(),...bad}),/Expected a positive window/);
  }
  const r=await studyRenewal(w,options());
  assert.throws(()=>checkRenewalClip(r,1,7));
  assert.throws(()=>checkRenewalClip(r,0,8));
  for(const change of [
    c=>{c.frames=c.frames.filter(f=>f.t!==2)},
    c=>{c.frames=c.frames.filter(f=>f.t!==5)},
    c=>{c.frames[0].cells[1][0]=0},
    c=>{c.frames[0].cells[0][1]=NaN},
    c=>{c.frames.at(-1).links.push([0,7,1])},
    c=>{c.grips.push({i:7})},
    c=>{c.meals.push({i:7,amount:1})},
    c=>{c.cuts.pop()},
    c=>{c.cuts[0].t++},
    c=>{c.cuts[0].shed.pop()},
    c=>{c.cuts[0].energy+=1},
    c=>{c.cuts[0].cells.pop()},
  ]){
    const result=structuredClone(r);
    change(result.clip);
    assert.throws(()=>checkRenewalClip(result,0,7),assert.AssertionError,String(change));
  }
});
