// Use a private WebGPU replay. Observe the real reproduction pass without
// changing its decisions. A second clearance query omits only the new tip,
// leaving every retained disk exactly where the embryo put it.
import {startChrome} from './webgpu-world.mjs';
import {writeFile} from 'node:fs/promises';

async function survey(w,{until,close,follow}) {
  if (!w.sizeStudy) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    const {SoftBody}=await import('./full-sim/js/classes/SoftBody.js');
    const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2)) throw Error('Parallel helpers unavailable');
    const groups={},parents={},cohort=[];
    const start=w.tick,births=w.births,physics=w.state.instabilityTelemetry.totalPhysicsRemoved;
    const count=(obj,k)=>obj[k]??={tested:0,clear:0,placed:0,singleTip:0,tipBlocked:0,withoutTip:0};
    // Require an exact match on all inherited loci and a single new leaf.
    function withoutTip(b,c) {
      const plan=b.blueprintPoints, next=c.blueprintPoints;
      if(next.length!==plan.length+1 || c.massPoints.length!==next.length ||
        !plan.every(p=>p.policyLocus && next.some(q=>q.policyLocus===p.policyLocus))) return;
      const i=next.findIndex(p=>!plan.some(q=>q.policyLocus===p.policyLocus));
      const tip=c.massPoints[i];
      if(!tip) return;
      const springs=c.springs.filter(s=>s.p1!==tip && s.p2!==tip);
      if(springs.length!==c.springs.length-1) return;
      return Object.assign(Object.create(c),{massPoints:c.massPoints.filter(p=>p!==tip),springs});
    }
    const original=SoftBody.prototype.reproduce;
    SoftBody.prototype.reproduce=function(options){
      if(this.failedReproductionCooldown>0) return original.call(this,options);
      const attempts=new Map(),space=options.birthSpace,parent=this;
      const result=original.call(this,{...options,birthSpace:{...space,canPlace(c,...args){
        const ok=space.canPlace(c,...args);
        if(!attempts.has(c))attempts.set(c,{probe:withoutTip(parent,c),clear:false,smaller:false});
        const row=attempts.get(c);
        row.clear ||= ok;
        if(!row.clear && row.probe && !row.smaller) row.smaller=space.canPlace(row.probe,...args);
        return ok;
      }}});
      for(const [child,r] of attempts) {
        const n=this.blueprintPoints.length,m=child.blueprintPoints.length;
        const key=n+'>'+m;
        for(const group of [count(groups,key),count(parents[this.id]??={},key)]){
          group.tested++;
          if (r.clear) group.clear++;
          if (result.includes(child)) group.placed++;
          if (r.probe) {
            group.singleTip++;
            if(!r.clear)group.tipBlocked++;
            if(!r.clear && r.smaller)group.withoutTip++;
          }
        }
      }
      return result;
    };
    // Freeze at admission. Retain reference to observation alone through
    // the chosen horizon, even when an animal dies before reproducing.
    const pending=new Map();
    function note(first){
      if(w.tick<=close)for(let id=first;id<w.state.nextSoftBodyId;id++) {
        const b=w.living.get(id);
        if(!b)continue;
        const o=b.observation;
        const end=w.tick+follow;
        const row={id,born:w.tick,n:b.blueprintPoints.length,from:o.ancestors.at(-1)?.cells,
          light:b.blueprintPoints.filter(p=>p.nodeType===N.PHOTOSYNTHETIC).length,
          parent:o.parent,route:o.donor==null?'direct':'seed',area:o.regionId,energy:b.creatureEnergy,capacity:b.currentMaxEnergy};
        cohort.push(row);
        if(!pending.has(end)) pending.set(end,[]);
        pending.get(end).push({row,o});
      }
      for(const {row,o} of pending.get(w.tick)??[]){
        row.alive=w.living.has(row.id);
        row.offspring=o.offspring;
      }
      pending.delete(w.tick);
    }
    w.sizeStudy={start,births,physics,groups,parents,cohort,note};
  }
  const {start,births,physics,groups,parents,cohort,note}=w.sizeStudy;
  while(w.tick<until) {
    const first=w.state.nextSoftBodyId;
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver)throw Error('WebGPU device lost');
    note(first);
  }
  return {seed:w.seed,rules:w.rules,start,end:w.tick,living:w.population.length,follow,close,
    births:w.births-births,physics:w.state.instabilityTelemetry.totalPhysicsRemoved-physics,groups,parents,cohort};
}

const [resume,out,window='600',age='1800']=process.argv.slice(2);
const valid=n=>Number.isSafeInteger(+n)&&+n>0;
if(!resume||!out||!valid(window)||!valid(age))throw Error('Expected WORLD.ngz OUT.json [birth window] [follow ticks]');
const host=await startChrome({resume},{intervene:survey});
try{
  const close=host.tick+Number(window), follow=Number(age);
  let t=host.tick;
  while(t<close+follow) {
    const until=Math.min(t+200,close+follow);
    const report=await host.intervene({until,close,follow});
    await writeFile(out,JSON.stringify(report)+'\n',{flag:t===host.tick?'wx':'w'});
    console.log(report.end,report.living,report.births,report.physics,report.groups['3>3']?.tested,report.groups['3>4']?.tested);
    t=until;
  }
} finally {await host.dispose()}
