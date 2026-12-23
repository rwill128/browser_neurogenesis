// Replay an animal's first sighting in ordinary WebGPU Tidelands. In the
// second copy only that animal's local response to body eyes is muted.
// Preserve all other optics, inherited and learned controls, and neighbors.
import {startChrome} from './webgpu-world.mjs';
import assert from 'node:assert/strict';

async function follow(w,{id,muted,ticks}) {
  const {TRIAL}=await import('./full-sim/js/classes/trialControl.mjs');
  const {strength}=await import('./full-sim/js/classes/eyeResponses.mjs');
  const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
  const {default:config}=await import('./full-sim/js/config.js');
  const {NodeType:N,EyeTargetType:E}=await import('./full-sim/js/classes/constants.js');
  const grid=w.state.spatialGrid;
  const gap=(p,q)=>Math.hypot(wrapDelta(q.x-p.x,w.width),wrapDelta(q.y-p.y,w.height));
  let first,subject,contact,paid=0,other=0,seen=0,signals=0,loss=0;
  const path=[];
  const images=new WeakMap();
  grid.observeFood={sight(){},bite(){},tissue(b,eye,target){
    if(b===subject)images.set(eye,target);
  },genetic(b){
    if(b!==subject)return;
    for(const p of b.massPoints){
      if(p.detached||p.nodeType!==N.EYE||p.eyeTargetType!==E.FOREIGN_BODY_POINT||!(strength(p)>0))continue;
      seen++;
      if(first)continue;
      // Match the actual observed cell. Its owner may already have moved.
      const d=p.nearestTargetMagnitude*config.EYE_DETECTION_RADIUS;
      const cell=images.get(p);
      const owner=cell&&w.population.find(q=>q!==b && q.massPoints.includes(cell));
      first={tick:w.tick,eye:b.massPoints.indexOf(p)+1,signal:strength(p),
        target:owner?.id??null,distance:d};
    }
  }};
  grid.observeLocalMotor=(a,p,sight)=>{if(subject===a&&sight)signals++};
  grid.observeLoad=(a,b)=>{if(subject===a&&b.id===first?.target)contact??=w.tick};
  grid.observeExchange=(a,b,n)=>{
    if(a===subject){if(b.id===first?.target)paid+=n;else other+=n;}
  };
  grid.observeSelfStrike=(a,p,q,t,l,x,y,n)=>{if(subject===a&&!p.thorn)loss+=n};
  for(let i=0;i<ticks;i++){
    if(!subject && (subject=w.living.get(id)) && muted)subject[TRIAL]={muteTissueRay:true};
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver)throw Error('Device lost');
    if(!subject)continue;
    if(!w.living.has(id))break;
    if(!first)continue;
    const center=subject.getAveragePosition(),target=w.living.get(first.target);
    let clearance=Infinity;
    if(target)for(const p of subject.massPoints)if(p.nodeType===N.PREDATOR&&!p.thorn&&!p.detached)
      for(const q of target.massPoints)if(!q.detached)clearance=Math.min(clearance,gap(p.pos,q.pos)-p.radius-q.radius);
    path.push({tick:w.tick,x:center.x,y:center.y,clearance:Number.isFinite(clearance)?clearance:null});
  }
  if(!subject||first?.target==null)throw Error('No unique first sighting for #'+id);
  return {muted,id,first,contact,paid,other,signals,seen,loss,path};
}

const [seed,ticks,...ids]=process.argv.slice(2).map(Number);
if(!ids.length||!Number.isSafeInteger(ticks)||ticks<=0||![seed,...ids].every(n=>Number.isSafeInteger(n)&&n>=0))
  throw Error('Expected SEED TICKS ID [ID...]');
for(const id of ids){
  const pair=[];
  for(const muted of [false,true]){
    const h=await startChrome({seed,scale:4,habitat:'tidelands',rules:191,controller:'adaptive'},{intervene:follow});
    try{pair.push(await h.intervene({id,ticks,muted}));}finally{await h.dispose()}
  }
  const [live,muted]=pair;
  assert.deepEqual(live.first,muted.first,'the first sighting changed before intervention');
  const summary=[];
  for(const [i,p] of live.path.entries()){
    const q=muted.path[i];
    if(!q)break;
    assert.equal(p.tick,q.tick);
    if(i%60===0)summary.push({tick:p.tick,gap:p.clearance,muted:q.clearance});
  }
  console.log(JSON.stringify({seed,ticks,id,summary,live,muted}));
}
