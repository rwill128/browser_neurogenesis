// node scripts/replay-thorn.mjs WORLD.ngz ID SPINE VICTIM TARGET TICK [BEFORE] [AFTER]
// Follow a selected spine in three complete worlds. The control runs
// change only the spine's insertion or the binding of its venom from the
// selected tick forward. All earlier wounds remain in effect.
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';

async function follow(w,{id,cell,victim,target,tick,before,after,mode}){
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  const {projectFang}=await import('./full-sim/js/engine/fangPass.mjs');
  const {default:config}=await import('./full-sim/js/config.js');
  const {localPower}=await import('./full-sim/js/classes/tissuePower.mjs');
  if (!await enableParallelFlow(w)||!await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
  const grid=w.state.spatialGrid, strikes=[],frames=[];
  let a,b,p,q,impact,opening,received=0,drain=0,others=0,first;
  const chosen=(body,point)=>w.tick>=tick && a===body && p===point;
  if(mode==='straight')grid.straightWeapon=chosen;
  if(mode==='dry')grid.omitVenom=(body,prey,point)=>chosen(body,point);
  grid.observeThorn=(body,prey,point,hit,tooth,load,coat,remaining,lost)=>{
    if(!chosen(body,point))return;
    const match=prey===b&&q===hit;
    if(match)drain+=lost;
    else others+=lost;
    const row={tick:w.tick,victim:prey.id,cell:prey.massPoints.indexOf(hit)+1,
      role:hit.nodeType,work:load.work,lost,coat,remaining,load:hit.venomLoad??0,stock:p.venomStock??0};
    strikes.push(row);
    if(match&&w.tick===tick)impact=row;
  };
  grid.observeVenom=(body,prey,point,hit,released,added)=>{
    if(chosen(body,point)&&prey===b&&hit===q)received+=added;
  };
  const at=(obj,i)=>obj?.massPoints[i-1];
  const pose=body=>body.massPoints.map(t=>[t.pos.x,t.pos.y,t.prevPos.x,t.prevPos.y,t.localReserve,t.venomLoad]);
  while(w.tick<tick+after){
    if(w.tick===tick-1){
      a=w.living.get(id);b=w.living.get(victim);
      p=at(a,cell);q=at(b,target);
      if(!p?.thorn||p.nodeType!==0||!q)throw Error('Check the one-based sites at the impact tick.');
      opening=[pose(a),pose(b),w.checkpoint.rng.getState()];
      first={angle:p.fangAngle,venom:p.venom,gen:a.generation,role:q.nodeType,links:[]};
      for(const s of a.springs){
        const other=s.p1===p?s.p2:s.p2===p?s.p1:null;
        if(other&&!other.detached&&!s.detached)first.links.push({site:a.massPoints.indexOf(other)+1,
          distance:Math.hypot(p.pos.x-other.pos.x,p.pos.y-other.pos.y),radii:p.radius+other.radius});
      }
    }
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver)throw Error('WebGPU lost');
    if(w.tick<tick-before)continue;
    const owner=w.living.get(id),prey=w.living.get(victim);
    const spine=owner&&(p??at(owner,cell)), dest=prey&&(q??at(prey,target));
    const frame={tick:w.tick,received,drain,others,alive:!!owner,surviving:!!prey,
      energy:prey?.creatureEnergy,harvest:prey?.energyGainedFromPhotosynthesis,food:prey?.energyGainedFromPredation};
    if(spine&&owner.massPoints.includes(spine)){
      const t=projectFang(owner,spine,config);
      const c=owner.getAveragePosition();
      Object.assign(frame,{cx:c.x,cy:c.y,x:spine.pos.x,y:spine.pos.y,r:spine.radius,
        dx:t?.ux,dy:t?.uy,reach:t?.length,stock:spine.venomStock??0});
    }
    if(dest&&prey.massPoints.includes(dest)){
      Object.assign(frame,{tx:dest.pos.x,ty:dest.pos.y,tr:dest.radius,
        power:localPower(dest),reserve:dest.localReserve,venom:dest.venomLoad??0});
    }
    frames.push(frame);
  }
  return {first,opening,strikes,frames,impact};
}
const [resume,...args]=process.argv.slice(2);
const [id,cell,victim,target,tick,before=60,after=120]=args.map(Number);
assert([id,cell,victim,target,tick,before,after].every(n=>Number.isSafeInteger(n)&&n>=0)&&cell&&target);
const settings={id,cell,victim,target,tick,before,after};
async function run(mode){
  const host=await startChrome({resume},{intervene:follow});
  try{
    assert(host.rules===154 && host.tick<tick && host.tick<=tick-before);
    return await host.intervene({...settings,mode});
  }finally{await host.dispose()}
}
const {opening,first,...normal}=await run('normal');
assert(normal.impact?.lost>0,'The thorn did not wound that cell');
const results={settings,first,normal};
for(const mode of ['dry','straight']){
  const {opening:other,first:pose,...outcome}=await run(mode);
  assert.deepEqual(other,opening);
  assert.deepEqual(pose,first);
  assert.deepEqual(outcome.frames.slice(0,before),normal.frames.slice(0,before));
  if(mode==='dry'){
    assert.equal(normal.impact.lost,outcome.impact.lost);
    assert.equal(normal.impact.stock,outcome.impact.stock);
    assert.equal(outcome.frames.at(-1).received,0);
  }
  results[mode]=outcome;
}
console.log(JSON.stringify(results));
