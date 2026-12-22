// Private R167 replay of one pair of physical points. Make no changes to
// either inherited blueprint. Restrict each intervention to the service
// call between these points, including any fresh attachments of the pair.
import {startChrome} from './webgpu-world.mjs';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createGunzip} from 'node:zlib';
import assert from 'node:assert/strict';

async function probe(w,{mode,until}){
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  const {tissueName}=await import('./observatory/tissues.mjs');
  const {tissueActivity,feedingActivity}=await import('./full-sim/js/classes/dyeChemistry.mjs');
  const {poreGate,washGate}=await import('./full-sim/js/classes/membraneResponse.mjs');
  const {recognition,stick}=await import('./full-sim/js/engine/clasps.mjs');
  const {washCosts}=await import('./observatory/washCosts.mjs');
  const {washLight}=await import('./observatory/washLight.mjs');
  const {seedState}=await import('./observatory/seed-state.mjs');
  const a=w.living.get(7095),b=w.living.get(5733),p=a?.massPoints[4],q=b?.massPoints[1];
  const grid=w.state.spatialGrid;
  if(w.tick!==17428||w.seed!==1338||w.scale!==12||w.rules!==167||w.controller!=='adaptive'||
    p?.policyOrigin!=='locus/491/4'||q?.policyOrigin!=='locus/491/1'||tissueName(p)!=='Fang'||tissueName(q)!=='Chloroplast'||
    !(p.poreBias<0&&p.washBias>0&&p.cleaning>0)||q.cleaning||grid.omitCleaning||grid.omitExchange)throw Error('Wrong fork');
  const pair=(l,i,r,j)=>l===a&&i===p&&r===b&&j===q||l===b&&i===q&&r===a&&j===p;
  if(w.state.claspPass.links.some(t=>pair(t.a,t.p,t.b,t.q)))throw Error('Already connected');
  const own=x=>x===a||x===b;
  const gene=(body,x)=>({id:body.id,role:tissueName(x),origin:x.policyOrigin,slot:body.massPoints.indexOf(x),
    chemistry:{...body.chemistry},surface:{...body.surfaceGenes},age:body.absoluteAgeTicks,parent:body.parentBodyId,
    donor:body.pollenParentId,root:body.lineageRootId,gen:body.generation,permeability:x.permeability,adhesion:x.adhesion,
    poreBias:x.poreBias,washBias:x.washBias,cleaning:x.cleaning,hardening:x.hardening});
  const genes=[gene(a,p),gene(b,q)],{poreBias,washBias}=p;
  const samples=[],services=[],offers=[],release=[],wash=[],strikes=[],toxins=[],undo=[],attempts=[],family=[],seeds=[],kin=new Set([a.id,b.id]);
  function hook(key,value){
    const old=Object.getOwnPropertyDescriptor(grid,key);
    Object.defineProperty(grid,key,{configurable:true,value});
    undo.push(()=>old?Object.defineProperty(grid,key,old):delete grid[key]);
  }
  function chain(name,f){
    const prev=grid[name];
    hook(name,function(...args){f(...args);return prev?.apply(this,args)});
  }
  const body=(l,x)=>w.living.get(l.id)===l?{energy:l.creatureEnergy,cap:l.currentMaxEnergy,offspring:l.observation.offspring,
    events:l.reproductionEventsCompleted,slot:l.massPoints.indexOf(x),cells:l.massPoints.length,
    ...(l.massPoints.includes(x)&&{x:x.pos.x,y:x.pos.y,local:x.localReserve,dye:x.dyeLoad??0,venom:x.venomLoad??0,
      toxin:x.toxinLoad??0,armor:x.reactionArmor??0,shell:x.shell??0,wear:x.edgeWear??0,extension:x.fangExtension,
      power:x.localPower??1,activity:tissueActivity(x),feeding:feedingActivity(x)})}:null;
  function sample(){
    const links=[];
    for(const {a:l,p:i,b:r,q:j,row} of w.state.claspPass.links){
      if(!own(l)&&!own(r))continue;
      links.push({from:l.id,to:r.id,i:row.i,j:row.j,selected:pair(l,i,r,j),age:row.age,
        flow:row.flow,washedOwner:row.scrubA,washedOther:row.scrubB});
    }
    samples.push({tick:w.tick,a:body(a,p),b:body(b,q),links});
  }
  function watch(parent){
    const prior=parent.reproduce,old=Object.getOwnPropertyDescriptor(parent,'reproduce');
    Object.defineProperty(parent,'reproduce',{configurable:true,value:function(...args){
      const cooldown=this.failedReproductionCooldown,energy=this.creatureEnergy;
      const roll=this.reproductionSuppressedByFertilityRoll,empty=this.reproductionSuppressedByResources;
      const kids=prior.apply(this,args);
      if(!cooldown)attempts.push({id:this.id,tick:w.tick,energy,threshold:this.reproductionEnergyThreshold,
        fertility:this.reproductionSuppressedByFertilityRoll-roll,empty:this.reproductionSuppressedByResources-empty,
        placementDelay:this.failedReproductionCooldown,kids:kids.length});
      return kids;
    }});
    undo.push(()=>old?Object.defineProperty(parent,'reproduce',old):delete parent.reproduce);
  }
  let next=w.state.nextSoftBodyId,slot;
  function births(before){
    while(next<w.state.nextSoftBodyId){
      const child=w.living.get(next++),o=child?.observation;
      if(o?.tick!==w.tick)throw Error('Missing admission');
      if(!kin.has(o.parent)&&!kin.has(o.donor))continue;
      kin.add(child.id);
      family.push({id:child.id,tick:w.tick,parent:o.parent,donor:o.donor,gen:child.generation,
        journey:o.journey?.slice(0,4),grant:child.creatureEnergy});
    }
    if(w.dispersal.stats.pollinated!==before)for(const m of w.dispersal.motes){
      if(m.kind!=='seed'||m.journey?.[3]!==w.tick)continue;
      const c=seedState(m);
      if(kin.has(c.parentBodyId)||kin.has(c.pollenParentId))
        seeds.push({tick:w.tick,parent:c.parentBodyId,donor:c.pollenParentId,release:m.journey[0]});
    }
  }
  const cleanOff=mode==='noWash'||mode==='neither', flowOff=mode==='noFlow'||mode==='neither';
  function checkBias(){
    if(p.washBias!==washBias||p.poreBias!==poreBias||slot)throw Error('Gate leaked');
  }
  try{
    watch(a);watch(b);
    const study=washCosts(w,a.id,b.id,hook,washLight);
    hook('clearOffer',(l,i,r,j,water)=>{
      if(pair(l,i,r,j))offers.push({tick:w.tick,fang:stick(p,q,water),leaf:stick(q,p,water),
        matchFang:recognition(p,q,water),matchLeaf:recognition(q,p,water)});
      return 0;
    });
    chain('observeUnclasp',(row,l,i,r,j)=>{
      if(!pair(l,i,r,j))return;
      const valid=!l.isUnstable&&!r.isUnstable&&!i.detached&&!j.detached&&l.massPoints.includes(i)&&r.massPoints.includes(j)&&
        i.localReserve>0&&j.localReserve>=0&&l.creatureEnergy>0&&r.creatureEnergy>0;
      release.push({tick:w.tick,age:row.age,valid,owner:l.id,reserve:i.localReserve,activity:tissueActivity(i),
        strength:stick(i,j,w.state.fluidField),match:recognition(i,j,w.state.fluidField),adhesion:i.adhesion,
        power:i.localPower??1,dye:i.dyeLoad??0,targetShell:j.shell,armor:j.reactionArmor??0});
    });
    chain('observeSurfacePulse',(l,i,r,j,added,removed,venom,detail,before,after)=>{
      if(!(removed>0)||(!own(l)&&!own(r)))return;
      wash.push({tick:w.tick,from:l.id,to:r.id,site:i.policyOrigin,target:j.policyOrigin,selected:pair(l,i,r,j),
        cost:detail.cost,before,after,removed,venom,dye:detail.dyeBefore-detail.dyeAfter,toxin:detail.toxin,mucus:detail.mucus});
    });
    const strike=(l,r,i,j,tooth,load,before,after,paid)=>{
      if(!own(l)&&!own(r))return;
      strikes.push({tick:w.tick,from:l.id,to:r.id,site:i.policyOrigin,target:j.policyOrigin,selected:pair(l,i,r,j),
        thorn:!!tooth.thorn,before,after,paid,work:load?.work??null,penetration:load?.penetration??0});
    };
    chain('observeLoad',strike);
    chain('observeThorn',(l,r,...rest)=>{if(l!==r)strike(l,r,...rest)});
    chain('observeSelfStrike',(l,...rest)=>strike(l,l,...rest));
    chain('observeFangToxin',(l,r,i,j,released,added)=>{
      if(own(l)||own(r))toxins.push({tick:w.tick,from:l.id,to:r.id,site:i.policyOrigin,target:j.policyOrigin,released,added});
    });
    // These three hooks are consecutive phases in ClaspPass.finish. Bias
    // is restored at the next phase, before another link, bite or birth.
    hook('omitCleaning',(l,r,i,j)=>{
      checkBias();
      if(!pair(l,i,r,j))return false;
      slot={tick:w.tick,owner:l.id,strength:stick(i,j,w.state.fluidField),fang:p.localReserve,leaf:q.localReserve,
        beforeFang:a.creatureEnergy,beforeLeaf:b.creatureEnergy,
        areaFang:p.radius**2,areaLeaf:q.radius**2,normalWash:washGate(a,p)};
      if(mode==='neutralWash')p.washBias=0;
      slot.appliedWash=cleanOff?0:washGate(a,p);
      return cleanOff;
    });
    hook('omitExchange',(l,r,i,j)=>{
      if(!pair(l,i,r,j))return false;
      if(mode==='neutralWash')p.washBias=washBias;
      Object.assign(slot,{afterWashFang:p.localReserve,afterWashLeaf:q.localReserve,normalPore:poreGate(a,p,b,q)});
      if(mode==='neutralPore')p.poreBias=0;
      slot.appliedPore=flowOff?0:poreGate(a,p,b,q);
      return flowOff;
    });
    chain('observeClasp',(row,l,i,r,j)=>{
      if(!pair(l,i,r,j))return;
      if(mode==='neutralPore')p.poreBias=poreBias;
      Object.assign(slot,{flow:l===a?row.flow:-row.flow,age:row.age,tension:row.tension,
        afterFang:p.localReserve,afterLeaf:q.localReserve,conductance:row.conductance});
      services.push(slot);slot=undefined;
    });
    sample();
    while(w.tick<until){
      const before=w.dispersal.stats.pollinated;
      w.step();await w.fluid.settled();if(!w.fluid.solver)throw Error('Lost GPU');
      checkBias();births(before);study.sample();sample();
    }
    if(services[0]?.tick!==17429||services[0].age!==1||services[0].owner!==b.id)throw Error('Wrong first link');
    for(const child of family){
      const live=w.living.get(child.id);
      child.present=!!live;
      if(live)child.offspring=live.observation.offspring;
    }
    return {mode,...study.summary(),genes,offers,samples,services,release,wash,strikes,toxins,attempts,family,seeds};
  } finally {
    p.washBias=washBias;p.poreBias=poreBias;
    for(const f of undo.reverse())f();
  }
}
const [resume,truth,dir,...modes]=process.argv.slice(2);
if(!resume||!truth||!dir||!modes.length)throw Error('Usage: node scripts/fang-services.mjs tick-17428.ngz tick-18000.ngz DIR natural noWash noFlow neither neutralPore neutralWash');
async function digest(stream){const hash=createHash('sha256');for await(const buf of stream)hash.update(buf);return hash.digest('hex')}
const source=await digest(createReadStream(resume).pipe(createGunzip()));
const expected=await digest(createReadStream(truth).pipe(createGunzip()));
for(const mode of modes){
  assert(['natural','noWash','noFlow','neither','neutralWash','neutralPore'].includes(mode));
  const host=await startChrome({resume},{intervene:probe});
  try{
    const d=await host.intervene({mode,until:18000});
    d.digest=await digest(host.stream(false));
    d.source=source;
    if(mode==='natural')assert.equal(d.digest,expected,'Unmodified replay drift');
    else{
      const n=JSON.parse(await readFile(dir+'/natural.json'));
      assert.equal(d.source,n.source);
      assert.deepEqual(JSON.parse(JSON.stringify(d.samples[0])),n.samples[0]);
      assert.deepEqual(d.offers[0],n.offers[0]);
    }
    await writeFile(dir+'/'+mode+'.json',JSON.stringify(d),{flag:'wx'});
    console.log(mode,d.digest,d.first,d.services.length,d.a.sent,d.a.pairCost,d.a.closing,d.b.closing,d.family.length,d.wounds.length);
  }finally{await host.dispose()}
}
