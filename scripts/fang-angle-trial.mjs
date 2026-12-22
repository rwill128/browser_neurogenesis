// Serialized into a single disposable world. No change outside the active
// FangPass, no changes to the blueprint and no persistable treated saves.
export async function runAngleTrial(w,{arm,ticks,parallel=true}) {
  const check=(v,why)=>{if(!v)throw Error('angle trial: '+why)};
  const close=(a,b)=>Math.abs(a-b)<1e-7*Math.max(1,Math.abs(a),Math.abs(b));
  check(['original','plus','minus','observed'].includes(arm),'unknown treatment');
  check(w.tick===18000&&w.seed===1338&&w.rules===168&&Number.isSafeInteger(ticks)&&ticks>0,'input');
  const root=typeof window==='undefined'?'../sim-server/public/':'./';
  const engine=root+'full-sim/js/engine/',obs=root+'observatory/';
  const {tissueName,pointColor}=await import(obs+'tissues.mjs');
  const {FangPass,projectFang}=await import(engine+'fangPass.mjs');
  const {tissueActivity}=await import(root+'full-sim/js/classes/dyeChemistry.mjs');
  const {localPower}=await import(root+'full-sim/js/classes/tissuePower.mjs');
  const {seedState}=await import(obs+'seed-state.mjs');
  const {washLight}=await import(obs+'washLight.mjs');
  const {washCosts}=await import(obs+'washCosts.mjs');
  const grid=w.state.spatialGrid,start=w.tick,a=w.living.get(5035),ref=w.living.get(7836);

  // Match by material identity and cross-check against the known opening
  // slot. Later compaction may move either organ.
  const origin='locus/491/4';
  function match(body){
    check(body,'missing focal or comparison animal');
    const points=body.massPoints.filter(p=>p.policyOrigin===origin);
    const genes=body.blueprintPoints.filter(q=>q.policyLocus===origin);
    const [p]=points,[g]=genes;
    check(points.length===1 && genes.length===1 && body.massPoints[4]===p &&
      tissueName(p)==='Fang' && p!==g && p.fangAngle===g.fangAngle, 'missing material or allele');
    return {p,g};
  }
  const {p,g}=match(a),donor=match(ref),native=p.fangAngle,observed=donor.p.fangAngle;
  check(native===-1.630658624459876&&observed===-1.4622718516261113,'wrong pose');
  const used={original:native,plus:native+.4,minus:native-.4,observed}[arm];
  check(Number.isFinite(used)&&Math.abs(used)<=Math.PI,'unknown treatment');
  check(!grid.straightWeapon&&!grid.omitFangFriction&&!grid.observeFood&&!grid.observeLoad,'active study');
  if(parallel){
    const {enableParallelFlow}=await import(obs+'parallelFlow.mjs');
    const {enableParallelDrift}=await import(obs+'parallelDrift.mjs');
    check(await enableParallelFlow(w)&&await enableParallelDrift(w,2),'parallel WebGPU unavailable');
  }

  // Descriptors are restored even when a worker or evidence check fails.
  const undo=[];
  function hookOn(obj,k,value){
    const d=Object.getOwnPropertyDescriptor(obj,k);
    Object.defineProperty(obj,k,{configurable:true,writable:true,enumerable:d?.enumerable??false,value});
    undo.push(()=>{if(d)Object.defineProperty(obj,k,d);else delete obj[k]});
  }
  const hook=(k,v)=>hookOn(grid,k,v);
  function listen(k,observer){
    const old=grid[k];
    hook(k,function(...args){observer(...args);return old?.apply(this,args)});
  }

  const tags=new WeakMap(),sites=[],contacts=[],seeds=[],offspring=[],frames=[],fragments=[],particles=new Map();
  const seedIds=new WeakMap();
  let seedSerial=0;
  const seedId=m=>{if(!seedIds.has(m))seedIds.set(m,++seedSerial);return seedIds.get(m)};
  const alive=()=>w.living.get(5035)===a;
  const attached=()=>alive()&&a.massPoints.includes(p)&&!p.detached;
  function tag(b,q){
    if(!tags.has(q)){
      tags.set(q,sites.length);
      sites.push({body:b.id,first:w.tick,slot:b.massPoints.indexOf(q)+1,
        origin:q.policyOrigin??null,role:tissueName(q),r:q.radius,color:pointColor(q)});
    }
    return tags.get(q);
  }
  // Every frame keeps actual current geometry. The angle field in a frame
  // is the angle actually used in that pass, not the stored germline value.
  const opening={children:a.observation.offspring,seed:a.observation.seedIntake??0,
    fangSeed:a.observation.fangSeedIntake??0,
    grown:a.totalGrowthEnergySpent??0,events:a.reproductionEventsCompleted??0,
    renewal:a.energyCostFromRenewal??0,packing:a.provisions?.held??0};
  let firstAbsent=null,passes=0,applied=0,tickPass,contact,targetSeedEnergy=new Float64Array();
  function frame(){
    const b=alive()?a:null;
    frames.push({tick:w.tick,alive:!!b,reserve:b?.creatureEnergy??null,cap:b?.currentMaxEnergy??null,
      children:a.observation.offspring,age:b?.absoluteAgeTicks??null,pass:tickPass,
      cells:b?.massPoints.map(q=>[tag(b,q),q.pos.x,q.pos.y,q.localReserve??null,q.shell??0,tissueActivity(q),q.selfWound??0])??[],
      links:b?.springs.filter(e=>!e.detached).map(e=>[tag(b,e.p1),tag(b,e.p2)])??[]});
    if(!attached())firstAbsent??=w.tick;
    tickPass=null;
  }

  // Install inside the isolated page only. No gripper, action or seed logic
  // runs during this pass. A physical strike can still change later actions.
  function installPass(){
    const old=FangPass.prototype.finish;
    hookOn(FangPass.prototype,'finish',function(pop,cfg,owner,...args){
      passes++;
      check(owner===grid&&w.tick===start+passes,'unexpected contact pass');
      if(firstAbsent!=null||!attached()||a.isUnstable||!pop.includes(a))return old.call(this,pop,cfg,owner,...args);
      check(p.fangAngle===native&&g.fangAngle===native&&tissueName(p)==='Fang','mutated instrument');
      contact=null;
      applied++;
      // No reproduction, mutation or controller runs inside this synchronous call.
      try{
        if(arm!=='original')p.fangAngle=used;
        const tooth=projectFang(a,p,cfg);
        tickPass={angle:used,extension:p.fangExtension,active:tissueActivity(p),power:localPower(p),
          slot:a.massPoints.indexOf(p)+1,room:a.currentMaxEnergy-a.creatureEnergy,energy:a.creatureEnergy,
          x:p.pos.x,y:p.pos.y,ux:tooth?.ux,uy:tooth?.uy,tip:tooth?.tip,length:tooth?.length,
          edge:p.edgeWear,strain:p.rootStrain,coating:p.shell,deposit:p.fouling};
        const result=old.call(this,pop,cfg,owner,...args);
        if(contact){
          check(contact.self||contact.resolved,'unobserved strike');
          if(!contact.resolved)contact.noLoad=true; // self callback only fires on positive load
          contacts.push(contact);
        }
        return result;
      }finally{if(arm!=='original')p.fangAngle=native}
    });
  }

  // Read balances immediately before toothLoad. Returning undefined keeps ordinary friction.
  // Self, foreign and web contacts produce different solver callbacks.
  function before(b,v,f,q){
    if(b!==a||f!==p)return;
    check(!contact&&tickPass,'two tissue contacts in one pass');
    contact={tick:w.tick,self:v===b,body:v.id,slot:v.massPoints.indexOf(q)+1,target:tag(v,q),
      room:b.currentMaxEnergy-b.creatureEnergy,energy:b.creatureEnergy,other:v.creatureEnergy,
      targetReserve:q.localReserve??null,x:q.pos.x,y:q.pos.y,loaded:false,paid:0,liquid:0};
  }
  function load(b,v,f,q,tooth,l,before,after,paid){
    if(b!==a||f!==p)return;
    check(contact?.target===tag(v,q),'wrong strike');
    Object.assign(contact,{resolved:true,first:tooth.first,dx:tooth.x,dy:tooth.y,before,after,paid,loaded:!!l,noLoad:!l});
    if(!l)return;
    Object.assign(contact,{work:l.work,normalWork:l.normalWork,impulse:l.impulse,friction:l.friction,
      width:l.width,closing:l.closing,penetration:l.penetration??0,available:l.available,nx:l.nx,ny:l.ny});
    if(!contact.self)check((contact.credit??0)===paid,'incomplete prey credit');
  }
  function filter(b,v,f,web,before,after,l){
    if(b!==a||f!==p)return;
    check(!contact,'web and tissue');
    contact={tick:w.tick,web:true,self:v===a,body:v.id,resolved:true,loaded:true,
      work:l.work,normalWork:l.normalWork,impulse:l.impulse,before,after,paid:0,liquid:0};
  }

  // Reading seedState never wakes a dormant embryo. Slots are stable
  // throughout a single call to meals.touch and can compact afterward.
  function lineage(m){
    const z=seedState(m);
    return {id:seedId(m),bearer:z.seedParents?.[0]?.id??z.parentBodyId,donor:z.seedParents?.[1]?.id??z.pollenParentId,
      release:m.journey?.[0],fertilized:m.journey?.[3]};
  }
  const {meals,motes,stats}=w.dispersal;
  function pending(){
    const out=[];
    for(const m of motes)if(m.kind==='seed'){
      const rec=lineage(m);if(rec.bearer===5035||rec.donor===5035)out.push(rec);
    }
    return out;
  }
  function installSeeds(){
    const old=meals.touch;
    hookOn(meals,'touch',function(b,f,...args){
      if(a!==b||p!==f)return old.call(this,b,f,...args);
      const prior=stats.seedContacts,eligible=stats.matchedContacts,gross=b.observation.fangSeedIntake??0;
      const room=b.currentMaxEnergy-b.creatureEnergy,balance=b.creatureEnergy;
      if(targetSeedEnergy.length<motes.length)targetSeedEnergy=new Float64Array(motes.length+128);
      for(let i=0;i<motes.length;i++)if(motes[i].kind==='seed')targetSeedEnergy[i]=seedState(motes[i]).creatureEnergy;
      const result=old.call(this,b,f,...args);
      if(prior!==stats.seedContacts){
        const paid=(b.observation.fangSeedIntake??0)-gross,draws=[];
        if(paid>0)for(let i=0;i<motes.length;i++)if(motes[i].kind==='seed'){
          const m=motes[i],removed=targetSeedEnergy[i]-seedState(m).creatureEnergy;
          if(removed>0)draws.push({...lineage(m),x:m.x,y:m.y,removed,empty:!!m.consumed});
        }
        check(close(paid,draws.reduce((s,r)=>s+r.removed,0)),'seed receipt mismatch');
        seeds.push({tick:w.tick,contacts:stats.seedContacts-prior,matches:stats.matchedContacts-eligible,
          paid,room,liquid:b.creatureEnergy-balance,draws});
      }
      return result;
    });
  }

  // Trace only new fragments emitted by this fang injuring its own body.
  function fragment(b,f,v,q,lost,parcel){
    if(b!==a||f!==p||v!==b)return;
    const r={tick:w.tick,target:tag(v,q),lost,amount:parcel?.detritusEnergy??0,capped:!parcel,takes:[]};
    fragments.push(r);
    if(parcel)particles.set(parcel,r);
  }
  function take(b,m,n,mode){
    const r=particles.get(m);
    if(r)r.takes.push({tick:w.tick,who:b.id,n,mode});
  }
  function birth(b){
    const h=b.observation;
    if(h.parent!==5035&&h.donor!==5035)return;
    const child={tick:w.tick,id:b.id,bearer:h.parent,donor:h.donor,
      release:h.journey?.[0],fertilized:h.journey?.[3],cells:b.blueprintPoints.length,
      inherited:b.blueprintPoints.filter(q=>q.policyLocus===origin).map(q=>({angle:q.fangAngle,role:tissueName(q)}))};
    offspring.push(child);
  }

  const startPending=pending();
  frame();
  try{
    // Keep the existing energy observer. Its second subject is just the
    // source of the alternate angle. Only #5035 enters this trial report.
    const accounting=washCosts(w,5035,7836,hook,washLight);
    listen('observePartnerWound',(b,v,f,q,removed,liquid,thorn)=>{
      if(b!==a||f!==p)return;
      check(!thorn&&contact?.target===tag(v,q),'unobserved prey credit');
      Object.assign(contact,{credit:removed,liquid});
    });
    listen('omitFangFriction',before); // undefined, always ordinary friction
    listen('observeLoad',load);
    listen('observeSelfStrike',(b,f,q,...args)=>load(b,b,f,q,...args));
    listen('observeFilterCut',filter);
    listen('observeWoundDebris',fragment);
    hook('observeFood',{sight(){},bite(b,q,m,n){take(b,m,n,'mouth')}});
    listen('observeFilterCatch',(b,web,m,n)=>take(b,m,n,'web'));
    installPass();
    installSeeds();

    let next=w.state.nextSoftBodyId;
    for(let k=0;k<ticks;k++){
      w.step();
      if(parallel){
        await w.fluid.settled();
        check(w.fluid.backend==='WebGPU' && w.fluid.solver?.worker && !w.fluid.solver.closed &&
          w.state.drift?.stats?.workers===2, 'worker lost');
      }
      check(g.fangAngle===native&&donor.g.fangAngle===observed&&p.fangAngle===native,'angle leaked');
      while(next<w.state.nextSoftBodyId){
        const child=w.living.get(next++);
        check(child?.observation.tick===w.tick,'child not accounted for');
        birth(child);
      }
      for(const [m,r] of particles)if(m.life<=0||m.isEaten){
        r.exit=w.tick;r.eaten=!!m.isEaten;particles.delete(m);
      }
      accounting.sample();
      frame();
    }

    const totals=accounting.summary(),body=totals.a;
    check(passes===ticks&&frames.length===ticks+1,'missed observation');
    for(const e of offspring)e.alive=w.living.has(e.id);
    const summary={from:start,to:w.tick,arm,native,observed,used,origin,applied,firstAbsent,alive:alive(),
      opening:body.opening,closing:body.closing,death:body.death,light:body.light,usable:body.usable,
      food:body.food,prey:body.prey,seeds:(a.observation.seedIntake??0)-opening.seed,
      fangSeeds:(a.observation.fangSeedIntake??0)-opening.fangSeed,
      renewal:(a.energyCostFromRenewal??0)-opening.renewal,growth:(a.totalGrowthEnergySpent??0)-opening.grown,
      reproductiveEvents:(a.reproductionEventsCompleted??0)-opening.events,held:a.provisions?.held??0,openingHeld:opening.packing,
      ledger:body.ledger,capacity:totals.capacityChanges.filter(e=>e.id===5035),openingChildren:opening.children,
      closingChildren:a.observation.offspring,offspring,pendingAtStart:startPending,pendingAtEnd:pending()};
    const wounds=totals.wounds.filter(x=>x.from===5035||x.to===5035);
    const record={summary,sites,frames,contacts,seeds,fragments,wounds};
    return parallel?JSON.stringify(record):record;
  } finally {
    for(const restore of undo.reverse())restore();
  }
}
