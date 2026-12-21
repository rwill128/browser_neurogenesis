// Playwright serializes this function into an isolated running world. Observe
// the solver's own contacts and work without changing any eligibility decision.
export async function gripExposure(w,{ticks,parallel=true,inspect,traceVenom=false}){
  if(!(w.rules>=158) || !Number.isSafeInteger(ticks) || ticks<1)throw Error('Expected R158+ and positive ticks');
  if(parallel) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const path=parallel?'./full-sim/js/classes/':'../sim-server/public/full-sim/js/classes/';
  const {tissueActivity}=await import(path+'dyeChemistry.mjs');
  const {prepareTissuePower}=await import(path+'tissuePower.mjs');
  const {NodeType}=await import(path+'constants.js');
  const {isThorn}=await import(path+'weaponGenes.mjs');
  const from=w.tick, pass=w.state.claspPass, grid=w.state.spatialGrid;
  const pairs=new Map(),subjects=new Map(),pointIds=new WeakMap();
  let next, serial=0, primary=null, largest=null, replay=null, replayLinks;
  function remember(b){
    if(subjects.has(b.id))return;
    subjects.set(b.id,{id:b.id,born:b.observation.tick,
      parent:b.parentBodyId??null,donor:b.pollenParentId??null,root:b.lineageRootId,
      ancestors:b.observation.ancestors.map(x=>x.id)});
  }
  function pair(a,b){
    if(a.id>b.id)return pair(b,a);
    const key=a.id+'/'+b.id;
    let c=pairs.get(key);
    if(!c){
      remember(a);
      remember(b);
      c={a:a.id,b:b.id,hits:0,diskTicks:0,heldAtLoad:false,episodes:0,injuries:0};
      pairs.set(key,c);
    }
    return c;
  }
  function site(b,p){
    // A point can change array index during shedding. A serial names its
    // identity within this replay only. Never attach metadata to the cell.
    if(!pointIds.has(p))pointIds.set(p,++serial);
    return {id:b.id,slot:b.massPoints.indexOf(p),kind:isThorn(p)?'THORN':Object.keys(NodeType).find(k=>NodeType[k]===p.nodeType),
      radius:p.radius,locus:p.policyOrigin,serial:pointIds.get(p)};
  }
  for(const {a,b} of pass.links){
    const c=pair(a,b);
    if(c.heldAtLoad)continue;
    c.heldAtLoad=true;
    c.last=from;
    c.episodes=1;
    c.first={start:null,end:from};
  }
  const pending=[], restore=[], restorations=[];
  const venom=traceVenom?{doses:[],injections:[]}:undefined;
  let nextDose=[],injectionStart;
  function watch(obj,key,fn){
    const descriptor=Object.getOwnPropertyDescriptor(obj,key),old=obj[key];
    obj[key]=function(...args){
      fn(...args);
      return old?.apply(this,args);
    };
    restore.push(()=>descriptor?Object.defineProperty(obj,key,descriptor):delete obj[key]);
  }
  watch(pass,'consider',(a,p,b,q)=>{
    if(a===b)return;
    const c=pair(a,b);
    c.hits++;
    if(c.lastHit!==w.tick){c.diskTicks++;c.lastHit=w.tick}
    // Monotone IDs let us exclude a same-tick newborn from replay
    // selection without losing that collision from the denominator.
    if(!c.firstHit){c.firstHit=w.tick;c.present=c.b<next}
  });
  // Weapon withdrawals occur before clasp settlement. Defer attribution
  // until we know whether the same pair retains any site after this tick.
  watch(grid,'observePartnerWound',(a,b,p,q,removed,credited,thorn)=>{
    const c=pair(a,b);
    pending.push({c,held:c.last===w.tick-1,tick:w.tick,attacker:a.id,victim:b.id,
      i:a.massPoints.indexOf(p),j:b.massPoints.indexOf(q),removed,credited,thorn});
  });
  if(venom){
    watch(grid,'omitVenom',(a,b,p,q)=>{injectionStart=q.venomLoad??0});
    watch(grid,'observeVenom',(a,b,p,q,released,added)=>{
      venom.injections.push({tick:w.tick,attacker:site(a,p),victim:site(b,q),
        released,added,pre:injectionStart,post:q.venomLoad??0});
    });
  }
  function settleWounds(){
    for(const hit of pending){
      const {c,held,...row}=hit,retained=c.last===w.tick;
      c.injuries++;
      c.firstWound??=row;
      if(!held){
        if(retained)c.onsetWounds=(c.onsetWounds??0)+1;
        continue;
      }
      const e=c.episodes===1?c.first:c.later;
      e.wounds=(e.wounds??0)+1;
      e.removed=(e.removed??0)+row.removed;
      e.credited=(e.credited??0)+row.credited;
      if(row.thorn)e.thorns=(e.thorns??0)+1;
      else e.bites=(e.bites??0)+1;
      if(!retained){
        e.releaseWounds=(e.releaseWounds??0)+1;
        e.firstReleaseWound??=row;
      }
    }
    pending.length=0;
  }
  const read=p=>({localReserve:p.localReserve,localPower:p.localPower??1,
    venomLoad:p.venomLoad??0,toxinLoad:p.toxinLoad??0,dyeLoad:p.dyeLoad??0,
    fouling:p.fouling??0,edgeWear:p.edgeWear??0,rootStrain:p.rootStrain??0,
    activity:tissueActivity(p)});
  // At R158 the reference depends on cell count and capacity. Only this
  // cell's supply matters, and is fixed at its actual post-exchange value
  // in both clones. The refresh accounts for venom. It predicts no action.
  function refresh(b,p,state){
    const x={...state,localReserve:p.localReserve};
    const clone={currentMaxEnergy:b.currentMaxEnergy,creatureEnergy:b.creatureEnergy,
      massPoints:Array.from({length:b.massPoints.length},(_,i)=>i?{localReserve:0}:x)};
    prepareTissuePower(clone,w.rules);
    return {power:x.localPower,activity:tissueActivity(x)};
  }
  // The solver handles one link at a time. Both directions use opening
  // chemistry. Sample before cleaning, after cleaning, then after flow.
  let opening,cleaned;
  watch(grid,'omitCleaning',(a,b,p,q)=>{
    opening=(p.cleaning>0 || q.cleaning>0)?[read(p),read(q)]:null;
    cleaned=null;
  });
  watch(grid,'omitExchange',(a,b,p,q)=>{
    if(opening)cleaned=[read(p),read(q)];
  });
  const rank=(a,b)=>a.tick-b.tick || a.actor-b.actor || a.partner-b.partner ||
    a.cleaner.slot-b.cleaner.slot || a.target.slot-b.target.slot;
  const cmp=(x,y)=>Math.abs(x-y)<=1e-9*Math.max(1,Math.abs(x),Math.abs(y));
  let receipts=0,priorSites;
  function scrub(c,e,r,a,p,b,q,amount,pre,post,received){
    if(!(amount>0))return;
    const loads=['venomLoad','toxinLoad','dyeLoad','fouling'];
    const removed=loads.reduce((sum,k)=>sum+(pre[k]-post[k]),0);
    if(!cmp(removed,amount) || post.localPower!==pre.localPower)throw Error('Cleaning ledger mismatch');
    const gain=post.activity-pre.activity;
    if(gain<0)throw Error('Unexpected negative surface gain');
    const before=refresh(b,q,pre),after=refresh(b,q,post);
    const refreshed=after.activity-before.activity;
    const restored=pre.activity===0 && post.activity>0;
    receipts++;
    e.scrubs=(e.scrubs??0)+1;
    e.loadRemoved=(e.loadRemoved??0)+amount;
    if(gain>0)e.improved=(e.improved??0)+1;
    if(restored)e.restored=(e.restored??0)+1;
    if(pre.venomLoad>post.venomLoad)e.venomRemoved=(e.venomRemoved??0)+1;
    if(refreshed>0)e.projectedGain=(e.projectedGain??0)+1;
    const projected=before.activity===0 && after.activity>0;
    if(projected)e.projectedRestorations=(e.projectedRestorations??0)+1;
    const eligible=!c.heldAtLoad && e===c.first && c.present && gain>0;
    const record=venom && pre.venomLoad>post.venomLoad;
    // A viewer can name a particular wash from a later episode or a
    // grip already underway. This never changes prospective selection.
    const requested=inspect && inspect.actor===a.id && inspect.partner===b.id && inspect.tick===w.tick &&
      a.massPoints[inspect.cleaner.slot]===p && b.massPoints[inspect.target.slot]===q;
    if(!eligible && !record && !restored && !projected && !requested)return;
    const event={tick:w.tick,actor:a.id,partner:b.id,start:e.start,cleaner:site(a,p),target:site(b,q),
      gain,restored,removed:amount,cost:2*amount*q.radius*q.radius,received,
      pre,post,afterFlow:read(q),refreshed:{before,after,gain:refreshed},row:{...r}};
    // Keep the exact stroke even on a return visit. Later episodes share
    // a summary, so use the start of this episode for a follow-up replay.
    if(restored || projected)restorations.push({...event,start:c.episodeStart??null,
      heldAtLoad:c.heldAtLoad,episode:c.episodes,projected});
    if(record){
      const i=a.id===r.a?0:1;
      const details={...event,heldAtLoad:c.heldAtLoad,episode:c.episodes,
        cleanerState:{pre:opening[i],post:cleaned[i],afterFlow:read(p)},
        cells:b.massPoints.length,maxEnergy:b.currentMaxEnergy,nextEnd:null};
      venom.doses.push(details);
      nextDose.push({details,b,q});
    }
    if(requested){
      if(priorSites && (!priorSites[0].includes(p) || !priorSites[1].includes(q)))
        throw Error('The named wash used a cell that did not exist at the previous tick.');
      replay=event;
    }
    if(!eligible)return;
    if(restored && (!primary || rank(event,primary)<0))primary=event;
    if(!largest || gain>largest.gain || (gain===largest.gain && rank(event,largest)<0))largest=event;
  }
  watch(grid,'observeClasp',(r,a,p,b,q)=>{
    const c=pair(a,b);
    // Full separation for one tick ends a pair encounter. A different
    // cell joining while a partner is still attached keeps it continuous.
    if(c.last!==w.tick && c.last!==w.tick-1){
      if(c.lastHit!==w.tick || r.age!==1)throw Error('Attachment without disk hit');
      c.episodes++;
      c.episodeStart=w.tick;
      if(c.episodes===1)c.first={start:w.tick};
      else c.later??={start:w.tick};
    }
    const e=c.episodes===1?c.first:c.later;
    if(c.last!==w.tick)e.ticks=(e.ticks??0)+1;
    e.end=c.last=w.tick;
    if(r.flow)e.transfer=(e.transfer??0)+Math.abs(r.flow);
    if(!r.scrubA && !r.scrubB)return;
    if(!opening || !cleaned)throw Error('Missing cleaning observations');
    if(!cmp(opening[0].localReserve-cleaned[0].localReserve,2*r.scrubB*q.radius*q.radius) ||
       !cmp(opening[1].localReserve-cleaned[1].localReserve,2*r.scrubA*p.radius*p.radius))
      throw Error('Scrub cost mismatch');
    scrub(c,e,r,a,p,b,q,r.scrubB,opening[1],cleaned[1],Math.max(0,-r.flow));
    scrub(c,e,r,b,q,a,p,r.scrubA,opening[0],cleaned[0],Math.max(0,r.flow));
  });
  try {
    for(let t=0;t<ticks;t++){
      if(inspect?.checkExisting && inspect.tick===w.tick+1)priorSites=[inspect.actor,inspect.partner].map(id=>
        w.living.get(id)?.massPoints.slice()??[]);
      next=w.state.nextSoftBodyId;
      const follow=nextDose;
      if(venom)nextDose=[];
      w.step();
      settleWounds();
      if(inspect?.tick===w.tick)replayLinks=w.clasps.map(row=>({...row}));
      for(const {details,b,q} of follow){
        const slot=b.massPoints.indexOf(q);
        details.nextEnd=w.living?.get(b.id)===b && slot>=0 && !q.detached?
          {tick:w.tick,slot,...read(q)}:{tick:w.tick,missing:true};
      }
      if(parallel){
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('Lost WebGPU');
      }
    }
  }finally{for(const undo of restore.reverse())undo()}
  for(const c of pairs.values()){
    if(c.first)c.first.openAtEnd=c.first.end===w.tick;
    if(c.later)c.later.openAtEnd=c.later.end===w.tick;
  }
  return {seed:w.seed,rules:w.rules,scale:w.scale,from,to:w.tick,n:w.population.length,births:w.births,deaths:w.deaths,
    receipts,primary,largest,replay,replayLinks,venom,restorations,subjects:[...subjects.values()],pairs:[...pairs.values()]};
}

