// Serialized into a separate browser by startChrome. Use the real solver
// and track admission independently of a living parent's offspring counter.
export async function gripTrial(w,{ticks,closed,focus,parallel=true,mode=closed?'closed':'normal'}) {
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
  const match=(a,b)=>pairs.has(key(a.id,b.id));
  if (mode==='closed')grid.omitExchange=match;
  else if (mode==='unclean')grid.omitCleaning=match;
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
  grid.observeClasp=r=>{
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
  return {seed:w.seed,scale:w.scale,from:w.tick-ticks,to:w.tick,n:w.population.length,births:w.births,
    deaths:w.deaths,closed,mode,results:[...pairs.values()].map(p=>({...p,a:outcome(p.a),b:outcome(p.b)}))};
}
