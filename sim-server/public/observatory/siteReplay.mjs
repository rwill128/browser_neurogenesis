// Private one-world comparison. Preselect one reachable instruction per
// opening body. Only its fresh, disposable growth patch changes.
import { programParent, validSource } from './alleleSource.mjs';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { limbFunction } from './limbFunction.mjs';
import { seedState } from './seed-state.mjs';

const check=(value,message)=>{if(!value)throw Error(message)};
const scale=x=>Math.max(.1,Math.min(4,Number(x)||1));
const factor={ordinary:1,half:.5,double:2};
const tally=(a,test)=>a.reduce((n,x)=>n+Number(!!test(x)),0);
let running=false;

// Both parents can contribute to a birth, but the whole growth program
// comes from one. Even close relatives can carry the same site at different rates.
export function inheritedScale(child, source, key, rules) {
  if (!validSource(child, rules) || programParent(child, child.alleleSource?.frame) !== source) return null;
  const matches = child.growthGenome?.growthProgram?.filter(q => q.op === 'GROW' && q.site?.id === key);
  return matches?.length === 1 ? scale(matches[0].chanceScale) : null;
}

// A possible path can be blocked by context or the loop guard. Only
// the absence of any path is conclusive, even in a capped or waiting body.
function reach(program,start){
  const todo=[start],visited=new Set(),sites=[],last=program.length-1;
  while(todo.length){
    const i=todo.pop(),q=program[i];
    if(!q||visited.has(i))continue;
    visited.add(i);
    if(q.op==='GROW')sites.push(i);
    if(q.line!==undefined)todo.push(Math.max(0,Math.min(last,q.line)));
    if(q.op!=='GOTO'&&q.op!=='HALT')todo.push(Math.min(last,i+1));
  }
  return sites;
}
function rank(site,seed,id){
  const s=JSON.stringify([seed,id,site]);
  let h=0x811c9dc5;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=Math.imul(h^(h>>>15),0x846ca68b);
  return (h^(h>>>16))>>>0;
}
export function selectSite(body,seed) {
  const s=body.growthProgramState,p=body.growthGenome?.growthProgram;
  if(!p?.some(q=>q.op==='GROW'))return 'absent';
  if(s?.halted)return 'halted';
  const options=reach(p,s?.ip??0);
  if(!options.length)return 'noPath';
  const valid=options.filter(i=>{
    const key=p[i].site?.id;
    return key && tally(p,q=>q.op==='GROW'&&q.site?.id===key)===1;
  });
  if(!valid.length)return 'ambiguous';
  const order=i=>rank(p[i].site.id,seed,body.id);
  const i=valid.sort((a,b)=>order(a)-order(b)||a-b)[0];
  const q=p[i],id=q.site.id,terminal=i===p.length-1;
  const kind=terminal?'terminal':reach(p,i+1).includes(i)?'loop':'finite';
  return {site:id,index:i,kind,candidates:valid.length,programLength:p.length,
    base:scale(q.chanceScale),limit:terminal?null:q.attempts??1,
    uses:s?.siteUses?.get(id)??0,remaining:s?.ip===i?s.growRemaining||0:0,
    stroke:q.site.stroke?.enabled?[q.site.stroke.onset,q.site.stroke.duration]:null};
}

