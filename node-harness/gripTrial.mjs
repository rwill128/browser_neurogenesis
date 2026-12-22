// Serialized into a separate browser by startChrome. Use the real solver
// and track admission independently of a living parent's offspring counter.
export async function gripTrial(w,{ticks,response,closed,focus,control,event,measure,debits,trackExistingChildren=false,parallel=true,mode=closed?'closed':'normal'}) {
  // An event adds a physical-cell replay to the same birth and seed ledger.
  // Keep helpers nested because Playwright sends just this function to Chrome.
  if(event!==undefined){
    measure??=ticks;
    if(!(w.rules>=158 && event && Number.isSafeInteger(ticks) && Number.isSafeInteger(measure) &&
        measure>0 && measure<=ticks && Number.isSafeInteger(event.tick) &&
        w.tick<event.tick && event.tick<=w.tick+measure &&
        event.cleaner?.id===event.actor && event.target?.id===event.partner &&
        event.cost>0 && event.removed>0) || focus || control || closed ||
        !['normal','unclean','inert-once','inert-all','debit-only'].includes(mode))
      throw Error('Expected an R158+ replay and a measured future cleaning event');
    focus=[event.actor,event.partner];
  }
  if(mode==='debit-only' || debits!==undefined){
    if(mode!=='debit-only' || !event || !Array.isArray(debits) || !debits.length ||
       debits.some((d,i)=>!d || d.tick!==event.tick+i || d.tick>w.tick+measure ||
         !Number.isFinite(d.cost) || d.cost<=0) || Math.abs(debits[0].cost-event.cost)>1e-10)
      throw Error('Expected consecutive paid strokes from the selected event');
  }
  if(response!==undefined && !(event && ticks===measure && mode==='normal' &&
       (response==='baseline' || response==='coated' || response==='bare' ||
        Number.isFinite(response?.fixed) && response.fixed>=0 && response.fixed<=1)))
    throw Error('Expected a cleaning response and a complete measurement window');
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
  // A pair may have produced a child before a later bite or wash.
  // Follow these survivors separately. Neither their birth nor their
  // earlier offspring count toward later reproductive success.
  const existing=[];
  if(trackExistingChildren){
    if(!focus)throw Error('Choose a pair for earlier offspring');
    for(const b of w.living.values()){
      if(b.parentBodyId!==b.pollenParentId && focus.includes(b.parentBodyId) && focus.includes(b.pollenParentId)){
        individual(b.id);
        existing.push({id:b.id,born:b.observation.tick});
      }
    }
  }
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
  // Preserve live observers and restore each descriptor even if validation
  // or a backend fails. A second experiment must never see the first one's
  // treatment, nor record its encounters in an earlier report.
  const undo=[];
  function replace(obj,name,value){
    const prior=Object.getOwnPropertyDescriptor(obj,name);
    undo.push(()=>prior?Object.defineProperty(obj,name,prior):delete obj[name]);
    Object.defineProperty(obj,name,{writable:true,configurable:true,value});
    return value;
  }
  function watch(obj,name,read){
    const original=obj[name];
    replace(obj,name,function(...args){
      read.apply(this,args);
      return original?.apply(this,args);
    });
  }
  function omit(name){
    const prior=grid[name];
    replace(grid,name,function(a,b,p,q){return match(a,b) || !!prior?.call(this,a,b,p,q)});
  }
  function feeding(){
    const f=grid.observeFood ?? replace(grid,'observeFood',{});
    if(!f.sight)replace(f,'sight',()=>{});
    return f;
  }
  function renewal(){
    return grid.renewalTrial ?? replace(grid,'renewalTrial',{});
  }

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
  try{
    if (mode!=='normal' && pairs.size!==1)throw Error('One pair per treatment');
    if (mode==='closed')omit('omitExchange');
    else if (mode==='unclean')omit('omitCleaning');
    else if (mode==='grip-only'){omit('omitCleaning');omit('omitExchange')}
    else if (mode==='apart')omit('omitClasp');
    else if (mode!=='normal' && !event)throw Error('Unknown treatment');

    // Follow the physical tissue through changes of slot. Every observer
    // is scoped to this trial and disposed before handing the world back.
    const study=measure ? await instrumentation() : null;
    const budgets=study && focus.map(id=>{
      const {b}=subjects.get(id);
      const h=b.observation.gripHistory;
      return {id,from,through:from,opening:b.creatureEnergy,capacity:b.currentMaxEnergy,
        light:b.energyGainedFromPhotosynthesis??0,lost:0,clippedTicks:0,
        sent:h?.sent??0,received:h?.received??0,washing:h?.cost??0};
    });
    if(study) {
      study.data.budgets=budgets;
      watch(grid,'observeLightLoss',(b,lost)=>{
        if(w.tick>from+measure)return;
        const r=budgets.find(r=>r.id===b.id);
        if(r){r.lost+=lost;r.clippedTicks++}
      });
    }
    watch(grid,'observeClasp',(r,a,point,b,q)=>{
      study?.grip(r,a,point,b,q);
      const p=pairs.get(key(r.a,r.b));
      if(!p)return;
      p.first??=w.tick;
      if(p.last!==w.tick){p.attached++;p.last=w.tick}
      const v=r.a===p.a?r.flow:-r.flow;
      if(v>0)p.ab+=v;else p.ba-=v;
      p.cleanA+=r.a===p.a?r.scrubA:r.scrubB;
      p.cleanB+=r.a===p.a?r.scrubB:r.scrubA;
    });
    let pollinations=w.dispersal.stats.pollinated;
    const initialId=nextId;
    for(let i=0;i<ticks;i++) {
      w.step();
      if(parallel) {
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('WebGPU lost');
      }
      study?.tick();
      if(study && i<measure)for(const r of budgets){
        const {b}=subjects.get(r.id);
        // A terminal tick may have no surviving grip receipt. Retain
        // that distinction instead of treating death as a zero balance.
        if(r.through!==from)continue;
        if(i+1===measure || !w.living.has(r.id)){
          r.through=w.tick;
          r.closing=w.living.has(r.id)?b.creatureEnergy:null;
          r.endCapacity=b.currentMaxEnergy;
          r.light=(b.energyGainedFromPhotosynthesis??0)-r.light;
          const h=b.observation.gripHistory;
          r.sent=(h?.sent??0)-r.sent;
          r.received=(h?.received??0)-r.received;
          r.washing=(h?.cost??0)-r.washing;
        }
      }
      while(nextId<w.state.nextSoftBodyId)admission(w.living.get(nextId++));
      if(pollinations!==w.dispersal.stats.pollinated) {
        watchSeeds();pollinations=w.dispersal.stats.pollinated;
      }
      for(const item of subjects.values())if(w.living.has(item.b.id))item.alive++;
    }
    study?.validate?.();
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
      ...(trackExistingChildren && {existing:existing.map(({id,born})=>({...outcome(id),born}))}),
      results:[...pairs.values()].map(p=>({...p,a:outcome(p.a),b:outcome(p.b)}))};
  }finally{
    for(const restore of undo.reverse())restore();
  }

  async function instrumentation(){
    if(!focus || !Number.isSafeInteger(measure) || measure<=0 || measure>ticks)
      throw Error('Expected a bounded observation duration and named pair');
    const root=parallel?'./full-sim/js/':'../sim-server/public/full-sim/js/';
    const {tissueActivity,feedingActivity}=await import(root+'classes/dyeChemistry.mjs');
    const {NodeType}=await import(root+'classes/constants.js');
    const {isThorn}=await import(root+'classes/weaponGenes.mjs');
    const kind=p=>isThorn(p)?'THORN':Object.keys(NodeType).find(k=>NodeType[k]===p.nodeType);
    if(event){
      const {lastCellMeal}=await import(root+'classes/uptake.mjs');
      const {recognition}=await import(root+'engine/clasps.mjs');
      return functionalStudy(NodeType,isThorn,kind,tissueActivity,feedingActivity,lastCellMeal,recognition);
    }
    const {exchange}=await import(root+'engine/clasps.mjs');
    const [left,right]=focus, data={sites:[],links:[],frames:[],strikes:[]};
    const materials=new Map(), first=w.living.get(left),second=w.living.get(right);
    const keep=()=>w.tick<=from+measure;
    function site(b,p) {
      if (!materials.has(p)) {
        const r={body:b.id,slot:b.massPoints.indexOf(p),index:data.sites.length,
          kind:kind(p),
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
    let pre;
    watch(grid,'omitCleaning',(a,b,p,q)=>{
      if(keep() && pairs.has(key(a.id,b.id))){
        pre={a:stock(a),b:stock(b),p:stateOf(p),q:stateOf(q)};
        site(a,p);site(b,q);
      }
    });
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
    watch(grid,'observePartnerWound',(a,b,p,q,removed,credited,thorn)=>{
      if (!keep() || !pairs.has(key(a.id,b.id))) return;
      data.strikes.push({tick:w.tick,attacker:a.id,target:b.id,removed,credited,thorn,
        from:a.massPoints.indexOf(p),to:b.massPoints.indexOf(q),
        attached:w.clasps.some(r=>(r.a===a.id && r.b===b.id) || (r.b===a.id && r.a===b.id))});
    });
    watch(grid,'observeRecoil',(b,p,x,y)=>work(p,'impulse',Math.hypot(x,y)));
    watch(renewal(),'light',(b,p,gain)=>work(p,'light',gain));
    watch(feeding(),'bite',(b,p,food,gain)=>work(p,'food',gain));
    watch(grid,'observeLoad',(b,v,p,q,t,load,before,after,paid)=>work(p,'bite',paid));
    watch(grid,'observeThorn',(b,v,p,q,t,load,before,after,paid)=>work(p,'thorn',paid));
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

  // A normal scrub and its inert counterpart cost exactly the same at
  // matched inputs. Only the recipient's bound loads are restored. The
  // unclean arm instead switches off both directions, including payment.
  // Inert secretions remain in the base receipts as gross attempts. For
  // actual actor -> partner removal subtract measure.inert.attempted from
  // results[0].cleanB. All totals continue past the detailed frame window.
  function functionalStudy(N,isThorn,kind,tissueActivity,feedingActivity,lastCellMeal,recognition){
    const one=mode==='inert-once',all=mode==='inert-all';
    const actor=w.living.get(event.actor),partner=w.living.get(event.partner);
    const pass=w.state.claspPass;
    const keys=['venomLoad','toxinLoad','dyeLoad','fouling'];
    // Site indices are never used to follow a cell across a shedding event.
    const sites=new WeakMap();
    const data={sites:[],frames:[],links:[],doses:[],contacts:[],strikes:[],weapons:[],venom:[],toxins:[],
      inert:{count:0,attempted:0,cost:0,onTarget:0},deaths:{actor:null,partner:null,target:null,cleaner:null}};
    function site(b,p){
      if(!sites.has(p)){
        sites.set(p,data.sites.length);
        data.sites.push({index:sites.get(p),id:b.id,slot:b.massPoints.indexOf(p),locus:p.policyOrigin,
          radius:p.radius,kind:kind(p),first:w.tick});
      }
      return sites.get(p);
    }
    function locate(b,s){
      // A role is not an identity. Older reports called a dormant thorn
      // allele a spine even on swimmers. Read the living organ itself.
      const ps=b.massPoints.filter(p=>!p.detached && p.policyOrigin===s.locus);
      if(ps.length!==1 || !s.locus)throw Error('Expected one existing physical site for '+s.id+' '+s.locus);
      return ps[0];
    }
    const target=locate(partner,event.target),cleaner=locate(actor,event.cleaner);
    data.target=data.sites[site(partner,target)];
    data.cleaner=data.sites[site(actor,cleaner)];
    // Keep the exact solver price before any area division. A cell that
    // cannot reach the same partner cannot silently pay at a distance.
    function matchPayments(){
      const prices=data.prices=[];
      const selected=(a,p,b,q)=>a===actor && p===cleaner && b===partner && q===target;
      if(!debits){
        watch(grid,'observeSurfacePulse',(a,p,b,q,flow,amount,dye,detail)=>{
          if(keep() && selected(a,p,b,q) && amount>0)prices.push({tick:w.tick,cost:detail.cost});
        });
        return;
      }
      let pending;
      undo.push(()=>{if(pending)cleaner.cleaning=pending.base});
      watch(grid,'omitCleaning',(a,b,p,q)=>{
        if(pending)throw Error('Missing wash settlement');
        const d=debits[prices.length];
        if(d?.tick!==w.tick || !(selected(a,p,b,q) || selected(b,q,a,p)))return;
        if(!(cleaner.cleaning>0 && cleaner.localReserve>=d.cost && actor.creatureEnergy>=d.cost))
          throw Error('Unaffordable cleaning debit at '+w.tick);
        pending={base:cleaner.cleaning,load:keys.map(k=>target[k]),d};
        cleaner.cleaning=0;
      });
      // Both cleaning directions normally settle before pores open. Only
      // replace one of them. The reverse wash is free to change the actor.
      watch(grid,'omitExchange',()=>{
        if(!pending)return;
        const {base,load,d}=pending;
        cleaner.cleaning=base;
        pending=null;
        if(keys.some((k,i)=>target[k]!==load[i]))throw Error('Coating changed during debit');
        cleaner.localReserve-=d.cost;
        actor.creatureEnergy-=d.cost;
        actor.energyCostFromBaseNodes+=d.cost;
        prices.push({tick:w.tick,cost:d.cost});
      });
      return ()=>{
        if(pending || prices.length!==debits.length)throw Error('Missing physical contact for scheduled cleaning debit');
      };
    }
    // Alter secretion at one expressed site across every partner. These
    // two callbacks bracket payment, after adhesion and pore matching,
    // before exchange. The embryo, recipe and other sites stay untouched.
    function quoteResponse(){
      const base=cleaner.cleaning,contacts=[];
      if(!(base>0))throw Error('The selected cell has no cleaning surface');
      data.response={gate:response,base,contacts};
      let pending;
      undo.push(()=>{if(pending)cleaner.cleaning=base});
      const load=y=>keys.reduce((s,k)=>s+(y[k]??0),0);
      watch(grid,'omitCleaning',(a,b,p,q)=>{
        if(pending)throw Error('Missing wash settlement');
        if(w.tick<event.tick || !(actor===a && cleaner===p || actor===b && cleaner===q))return;
        const other=actor===a?b:a,y=cleaner===p?q:p;
        const exact=other===partner && y===target && w.tick===event.tick;
        if(!contacts.length && !exact)throw Error('Selected physical stroke did not recur');
        const dye=Math.min(1,Math.max(0,y.dyeLoad??0));
        const ratio=response==='baseline'?1:response==='bare'?1-dye:response==='coated'?dye:response.fixed;
        const match=recognition(cleaner,y,w.state.fluidField);
        const peak=2*1.2*(1/60)*cleaner.radius*cleaner.radius*base*match*tissueActivity(cleaner);
        const area=y.radius*y.radius,total=load(y);
        const cap=Math.min(2*area,2*total*area,cleaner.localReserve,actor.creatureEnergy);
        const r={tick:w.tick,other:other.id,slot:other.massPoints.indexOf(y),locus:y.policyOrigin,
          sourceSlot:actor.massPoints.indexOf(cleaner),exact,peak,cap,match,dye,ratio};
        pending={r,y,area,total,local:cleaner.localReserve,body:actor.creatureEnergy};
        cleaner.cleaning=base*ratio;
      });
      // A wash can be limited by the remaining material or either reserve.
      // Read the actual debits here. Pores may immediately refill the cell.
      watch(grid,'omitExchange',()=>{
        if(!pending)return;
        cleaner.cleaning=base;
        const {r,y,total,local,body}=pending;
        r.localDebit=local-cleaner.localReserve;
        r.bodyDebit=body-actor.creatureEnergy;
        r.loadRemoved=total-load(y);
      });
      watch(grid,'observeClasp',(row,a,p,b,q)=>{
        if(!pending)return;
        const {r,area}=pending;
        const removed=p===cleaner?row.scrubB:row.scrubA;
        r.cost=2*removed*area;
        if(!(cleaner.cleaning===base && Number.isFinite(r.cost) &&
             Math.abs(r.cost-Math.min(r.cap,r.ratio*r.peak))<=1e-10 &&
             Math.abs(r.localDebit-r.cost)<=1e-9 && Math.abs(r.bodyDebit-r.cost)<=1e-9 &&
             Math.abs(r.loadRemoved-removed)<=1e-9))
          throw Error('Unbalanced secretion at '+w.tick);
        contacts.push(r);
        pending=null;
      });
      return ()=>{
        if(pending || !contacts[0]?.exact)throw Error('Selected physical stroke did not recur');
      };
    }
    const validateResponse=response===undefined?null:quoteResponse();
    const state=p=>({localReserve:p.localReserve,localPower:p.localPower??1,venomLoad:p.venomLoad??0,
      toxinLoad:p.toxinLoad??0,dyeLoad:p.dyeLoad??0,fouling:p.fouling??0,edgeWear:p.edgeWear??0,
      rootStrain:p.rootStrain??0,activity:tissueActivity(p),feedingActivity:feedingActivity(p),
      shell:p.shell??0,hardening:p.reactionArmor??0,stock:p.venomStock??0,
      ...(p.nodeType===N.PREDATOR && !isThorn(p) && {extension:p.fangExtension??1,command:p.currentExertionLevel??0})});
    const pair=(a,b)=>(a===actor && b===partner)||(a===partner && b===actor);
    const keep=()=>w.tick<=from+measure;
    let frame,pre,post,foodContact;
    function current(){
      if(frame?.tick!==w.tick)frame={tick:w.tick,work:{}};
      return frame;
    }
    function add(key,value){
      const x=current().work;
      x[key]=(x[key]??0)+value;
    }
    const involved=(p,q)=>p===target||q===target;
    function points(a,p,b,q){
      return {tick:w.tick,from:site(a,p),to:site(b,q),attacker:a.id,victim:b.id,
        i:a.massPoints.indexOf(p),j:b.massPoints.indexOf(q),self:a===b};
    }
    function observe(){
      // The engine refreshes power and samples all dye before updateSelf.
      // Temporarily intercept this body only. Never patch the prototype or
      // add fields to tracked cells. The hooks cannot enter a checkpoint.
      watch(partner,'updateSelf',function(){
        if(keep() && !data.deaths.target){
          const f=current();
          f.opening=state(target);f.slot=partner.massPoints.indexOf(target);
          f.energy=partner.creatureEnergy;f.capacity=partner.currentMaxEnergy/partner.massPoints.length;
        }
      });
      watch(partner,'_performPhysicalUpdates',function(){
        if(!keep() || data.deaths.target)return;
        const f=current();
        f.charged=state(target);
        if(f.opening?.extension!==undefined)f.work.extensionDelta=f.charged.extension-f.opening.extension;
      });
      watch(pass,'consider',(a,p,b,q)=>{
        if(keep() && involved(p,q))data.contacts.push({tick:w.tick,site:site(partner,target),
          other:p===target?site(b,q):site(a,p)});
      });
      watch(grid,'omitCleaning',(a,b,p,q)=>{
        pre=post=null;
        if((keep() && (pair(a,b)||involved(p,q))) || all && pair(a,b))pre=[state(p),state(q)];
      });
      watch(grid,'omitExchange',(a,b,p,q)=>{if(pre)post=[state(p),state(q)]});
      watch(grid,'observePartnerWound',(a,b,p,q,removed,credited,thorn)=>{
        if(!keep() || !(pair(a,b)||involved(p,q)))return;
        data.strikes.push({...points(a,p,b,q),removed,credited,thorn,
          held:w.clasps.some(r=>r.a===a.id&&r.b===b.id||r.b===a.id&&r.a===b.id)});
        if(p===target){add(thorn?'thorn':'bite',removed);add('credited',credited)}
        if(q===target)add(thorn?'thornLost':'biteLost',removed);
      });
      function weapon(a,b,p,q,t,load,before,after,paid){
        // A third tooth can open the very patch a partner hits later.
        // Keep solver order and physical site IDs for both bodies, even
        // when the washed cell itself never touches that third tooth.
        if(!keep() || !(a===actor || a===partner || b===actor || b===partner))return;
        const patch=load?.patch;
        // The solver reports a whole-cell mean when no load resolved.
        // Only a real footprint measures the thickness beneath this tip.
        data.weapons.push({...points(a,p,b,q),thorn:isThorn(p),before,after,paid,
          focal:involved(p,q),loaded:!!load,
          ...(load && {closing:load.closing,impulse:load.impulse,normalWork:load.normalWork}),
          patch:patch?{angle:patch.angle,start:patch.start,count:patch.count,
            meanBefore:patch.meanBefore,meanAfter:patch.meanAfter}:null,
          work:load?.work??0,penetration:load?.penetration??0});
      }
      watch(grid,'observeLoad',weapon);
      watch(grid,'observeThorn',weapon);
      watch(grid,'observeSelfStrike',(a,p,q,t,load,before,after,paid)=>{
        if(!isThorn(p))weapon(a,a,p,q,t,load,before,after,paid);
      });
      watch(grid,'observeVenom',(a,b,p,q,released,added)=>{
        if(!keep() || !involved(p,q))return;
        data.venom.push({...points(a,p,b,q),released,added});
        if(p===target)add('venomReleased',released);
        if(q===target)add('venomBound',added);
      });
      watch(grid,'observeFangToxin',(a,b,p,q,released,added)=>{
        if(!keep() || !involved(p,q))return;
        data.toxins.push({...points(a,p,b,q),released,added});
        if(p===target)add('toxinBound',added);
        if(q===target)add('toxinReleased',released);
      });
      watch(grid,'observeHardening',(b,p,paid)=>{if(keep()&&p===target)add('armorPaid',paid)});
      watch(grid,'observeRecoil',(b,p,x,y,angular)=>{
        if(keep()&&p===target){add('impulse',Math.hypot(x,y));add('x',x);add('y',y);add('angular',angular)}
      });
      watch(renewal(),'light',(b,p,light)=>{if(keep()&&p===target)add('light',light)});
      const food=feeding();
      watch(food,'contact',(b,p,particle)=>{
        if(keep()&&p===target){
          add('foodContacts',1);
          foodContact={particle,tick:w.tick,energy:b.creatureEnergy};
        }
      });
      watch(food,'bite',(b,p,particle,gross)=>{
        if(!keep()||p!==target)return;
        if(foodContact?.particle!==particle || foodContact.tick!==w.tick)throw Error('Missing mouth contact');
        add('looseFood',gross);add('looseCredited',b.creatureEnergy-foodContact.energy);
        foodContact=null;
      });
    }
    function grip(r,a,p,b,q){
      if(!pre)return;
      const same=pair(a,b),direct=a===actor;
      const [x,y]=direct?[p,q]:[q,p],j=direct?1:0;
      const amount=same?(direct?r.scrubB:r.scrubA):0;
      const exact=same && x===cleaner && y===target && w.tick===event.tick;
      const inert=amount>0 && (all || one&&exact);
      if(!post)throw Error('Missing post-scrub ledger');
      if(amount>0){
        const cost=2*amount*y.radius*y.radius;
        const loss=keys.reduce((v,k)=>v+(pre[j][k]-post[j][k]),0);
        const paid=pre[1-j].localReserve-post[1-j].localReserve;
        if(!(Math.abs(loss-amount)<=1e-9 && Math.abs(paid-cost)<=1e-9))
          throw Error('Scrub settlement mismatch');
        if(inert){
          // The one-link rule and R158 opening quotes keep the opposite
          // secretion intact. Exchange consumed the real post-cost stocks.
          for(const k of keys)if(pre[j][k]>0)y[k]=pre[j][k];
          const i=data.inert;
          i.count++;i.attempted+=amount;i.cost+=cost;
          if(y===target)i.onTarget++;
        }
        if(keep()){
          const dose={tick:w.tick,cleaner:site(actor,x),target:site(partner,y),attempted:amount,
            removed:inert?0:amount,cost,inert,pre:pre[j],post:post[j],afterFlow:state(y),row:{...r}};
          data.doses.push(dose);
          if(exact){
            if(data.selected)throw Error('Duplicate selected stroke');
            data.selected=dose;
          }
        }
      }
      if(keep()){
        data.links.push({tick:w.tick,i:site(a,p),j:site(b,q),preP:pre[0],preQ:pre[1],
          postP:post[0],postQ:post[1],afterP:state(p),afterQ:state(q),inert,row:{...r}});
        if(involved(p,q)){
          const k=p===target?0:1,f=current();
          f.beforeGrip=pre[k];f.afterGrip=state(target);
          f.other=p===target?site(b,q):site(a,p);
        }
      }
    }
    function tick(){
      const d=data.deaths;
      for(const [name,b] of [['actor',actor],['partner',partner]])if(!d[name] && w.living.get(b.id)!==b)d[name]=w.tick;
      if(!d.target && (d.partner||target.detached||!partner.massPoints.includes(target)))d.target=w.tick;
      if(!d.cleaner && (d.actor||cleaner.detached||!actor.massPoints.includes(cleaner)))d.cleaner=w.tick;
      if(!keep() || d.target && d.target<w.tick)return;
      const f=current(),meal=lastCellMeal(target);
      if(meal?.tick===w.tick)f.meal=meal;
      f.present=!d.target;
      if(f.present){
        f.end=state(target);f.endSlot=partner.massPoints.indexOf(target);
        f.energyEnd=partner.creatureEnergy;
        f.rock=!!target.reefContact?.gripped;
      }
      data.frames.push(f);
    }
    function validate(){
      validatePayments?.();
      validateResponse?.();
      if(response!==undefined && response!=='baseline')return;
      if(all && !data.inert.count)throw Error('No cleaning attempts to block');
      if(mode!=='normal' && !one)return;
      const dose=data.selected;
      if(!dose || one && data.inert.count!==1)throw Error('Selected physical stroke did not recur');
      const matches=(actual,expected)=>!expected || Object.keys(expected).every(k=>actual[k]===expected[k]);
      if(dose.attempted!==event.removed || dose.cost!==event.cost ||
         !matches(dose.row,event.row) || !matches(dose.pre,event.pre) ||
         !matches(dose.post,event.post) || !one && !matches(dose.afterFlow,event.afterFlow))
        throw Error('Selected stroke differs from the untreated observation');
    }
    observe();
    const validatePayments=matchPayments();
    return {grip,tick,data,validate};
  }
}
