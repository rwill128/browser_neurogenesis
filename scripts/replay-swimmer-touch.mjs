// Isolate one command on one material cell of the filmed swimmer. Each
// Chrome process reloads the original archive, using a fresh GPU context.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {mkdir,readFile, writeFile} from 'node:fs/promises';
import {startChrome} from './webgpu-world.mjs';
import {wrapDelta} from '../sim-server/public/full-sim/js/engine/topology.mjs';
async function probe(w,arm) {
  const {motorFlow}=await import('./full-sim/js/classes/motorFlow.mjs');
  const {lastTouch}=await import('./full-sim/js/classes/touchResponse.mjs');
  const {nearestImage}=await import('./full-sim/js/engine/topology.mjs');
  const config=(await import('./full-sim/js/config.js')).default;
  const site='locus/688/0', shot=15281;
  if(w.seed!==1339||w.rules!==168||w.scale!==12||w.controller!=='adaptive')throw Error('Wrong study world');
  const steps=async n=>{while(w.tick<n){w.step();await w.fluid.settled();if(!w.fluid.solver)throw Error('Lost GPU')}};
  if(arm==='warm'){
    if(w.tick!==15000)throw Error('Wrong start');
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('No parallel water');
    await steps(15244);
  }else if(w.tick!==shot-1)throw Error('Wrong fork tick');
  const b=w.living.get(4418),p=b.massPoints[0], bias=p.touchBias, grid=w.state.spatialGrid;
  const {NodeType}=await import('./full-sim/js/classes/constants.js');
  if(p.nodeType!==NodeType.SWIMMER||p.policyOrigin!==site||p.detached)throw Error('Missing motor');
  const motion=()=>{
    const now=lastTouch(p);
    return {tick:w.tick,command:p.currentExertionLevel,flow:{...motorFlow(p)},...(now?.tick===w.tick&&{sample:{...now}})};
  };
  if(arm==='warm'){
    const warm=[];
    while(w.tick<shot-1){
      if(p!==b.massPoints[0])throw Error('Opening motor moved');
      warm.push(motion()); await steps(w.tick+1);
    }
    return warm;
  }
  const recoil=[], strikes=[], frames=[], fresh=[];
  const inspect=()=>{
    const live=w.living.get(b.id)===b;
    if(!live)return {tick:w.tick,live};
    let mass=0,x=0,y=0;
    const root=b.massPoints[0].pos;
    for(const q of b.massPoints)if(!q.detached){
      mass+=q.mass; x+=nearestImage(q.pos.x,root.x,w.width)*q.mass;
      y+=nearestImage(q.pos.y,root.y,w.height)*q.mass;
    }
    const slot=b.massPoints.indexOf(p);
    const links=w.clasps.filter(r=>r.a===b.id||r.b===b.id).map(r=>({...r}));
    return {tick:w.tick,live,mass,x:x/mass,y:y/mass,slot,cells:b.massPoints.length,springs:b.springs.length,
      energy:b.creatureEnergy,capacity:b.currentMaxEnergy,light:b.energyGainedFromPhotosynthesis,
      food:b.energyGainedFromEating,bites:b.energyGainedFromPredation,swimCost:b.energyCostFromSwimmerNodes,
      offspring:b.observation.offspring,reproduction:b.reproductionEventsCompleted,grips:b.reefGrips,links,
      ...(slot>=0&&{...motion(),point:{x:p.pos.x,y:p.pos.y,r:p.radius,energy:p.localReserve,bias:p.touchBias,
        angle:p.swimmerActuation.angle,magnitude:p.swimmerActuation.magnitude,load:p.impactLoad,
        shell:p.shell,venom:p.venomLoad,activity:p.localPower}})};
  };
  const initial=inspect();
  for(const key of ['observeRecoil','observeStrike','observeFood','observeMotorContact'])
    if(key in grid)throw Error('Already observing '+key);
  let change;
  const hooks={
    observeMotorContact(body,q,other,base,touch,command){
      if(body===b&&q===p)fresh.push({tick:w.tick,other,base,touch,command,load:p.impactLoad,reef:!!p.reefContact,
        feeding:!!p.feedingContact,shell:p.shellHit!=null&&w.tick-p.shellHit<=1});
    },
    // This hook runs immediately after all actuator writes. It precedes
    // metabolism and integration. Do not alter any grip, spring, sensor,
    // actuator cooldown, gene, learned weight or controller state.
    observeFood:{sight(){},bite(){},genetic(body){
      if(body!==b||w.tick!==shot)return;
      const hit=lastTouch(p), cap=config.MAX_SWIMMER_OUTPUT_MAGNITUDE;
      if(change||hit?.tick!==shot||hit.command!==0||p.currentExertionLevel!==hit.command||
        p.swimmerActuation.magnitude!==cap*hit.command||!(hit.reference>0 && hit.without>0))throw Error('No matching contact');
      const delivered=arm==='shared'?hit.reference:arm==='without'?hit.without:hit.command;
      change={...hit,delivered,cap,at:b.creatureEnergy};
      if(arm!=='natural'){
        p.currentExertionLevel=delivered;
        p.swimmerActuation.magnitude=delivered*cap;
      }
    }},
    observeRecoil(body,q,x,y,angular,cx,cy,inverseMass,inverseInertia){
      if(body===b)recoil.push({tick:w.tick,focal:q===p,key:q.policyOrigin,x,y,angular,cx,cy,inverseMass,inverseInertia});
    },
    observeStrike(a,t,weapon,target,paid,before,after,potential){
      if(a===b||t===b)strikes.push({tick:w.tick,a:a.id,t:t.id,weapon:weapon.policyOrigin,target:target.policyOrigin,
        paid,before,after,potential});
    },
  };
  Object.assign(grid,hooks);
  try{
    while(w.tick<15383){
      await steps(w.tick+1);
      if(w.tick===shot){
        if(!change||p.currentExertionLevel!==change.delivered||p.swimmerActuation.magnitude!==change.cap*change.delivered)throw Error('Command not delivered');
        delete grid.observeFood;
      }
      if(p.touchBias!==bias)throw Error('Changed gene');
      frames.push(inspect());
    }
    return {arm,initial,change,frames,fresh,strikes,recoil};
  }finally{for(const k of Object.keys(hooks))delete grid[k]}
}
async function hash(host){
  const h=createHash('sha256');
  for await(const block of host.stream(false))h.update(block);
  return h.digest('hex');
}
const [resume,metadata,dir]=process.argv.slice(2);
if(!dir)throw Error('Usage: node scripts/replay-swimmer-touch.mjs tick-15000.ngz touch.json FRESH_DIRECTORY');
const data=JSON.parse(await readFile(metadata));
assert.equal(data.follow,4418);
assert.equal(data.touch,1);
assert.equal(data.seed,1339);
await mkdir(dir);
const output=file=>join(dir,file+'.json');
const film=new Map(data.samples.map(x=>[x.tick,x.touch]));
function checkFilm(rows){
  for(const f of rows){
    const observed=film.get(f.tick);
    assert.equal(f.command,observed.command,f.tick+' command');
    assert.deepEqual(f.flow,observed.flow,f.tick+' flow');
    assert.deepEqual(f.sample,observed.sample,f.tick+' sample');
  }
}
for(const arm of ['natural','shared','without']){
  const host=await startChrome({resume},{intervene:probe});
  try{
    console.log('Opening',arm,host.adapter,host.tick,host.bodyCount);
    const warm=await host.intervene('warm');
    checkFilm(warm);
    const pre=await hash(host);
    console.log('Fork',arm,pre);
    const result=await host.intervene(arm);
    checkFilm([result.initial]);
    if(arm==='natural')checkFilm(result.frames);
    const post=await hash(host);
    const row={pre,post,warm,...result};
    if(arm!=='natural'){
      const normal=JSON.parse(await readFile(output('natural')));
      assert.equal(pre,normal.pre);
      assert.deepEqual(JSON.parse(JSON.stringify(row.initial)),normal.initial);
      assert.deepEqual(JSON.parse(JSON.stringify(row.fresh[0])),normal.fresh[0]);
      row.gaps=row.frames.map((f,i)=>{
        const g=normal.frames[i];
        const offset=(p,q)=>Math.hypot(wrapDelta(p.x-q.x,host.width),wrapDelta(p.y-q.y,host.height));
        return {tick:f.tick,center:offset(f,g),motor:offset(f.point,g.point),energy:f.energy-g.energy};
      });
    }
    await writeFile(output(arm),JSON.stringify(row),{flag:'wx'});
    console.log(arm,post,row.change,row.frames[0].flow,row.gaps?.at(-1),row.frames.at(-1).energy);
  }finally{await host.dispose()}
}