// Rotation-independent dimensions of the actual mesh. Covariance includes
// each disk's interior. One body stays in a common image at a periodic seam.
export function geometry(b) {
  const pts=b.massPoints,n=pts.length;
  let x=0,y=0,xx=0,yy=0,xy=0,span=0,edges=0,tips=0,junctions=0;
  for(const p of pts){x+=p.pos.x;y+=p.pos.y}
  x/=n;y/=n;
  const degree=new Map(pts.map(p=>[p,0]));
  for(const s of b.springs)if(!s.detached&&degree.has(s.p1)&&degree.has(s.p2)){
    edges++;degree.set(s.p1,degree.get(s.p1)+1);degree.set(s.p2,degree.get(s.p2)+1);
  }
  for(let i=0;i<n;i++){
    const a=pts[i],u=a.pos.x-x,v=a.pos.y-y,r=a.radius*a.radius/4;
    xx+=u*u+r;yy+=v*v+r;xy+=u*v;
    if(degree.get(a)===1)tips++;
    if(degree.get(a)>=3)junctions++;
    for(let j=0;j<=i;j++){
      const c=pts[j];
      span=Math.max(span,a.radius+c.radius+Math.hypot(a.pos.x-c.pos.x,a.pos.y-c.pos.y));
    }
  }
  const full=xx+yy,delta=Math.hypot(xx-yy,2*xy);
  return {n,edges,tips,junctions,span,minorMajor:Math.sqrt(Math.max(0,full-delta)/(full+delta||1))};
}
function ledger(b){
  return [b.growthSuppressedByEnergy,b.growthSuppressedByChanceRoll,b.growthSuppressedByPlacement,
    b.growthSuppressedByNoCapacity,b.growthEventsCompleted,b.totalGrowthEnergySpent,
    b.growthNodesAdded,b.growthSuppressedByCooldown,b.growthSuppressedByMaxPoints];
}
function familyRole(id,parent,donor,release,fertilized,from){
  if(donor==null)return 'direct';
  const mother=id===parent,turn=mother?fertilized:release;
  return turn==null?'unknown':turn<=from?'earlier':mother?'seed':'pollen';
}
function outcome(r,b,tick,opening) {
  const [energy,chance,placement,cap,paid,cost,nodes,cooldown,maxPoints]=ledger(b).map((v,i)=>v-opening[i]);
  const uses=b.growthProgramState?.siteUses?.get(r.site)??0;
  check(uses-r.uses===r.paid,'Site ledger mismatch');
  check(scale(b.growthGenome.growthProgram[r.index].chanceScale)===r.base,'Heritable change');
  r.all={energy,chance,placement,cap,paid,cost,nodes,cooldown,maxPoints};
  r.stopped=!!b.growthProgramState?.halted;
  r.through=tick;
}
function shapeAt(r,b,tick){
  const retained=r.buds.filter(x=>!x.lost);
  return {tick,geometry:geometry(b),energy:b.creatureEnergy,draws:r.draws,paid:r.paid,
    livingNew:retained.length,matureNew:tally(retained,x=>x.mature!==null)};
}
function enrol(w,mode){
  const rows=new Map(),tracked=new Map(),excluded={};
  for(const b of w.population){
    const chosen=selectSite(b,w.seed);
    if(typeof chosen==='string'){excluded[chosen]=(excluded[chosen]??0)+1;continue}
    const r={id:b.id,...chosen,target:scale(chosen.base*factor[mode]),born:b.observation.tick,
      region:b.observation.regionId,gen:b.generation,age:b.absoluteAgeTicks,initial:geometry(b),
      charge:b.creatureEnergy,priorChildren:b.observation.offspring,maturing:!!b.maturation,
      visits:0,tries:0,low:0,draws:0,hazard:0,ordinaryHazard:0,strokeDraws:0,chance:0,
      placement:0,price:0,cap:0,paid:0,cost:0,firstVisit:null,firstDraw:null,lastDraw:null,
      firstBuild:null,death:null,events:[],buds:[],cancelled:[],snapshots:[],children:[]};
    rows.set(b.id,r);tracked.set(b,{r,opening:ledger(b)});
  }
  return {rows,tracked,excluded};
}

