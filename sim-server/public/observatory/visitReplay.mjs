// Compare a return address with existing, consecutive attempts. The only
// experimental state belongs to opening residents, never their offspring.
import {SoftBody} from '../full-sim/js/classes/SoftBody.js';
import {geometry,inheritedScale} from './siteReplay.mjs';
import {limbFunction} from './limbFunction.mjs';
import {tissueName} from './tissues.mjs';
import {seedState} from './seed-state.mjs';

export const modes=['ordinary','budget','once','burst','spaced','return'];
const ok=(value,msg)=>{if(!value)throw Error(msg)};
const sum=(xs,get)=>xs.reduce((n,x)=>n+Number(get(x)),0);
let running=false;

// A proposed inherited address refers to a stable site, not to a mutable
// instruction index. Any ambiguity or broken run of GROWs leaves it dormant.
// This pilot uses the immediate predecessor to keep competition pairwise.
export function returnIndex(p,target){
  if(!target||!p?.length)return null;
  const i=p.findIndex(q=>q.op==='GROW'&&q.site?.id===target),last=p.length-1;
  if(i<0||i>=last||p.slice(i+1).some(q=>q.op!=='GROW'||q.site?.id===target))return null;
  return i;
}
export function selectPair(b){
  const s=b.growthProgramState,p=b.growthGenome?.growthProgram;
  if(s?.halted)return 'halted';
  if(!p||p.length<2||p.at(-1).op!=='GROW'||p.at(-2).op!=='GROW')return 'notAdjacent';
  if(!p.every(q=>['GROW','WAIT','INC','DEC'].includes(q.op)))return 'branch';
  const i=p.length-2,a=p[i],z=p[i+1],ip=s?.ip??0;
  if((a.attempts??1)!==1)return 'alreadyExtended';
  if(returnIndex(p,a.site?.id)!==i||!z.site?.id||p.some(q=>q!==z&&q.site?.id===z.site.id))return 'ambiguous';
  if(ip>=i&&s?.growRemaining)return 'partial';
  return {i,ip,group:ip>i?'passed':'before',early:a.site.id,last:z.site.id};
}

function site(b,q){
  return {id:q.site.id,rate:q.chanceScale??1,start:b.growthProgramState?.siteUses?.get(q.site.id)??0,
    calls:0,low:0,draws:0,hazard:0,chance:0,placement:0,price:0,cap:0,paid:0,cost:0,
    firstCall:null,firstDraw:null,firstBuy:null,events:[],buds:[]};
}
function ledger(b){
  return [b.growthSuppressedByEnergy,b.growthSuppressedByChanceRoll,b.growthSuppressedByPlacement,
    b.growthSuppressedByNoCapacity,b.growthEventsCompleted,b.totalGrowthEnergySpent];
}
function enroll(w){
  const active=new Map(),rows=new Map(),excluded={};
  for(const b of w.population){
    const pair=selectPair(b);
    if(typeof pair==='string'){excluded[pair]=(excluded[pair]??0)+1;continue}
    const plan=b.growthGenome.growthProgram;
    const opening={...pair,startTick:w.tick,id:b.id,born:b.observation.tick,age:b.absoluteAgeTicks,
      region:b.observation.regionId,energy:b.creatureEnergy,shape:geometry(b),previous:b.observation.offspring,
      priorCalls:b.growthProgramState?.opCounts?.GROW??0};
    const row={opening,early:site(b,plan[pair.i]),last:site(b,plan[pair.i+1]),
      returns:0,retries:0,repeatPaid:0,firstChange:null,firstRetry:null,firstTerminal:null,
      firstAction:null,actionCount:0,onsetWait:0,children:[],death:null,final:null};
    rows.set(b.id,row);
    active.set(b,{row,before:ledger(b),plan:JSON.stringify(plan)});
  }
  return {active,rows,excluded};
}

function allowReturn(mode,row,cap){
  switch(mode){
    case 'once':case 'burst':return !row.returns;
    case 'spaced':return row.retries<cap&&!row.repeatPaid;
    case 'return':return true;
    default:return false;
  }
}
function role(id,b,from){
  const {parent,donor,journey:j}=b.observation;
  if(donor==null)return 'direct';
  const tick=id===parent?j?.[3]:j?.[0];
  return tick==null?'unknown':tick<=from?'earlier':id===parent?'seed':'pollen';
}
function finish(b,{row,before,plan},tick,alive){
  const change=ledger(b).map((x,i)=>x-before[i]);
  ok(JSON.stringify(b.growthGenome.growthProgram)===plan,'Heritable modification');
  for(const q of [row.early,row.last]){
    ok((b.growthProgramState?.siteUses?.get(q.id)??0)===q.start+q.paid,'Paid ledger');
    ok(q.calls===q.low+q.draws&&q.draws===q.chance+q.events.length,'Roll ledger');
  }
  ok(row.early.paid+row.last.paid<=change[4],'Payment ledger');
  const calls=(b.growthProgramState?.opCounts?.GROW??0)-row.opening.priorCalls;
  ok(calls>=row.early.calls+row.last.calls,'Program count');
  row.total={calls,paid:change[4],spent:change[5],through:tick};
  if(alive)row.final=geometry(b);
  else row.death=tick;
}

