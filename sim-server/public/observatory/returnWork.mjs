import {returnIndex} from '../full-sim/js/engine/growthReturn.mjs';
import {programParent,validSource} from './alleleSource.mjs';
import {donorState} from './donor-state.mjs';
import {donorForCross} from './dormant-donor.mjs';
import {limbFunction} from './limbFunction.mjs';
import {tissueName} from './tissues.mjs';
import {seedState} from './seed-state.mjs';

const check=(x,msg)=>{if(!x)throw Error(msg)};
const sum=(xs,f)=>xs.reduce((n,x)=>n+Number(f(x)),0);
export function preceding(ticks,t){
  const i=ticks.length-1;
  return ticks[i]===t?ticks[i-1]??null:ticks[i]??null;
}
export function phase(t,boundary){
  if(t==null)return 'unknown';
  return boundary==null?'noObservedEvent':t<boundary?'before':t>boundary?'after':'sameTick';
}
export function contribution(id,b){
  const {parent,donor,journey:j,tick}=b.observation;
  if(donor==null)return {role:'direct',at:tick};
  return id===parent?{role:'seed',at:j?.[3]??null}:{role:'pollen',at:j?.[0]??null};
}
export function plan(b){
  const p=b.growthGenome.growthProgram,i=returnIndex(p);
  return {cycle:i<0?[]:p.slice(i).map(q=>q.site.id),
    sites:p.filter(q=>q.op==='GROW').map(q=>({id:q.site?.id??null,copy:q.site?.copiedFrom??null,
      target:q.site?.resumeAt??null,attempts:q.attempts??1,rate:q.chanceScale??1}))};
}
const same=(a,b)=>!!a&&a.length===b.length&&a.every((x,i)=>b[i]===x);
function uses(b){
  return Object.fromEntries(b.growthProgramState?.siteUses??[]);
}
const size=b=>({n:b.massPoints.length,age:b.absoluteAgeTicks,energy:b.creatureEnergy,uses:uses(b)});
const point=(tick,b)=>[tick,b.creatureEnergy,b.currentMaxEnergy,b.massPoints.length,b.absoluteAgeTicks];

