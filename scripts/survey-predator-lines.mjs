// Run once per treatment and seed with the ordinary CPU simulation. Include
// every admitted descendant, including animals that die before the census.
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import {NodeType as N} from '../sim-server/public/full-sim/js/classes/constants.js';

const [seed,rules,ticks=7200]=process.argv.slice(2).map(Number);
const arm=process.argv[5]??'normal';
if(!Number.isSafeInteger(seed)||![189,190].includes(rules)||!Number.isSafeInteger(ticks)||ticks<1||
    !['normal','no-self-pressure'].includes(arm))
  throw Error('Expected SEED 189|190 [ticks] [normal|no-self-pressure]');
const w=await createBasin({gpu:false,scale:4,habitat:'tidelands',controller:'adaptive',seed,rules});
const grid=w.state.spatialGrid,lines=new Map(),due=new Map();
// Counterfactual only. Suppress active pressing against the owner's
// surface, preserving occlusion, passive impacts and external pressure.
if(arm==='no-self-pressure')grid.omitBitePressure=(a,b)=>a===b;
const weapon=p=>p.nodeType===N.PREDATOR&&!p.thorn;
function admit(b){
  const parents=[b.parentBodyId,b.pollenParentId].filter(id=>id!=null&&id>=0);
  const line={id:b.id,born:w.tick,parents,armed:b.blueprintPoints.some(weapon),
    green:b.blueprintPoints.length===3&&b.blueprintPoints.filter(p=>p.nodeType===N.PHOTOSYNTHETIC).length>=2,
    prey:0,other:0,self:0,loss:0,targets:new Set(),children:[],meals:[]};
  lines.set(b.id,line);
  for(const id of new Set(parents))lines.get(id)?.children.push(b.id);
  if(!w.tick)return;
  for(const age of [600,1200,1800]){
    const t=w.tick+age;
    if(!due.has(t))due.set(t,[]);
    due.get(t).push(b.id);
  }
}
for(const b of w.population)admit(b);
let greenIncome=0,contacts=0,opens=0,embedded=0;
grid.observeExchange=(a,b,n)=>{
  const r=lines.get(a.id),q=lines.get(b.id);
  r.prey+=n;
  q.loss+=n;
  if(q.green)greenIncome+=n;
  if(r.parents.includes(q.id)||q.parents.includes(r.id)||r.parents.some(x=>q.parents.includes(x)))return;
  r.other+=n;
  r.targets.add(q.id);
};
grid.observeEmbeddedMeal=(a,b,p,q,n)=>{embedded+=n};
grid.observeLoad=(a,b,p,q,t,l)=>{contacts++;if(l?.cutWork>0)opens++};
grid.observeSelfStrike=(a,p,q,t,l,x,y,n)=>{if(!p.thorn)lines.get(a.id).self+=n};
function sample(id){
  const b=w.living.get(id),r=lines.get(id);
  if(!b)return;
  const age=w.tick-r.born;
  const lightAndFood=b.energyGainedFromPhotosynthesis+b.energyGainedFromEating;
  const prior=r.previous??{food:0,prey:0};
  const primary=r.prey-prior.prey>lightAndFood-prior.food;
  r.meals.push({age,prey:r.prey-prior.prey,food:lightAndFood-prior.food,
    outsideFamily:r.other-(prior.other??0),victimsToDate:r.targets.size});
  if(primary&&prior.primary) r.repeated=true;
  if(age===600){
    r.at600=true;
    r.early=primary;
    r.net=r.other-r.self-r.loss>lightAndFood;
  }
  if(age===1800)r.at1800=true;
  r.previous={food:lightAndFood,prey:r.prey,other:r.other,primary};
}
function report(){
  const rows=[...lines.values()],offspring=rows.filter(r=>r.born>0&&r.born+1800<=w.tick);
  const sum=k=>rows.reduce((s,r)=>s+r[k],0);
  const gains=w.state.globalEnergyGains;
  const food=w.population.reduce((s,b)=>s+b.energyGainedFromEating+b.energyGainedFromPhotosynthesis,
    gains.eating+gains.photosynthesis);
  const pred=w.population.reduce((s,b)=>s+b.energyGainedFromPredation,gains.predation);
  if(Math.abs(sum('prey')-pred)>1e-6)throw Error('Unmatched income');
  const cohort=rs=>({n:rs.length,at600:rs.filter(r=>r.at600).length,at1800:rs.filter(r=>r.at1800).length,
    primary:rs.filter(r=>r.early).length,repeated:rs.filter(r=>r.repeated).length,
    children:rs.filter(r=>r.children.some(id=>{const age=lines.get(id).born-r.born;return age>600&&age<=1800})).length});
  const best=rows.filter(r=>r.targets.size>=2).sort((a,b)=>b.other-a.other).slice(0,3)
    .map(r=>({id:r.id,born:r.born,other:r.other,victims:r.targets.size,children:r.children.length}));
  const repeated=offspring.filter(r=>r.repeated).map(r=>({id:r.id,born:r.born,meals:r.meals,
    alive:w.living.has(r.id),self:r.self,loss:r.loss,children:r.children.map(i=>{
      const c=lines.get(i);
      return {id:i,armed:c.armed,prey:c.prey,repeated:!!c.repeated};
    })}));
  console.log(JSON.stringify({seed,rules,arm,tick:w.tick,living:w.population.length,births:w.births,
    physics:w.state.instabilityTelemetry.totalPhysicsRemoved,armed:w.population.filter(b=>b.massPoints.some(weapon)).length,
    livingPrimary:w.population.filter(b=>b.energyGainedFromPredation>b.energyGainedFromEating+b.energyGainedFromPhotosynthesis).length,
    contacts,opens,greenIncome,embedded,pred,food,other:sum('other'),self:sum('self'),
    feeders:rows.filter(r=>r.prey>0).length,multiple:rows.filter(r=>r.targets.size>=2).length,
    all:cohort(offspring),fangs:cohort(offspring.filter(r=>r.armed)),net:cohort(offspring.filter(r=>r.net)),best,repeated}));
}
try{
  for(let t=1;t<=ticks;t++){
    const first=w.state.nextSoftBodyId;
    w.step();
    for(let id=first;id<w.state.nextSoftBodyId;id++){
      const b=w.living.get(id);
      if(b)admit(b);
    }
    for(const id of due.get(t)??[])sample(id);
    due.delete(t);
    if(t%1200===0||t===ticks)report();
  }
}finally{w.dispose()}
