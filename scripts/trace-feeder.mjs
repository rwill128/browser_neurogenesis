// Replay a chosen animal in the CPU census. The intervention lasts only
// for this animal's lifetime and leaves both parents and the genome alone.
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import {TRIAL} from '../sim-server/public/full-sim/js/classes/trialControl.mjs';
import {observeEncounters} from './survey-encounters.mjs';

const [seed,id,ticks]=process.argv.slice(2,5).map(Number);
const arm=process.argv[5];
if(![seed,id,ticks].every(n=>Number.isSafeInteger(n)&&n>=0)||seed>0xffffffff||!ticks||!['normal','muted'].includes(arm))
  throw Error('Expected SEED ID TICKS normal|muted');

const w=await createBasin({seed,rules:191,scale:4,controller:'adaptive',habitat:'tidelands',gpu:false});
try {
  const census=observeEncounters(w);
  const grid=w.state.spatialGrid;
  const exchange=grid.observeExchange,strike=grid.observeSelfStrike;
  const meals=new Map(),children=[];
  let subject,born,died,self=0,received=0;
  grid.observeExchange=(a,b,n)=>{
    exchange(a,b,n);
    if(b===subject)received+=n;
    if(a!==subject)return;
    let meal=meals.get(b.id);
    if(!meal)meals.set(b.id,meal={id:b.id,first:w.tick,energy:0});
    meal.last=w.tick;
    meal.energy+=n;
  };
  grid.observeSelfStrike=(a,p,q,t,l,x,y,n)=>{
    strike(a,p,q,t,l,x,y,n);
    if(a===subject&&!p.thorn)self+=n;
  };
  for(let i=0;i<ticks;i++){
    if(!subject && (subject=w.living.get(id))){
      born=w.tick;
      if(arm==='muted')subject[TRIAL]={muteTissueRay:true};
    }
    const first=w.state.nextSoftBodyId;
    census.step();
    if(subject && !died && !w.living.has(id))died=w.tick;
    for(let j=first;j<w.state.nextSoftBodyId;j++){
      const child=w.living.get(j);
      if(child && (child.parentBodyId===id||child.pollenParentId===id))children.push({id:j,tick:w.tick});
    }
    if(subject && (w.tick%600===0||w.tick===ticks||died===w.tick)){
      const q=census.report();
      console.log(JSON.stringify({seed,id,arm,tick:w.tick,born,died,parents:[subject.parentBodyId,subject.pollenParentId],
        light:subject.energyGainedFromPhotosynthesis,food:subject.energyGainedFromEating,
        prey:subject.energyGainedFromPredation,self,received,meals:[...meals.values()],children,
        physics:q.physics,totalPrey:q.pred,births:q.births}));
    }
  }
  if(!subject)throw Error('No subject before final tick');
} finally {w.dispose()}
