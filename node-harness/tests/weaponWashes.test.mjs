import assert from 'node:assert/strict';
import test from 'node:test';
import { weaponWashes, cohort } from '../../scripts/weapon-washes.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { ClaspPass } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';

test('the wound study counts a physical weapon once, including an injury with no later grip',async()=>{
  const point=(x,nodeType)=>({pos:{x,y:1},prevPos:{x,y:1},radius:1,invMass:1,
    nodeType,signature:.4,preference:.4,selectivity:1,localReserve:8,permeability:.2});
  const weapon={...point(1,0),thorn:true,dyeLoad:.4,adhesion:1};
  const other=point(6,0),q={...point(3,1),cleaning:1,localReserve:4};
  const a={id:3,massPoints:[other,weapon],currentMaxEnergy:20,creatureEnergy:16,energyCostFromBaseNodes:0};
  const b={id:0,massPoints:[q],currentMaxEnergy:10,creatureEnergy:4,energyCostFromBaseNodes:0};
  a.pollenParentId=0;
  let calls=0;
  const prior=()=>{calls++};
  const grid={observePartnerWound:prior},pass=new ClaspPass();
  const config={WORLD_WIDTH:100,WORLD_HEIGHT:100,EVOLUTION_RULES:161};
  const w={tick:0,rules:161,living:new Map([[3,a],[0,b]]),state:{spatialGrid:grid},step(){
    this.tick++;
    if(this.tick===1)pass.consider(a,weapon,b,q);
    if(this.tick===2 || this.tick===4)grid.observePartnerWound(a,b,weapon,q,1,0,true);
    if(this.tick===2)grid.observePartnerWound(a,b,other,q,1,.5,false);
    if(this.tick===3){a.massPoints.reverse();a.massPoints.pop()}
    if(this.tick===6){
      // Same index and genes. A newly grown cell has no exposure history.
      const copy={...weapon};
      a.massPoints[0]=copy;
      weapon.detached=true;
      grid.observePartnerWound(a,b,copy,q,1,0,true);
    }
    pass.finish(this.state,config,1/60);
  }};
  const result=await weaponWashes(w,{to:7,window:3,parallel:false});
  assert.deepEqual(grid,{observePartnerWound:prior});
  assert.equal(calls,4);
  const [r,s,t]=result.cases;
  assert.equal(r.kin,'victimParent');
  assert.deepEqual([r.hits,r.priorWashes,r.initialWashes,r.washes,r.sameTick,r.repeatHits],[2,1,1,3,1,1]);
  assert.equal(r.injuredCleaner,3);
  assert.ok(r.received>0 && !r.sent && !r.victimHeld);
  assert.ok(r.cost>0 && r.dye>0);
  assert.deepEqual([r.intact,s.intact,t.intact],[true,false,undefined]);
  const summary=cohort(result);
  assert.deepEqual([summary.observed,summary.full,summary.attached,summary.washed,summary.newSeries],[3,2,1,1,0]);
});

test('an ordinary world with the observer reaches identical save bytes and restores existing observers',async()=>{
  const options={seed:1337,scale:2,rules:161,controller:'adaptive',gpu:false};
  const a=await createBasin(options),b=await createBasin(options);
  try{
    const grid=a.state.spatialGrid,before=Object.getOwnPropertyDescriptors(grid);
    const report=await weaponWashes(a,{to:12,window:5,parallel:false});
    assert.equal(grid.observePartnerWound,before.observePartnerWound.value);
    assert.equal(grid.observeSurfacePulse,before.observeSurfacePulse?.value);
    assert.equal('omitCleaning' in grid,false);
    for(let i=0;i<12;i++)b.step();
    assert.equal(report.to,a.tick);
    assert.equal(await digest(a),await digest(b));
  }finally{a.dispose?.();b.dispose?.()}
});

test('pedigree follows both parents, delayed pollen and multiple wounds by one weapon owner',async()=>{
  const {washedPedigree}=await import('../../scripts/washed-pedigree.mjs');
  const records=[0,1,2].map(id=>({id,parent:null,donor:null,born:0,death:null}));
  const add=(id,parent,born,donor=null,release=null)=>records.push({id,parent,born,donor,release,conceived:born,death:null});
  add(3,1,2,0,1);
  add(4,2,3,0,1);
  // #3 releases pollen on the wash tick. The resulting child reproduces
  // but must not be counted as initiated after the wash.
  add(5,2,11,3,9);
  add(6,5,12);
  add(7,2,13,3,10);
  add(8,7,17);
  const base={scale:12,seed:1337,rules:161};
  const r={...base,from:5,to:20,window:10,cases:[4,2,2].map((owner,i)=>({
    owner,victim:3,firstWound:8,firstWash:i===2?10:9,intact:true,washes:1,
    laterGrips:1,dirty:1,patch:1,ownerAlive:true,victimAlive:true,
  }))};
  const h={...base,records,tick:20},result=washedPedigree(r,h);
  assert.equal(result.groups.common.washed,1);
  assert.equal(result.groups.disjoint.washed,2);
  assert.deepEqual([result.uniquePayers,result.admissions,result.reproducing,result.grandparents],[1,1,1,1]);
  assert.throws(()=>washedPedigree(r,{...h,seed:123}));
  records[3].donor=99;
  assert.throws(()=>washedPedigree(r,h));
});