// Restrict the detailed ledger to carriers of a valid return path. Other
// programs still matter as suppliers or as evidence that a path was lost.
export function createObserver(w){
  const from=w.tick,known=new Map(),frozen=new Map(),rows=new Map(),active=new Map(),family=new Map();
  const programs=new WeakMap(),cells=new WeakMap(),newBuds=[],watching=new Set();
  const grid=w.state.spatialGrid,atStart=w.births;
  let next=w.state.nextSoftBodyId,last=w.tick,admitted=0;
  for(const m of w.dispersal.motes)if(m.donor)frozen.set(donorState(m.donor).record.id,m.donor);
  function inspect(b){
    const g=plan(b);
    known.set(b.id,g);
    if(!g.cycle.length)return;
    check(validSource(b,w.rules),'Body ancestry');
    const o=b.observation,source=programParent(b,b.alleleSource?.frame);
    const r={id:b.id,parent:o.parent,donor:o.donor??null,born:o.tick,gen:b.generation,
      frame:b.alleleSource?.frame??null,source:source??null,origin:source==null?null:contribution(source,b),
      program:g,opening:size(b),priorOffspring:o.offspring,admission:w.tick===from?'resident':'newborn',
      journey:o.journey??null,trajectory:[point(w.tick,b)],returns:[],rolls:[],builds:[],children:[],seeds:[],death:null};
    rows.set(b.id,r);active.set(b,r);
  }
  function link(b){
    const {parent,donor,tick}=b.observation,frame=b.alleleSource?.frame;
    const supplier=programParent(b,frame),program=known.get(b.id);
    for(const id of new Set([parent,donor])){
      if(id==null)continue;
      const r=rows.get(id),relatives=family.get(id);
      if(!r&&!relatives)continue;
      const edge={id:b.id,born:tick,...contribution(id,b),parent,donor:donor??null,
        frame:frame??null,source:supplier??null};
      const transmitted=p=>supplier===id&&p.cycle.length>0&&same(p.cycle,program.cycle);
      // Both contributors can have an admitted child, but only one supplied
      // its program. An admission can occur after an ancestor disappears.
      if(tick>from&&relatives)for(const c of relatives){
        c.offspring.push(b.id);
        c.descendants.push({...edge,sameCycle:transmitted(c.program)});
      }
      if(!r)continue;
      const c={...edge,journey:b.observation.journey??null,program,sameCycle:transmitted(r.program),
        priorOffspring:b.observation.offspring,offspring:[],descendants:[]};
      r.children.push(c);
      if(!family.has(b.id))family.set(b.id,[]);
      family.get(b.id).push(c);
    }
  }
  for(const b of w.population)inspect(b);
  for(const b of w.population)link(b);

  function redirect(b,i){
    const r=active.get(b);
    check(r&&i===returnIndex(b.growthGenome.growthProgram)&&r.returns.at(-1)!==w.tick,'Unmatched return');
    r.returns.push(w.tick);
  }
  function roll(b,step,profile,p,u){
    const r=active.get(b);
    if(r)r.rolls.push([w.tick,step.site.id,p,u]);
  }
  function buy(b,site,cost){
    const r=active.get(b);
    if(!r)return;
    const program=b.maturation,roll=r.rolls.at(-1);
    check(program&&!programs.has(program)&&roll?.[0]===w.tick&&roll[1]===site.id&&roll[3]<roll[2],'Purchase mismatch');
    const after=preceding(r.returns,w.tick);
    const event={tick:w.tick,site:site.id,cost,after,redirectedNow:r.returns.at(-1)===w.tick,
      target:r.program.cycle[0]===site.id,planned:Math.round(cost/program.perCell),cells:[],cancelled:[]};
    programs.set(program,event);r.builds.push(event);
  }
  function bud(b,item,a,program){
    if(!active.has(b))return;
    // The first bud is attached before observeGrowthPurchase. Resolve
    // membership at the end of the tick using the exact program object.
    const p=a.point;
    const data={emerged:w.tick,mature:null,lost:null,role:tissueName(p),origin:p.policyOrigin,
      anchors:item.links.map(s=>s.p1.policyOrigin),light:0};
    cells.set(p,data);newBuds.push({b,p,program,data});
  }
  function mature(b,a){const t=cells.get(a.point);if(t)t.mature=w.tick}
  function blocked(b,item,reason){
    if(reason!=='blocked')programs.get(b.maturation)?.cancelled.push({tick:w.tick,reason,role:tissueName(item.point)});
  }
  function light(b,p,amount){const t=cells.get(p);if(t)t.light+=amount}
  function missing({b,p}){return w.living.get(b.id)!==b||p.detached||!b.massPoints.includes(p)}
  function settle(b,r){
    r.end={tick:w.tick,...size(b)};
    if(w.living.get(b.id)!==b)r.death=w.tick;
    for(const q of r.program.sites){
      const count=sum(r.builds,e=>e.site===q.id);
      check(count===(r.end.uses[q.id]??0)-(r.opening.uses[q.id]??0),'Paid site mismatch');
    }
  }
  function afterTick(){
    check(w.tick===++last,'Sample each tick');
    for(const t of watching){
      t.work.sample(w);
      if(missing(t)){
        t.data.lost=w.tick;t.data.work=t.work.summary().cells[0];watching.delete(t);
      }
    }
    for(const t of newBuds){
      const event=programs.get(t.program);
      if(!event)continue; // Payment predates the opening save.
      event.cells.push(t.data);
      if(missing(t)){t.data.lost=w.tick;continue}
      t.work=limbFunction(w,t.b,new Set([t.p]));watching.add(t);
    }
    newBuds.length=0;
    for(const [b,r] of active){
      r.trajectory.push(point(w.tick,b));
      if(w.living.get(b.id)!==b){settle(b,r);active.delete(b)}
    }
    while(next<w.state.nextSoftBodyId){
      const b=w.living.get(next++);
      check(b&&b.observation.tick===w.tick,'Missing admission');
      inspect(b);link(b);admitted++;
    }
  }
  function finish(){
    check(admitted===w.births-atStart&&last===w.tick,'Admission ledger');
    for(const [b,r] of active)settle(b,r);
    for(const t of watching)t.data.work=t.work.summary().cells[0];
    for(const m of w.dispersal.motes){
      if(m.kind!=='seed'||!m.journey)continue;
      const {parentBodyId:a,pollenParentId:b}=seedState(m);
      for(const id of [a,b])rows.get(id)?.seeds.push({parent:a,donor:b,role:id===a?'seed':'pollen',
        at:id===a?m.journey[3]:m.journey[0],formed:m.journey[3]});
    }
    for(const r of rows.values()){
      const ancestor=known.get(r.source)??(frozen.has(r.source)?plan(donorForCross(frozen.get(r.source)).genome):null);
      r.supplierProgram=ancestor;
      r.sameCycle=ancestor?same(ancestor.cycle,r.program.cycle):null;
      r.firstTarget=r.builds.find(e=>e.target&&e.after!==null)?.tick??null;
      for(const e of r.builds){
        check(e.cells[0]?.emerged===e.tick,'Missing first bud');
        e.unresolved=e.planned-e.cells.length-e.cancelled.length;
        check(e.unresolved>=0,'Material ledger');
      }
      for(const c of [...r.children,...r.seeds]){
        c.sinceFork=c.at!=null&&c.at>from;
        c.vsReturn=phase(c.at,r.returns[0]);c.vsTarget=phase(c.at,r.firstTarget);
        if(c.id!=null){
          c.alive=w.living.has(c.id);
          c.posthumous=r.death!=null&&c.born>r.death;
        }
      }
    }
    const list=[...rows.values()];
    return {seed:w.seed,scale:w.scale,rules:w.rules,from,to:w.tick,admitted,rows:list,
      summary:{active:list.length,newborn:sum(list,r=>r.admission==='newborn'),alive:active.size,
        returned:sum(list,r=>!!r.returns.length),returns:sum(list,r=>r.returns.length),
        purchases:sum(list,r=>r.builds.length),paidTargetAfterReturn:sum(list,r=>r.firstTarget!=null)}};
  }
  const hooks={observeGrowthReturn:redirect,observeGrowthPurchase:buy,observeGrowthRoll:roll,
    observeBud:bud,observeMature:mature,observeBudWait:blocked,renewalTrial:{light}};
  for(const k of Object.keys(hooks))check(!(k in grid),'Occupied hook '+k);
  for(const [k,v] of Object.entries(hooks))Object.defineProperty(grid,k,{value:v,configurable:true});
  return {afterTick,finish,dispose(){for(const k of Object.keys(hooks))delete grid[k]}};
}

export async function returnWork(w,{to}){
  check([165,166].includes(w.rules)&&Number.isSafeInteger(to)&&w.tick<to,'Expected R165 or R166 and a future tick');
  const {enableParallelFlow}=await import('./parallelFlow.mjs');
  const {enableParallelDrift}=await import('./parallelDrift.mjs');
  check(await enableParallelFlow(w)&&await enableParallelDrift(w,2),'Three workers required');
  const observer=createObserver(w),start=performance.now();
  try{
    const from=w.tick;
    while(w.tick<to){
      w.step();await w.fluid.settled();check(w.fluid.solver,'Lost WebGPU');
      observer.afterTick();
    }
    const r=observer.finish();
    r.ticksPerSecond=(to-from)*1000/(performance.now()-start);
    return r;
  }finally{observer.dispose()}
}
