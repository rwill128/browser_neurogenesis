// node scripts/replay-fang-impact.mjs BASIN.ngz ATTACKER_ID FANG_NUMBER IMPACT_TICK [BEFORE] [AFTER]
// Compare a single shock with the same impact and no fatigue from that
// particular hit. Turn off no other response, even on the very next tick.
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';

async function measure(w,{id,cell,tick,before,after,control}) {
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  const {tissueActivity}=await import('./full-sim/js/classes/dyeChemistry.mjs');
  if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
  const grid=w.state.spatialGrid;
  let a,f,impact,pose,selected,prior;
  const series=[];
  const poseOf=b=>b.massPoints.map(p=>[p.pos.x,p.pos.y,p.prevPos.x,p.prevPos.y,p.localReserve]);
  const match=(b,p)=>b.id===id && b.massPoints[cell-1]===p && w.tick===tick;
  grid.omitRootStrain=(b,p)=>{
    if(!match(b,p))return false;
    prior=p.rootStrain??0;
    return control;
  };
  grid.observeFangStress=(b,p,t,l,shock,flex,strain,wear)=>{
    if(!match(b,p))return;
    if(impact)throw Error('Repeated impulse in a single step');
    a=b;f=p;
    const victim=t.item.bodyRef;
    const supports=[];
    for(const s of b.springs){
      const q=s.p1===f?s.p2:s.p2===f?s.p1:null;
      if(q && !s.detached && !q.detached)supports.push({cell:b.massPoints.indexOf(q)+1,stiffness:s.stiffness});
    }
    pose=[poseOf(b),poseOf(victim),w.checkpoint.rng.getState()];
    impact={id,cell,tick,victim:victim.id,target:victim.massPoints.indexOf(t.item.pointRef)+1,
      filter:!!t.item.web,impulse:l.impulse,friction:l.friction,work:l.work,shock,flex,prior,wear,supports};
    selected={strain,activityBeforeToxin:tissueActivity(f),income:0,loss:0};
  };
  grid.observeSelfStrike=(b,p,q,t,l,x,y,lost)=>{
    if(match(b,p))impact.lost=lost;
    else if(f===p && a===b)selected.loss+=lost;
  };
  grid.observeLoad=(b,v,p,q,t,l,x,y,paid)=>{
    if(match(b,p))impact.paid=paid;
    else if(f===p && a===b)selected.income+=paid;
  };
  while(w.tick<tick+after) {
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver)throw Error('WebGPU lost');
    if(w.tick<tick-before)continue;
    const b=w.living.get(id),p=f??b?.massPoints[cell-1];
    if(!b || !p || !b.massPoints.includes(p))continue;
    const center=b.getAveragePosition();
    series.push({tick:w.tick,x:p.pos.x,y:p.pos.y,r:p.radius,cx:center.x,cy:center.y,activity:tissueActivity(p),extension:p.fangExtension??1,
      strain:p.rootStrain??0,edge:p.edgeWear??0,toxin:p.toxinLoad??0,foul:p.fouling??0,
      power:p.localPower??1,energy:b.creatureEnergy,food:selected?.income??0,lost:selected?.loss??0});
  }
  if(!impact)throw Error('No such impact. Check the world, tick and one-based fang number.');
  return {pose,impact,selected,series};
}

const [resume,...args]=process.argv.slice(2);
const [id,cell,tick,before=60,after=180]=args.map(Number);
assert([id,cell,tick,before,after].every(n=>Number.isSafeInteger(n)&&n>=0)&&cell>0);
async function run(control) {
  const host=await startChrome({resume},{intervene:measure});
  try {
    assert(host.tick<tick && host.tick<=tick-before && host.rules===153);
    return await host.intervene({id,cell,tick,before,after,control});
  }finally{await host.dispose()}
}
const {impact,pose,...normal}=await run(false);
const {impact:repeat,pose:motion,...control}=await run(true);
assert.deepEqual(impact,repeat);
assert.deepEqual(pose,motion);
assert.deepEqual(normal.series.filter(s=>s.tick<tick),control.series.filter(s=>s.tick<tick));
assert.equal(control.selected.strain,0);
console.log(JSON.stringify({impact,normal,control}));