export async function replaySite(w,{mode,ticks,parallel=true}){
  check(!running&&[160,161,162].includes(w.rules)&&Object.hasOwn(factor,mode),'Unsupported site experiment');
  check(Number.isSafeInteger(ticks)&&ticks>=1,'Use positive whole ticks');
  check(!w.population.length || w.population[0] instanceof SoftBody,'Load replay in same engine as world');
  const grid=w.state.spatialGrid,from=w.tick,proto=SoftBody.prototype;
  const execute=proto._executeGrowthProgramStep,attempt=proto._attemptGrowthStep;
  if(parallel){
    const {enableParallelFlow}=await import('./parallelFlow.mjs');
    const {enableParallelDrift}=await import('./parallelDrift.mjs');
    check(await enableParallelFlow(w)&&await enableParallelDrift(w,2),'Three workers required');
  }
  const {rows,tracked,excluded}=enrol(w,mode);
  let pending=null,next=w.state.nextSoftBodyId,firstRoll=null;
  const programs=new WeakMap(),cells=new WeakMap(),attachments=[],watchers=[],children=new Map();
  // Capture each actual paid plan before the first live bud is inserted.
  function bud(body,item,active,program){
    const owner=programs.get(program)??pending;
    if(!owner)return;
    const {b,r,event}=owner;
    check(b===body,'Unexpected bud owner');
    if(!programs.has(program))programs.set(program,{b,r,event});
    const p=active.point;
    const row={event:event.tick,emerged:w.tick,mature:null,lost:null,type:p.nodeType,thorn:isThorn(p),
      origin:p.policyOrigin??null,rods:active.rods.length,root:item.links[0].p1.policyOrigin??null,
      length:active.rods[0].end,light:0,held:0,sent:0,received:0,washed:0};
    r.buds.push(row);
    const t={body,p,row};
    attachments.push(t);cells.set(p,t);
  }
  function mature(body,a){
    const t=cells.get(a.point);
    if(t)t.row.mature=w.tick;
  }
  function blocked(body,item,reason){
    const task=programs.get(body.maturation);
    if(task&&reason!=='blocked')task.r.cancelled.push({event:task.event.tick,tick:w.tick,reason,type:item.point.nodeType});
  }
  function light(body,p,amount){const t=cells.get(p);if(t)t.row.light+=amount}
  function grip(p,r,sign){
    const b=cells.get(p)?.row;
    if(!b)return;
    const flow=sign*r.flow;
    b.held++;b.sent+=Math.max(flow,0);b.received+=Math.max(-flow,0);
    b.washed+=sign===1?r.scrubB:r.scrubA;
  }
  function apply(genome,ratio){
    const t=tracked.get(this);
    const left=t&&this.growthProgramState?.growRemaining;
    const step=execute.call(this,genome,ratio);
    if(!t||!step.allowGrowth||step.site?.id!==t.r.site)return step;
    const r=t.r;
    check(!pending&&r.base===step.growPatch.chanceScale,'Unstable site');
    if(!left||!r.tries)r.visits++;
    r.firstVisit??=w.tick;
    r.tries++;
    const age=this.absoluteAgeTicks,profile=this._resolveGrowthProfileForAge(genome,age);
    if(ratio<profile.minEnergyRatioToGrow){r.low++;return step}
    const chance=profile.growthChancePerTick;
    r.draws++;
    r.hazard+=1-(1-chance*r.target);
    r.ordinaryHazard+=1-(1-chance*r.base);
    r.firstDraw??=w.tick;r.lastDraw=w.tick;
    firstRoll??=w.tick;
    const stroke=!!r.stroke&&age>=r.stroke[0]&&age<r.stroke[0]+r.stroke[1];
    if(stroke)r.strokeDraws++;
    pending={b:this,r,before:ledger(this),event:{tick:w.tick,draw:r.draws,age,
      ratio,gate:profile.minEnergyRatioToGrow,chance:chance*r.target,stroke,size:this.massPoints.length}};
    // The interpreter creates this private object for just one visit.
    // No mutation of genome, site, stages, descendants or random state.
    if(r.target!==r.base)step.growPatch.chanceScale=r.target;
    return step;
  }
  function advance(dt,field){
    const result=attempt.call(this,dt,field);
    if(!pending)return result;
    const {b,r,before,event}=pending;
    pending=null;
    check(b===this,'Unexpected growth caller');
    const d=ledger(b).map((v,i)=>v-before[i]);
    check(d.slice(0,5).reduce((a,b)=>a+b,0)===1,'Attempt ledger');
    const code=['price','chance','placement','cap','paid'][d.indexOf(1)];
    r[code]++;
    if(code!=='chance'){
      event.code=code;r.events.push(event);
      if(code==='paid'){
        r.firstBuild??=w.tick;
        check(d[5]>0&&programs.get(b.maturation)?.event===event,'Missing paid plan');
        r.cost+=d[5];event.cost=d[5];event.purchased=Math.round(d[5]/b.maturation.perCell);
        event.use=r.uses+r.paid-1;
      }
    }
    return result;
  }
  function observe(){
    for(const {p,q,row} of w.state.claspPass.links){grip(p,row,1);grip(q,row,-1)}
    for(let i=watchers.length-1;i>=0;i--){
      const t=watchers[i];
      t.history.sample(w);
      if(t.p.detached||w.living.get(t.body.id)!==t.body||!t.body.massPoints.includes(t.p)){
        t.row.lost=w.tick;t.row.work=t.history.summary().cells[0];
        watchers[i]=watchers.at(-1);watchers.pop();
      }
    }
    for(const t of attachments){
      if(t.p.detached||w.living.get(t.body.id)!==t.body||!t.body.massPoints.includes(t.p))t.row.lost=w.tick;
      else {
        t.history=limbFunction(w,t.body,new Set([t.p]));
        watchers.push(t);
      }
    }
    attachments.length=0;
    const elapsed=w.tick-from,measure=elapsed===ticks||[512,1024,2048].includes(elapsed);
    for(const [b,{r,opening}] of tracked){
      if(w.living.get(r.id)!==b){r.death=w.tick;outcome(r,b,w.tick,opening);tracked.delete(b)}
      else if(measure)r.snapshots.push(shapeAt(r,b,w.tick));
    }
    while(next<w.state.nextSoftBodyId){
      const b=w.living.get(next++);
      check(b,'Missing child');
      const {parent,donor,journey:j}=b.observation;
      for(const id of new Set([parent,donor])){
        if(id==null)continue;
        const previous=children.get(id);
        if(previous)previous.push(b.id);
        const r=rows.get(id);
        if(!r)continue;
        if(!children.has(b.id))children.set(b.id,[]);
        r.children.push({id:b.id,tick:w.tick,parent,donor:donor??null,release:j?.[0]??null,
          fertilized:j?.[3]??null,role:familyRole(id,parent,donor,j?.[0],j?.[3],from),
          frame:b.alleleSource?.frame??null,inheritedScale:inheritedScale(b,id,r.site,w.rules),offspring:children.get(b.id)});
      }
    }
  }
  const hooks={observeBud:bud,observeBudWait:blocked,observeMature:mature,renewalTrial:{light}};
  for(const key of Object.keys(hooks))check(!(key in grid),'Observer installed: '+key);
  check(!running,'Already running');
  running=true;
  const t0=performance.now();
  try{
    for(const [key,value] of Object.entries(hooks))Object.defineProperty(grid,key,{value,configurable:true});
    proto._executeGrowthProgramStep=apply;
    proto._attemptGrowthStep=advance;
    for(let i=0;i<ticks;i++){
      w.step();
      if(parallel){await w.fluid.settled();check(w.fluid.solver,'Lost WebGPU')}
      check(!pending,'Unfinished growth');
      observe();
    }
  }finally{
    proto._attemptGrowthStep=attempt;
    proto._executeGrowthProgramStep=execute;
    for(const key of Object.keys(hooks))delete grid[key];
    running=false;
  }
  const elapsedMs=performance.now()-t0;
  for(const [b,{r,opening}] of tracked)outcome(r,b,w.tick,opening);
  for(const t of watchers){
    t.row.work=t.history.summary().cells[0];
    t.row.finalDegree=t.body.springs.filter(s=>!s.detached&&(s.p1===t.p||s.p2===t.p)).length;
  }
  const cohort=[...rows.values()];
  let draws=0,paid=0;
  for(const r of cohort){
    for(const c of r.children)c.alive=w.living.has(c.id);
    r.pending=r.events.reduce((n,e)=>n+(e.purchased??0),0)-r.buds.length-r.cancelled.length;
    check(r.pending>=0&&r.tries===r.low+r.draws&&r.draws===r.events.length+r.chance&&r.all.paid>=r.paid,'Invalid ledger');
    draws+=r.draws;paid+=r.paid;
  }
  const dormant=[];
  for(const m of w.dispersal.motes){
    if(m.kind!=='seed'||!m.journey)continue;
    const {parentBodyId:parent,pollenParentId:donor}=seedState(m);
    if(rows.has(parent)||rows.has(donor))dormant.push({parent,donor,release:m.journey[0],fertilized:m.journey[3]});
  }
  return {from,to:w.tick,seed:w.seed,scale:w.scale,controller:w.controller,rules:w.rules,mode,excluded,
    living:w.population.length,births:w.births,deaths:w.deaths,firstRoll,
    summary:{n:rows.size,entered:tally(cohort,r=>r.tries),rolled:tally(cohort,r=>r.draws),
      draws,paid,built:tally(cohort,r=>r.paid),survived:tracked.size},
    elapsedMs,ticksPerSecond:ticks*1000/elapsedMs,rows:cohort,dormant};
}