// Direct relatives include pollen and seed parents. A shared root alone
// cannot establish recent kinship. Observation retains four seed ancestors.
function kinship(a,b){
  const parents=body=>[body.parent,body.donor].filter(id=>id!=null);
  const left=parents(a),right=parents(b);
  if(left.includes(b.id) || right.includes(a.id))return 'parentChild';
  if(left.some(id=>right.includes(id)))return 'sharedParent';
  const known=new Set([a.id,...left,...a.ancestors]);
  if([b.id,...right,...b.ancestors].some(id=>known.has(id)))return 'otherRecent';
  return 'unknown';
}

// Use disk as the opportunity denominator. Extended weapons reach
// beyond disk contact. Held pairs may stay attached with no new collision.
// injuryAny and injuryOnset include later encounters. injuryHeld includes
// release-tick strikes but excludes onset, when the grip did not yet exist.
function flags(c){
  const e=c.first??{};
  return {
    pairs:true,disk:c.hits,woundOnly:!c.heldAtLoad && !c.hits && c.injuries,
    attached:c.first,eligible:!c.heldAtLoad && c.present && c.first,
    transfer:e.transfer,clean:e.scrubs,injuryAny:c.injuries,injuryDisk:c.hits && c.injuries,
    injuryOnset:c.onsetWounds,injuryHeld:e.wounds,injuryRelease:e.releaseWounds,
    cleanAndInjury:e.scrubs && e.wounds,gain:e.improved,restored:e.restored,
    venomRemoved:e.venomRemoved,projectedGain:e.projectedGain,
    projectedRestored:e.projectedRestorations,openAtEnd:e.openAtEnd,reattached:c.episodes>1,
  };
}

