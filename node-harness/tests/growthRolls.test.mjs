import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeRolls } from '../../sim-server/public/observatory/growthRolls.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const base = {rules:163, seed:1321, scale:1, habitat:'archipelago', controller:'adaptive', gpu:false};
test('admissions use pre-existing program rates, count ungrown sites and leave no state', async () => {
  let expected;
  for(const record of [false,true]) {
    const w=await createBasin(base);
    try {
      for(const body of w.population){
        body.creatureEnergy=body.currentMaxEnergy;
        body.canReproduce=true;
      }
      if(!record){
        for(let i=0;i<30;i++) w.step();
        expected=await digest(w);
        continue;
      }
      const r=await observeRolls(w,{until:30,parallel:false});
      assert.equal(await digest(w),expected);
      assert.equal(r.births,w.births);
      assert(r.totalRolls>0);
      assert(r.rows.some(b=>b.source===3 && b.rate!==b.prior));
      assert(!('observeGrowthRoll' in w.state.spatialGrid));
    } finally {w.dispose()}
  }
});
test('only the first changed decision is attributed to a site on the original trajectory', async () => {
  const grid={},state={spatialGrid:grid,nextSoftBodyId:1};
  const program=chanceScale=>({growthProgram:[{op:'GROW',site:{id:'site-0-0'},chanceScale}]});
  const parent={id:0,growthGenome:program(1)};
  const child={id:1,parentBodyId:0,growthGenome:program(2),massPoints:[],
    growthEventsCompleted:0,growthSuppressedByChanceRoll:0,growthSuppressedByPlacement:0,totalGrowthEnergySpent:0};
  const w={rules:163,tick:0,population:[parent],state,living:new Map([[1,child]]),step(){
    if(++this.tick===1){state.nextSoftBodyId++;return}
    child.absoluteAgeTicks=this.tick-1;
    grid.observeGrowthRoll(child,{site:{id:'site-0-0'},growPatch:{chanceScale:2}},
      {growthChancePerTick:0.002},1-(1-0.004),this.tick===2?0.19:0.003);
    if(this.tick===2) child.growthSuppressedByChanceRoll++;
    else if(this.tick===3)child.growthSuppressedByPlacement++;
    else {child.growthEventsCompleted++;child.totalGrowthEnergySpent=7}
  }};
  const r=await observeRolls(w,{until:4,parallel:false});
  const [a]=r.rows;
  assert.equal(a.draws,3);
  assert.equal(a.flips,2);
  assert.equal(a.first.tick,3);
  assert.equal(a.first.paid,false);
  assert.equal(a.first.blocked,true);
  w.step=()=>{throw Error('bad step')};
  await assert.rejects(observeRolls(w,{until:5,parallel:false}),/bad step/);
  assert(!('observeGrowthRoll' in grid));
});
