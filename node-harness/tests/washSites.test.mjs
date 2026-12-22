import {test} from 'node:test';
import assert from 'node:assert/strict';
import {washSites} from '../washSites.mjs';
import {allocationReport,allocateWash} from '../washAllocation.mjs';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y);
function fixture(reverse=false,rules=159){
  const pass=new ClaspPass(), cfg={EVOLUTION_RULES:rules,WORLD_WIDTH:100,WORLD_HEIGHT:100};
  const cell=(id,x,dyeLoad)=>({policyOrigin:'locus/'+id+'/0',pos:{x,y:15},prevPos:{x,y:15},radius:1,
    invMass:1,nodeType:N.JET,cleaning:1,adhesion:1,permeability:.5,preference:.2,signature:.2,
    selectivity:1,dyeLoad,localReserve:10});
  const p=cell(11,10,.2),q=cell(22,12,.4),other=cell(33,8,.3);
  const body=(id,p)=>({id,massPoints:[p],currentMaxEnergy:15,creatureEnergy:10,energyCostFromBaseNodes:0});
  const a=body(11,p),b=body(22,q),c=body(33,other);
  if(reverse)p.adhesion=0;
  const seen=[];
  const grid={
    omitCleaning(a,b,p,q){seen.push([a.id,b.id,p.dyeLoad,q.dyeLoad]);},
    omitExchange(){seen.push([p.dyeLoad,q.dyeLoad])},
  };
  const w={tick:0,scale:12,seed:1332,rules,population:[a,b,c],births:0,deaths:0,
    state:{spatialGrid:grid,claspPass:pass},step(){
      this.tick++;
      if(this.tick===1)pass.consider(a,p,b,q);
      if(this.tick===2){q.dyeLoad=0;p.dyeLoad=0}
      if(this.tick===3){q.detached=true;other.cleaning=0}
      if(this.tick===4)pass.consider(c,other,a,p);
      pass.finish(this.state,cfg,1/60);
    }};
  return {w,grid,seen,p,q};
}
const observe=(w,ticks=4)=>washSites(w,{ticks,parallel:false});

test('quotes both openings, keeps unpaid contacts and restores hooks without changing the solver',async()=>{
  for(const rules of [159,160])for(const reverse of [false,true]){
    const {w,seen,p,q,grid}=fixture(reverse,rules),before={...grid};
    const control=fixture(reverse,rules);
    for(let i=0;i<4;i++)control.w.step();
    const r=await observe(w);
    assert.deepEqual(grid,before);
    assert.deepEqual(seen,control.seen);
    assert.deepEqual([p,q,w.population],[control.p,control.q,control.w.population]);
    const cleaner=r.sites.find(x=>x.body===11),partner=r.sites.find(x=>x.body===22);
    near(cleaner.contacts[0][4],.4);
    near(partner.contacts[0][4],.2);
    near(cleaner.contacts[0][7],.04*.75);
    near(partner.contacts[0][7],.04*.5);
    const {summary:s,details}=allocationReport(r);
    assert.deepEqual([s.gripTicks,s.opportunities,s.bareSurface,s.inactive,s.paid],[3,5,2,0,3]);
    assert.deepEqual([s.patches,s.multiple,s.funded,s.multipleFunded],[2,1,2,1]);
    assert.equal(details[0].body,11);
    assert.equal(details[0].coated.targets.length,2);
    assert.ok(s.coated.shifted>0);
  }
});
test('a blocked patch facing a loaded cell counts as inactive, and malformed measurements fail',async()=>{
  const {w,p}=fixture();
  p.dyeLoad=.9;
  const raw=await observe(w,1);
  assert.equal(allocationReport(raw).summary.inactive,1);
  raw.skipped++;
  assert.throws(()=>allocationReport(raw),/counts/);
  raw.sites[0].contacts[0][7]=2;
  assert.throws(()=>allocationReport(raw),/opening/);
  const f=fixture(),grid=f.grid;
  const bad=()=>true;
  grid.omitCleaning=bad;
  await assert.rejects(observe(f.w),/mismatch/);
  assert.equal(grid.omitCleaning,bad);
  await assert.rejects(observe({...f.w,rules:157}),/158/);
});
test('sum by organism before comparing budgets even when two cells on one animal differ',()=>{
  const row=(partner,dye,cap=1)=>({partner,dye,peak:1,cap,cost:cap});
  const swap=[row(7,.2),row(7,.8),row(8,.5)];
  const equal=allocateWash(swap,'coated');
  near(equal.shifted,0);
  near(equal.total,1.5);
  const sites=[row(7,.1),row(8,.9),row(8,.7,.2)];
  const result=allocateWash(sites,'coated');
  near(result.total,1.2);
  near(result.fixed,.5);
  near(result.shifted,.4);
  near(result.targets[1].conditional,1.1);
  near(result.targets[1].constant,.7);
  near(allocateWash([row(0,1),row(0,0)],'bare').shifted,0);
  assert.throws(()=>allocateWash(sites,'other'),/response/);
});
