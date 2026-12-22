// Serialized by Playwright. Keep the instrument outside the world and save.
// Contacts are disk offers. A free offer and a retained link are different events.
// One run per private page. Keep a single instrument across serialized chunks
// so the same *material point* keeps its serial across biological renumbering.
// On a held link, bit 1 = owner pays, bit 2 = other pays. "first" refers to
// this observation window only. A carried link also has priorPayments.
export async function observeOpportunities(w,{ticks,begin=false,end=false,parallel=true}) {
  const key=Symbol.for('observatory.study.gripOpportunity');
  const check=(ok,what)=>{if(!ok)throw Error('Grip opportunities: '+what)};
  check(w.rules===167&&w.state?.claspPass&&Number.isSafeInteger(ticks)&&ticks>0,'expected R167 and positive steps');
  if(!begin){
    const previous=globalThis[key];
    check(previous?.world===w,'wrong continuation');
    return previous.run(ticks,end);
  }
  check(!globalThis[key],'study already running');
  const root=typeof window==='undefined'?'../sim-server/public/':'./';
  const {recognition,stick,scrub}=await import(root+'full-sim/js/engine/clasps.mjs');
  const {wrapDelta}=await import(root+'full-sim/js/engine/topology.mjs');
  const {washGate}=await import(root+'full-sim/js/classes/membraneResponse.mjs');
  const {tissueActivity,dyeTarget}=await import(root+'full-sim/js/classes/dyeChemistry.mjs');
  const {tissueName}=await import(root+'observatory/tissues.mjs');
  const pass=w.state.claspPass, grid=w.state.spatialGrid, water=w.state.fluidField;
  check(!grid.clearOffer&&!grid.omitClasp&&!grid.omitCleaning&&!grid.omitExchange,'detected intervention');
  if(parallel){
    const {enableParallelFlow}=await import(root+'observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import(root+'observatory/parallelDrift.mjs');
    check(await enableParallelFlow(w)&&await enableParallelDrift(w,2),'parallel WebGPU unavailable');
  }
  const start=w.tick,initial=w.population.length,births=w.births;
  let next=w.state.nextSoftBodyId,siteId=0,linkId=0,offerId=0,dt;
  const now={link:null,sample:null,paid:0};
  const sites=new WeakMap(),attempts=new WeakMap(),active=new WeakMap(),pairs=new Map();
  const prior=new Set(),people=new Map(),pending=[],restore=[];
  const keyOf=(a,b)=>a<b?a+'/'+b:b+'/'+a;
  function block(){
    return {from:w.tick,people:[],sites:[],events:[],counts:{disk:0,sameLink:0,noAdhesion:0,busy:0,queued:0,free:0,
      openings:0,held:0,releases:0,payments:0,firstPayments:0,paidTicks:0,twoWayTicks:0}};
  }
  let out=block();
  function register(b){
    const obs=b.observation;
    const who={id:b.id,born:obs.tick,parent:b.parentBodyId??obs.parent??null,donor:b.pollenParentId??obs.donor??null,
      generation:b.generation,root:b.lineageRootId,release:obs.journey?.[0]??null,fertilized:obs.journey?.[3]??null};
    people.set(b.id,who);
    out.people.push(who);
    if(w.tick===start){
      const h=obs.gripHistory;
      for(const r of [h?.recent,h?.washes])if(r)for(const x of r)prior.add(keyOf(b.id,x.id));
    }
  }
  function pair(a,b){
    const k=keyOf(a.id,b.id);
    if(pairs.has(k))return pairs.get(k);
    const low=people.get(Math.min(a.id,b.id)),high=people.get(Math.max(a.id,b.id));
    const parents=v=>[v.parent,v.donor].filter(id=>id!=null);
    const earlier=parents(low),shared=parents(high).some(x=>earlier.includes(x));
    const kin=low.id===high.parent?'parent':low.id===high.donor?'pollen':shared?'shared':'none recorded';
    // A bounded empty or stale history cannot prove this is their first
    // encounter. A partner born in this window gives unbroken coverage.
    const history=prior.has(k)?'prior':!start||Math.max(low.born,high.born)>start?'covered':'unknown';
    const entry={kin,history,firstDisk:null,firstGrip:null};
    pairs.set(k,entry);
    return entry;
  }
  function site(b,p){
    let serial=sites.get(p);
    if(!serial){
      serial=++siteId;
      sites.set(p,serial);
      const {adhesion,cleaning,signature,preference,selectivity,permeability,washBias,poreBias}=p;
      out.sites.push({serial,id:b.id,origin:p.policyOrigin??null,role:tissueName(p),pigment:dyeTarget(p.nodeType)??null,
        adhesion,cleaning,signature,preference,selectivity,permeability,washBias,poreBias});
    }
    return serial;
  }
  function side(a,p,q){
    const dye=p.dyeLoad??0,venom=p.venomLoad??0,toxin=p.toxinLoad??0,mucus=p.fouling??0;
    const load=venom+toxin+dye+mucus,wet=recognition(p,q,water),activity=tissueActivity(p);
    const latched=!(p.canBeGrabber&&!p.isGrabbing)&&!p.reefContact?.gripped;
    return {id:a.id,site:site(a,p),slot:a.massPoints.indexOf(p),n:a.massPoints.length,region:a.observation.regionId??null,
      x:p.pos.x,y:p.pos.y,r:p.radius,body:a.creatureEnergy,reserve:p.localReserve,activity,power:p.localPower??1,
      dye,venom,toxin,mucus,load,loaded:load>0,cleaning:p.cleaning,gate:washGate(a,p),
      wet,dry:recognition(p,q),latched,score:stick(p,q,water),clearScore:stick(p,q)};
  }
  // Exact conditional price, even for a rejected disk contact. Only these
  // disposable records reach scrub. Never debit the live cell to price it.
  function quote(p,q){
    const body={creatureEnergy:p.body,energyCostFromBaseNodes:0};
    const payer={radius:p.r,localReserve:p.reserve,cleaning:p.cleaning};
    const target={radius:q.r,venomLoad:q.venom,toxinLoad:q.toxin,dyeLoad:q.dye,fouling:q.mucus};
    scrub(body,payer,target,p.wet*p.gate,dt,p.activity);
    p.quote=body.energyCostFromBaseNodes;
    p.opportunity=p.quote>0;
    p.reason=p.opportunity?null:!(p.cleaning>0)?'no tissue':!(p.reserve>0)?'no reserve':
      !q.loaded?'clear target':!(p.wet>0)?'no recognition':!(p.gate>0)?'gate shut':
      !(p.activity>0)?'inactive':!(p.body>0)?'no body energy':'zero amount';
  }
  function sample(a,p,b,q){
    const one=side(a,p,q),two=side(b,q,p);
    quote(one,two);quote(two,one);
    const x=wrapDelta(q.pos.x-p.pos.x,w.width),y=wrapDelta(q.pos.y-p.pos.y,w.height);
    const r=p.radius+q.radius,close=x*x+y*y<=(1.06*r)**2;
    const info=pair(a,b);
    return {tick:w.tick,a:one,b:two,history:info.history,kin:info.kin,firstDisk:info.firstDisk,
      gap:Math.hypot(x,y)-r,close};
  }
  // Weak keys retain no departed sites. Repeated contacts with the same
  // material endpoints can include a first free offer after earlier blockage.
  function record(a,p,b,q){
    if(a.id>b.id)return record(b,q,a,p);
    let m=attempts.get(p);
    if(!m)attempts.set(p,m=new WeakMap());
    let r=m.get(q);
    if(!r)m.set(q,r={first:w.tick,free:false,live:null});
    return r;
  }
  function link(a,p,b,q,age=0,priorPayments=0){
    const info=pair(a,b);
    if(age)info.history='prior';
    info.firstGrip??=age?start:w.tick;
    const row={id:++linkId,first:age?start-age+1:w.tick,opening:age,priorPayments,observed:0,paid:0,q,info};
    active.set(p,row);
    return row;
  }
  for(const b of w.population)register(b);
  for(const {a,p,b,q,row} of pass.links){
    const r=link(a,p,b,q,row.age,Number(row.cleanB>0)+2*Number(row.cleanA>0));
    out.events.push({kind:'resume',tick:start,link:r.id,start:r.first,owner:a.id,a:site(a,p),b:site(b,q),
      priorPayments:r.priorPayments});
  }
  function hook(obj,k,fn){
    const desc=Object.getOwnPropertyDescriptor(obj,k),old=obj[k];
    Object.defineProperty(obj,k,{configurable:true,value:fn(old)});
    restore.push(()=>desc?Object.defineProperty(obj,k,desc):delete obj[k]);
  }
  function consider(a,p,b,q){
    if(a===b)return;
    const c=out.counts;c.disk++;
    if(active.get(p)?.q===q||active.get(q)?.q===p){c.sameLink++;return}
    const stop=!(p.adhesion||q.adhesion)?'noAdhesion':pass.busy.has(p)||pass.busy.has(q)?'busy':'queued';
    c[stop]++;
    const memo=record(a,p,b,q);
    if(memo.live||memo.free)return;
    const first=memo.first===w.tick;
    if(!first&&stop!=='queued')return;
    const r=memo.live={a,p,b,q,memo,first,stop,offer:null};
    pending.push(r);
  }
  // CollisionPass offers before fang withdrawals. Read the settled contacts
  // only at the beginning of ClaspPass.finish, after those withdrawals.
  function opening(){
    for(const r of pending){
      const {a,p,b,q,first,stop}=r;
      const info=pair(a,b);info.firstDisk??=w.tick;
      const e=r.offer={kind:'offer',offer:++offerId,first,free:false,reason:stop==='queued'?'claimed earlier':stop,...sample(a,p,b,q)};
      if(first)out.events.push(e);
    }
  }
  function offered(a,b,p,q){
    if(active.get(p)?.q===q)return false; // Validity check on a retained link.
    out.counts.free++;
    const memo=record(a,p,b,q);
    if(memo.free)return false;
    const r=memo.live;
    check(r?.offer&&r.stop==='queued','free offer without an opening');
    memo.free=true;
    const e=r.offer;
    e.free=true;
    if(!r.first)out.events.push(e);
    if(!e.close)e.reason='out of reach';
    else if(!(Math.max(e.a.score,e.b.score)>.09))e.reason='weak adhesion';
    else{
      e.owner=e.a.score>e.b.score||e.a.score===e.b.score&&a.id<b.id?a.id:b.id;
      // A provisional attachment may fail validity or peel before any
      // cleaning callback. Those are not distinguishable by these hooks.
      e.reason='did not hold';
    }
    return false;
  }
  const loaded=p=>p.dyeLoad>0||p.toxinLoad>0||p.venomLoad>0||p.fouling>0;
  function aboutToClean(a,b,p,q){
    let r=active.get(p);
    if(!r){
      r=link(a,p,b,q);
      const e=record(a,p,b,q).live?.offer;
      if(e){
        check(e.reason==='did not hold'&&e.owner===a.id,'unexpected grip winner');
        e.reason=null;e.link=r.id;
      }
      out.counts.openings++;
    }
    check(r.q===q,'partner changed without release');
    const fresh=r.observed++===0;
    const could=(!(r.paid&1)&&p.cleaning>0&&loaded(q))||(!(r.paid&2)&&q.cleaning>0&&loaded(p));
    const row=fresh||could?{kind:fresh?(r.opening?'continued':'grip'):'payment',
      link:r.id,start:r.first,firstGrip:r.info.firstGrip,owner:a.id,priorPayments:r.priorPayments,...sample(a,p,b,q)}:null;
    now.link=r;now.sample=row;now.paid=0;
    return false;
  }
  function payment(a,p,b,q,mask,cost,before,after){
    const {link:r,sample:row}=now;
    const bit=q===r.q?1:2;
    check(!(now.paid&bit),'duplicate payment');
    now.paid|=bit;
    out.counts.payments++;
    if(row){
      const side=bit===1?row.a:row.b,other=bit===1?row.b:row.a;
      check(side.id===a.id&&other.id===b.id&&side.quote===cost&&before===other.activity,'receipt mismatch');
      side.receipt={mask,cost,before,after};
    }
  }
  function settled(row,a,p,b,q){
    const {link:r,sample:e,paid:mask}=now;
    check(r===active.get(p)&&r.q===q&&row.age===r.opening+r.observed,'misaligned settled link');
    check(mask===Number(row.scrubB>0)+2*Number(row.scrubA>0),'payment direction');
    out.counts.held++;
    if(mask)out.counts.paidTicks++;
    if(mask===3)out.counts.twoWayTicks++;
    const first=mask&~r.paid;
    if(first)out.counts.firstPayments+=Number(!!(first&1))+Number(!!(first&2));
    check(!first||e,'missed first payment');
    if(e){
      check(mask===Number(e.a.opportunity)+2*Number(e.b.opportunity),'opening opportunity disagrees with payment');
      check(e.a.wet===row.match,'recognition differs');
      e.paid=mask;e.first=first;e.age=row.age;e.tension=row.tension;e.flow=row.flow;
      if(e.kind!=='payment'||first)out.events.push(e);
    }
    r.paid|=mask;
    now.link=now.sample=null;
  }
  function release(row,a,p,b,q){
    const r=active.get(p);
    check(r?.q===q,'lost link identity');
    active.delete(p);out.counts.releases++;
    out.events.push({kind:'release',tick:w.tick,link:r.id});
  }
  function cleanup(){
    delete globalThis[key];
    for(const fn of restore.reverse())fn();
  }
  async function run(count,final){
    let failed=true;
    try{
      for(let i=0;i<count;i++){
        w.step();
        if(parallel){
          await w.fluid.settled();
          check(w.fluid.backend==='WebGPU'&&w.fluid.solver?.worker&&!w.fluid.solver.closed&&
            w.state.drift?.stats?.workers===2,'lost worker');
        }
        while(next<w.state.nextSoftBodyId){
          const b=w.living.get(next++);check(b?.observation.tick===w.tick,'missed admission');register(b);
        }
      }
      out.to=w.tick;
      out.population=w.population.length;
      if(final){
        check(people.size===initial+w.births-births,'birth count');
        out.living=w.population.map(b=>b.id);
      }
      const result=out;out=block();
      const data=parallel?JSON.stringify(result):result;
      failed=false;return data;
    }finally{if(final||failed)cleanup()}
  }
  try{
    hook(pass,'consider',old=>function(a,p,b,q){consider(a,p,b,q);return old.call(this,a,p,b,q)});
    hook(pass,'finish',old=>function(state,config,seconds){
      dt=seconds;opening();
      const value=old.call(this,state,config,seconds);
      for(const r of pending)r.memo.live=null;
      pending.length=0;
      return value;
    });
    hook(grid,'omitClasp',()=>offered);
    hook(grid,'omitCleaning',()=>aboutToClean);
    for(const [k,fn] of [['recordWash',payment],['observeClasp',settled],['observeUnclasp',release]]){
      hook(grid,k,old=>function(...args){fn(...args);return old?.apply(this,args)});
    }
    globalThis[key]={world:w,run};
  }catch(error){cleanup();throw error}
  return run(ticks,end);
}
