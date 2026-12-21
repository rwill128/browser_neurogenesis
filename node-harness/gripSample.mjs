// Runs inside the browser with no parent scope. Select the earliest event
// during a pair's first continuous attachment after loading. No later visit
// to a pair already observed is eligible, even if different cells attach.
export async function gripSample(w,{ticks,parallel=true,replay=false,subjects=[],comparators=[]}) {
  if(w.rules<156 || !Number.isSafeInteger(ticks) || ticks<0)throw Error('Expected R156+ and nonnegative ticks');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const from=w.tick, pass=w.state.claspPass;
  const census=()=>({tick:w.tick,n:w.population.length,births:w.births,deaths:w.deaths,
    links:w.clasps.map(r=>({...r}))});
  const contacts=new Map(),active=new Map();
  function contact(i,j) {
    const a=Math.min(i,j),b=Math.max(i,j),key=a+'/'+b;
    let c=contacts.get(key);
    if(!c)contacts.set(key,c={a,b,diskTicks:0,hits:0,heldAtLoad:false});
    return c;
  }
  for(const r of w.clasps)contact(r.a,r.b).heldAtLoad=true;
  const consider=pass.consider,own=Object.hasOwn(pass,'consider');
  let next;
  function hit(a,p,b,q) {
    if(a!==b){
      const c=contact(a.id,b.id);
      c.hits++;
      if(!c.firstHit){
        c.firstHit=w.tick;
        // IDs only increase. A same-step birth cannot be present
        // immediately before the first disk contact.
        c.presentBeforeHit=c.b<next;
      }
      if(c.lastHit!==w.tick){c.lastHit=w.tick;c.diskTicks++}
    }
    return consider.call(this,a,p,b,q);
  }

  let joint=null,transfer=null;
  const both=r=>r.clean>0 && r.received>0;
  const order=(r,s)=>r.actor-s.actor || r.partner-s.partner;
  function choice(r,rows) {
    const other=rows.filter(s=>s.actor!==r.actor && s.actor!==r.partner && s.partner!==r.actor && s.partner!==r.partner);
    const frame=census();
    function snapshot(s) {
      if(!s)return null;
      const {actor,partner,clean,received}=s;
      return {actor,partner,clean,received,links:frame.links.filter(x=>(x.a===actor && x.b===partner)||(x.b===actor && x.a===partner))};
    }
    return {...snapshot(r),firstHit:r.c.firstHit,start:r.c.start,tick:w.tick,frame,controls:{
      joint:snapshot(other.find(both)),exchange:snapshot(other.find(s=>s.received>0)),
      cleaning:snapshot(other.find(s=>s.clean>0)),
    }};
  }
  function add(c,actor,partner,clean,received) {
    if(!(clean>0 || received>0))return;
    const key=actor+'/'+partner;
    let entry=active.get(key);
    if(!entry)active.set(key,entry={actor,partner,c,clean:0,received:0});
    entry.clean+=clean;
    if(received>0)entry.received+=received;
  }
  for(let i=0;i<ticks;i++){
    next=w.state.nextSoftBodyId;
    if(replay)w.step();
    else {
      pass.consider=hit;
      try{w.step()}finally{if(own)pass.consider=consider;else delete pass.consider}
    }
    if(parallel) {
      await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
    }
    if(replay)continue;
    active.clear();
    for(const r of w.clasps){
      const c=contact(r.a,r.b);
      if(!c.heldAtLoad && !c.start){
        if(r.age!==1 || c.lastHit!==w.tick)throw Error('Missing initial disk contact');
        c.start=w.tick;
        c.eligible=c.presentBeforeHit;
      }
      if(c.start && (!c.end || c.end>=w.tick-1))c.end=w.tick;
      add(c,r.a,r.b,r.scrubB,-r.flow);
      add(c,r.b,r.a,r.scrubA,r.flow);
    }
    const rows=[...active.values()].sort(order);
    for(const r of rows){
      if(!r.c.eligible || r.c.end!==w.tick || !(r.received>0))continue;
      r.c.transfer??=w.tick;
      transfer??=choice(r,rows);
      if(both(r)){
        r.c.joint??=w.tick;
        joint??=choice(r,rows);
      }
    }
  }
  if(replay){
    if(!subjects.every(id=>w.living.has(id)))throw Error('Selected subject absent before attachment');
    const frame=census();
    // Inspect ancestry only after the choice is fixed. A disjoint control
    // can still be related, or might not yet exist at the intervention.
    if(subjects.length)frame.subjects=[...new Set([...subjects,...comparators])].map(id=>{
      const b=w.living.get(id);
      if(!b)return {id,present:false};
      return {id,present:true,born:b.observation.tick,region:b.observation.regionId,
        parent:b.parentBodyId??null,donor:b.pollenParentId??null,root:b.lineageRootId,
        ancestors:b.observation.ancestors.map(a=>a.id)};
    });
    return frame;
  }
  const all=[...contacts.values()],disk=all.filter(c=>c.hits);
  return {seed:w.seed,scale:w.scale,rules:w.rules,from,to:w.tick,primaryFound:!!joint,
    selected:joint??transfer,opportunities:{diskPairs:disk.length,
      diskPairTicks:disk.reduce((s,c)=>s+c.diskTicks,0),newDiskPairs:disk.filter(c=>!c.heldAtLoad).length,
      eligibleAttachments:all.filter(c=>c.eligible).length,transferring:all.filter(c=>c.transfer).length,
      joint:all.filter(c=>c.joint).length},contacts:all};
}
