// Cumulative census in ordinary 4× Adaptive Tidelands. A sighting and
// a sampled thrust command on one tick show opportunity, not pursuit.
// "Other" and "multiple" exclude parent, offspring and shared parents
// (including pollen). A lodged tooth can earn many receipts from one victim.
import {pathToFileURL} from 'node:url';
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import {NodeType as N,EyeTargetType} from '../sim-server/public/full-sim/js/classes/constants.js';
import {strength} from '../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import {NODE_EVALUATED} from '../sim-server/public/full-sim/js/classes/gripLatch.mjs';

export function observeEncounters(w,arm='normal'){
  const grid=w.state.spatialGrid,lines=new Map();
  const hooks=['observeFood','observeLoad','observeSelfStrike','observeExchange','omitLocalSight','omitFoldSense','additiveFold'];
  if(w.tick!==0 || hooks.some(k=>k in grid))throw Error('Expected a fresh unobserved world');
  if(arm==='no-sight'||arm==='neither')grid.omitLocalSight=true;
  if(arm==='no-fold'||arm==='neither')grid.omitFoldSense=true;
  if(arm==='additive')grid.additiveFold=true;

  const fang=p=>p.nodeType===N.PREDATOR&&!p.thorn&&!p.detached;
  const eye=p=>p.nodeType===N.EYE&&p.eyeTargetType===EyeTargetType.FOREIGN_BODY_POINT&&!p.detached;
  const motor=p=>!p.detached&&(p.nodeType===N.JET||p.nodeType===N.SWIMMER);
  function admit(b){
    const parents=new Set([b.parentBodyId,b.pollenParentId].filter(i=>i!=null&&i>=0));
    const bornArmed=b.massPoints.some(fang);
    const trio=bornArmed&&b.massPoints.some(eye)&&b.massPoints.some(motor);
    lines.set(b.id,{id:b.id,born:w.tick,parents:[...parents],children:[],bornArmed,bornTrio:trio,
      green:b.blueprintPoints.length===3&&b.blueprintPoints.filter(p=>p.nodeType===N.PHOTOSYNTHETIC).length>=2,
      armed:bornArmed,trio,saw:0,decisions:0,contacts:0,prey:0,other:0,self:0,victims:new Set()});
    for(const id of parents)lines.get(id)?.children.push(b.id);
  }
  for(const b of w.population)admit(b);

  // Read only after the normal sensor pass and controller decision. Count
  // body-ticks, once regardless of the number of transmitting eyes or jets.
  grid.observeFood={sight(){},bite(){},genetic(b){
    if(!b.numPredatorNodes||!b.massPoints.some(fang))return;
    const r=lines.get(b.id);
    r.armed=true;
    if(!b.massPoints.some(eye)||!b.massPoints.some(motor))return;
    r.trio=true;
    if(!b.massPoints.some(p=>eye(p)&&strength(p)>0))return;
    r.saw++;
    if(b.massPoints.some(p=>motor(p)&&(p.__actuationEvaluatedThisTick&NODE_EVALUATED)))r.decisions++;
  }};
  let greenIncome=0;
  grid.observeLoad=a=>{const r=lines.get(a.id);r.armed=true;r.contacts++};
  grid.observeSelfStrike=(a,p,q,t,l,x,y,n)=>{if(!p.thorn){const r=lines.get(a.id);r.armed=true;r.self+=n}};
  grid.observeExchange=(a,b,n)=>{
    const r=lines.get(a.id),q=lines.get(b.id);
    r.armed=true;
    r.prey+=n;
    if(q.green)greenIncome+=n;
    if(r.parents.includes(q.id)||q.parents.includes(r.id)||r.parents.some(i=>q.parents.includes(i)))return;
    r.other+=n;
    r.victims.add(b.id);
  };
  function cohort(rows){
    const count=f=>rows.filter(f).length,sum=k=>rows.reduce((s,r)=>s+r[k],0);
    return {n:rows.length,trio:count(r=>r.trio),saw:count(r=>r.saw),decided:count(r=>r.decisions),
      sightTicks:sum('saw'),decisionTicks:sum('decisions'),contact:count(r=>r.contacts),fed:count(r=>r.prey),
      prey:sum('prey'),self:sum('self'),other:sum('other'),nonkin:count(r=>r.other),
      multiple:count(r=>r.victims.size>=2),parents:count(r=>r.children.length),
      multipleParents:count(r=>r.victims.size>=2&&r.children.length),
      multipleWithFeedingChild:count(r=>r.victims.size>=2&&r.children.some(i=>lines.get(i).other>0))};
  }
  function report(){
    const rows=[...lines.values()],armed=rows.filter(r=>r.armed),born=rows.filter(r=>r.born&&r.bornArmed);
    const gains=w.state.globalEnergyGains;
    const gross=(key,removed)=>w.population.reduce((s,b)=>s+b[key],removed);
    const light=gross('energyGainedFromPhotosynthesis',gains.photosynthesis);
    const food=gross('energyGainedFromEating',gains.eating);
    const pred=gross('energyGainedFromPredation',gains.predation);
    const all=cohort(armed);
    if(!(Math.abs(pred-all.prey)<1e-6)||rows.length!==w.births+founders)throw Error('Unmatched intake or births');
    const best=armed.filter(r=>r.victims.size>=2).sort((a,b)=>b.other-a.other).slice(0,3)
      .map(r=>({id:r.id,born:r.born,decisions:r.decisions,other:r.other,self:r.self,victims:[...r.victims],children:[...r.children]}));
    return {seed:w.seed,rules:w.rules,arm,tick:w.tick,founders,births:w.births,living:w.population.length,
      physics:w.state.instabilityTelemetry.totalPhysicsRemoved,light,food,pred,greenIncome,all,
      fangBirths:cohort(born),trioBirths:born.filter(r=>r.bornTrio).length,
      withDecision:cohort(armed.filter(r=>r.decisions)),best};
  }
  const founders=lines.size;

  function step(){
    const first=w.state.nextSoftBodyId;
    w.step();
    for(let id=first;id<w.state.nextSoftBodyId;id++){
      const b=w.living.get(id);
      if(b)admit(b);
    }
  }
  function close(){
    for(const k of hooks)delete grid[k];
  }
  return {step,report,close};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [seed,rules,ticks=7200]=process.argv.slice(2).map(Number);
  const arm=process.argv[5]??'normal';
  if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||![190,191].includes(rules)||!(Number.isSafeInteger(ticks)&&ticks>0)||
    !['normal','no-sight','no-fold','neither','additive'].includes(arm)||(rules===190&&arm!=='normal'))
    throw Error('Expected SEED 190|191 [ticks] [normal|no-sight|no-fold|neither|additive], 190 supports normal only');
  const w=await createBasin({seed,rules,scale:4,controller:'adaptive',habitat:'tidelands',gpu:false});

  try{
    const study=observeEncounters(w,arm);
    for(let t=1;t<=ticks;t++){
      study.step();
      if(t%1200===0||t===ticks)console.log(JSON.stringify(study.report()));
    }
  }finally{w.dispose()}
}