export function exposureReport(raw){
  const {seed,rules,scale,from,to}=raw;
  const subjects=new Map(raw.subjects.map(b=>[b.id,b]));
  const blank=()=>Object.fromEntries(Object.keys(flags({})).map(k=>[k,0]));
  const bins={held:{all:blank()},new:{all:blank()}};
  for(const c of raw.pairs){
    const family=kinship(subjects.get(c.a),subjects.get(c.b));
    const group=c.heldAtLoad?bins.held:bins.new;
    const tags=['all',family], counts=flags(c);
    if(family==='parentChild'||family==='sharedParent')tags.push('direct');
    for(const tag of tags){
      const bin=group[tag]??=blank();
      for(const key in counts)if(counts[key])bin[key]++;
    }
  }
  const selected=raw.primary??raw.largest;
  const focal=selected && raw.pairs.find(c=>c.a===Math.min(selected.actor,selected.partner) &&
    c.b===Math.max(selected.actor,selected.partner));
  return {seed,rules,scale,from,to,bins,primaryFound:!!raw.primary,selected,focal,
    subjects:selected?[subjects.get(selected.actor),subjects.get(selected.partner)]:[]};
}

// Reconstruct disjoint controls from the verification tick only, after
// selection. Like gripSample, allow different cells to give and receive.
export function exposureControls({actor,partner},rows){
  const links=[],others=new Map();
  function add(a,b,clean,received){
    if(!(clean>0 || received>0))return;
    const key=a+'/'+b;
    if(!others.has(key))others.set(key,{actor:a,partner:b,clean:0,received:0});
    const contact=others.get(key);
    contact.clean+=clean;
    contact.received+=Math.max(0,received);
  }
  for(const row of rows){
    const {a,b,scrubA,scrubB,flow}=row;
    const left=a===actor || a===partner,right=b===actor || b===partner;
    if(left && right)links.push(row);
    if(left || right)continue;
    add(a,b,scrubB,-flow);
    add(b,a,scrubA,flow);
  }
  const candidates=[...others.values()].sort((x,y)=>x.actor-y.actor || x.partner-y.partner);
  const controls={
    joint:candidates.find(c=>c.clean && c.received)??null,
    cleaning:candidates.find(c=>c.clean)??null,
    exchange:candidates.find(c=>c.received)??null,
  };
  return {links,controls};
}
