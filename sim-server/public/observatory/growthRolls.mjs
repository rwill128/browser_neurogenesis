// Observe every new admission, even those gone before the next save.
// Reprice each actual random draw at the supplier's scalar. The first
// difference for one site is exact up to that tick for that intervention.
// Subsequent rows condition on the ordinary trajectory.
import { programParent, validSource } from './alleleSource.mjs';
import { instructionGrowthChance } from '../full-sim/js/engine/developmentTiming.mjs';

export async function observeRolls(w, { until, parallel = true }) {
  const check=(value,message)=>{if(!value)throw Error(message)};
  check(w.rules===163 && Number.isSafeInteger(until) && until>w.tick, 'Expected R163 and a future tick');

  if (parallel) {
    const {enableParallelFlow}=await import('./parallelFlow.mjs');
    const {enableParallelDrift}=await import('./parallelDrift.mjs');
    check(await enableParallelFlow(w)&&await enableParallelDrift(w,2),'Three workers required');
  }
  const grid=w.state.spatialGrid, from=w.tick, programs=new Map(), changed=new Map(), rows=[];
  let next=w.state.nextSoftBodyId, births=0, unknown=0, matched=0, totalRolls=0;
  function remember(b, admission) {
    const rates=new Map();
    for(const op of b.growthGenome?.growthProgram??[]){
      const key=op.site?.id;
      if(op.op==='GROW' && key)rates.set(key,rates.has(key)?null:op.chanceScale??1);
    }
    programs.set(b.id,rates);
    if(!admission)return;
    births++;
    check(validSource(b,w.rules),'Invalid cross');
    const source=programParent(b,b.alleleSource?.frame), inherited=programs.get(source);
    if(!inherited){unknown++;return}
    for(const [key,rate] of rates){
      const prior=inherited.get(key);
      if(prior==null || rate==null)continue;
      matched++;
      if(prior===rate)continue;
      const r={id:b.id,source,key,born:w.tick,prior,rate,draws:0,expected:0,passed:0,flips:0,first:null};
      if(!changed.has(b.id))changed.set(b.id,new Map());
      changed.get(b.id).set(key,r);
      rows.push(r);
    }
  }
  const checks=[];
  for(const b of w.population)remember(b,false);
  function roll(b,step,profile,p,u){
    totalRolls++;
    const r=changed.get(b.id)?.get(step.site?.id);
    if(!r)return;
    check(step.growPatch.chanceScale===r.rate &&
      p===1-(1-instructionGrowthChance(profile,step.growPatch)), 'Unexpected rate or scale');
    const q=1-(1-instructionGrowthChance(profile,{chanceScale:r.prior}));
    r.draws++;r.passed+=Number(u<p);r.expected+=Math.abs(p-q);
    if((u<p)===(u<q))return;
    r.flips++;
    if(r.first)return;
    const event=r.first={tick:w.tick,age:b.absoluteAgeTicks,u,p,q,passed:u<p,size:b.massPoints.length};
    checks.push({b,event,paid:b.growthEventsCompleted,spent:b.totalGrowthEnergySpent,
      placement:b.growthSuppressedByPlacement,miss:b.growthSuppressedByChanceRoll});
  }
  check(!('observeGrowthRoll' in grid),'Roll observer already active');
  Object.defineProperty(grid,'observeGrowthRoll',{value:roll,configurable:true});
  try {
    while(w.tick<until){
      w.step();
      if(parallel){await w.fluid.settled();check(w.fluid.solver,'GPU lost')}
      for(const {b,event,paid,spent,placement,miss} of checks){
        check(event.passed===(miss===b.growthSuppressedByChanceRoll),'Roll ledger mismatch');
        event.paid=b.growthEventsCompleted>paid;
        event.cost=b.totalGrowthEnergySpent-spent;
        event.blocked=b.growthSuppressedByPlacement>placement;
      }
      checks.length=0;
      while(next<w.state.nextSoftBodyId){
        const b=w.living.get(next++);
        check(b,'Unobserved admission');
        remember(b,true);
      }
    }
  } finally {delete grid.observeGrowthRoll}
  return {seed:w.seed,scale:w.scale,from,until,births,unknown,matched,totalRolls,rows};
}
