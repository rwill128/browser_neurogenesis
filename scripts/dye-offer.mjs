// One physical encounter in an R167 world. Only adhesion offers
// are eligible for dry recognition. Keep the real water everywhere.
import { startChrome } from './webgpu-world.mjs';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

async function offer(w,{mode,until}) {
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  const {recognition,stick}=await import('./full-sim/js/engine/clasps.mjs');
  const {tissueActivity}=await import('./full-sim/js/classes/dyeChemistry.mjs');
  const {washCosts}=await import('./observatory/washCosts.mjs');
  const {washLight}=await import('./observatory/washLight.mjs');
  const a=w.living.get(4722),b=w.living.get(4900);
  const p=a?.massPoints.find(x=>x.policyOrigin==='dev/site-4368-2/0/0/0/tip/-1/14_locus/1140/2.2/14_locus/1140/3.4');
  const q=b?.massPoints.find(x=>x.policyOrigin==='locus/1140/8');
  const grid=w.state.spatialGrid,pass=w.state.claspPass;
  if(w.tick!==17368||!p||!q||w.seed!==1339||w.rules!==167||grid.clearOffer||grid.omitCleaning||grid.omitExchange)
    throw Error('Expected original eye and chloroplast immediately before the offer');
  const pair=(l,i,r,j)=>(l===a&&i===p&&r===b&&j===q)||(l===b&&i===q&&r===a&&j===p);
  const samples=[],offers=[],undo=[],attempts=[],family=[],kin=new Set([a.id,b.id]);
  const exchanges=[];
  let next=w.state.nextSoftBodyId;
  function record(child){
    const o=child.observation, parent=o.parent, donor=o.donor;
    if(!kin.has(parent)&&!kin.has(donor))return;
    kin.add(child.id);
    family.push({id:child.id,tick:o.tick,parent,donor,gen:child.generation,journey:o.journey?.slice(0,4),
      grant:child.creatureEnergy});
  }
  function watch(parent) {
    const prior=parent.reproduce;
    const desc=Object.getOwnPropertyDescriptor(parent,'reproduce');
    Object.defineProperty(parent,'reproduce',{configurable:true,value:function(...args){
      const cooldown=this.failedReproductionCooldown,energy=this.creatureEnergy;
      const roll=this.reproductionSuppressedByFertilityRoll,empty=this.reproductionSuppressedByResources;
      const children=prior.apply(this,args);
      if(!cooldown)attempts.push({id:this.id,tick:w.tick,energy,threshold:this.reproductionEnergyThreshold,
        fertility:this.reproductionSuppressedByFertilityRoll-roll,empty:this.reproductionSuppressedByResources-empty,
        placementDelay:this.failedReproductionCooldown,kids:children.length});
      return children;
    }});
    undo.push(()=>desc?Object.defineProperty(parent,'reproduce',desc):delete parent.reproduce);
  }
  function hook(key,value) {
    const old=Object.getOwnPropertyDescriptor(grid,key);
    Object.defineProperty(grid,key,{value,configurable:true});
    undo.push(()=>old?Object.defineProperty(grid,key,old):delete grid[key]);
  }
  function quote(x,y,water) {
    const wet=recognition(x,y,water),dry=recognition(x,y);
    const k=water.IX(Math.floor(y.pos.x/water.scaleX),Math.floor(y.pos.y/water.scaleY));
    return {wet,dry,wetScore:stick(x,y,water),dryScore:stick(x,y),rgb:[water.densityR[k],water.densityG[k],water.densityB[k]]};
  }
  const body=(l,x)=>w.living.get(l.id)===l?{energy:l.creatureEnergy,offspring:l.observation.offspring,
    slot:l.massPoints.indexOf(x),x:x.pos.x,y:x.pos.y,reserve:x.localReserve,dye:x.dyeLoad??0,activity:tissueActivity(x)}:null;
  try {
    watch(a);watch(b);
    const study=washCosts(w,a.id,b.id,hook,washLight);
    // Capture the two local stores at the transfer itself. By the end
    // of the tick other work can already have changed these numbers.
    const prior=grid.observeClasp;
    hook('observeClasp',(row,l,i,r,j)=>{
      prior(row,l,i,r,j);
      if(!pair(l,i,r,j))return;
      const flow=l===a?row.flow:-row.flow;
      exchanges.push({tick:w.tick,flow,eye:p.localReserve+flow,leaf:q.localReserve-flow,
        capA:a.currentMaxEnergy/a.massPoints.length,capB:b.currentMaxEnergy/b.massPoints.length,
        area:q.radius*q.radius});
    });
    hook('clearOffer',(l,i,r,j,water)=>{
      if(!pair(l,i,r,j))return 0;
      const dry=mode==='clearEye'?1:mode==='clearBoth'?3:w.tick===17369 ? ({eye:1,leaf:2,both:3}[mode]??0) : 0;
      offers.push({tick:w.tick,dry,a:quote(p,q,water),b:quote(q,p,water)});
      return l===a?dry:(dry>>1)|((dry&1)<<1);
    });
    if(mode==='noWash'||mode==='neither')hook('omitCleaning',(l,r,i,j)=>pair(l,i,r,j));
    if(mode==='noFlow'||mode==='neither')hook('omitExchange',(l,r,i,j)=>pair(l,i,r,j));
    function sample() {
      const links=[];
      for(const {a:l,p:i,b:r,q:j,row} of pass.links){
        if(l!==a&&l!==b&&r!==a&&r!==b)continue;
        links.push({from:l.id,to:r.id,i:row.i,j:row.j,selected:pair(l,i,r,j),age:row.age,
          flow:row.flow,washedOwner:row.scrubA,washedOther:row.scrubB});
      }
      samples.push({tick:w.tick,a:body(a,p),b:body(b,q),links});
    }
    sample();
    while(w.tick<until){
      w.step();await w.fluid.settled();if(!w.fluid.solver)throw Error('Lost GPU');
      while(next<w.state.nextSoftBodyId){
        const child=w.living.get(next++);
        if(child?.observation.tick!==w.tick)throw Error('Missing birth');
        record(child);
      }
      study.sample();sample();
    }
    if(offers.filter(o=>o.tick===17369).length!==1)throw Error('Expected one settled offer');
    for(const child of family){
      const b=w.living.get(child.id);
      child.present=!!b;
      if(b)child.offspring=b.observation.offspring;
    }
    return {mode,...study.summary(),offers,samples,attempts,family,exchanges};
  } finally {for(const f of undo.reverse())f()}
}

const [resume,dir,end,...modes]=process.argv.slice(2);
if(!resume||!dir||!modes.length||!Number.isSafeInteger(Number(end))||Number(end)<=17368)
  throw Error('Usage: node scripts/dye-offer.mjs tick-17368.ngz DIR END MODE ...');
for(const mode of modes) {
  if(!['natural','eye','leaf','both','noWash','noFlow','clearEye','clearBoth','neither'].includes(mode))throw Error('Bad condition');
  const host=await startChrome({resume},{intervene:offer});
  try {
    const data=await host.intervene({mode,until:Number(end)});
    const hash=createHash('sha256');
    for await(const buf of host.stream(false))hash.update(buf);
    data.digest=hash.digest('hex');
    await writeFile(dir+'/'+mode+'.json', JSON.stringify(data),{flag:'wx'});
    console.log(mode,data.digest,data.offers.length,data.first,data.contacts,data.a.received,data.a.pairCost,data.a.closing,data.b.closing);
  } finally {await host.dispose()}
}