export async function replayVisits(w,{mode,ticks,cap=512,parallel=true,focus}){
  ok(!running&&[163,164].includes(w.rules)&&modes.includes(mode),'Unsupported replay');
  ok(Number.isSafeInteger(ticks)&&ticks>0&&Number.isSafeInteger(cap)&&cap>=2&&cap<=512,'Ticks or cap');
  ok(!w.population.length||w.population[0] instanceof SoftBody,'Mismatched engine');
  if(parallel){
    const {enableParallelFlow}=await import('./parallelFlow.mjs');
    const {enableParallelDrift}=await import('./parallelDrift.mjs');
    ok(await enableParallelFlow(w)&&await enableParallelDrift(w,2),'Three workers required');
  }
  const grid=w.state.spatialGrid,proto=SoftBody.prototype;
  const execute=proto._executeGrowthProgramStep,attempt=proto._attemptGrowthStep;
  const {rows,active,excluded}=enroll(w),from=w.tick,children=new Map();
  if(focus)ok(mode==='once'&&rows.get(focus.id)?.opening.group==='passed'&&
    Number.isSafeInteger(focus.tick)&&focus.tick>from&&focus.tick<=from+ticks,
    'Choose a single previously passed site and a tick inside the replay');
  const owners=new WeakMap(),cells=new WeakMap(),attached=[],watched=new Set();
  let next=w.state.nextSoftBodyId,pending=null;
  function dispatch(genome,ratio){
    const t=active.get(this);
    if(!t)return execute.call(this,genome,ratio);
    const r=t.row,{i,early}=r.opening;
    // Reuse an actual dispatch. The earlier site has one attempt, so
    // control falls back to the original terminal instruction afterwards.
    if(focus && this.id===focus.id && w.tick===focus.tick){
      const s=this.growthProgramState;
      ok(s?.ip===i+1&&!s.growRemaining,'Focal site was not ready');
      s.ip=i;
      r.returns++;
      r.firstChange=w.tick;
    }
    const ix=this.growthProgramState?.ip??0;
    const atEarly=ix===i,repeat=atEarly&&r.returns>0;
    const extend=atEarly&&((mode==='budget'&&!repeat)||(mode==='burst'&&repeat));
    // Change this disposable interpreter input only. The normal executor
    // spends each attempt and clears the remaining budget on payment.
    let input=genome;
    if(extend){
      const p=genome.growthProgram.slice();
      p[i]={...p[i],attempts:cap};
      input={...genome,growthProgram:p};
    }
    const step=execute.call(this,input,ratio);
    if(ix<i)return step;
    if(!step.allowGrowth){
      if(step.reason==='before_onset')r.onsetWait++;
      return step;
    }
    ok(!pending&&t.lastTick!==w.tick,'Two growth actions in one tick');
    t.lastTick=w.tick;
    const q=atEarly?r.early:r.last;
    ok(step.site?.id===q.id&&step.growPatch.chanceScale===q.rate,'Unexpected site');
    r.actionCount++;r.firstAction??=w.tick;
    q.calls++;q.firstCall??=w.tick;
    if(repeat){r.firstRetry??=w.tick;r.retries++}
    if(extend)r.firstChange??=w.tick;
    if(!atEarly){
      r.firstTerminal??=w.tick;
      if(!focus&&allowReturn(mode,r,cap)){
        const s=this.growthProgramState;
        ok(!s.growRemaining&&s.ip===i+1&&returnIndex(genome.growthProgram,early)===i,'Illegal return');
        // Terminal GROW ran once. Only the next eligible dispatch changes.
        s.ip=i;
        r.returns++;r.firstChange??=w.tick;
      }
    }
    pending={body:this,q,r,repeat,before:ledger(this),tick:w.tick,age:this.absoluteAgeTicks,ratio};
    return step;
  }
  function roll(body,step,profile,p,u){
    if(!pending)return;
    const x=pending;
    ok(x.body===body&&x.q.id===step.site?.id&&!x.draw&&x.ratio>=profile.minEnergyRatioToGrow,'Roll mismatch');
    x.draw={p,u};x.q.draws++;x.q.hazard+=p;x.q.firstDraw??=w.tick;
  }
  function advance(dt,field){
    const value=attempt.call(this,dt,field);
    if(!pending)return value;
    const x=pending;pending=null;
    const {body,q,r,before,draw,tick,age,ratio,repeat}=x;
    ok(body===this,'Unexpected active growth');
    const d=ledger(body).map((v,i)=>v-before[i]);
    ok(d.slice(0,5).reduce((s,t)=>s+t,0)===1,'Missing outcome');
    const code=['price','chance','placement','cap','paid'][d.indexOf(1)];
    if(!draw){
      ok(code==='price','Unfunded attempt reached placement');
      q.low++;
    }else{
      ok((draw.u>=draw.p)===(code==='chance'),'Roll outcome');
      q[code]++;
      if(code!=='chance')q.events.push({tick,age,ratio,repeat,...draw,code,spent:d[5]});
      if(code==='paid'){
        ok(d[5]>0&&owners.get(body.maturation)?.tick===tick,'Missing purchase');
        q.firstBuy??=tick;q.cost+=d[5];
        if(repeat)r.repeatPaid++;
      }
    }
    return value;
  }
  function bud(body,item,a,program){
    const x=owners.get(program)??pending;
    if(!x)return;
    ok(x.body===body,'Bud owner');
    if(!owners.has(program))owners.set(program,{body,q:x.q,tick:x.tick});
    const p=a.point;
    const record={paidAt:x.tick,tick:w.tick,role:tissueName(p),origin:p.policyOrigin,
      mature:null,lost:null,light:0};
    x.q.buds.push(record);cells.set(p,record);attached.push({body,p,record});
  }
  function mature(body,a){
    const record=cells.get(a.point);if(record)record.mature=w.tick;
  }
  function light(body,p,amount){
    const record=cells.get(p);if(record)record.light+=amount;
  }
  function observe(){
    const absent=t=>t.p.detached||w.living.get(t.body.id)!==t.body||!t.body.massPoints.includes(t.p);
    for(const t of watched){
      t.measure.sample(w);
      if(absent(t)){
        t.record.lost=w.tick;t.record.work=t.measure.summary().cells[0];watched.delete(t);
      }
    }
    for(const t of attached){
      if(absent(t)){t.record.lost=w.tick;continue}
      t.measure=limbFunction(w,t.body,new Set([t.p]));watched.add(t);
    }
    attached.length=0;
    for(const [b,t] of active)if(w.living.get(b.id)!==b){finish(b,t,w.tick,false);active.delete(b)}
    while(next<w.state.nextSoftBodyId){
      const b=w.living.get(next++);
      ok(b,'Missing admission');
      const {parent,donor,journey}=b.observation;
      for(const id of new Set([parent,donor])){
        if(id==null)continue;
        children.get(id)?.push(b.id);
        const r=rows.get(id);
        if(!r)continue;
        if(!children.has(b.id))children.set(b.id,[]);
        r.children.push({id:b.id,tick:w.tick,role:role(id,b,from),parent,donor,
          release:journey?.[0]??null,fertilized:journey?.[3]??null,
          early:inheritedScale(b,id,r.early.id,w.rules),last:inheritedScale(b,id,r.last.id,w.rules),
          offspring:children.get(b.id)});
      }
    }
  }
  const hooks={observeBud:bud,observeMature:mature,observeGrowthRoll:roll,renewalTrial:{light}};
  for(const key in hooks)ok(!(key in grid),'Observer already present');
  ok(!running,'Already running');
  const start=performance.now();
  running=true;
  try{
    for(const [key,value] of Object.entries(hooks))Object.defineProperty(grid,key,{value,configurable:true});
    proto._executeGrowthProgramStep=dispatch;
    proto._attemptGrowthStep=advance;
    for(let t=0;t<ticks;t++){
      w.step();
      if(parallel){await w.fluid.settled();ok(w.fluid.solver,'GPU lost')}
      ok(!pending,'Interrupted growth');
      observe();
    }
  }finally{
    proto._executeGrowthProgramStep=execute;proto._attemptGrowthStep=attempt;
    for(const key in hooks)delete grid[key];
    running=false;
  }
  const elapsedMs=performance.now()-start;
  for(const [b,t] of active)finish(b,t,w.tick,true);
  for(const t of watched)t.record.work=t.measure.summary().cells[0];
  const cohort=[...rows.values()];
  if(focus)ok(rows.get(focus.id).firstRetry===focus.tick,'No eligible focal dispatch at the chosen tick');
  for(const r of cohort){
    for(const c of r.children)c.alive=w.living.has(c.id);
    if(mode==='burst'||mode==='spaced')ok(r.retries<=cap&&r.repeatPaid<=1,'Exceeded treatment budget');
  }
  const dormant=[];
  for(const m of w.dispersal.motes)if(m.kind==='seed'&&m.journey){
    const {parentBodyId:parent,pollenParentId:donor}=seedState(m);
    if(rows.has(parent)||rows.has(donor))dormant.push({parent,donor,release:m.journey[0],fertilized:m.journey[3]});
  }
  return {seed:w.seed,scale:w.scale,rules:w.rules,from,to:w.tick,mode,cap,elapsedMs,...(focus&&{focus}),
    ticksPerSecond:ticks*1000/elapsedMs,excluded,rows:cohort,dormant,
    summary:{n:rows.size,passed:sum(cohort,r=>r.opening.group==='passed'),changed:sum(cohort,r=>r.firstChange!==null),
      retried:sum(cohort,r=>r.retries>0),early:sum(cohort,r=>r.early.paid),last:sum(cohort,r=>r.last.paid),
      alive:active.size}};
}
