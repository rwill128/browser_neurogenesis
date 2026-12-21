// Serialized into a separate browser by startChrome. Use the real solver
// and track admission independently of a living parent's offspring counter.
export async function gripTrial(w,{ticks,closed,focus,control,measure,parallel=true,mode=closed?'closed':'normal'}) {
  const {seedState}=await import(parallel ? './observatory/seed-state.mjs' : '../sim-server/public/observatory/seed-state.mjs');
  if (parallel) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
  }
  const from=w.tick,baseBirths=w.births,children=new Map(),seeds=new Map();
  let nextId=w.state.nextSoftBodyId;
  const pairs=new Map(),subjects=new Map();
  const key=(a,b)=>Math.min(a,b)+'/'+Math.max(a,b);
  function individual(id) {
    if(subjects.has(id))return;
    const b=w.living.get(id);
    if(!b)throw Error('Choose two living subjects');
    subjects.set(id,{b,children:[],seeds:[],born:b.observation.offspring,start:b.creatureEnergy,alive:0});
  }
  if (focus) {
    if(!Array.isArray(focus) || focus.length!==2 || focus[0]===focus[1] ||
       focus.some(id=>!Number.isSafeInteger(id) || id<0))throw Error('Expected two distinct individuals');
    const [a,b]=focus;
    pairs.set(key(a,b),{key:key(a,b),a,b,ab:0,ba:0,attached:0,cleanA:0,cleanB:0});
    individual(a);individual(b);
  } else for(const r of w.clasps) {
    if(!(r.forward || r.backward))continue;
    const a=Math.min(r.a,r.b),b=Math.max(r.a,r.b),k=key(a,b);
    if(closed && k!==closed)continue;
    if(!pairs.has(k))pairs.set(k,{key:k,a,b,ab:0,ba:0,attached:0,cleanA:0,cleanB:0});
    individual(a);individual(b);
  }
  if(!pairs.size)throw Error('No eligible pair at this tick');
  const grid=w.state.spatialGrid;
  const target=control && key(...control);
  if (target && (!focus || control.length!==2 || control[0]===control[1] ||
      control.some(id=>!Number.isSafeInteger(id) || id<0 || subjects.has(id)) ||
      !['closed','unclean'].includes(mode)))throw Error('Expected a disjoint comparison pair');
  let affected=0;
  const match=(a,b)=>{
    const hit=target ? key(a.id,b.id)===target : pairs.has(key(a.id,b.id));
    if (hit) affected++;
    return hit;
  };
  if (mode==='closed')grid.omitExchange=match;
  else if (mode==='unclean')grid.omitCleaning=match;
  else if (mode==='grip-only')grid.omitCleaning=grid.omitExchange=match;
  else if (mode==='apart')grid.omitClasp=match;
  else if (mode!=='normal')throw Error('Unknown treatment');
  if (mode!=='normal' && pairs.size!==1)throw Error('One pair per treatment');

  // Retain seed identity during dormancy. A body can be admitted long
  // after its parents die. Read packed records without waking embryos.
  function watchSeeds() {
    for(const m of w.dispersal.motes) {
      if(m.kind!=='seed' || !m.journey || seeds.has(m.journey))continue;
      const {parentBodyId:parent,pollenParentId:donor}=seedState(m);
      if(!subjects.has(parent) && !subjects.has(donor))continue;
      const row={parent,donor,release:m.journey[0],fertilized:m.journey[3],
        before:m.journey[3]<=from,land:null,attempts:0,sprout:null,pending:false};
      seeds.set(m.journey,row);
      subjects.get(parent)?.seeds.push(row);
      subjects.get(donor)?.seeds.push(row);
    }
  }
  watchSeeds();
  function admission(b){
    if(!b || b.observation.tick!==w.tick)throw Error('Unobserved admission');
    const {parentBodyId:parent,pollenParentId:donor}=b;
    for(const id of [parent,donor])children.get(id)?.offspring.push(b.id);
    if(!subjects.has(parent) && !subjects.has(donor))return;
    const j=b.observation.journey;
    const row={id:b.id,parent,donor:donor??null,born:w.tick,
      release:j?.[0]??null,fertilized:j?.[3]??null,before:j?j[3]<=from:false,offspring:[]};
    children.set(b.id,row);
    subjects.get(parent)?.children.push(row);
    subjects.get(donor)?.children.push(row);
  }
  // On demand only. The matched assay follows cell objects even if
  // senescence changes their slot. It never adds state to a living body.
  const study=measure ? await instrumentation() : null;
  grid.observeClasp=(r,a,point,b,q)=>{
    study?.grip(r,a,point,b,q);
    const p=pairs.get(key(r.a,r.b));
    if(!p)return;
    p.first??=w.tick;
    if(p.last!==w.tick){p.attached++;p.last=w.tick}
    const v=r.a===p.a?r.flow:-r.flow;
    if(v>0)p.ab+=v;else p.ba-=v;
    p.cleanA+=r.a===p.a?r.scrubA:r.scrubB;
    p.cleanB+=r.a===p.a?r.scrubB:r.scrubA;
  };
  let pollinations=w.dispersal.stats.pollinated;
  const initialId=nextId;
  for(let i=0;i<ticks;i++) {
    w.step();
    if(parallel) {
      await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
    }
    study?.tick();
    while(nextId<w.state.nextSoftBodyId)admission(w.living.get(nextId++));
    if(pollinations!==w.dispersal.stats.pollinated) {
      watchSeeds();pollinations=w.dispersal.stats.pollinated;
    }
    for(const item of subjects.values())if(w.living.has(item.b.id))item.alive++;
  }
  if(w.births-baseBirths!==nextId-initialId)throw Error('Birth count mismatch');
  const pending=new Set(w.dispersal.motes.map(m=>m.journey));
  for(const [j,row] of seeds) {
    row.land=j[8]??null;row.attempts=j[11]??0;row.sprout=j[12]??null;row.pending=pending.has(j);
  }
  for(const row of children.values())row.alive=w.living.has(row.id);
  function outcome(id) {
    const {b,born,start,alive,children,seeds}=subjects.get(id);
    return {id,parent:b.parentBodyId,root:b.lineageRootId,donor:b.pollenParentId,start,
      alive,end:w.living.has(id)?b.creatureEnergy:null,kids:b.observation.offspring-born,
      admitted:children.length,reproducing:children.filter(r=>r.offspring.length).length,children,seeds};
  }
  return {seed:w.seed,scale:w.scale,rules:w.rules,from:w.tick-ticks,to:w.tick,n:w.population.length,births:w.births,
    deaths:w.deaths,closed,mode,
    ...(study && {measure:study.data}),...(target && {control,affected}),
    results:[...pairs.values()].map(p=>({...p,a:outcome(p.a),b:outcome(p.b)}))};

  async function instrumentation(){
    if(!focus || !Number.isSafeInteger(measure) || measure<=0 || measure>ticks)
      throw Error('Expected a bounded observation duration and named pair');
    const root=parallel?'./full-sim/js/':'../sim-server/public/full-sim/js/';
    const {exchange}=await import(root+'engine/clasps.mjs');
    const {tissueActivity}=await import(root+'classes/dyeChemistry.mjs');
    const {NodeType}=await import(root+'classes/constants.js');
    const [left,right]=focus, data={sites:[],links:[],frames:[],strikes:[]};
    const materials=new Map(), first=w.living.get(left),second=w.living.get(right);
    const keep=()=>w.tick<=from+measure;
    function site(b,p) {
      if (!materials.has(p)) {
        const r={body:b.id,slot:b.massPoints.indexOf(p),index:data.sites.length,
          kind:p.thorn?'THORN':Object.keys(NodeType).find(k=>NodeType[k]===p.nodeType),
          locus:p.policyOrigin,radius:p.radius,first:w.tick};
        data.sites.push(r);
        materials.set(p,{b,r,work:{}});
      }
      return materials.get(p).r.index;
    }
    function stateOf(p) {
      return {localReserve:p.localReserve,activity:tissueActivity(p),power:p.localPower??1,
        venom:p.venomLoad??0,toxin:p.toxinLoad??0,dye:p.dyeLoad??0,fouling:p.fouling??0};
    }
    const stock=b=>({currentMaxEnergy:b.currentMaxEnergy,creatureEnergy:b.creatureEnergy,
      massPoints:{length:b.massPoints.length}});
    const omit=grid.omitCleaning;
    let pre;
    grid.omitCleaning=(a,b,p,q)=>{
      if(keep() && pairs.has(key(a.id,b.id))){
        pre={a:stock(a),b:stock(b),p:stateOf(p),q:stateOf(q)};
        site(a,p);site(b,q);
      }
      return omit?.(a,b,p,q);
    };
    function grip(r,a,p,b,q){
      if(!keep() || !pairs.has(key(r.a,r.b)))return;
      // Quote the identical contact *before* paying for cleaning. This
      // isolated calculation cannot affect the real transfer or future RNG.
      const quoted=exchange(pre.a,{...pre.p},pre.b,{...pre.q},r.conductance);
      data.links.push({tick:w.tick,i:site(a,p),j:site(b,q),preP:pre.p,preQ:pre.q,
        radiusP:p.radius,radiusQ:q.radius,quoted,row:{...r}});
    }
    function work(p,kind,value) {
      const cell=materials.get(p);
      if(!cell || !keep() || cell.r.first>=w.tick)return;
      const x=cell.work;
      x[kind]=(x[kind]??0)+value;
    }
    // Keep actual partner withdrawals separate from payments made by
    // other neighbors. Forward the world's own live receipts unchanged.
    const settled=grid.observePartnerWound;
    grid.observePartnerWound=(a,b,p,q,removed,credited,thorn)=>{
      settled?.(a,b,p,q,removed,credited,thorn);
      if (!keep() || !pairs.has(key(a.id,b.id))) return;
      data.strikes.push({tick:w.tick,attacker:a.id,target:b.id,removed,credited,thorn,
        from:a.massPoints.indexOf(p),to:b.massPoints.indexOf(q),
        attached:w.clasps.some(r=>(r.a===a.id && r.b===b.id) || (r.b===a.id && r.a===b.id))});
    };
    grid.observeRecoil=(b,p,x,y)=>work(p,'impulse',Math.hypot(x,y));
    grid.renewalTrial={light:(b,p,gain)=>work(p,'light',gain)};
    grid.observeFood={sight(){},bite:(b,p,food,gain)=>work(p,'food',gain)};
    grid.observeLoad=(b,v,p,q,t,load,before,after,paid)=>work(p,'bite',paid);
    grid.observeThorn=(b,v,p,q,t,load,before,after,paid)=>work(p,'thorn',paid);
    function tick(){
      if(!keep())return;
      const cells=[];
      for(const [p,c] of materials){
        if(w.living.has(c.b.id) && !p.detached && c.b.massPoints.includes(p))
          cells.push({site:c.r.index,...stateOf(p),...c.work});
        else if(Object.keys(c.work).length)
          cells.push({site:c.r.index,present:false,...c.work});
        c.work={};
      }
      let distance=null;
      if(w.living.has(left) && w.living.has(right)){
        const a=first.getAveragePosition(),b=second.getAveragePosition();
        const gap=(d,n)=>d-Math.round(d/n)*n;
        distance=Math.hypot(gap(a.x-b.x,w.width),gap(a.y-b.y,w.height));
      }
      data.frames.push({tick:w.tick,cells,distance});
    }
    return {grip,tick,data};
  }
}
