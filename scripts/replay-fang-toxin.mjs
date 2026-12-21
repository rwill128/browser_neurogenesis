// node scripts/replay-fang-toxin.mjs WORLD.ngz [SCAN_TICKS] [FOLLOW_TICKS] [MIN_LOAD]
// Each eligible attacker contributes its first qualifying foreign exposure
// and first self-exposure separately. Every control is a fresh full world.
// Only binding at the named puncture is suppressed. Later hits, including
// later doses from that same cell, play through the ordinary physics.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { startChrome } from './webgpu-world.mjs';

async function track(w,{scan,follow,minimum,omit}){
  const { enableParallelFlow }=await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift }=await import('./observatory/parallelDrift.mjs');
  const { tissueActivity }=await import('./full-sim/js/classes/dyeChemistry.mjs');
  if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  const grid=w.state.spatialGrid, start=w.tick;
  const selected=new Set(), trials=[], watching=[];
  const count={external:0,self:0,doses:0,selfDoses:0};
  const matches=(a,b,f,q)=>w.tick===omit.tick && a.id===omit.attacker && b.id===omit.victim &&
    a.massPoints[omit.fang]===f && b.massPoints[omit.target]===q;
  const pose=b=>b.massPoints.map(p=>[p.pos.x,p.pos.y,p.prevPos.x,p.prevPos.y,p.localReserve]);
  let previous, neutralized=0;
  grid.omitFangToxin=(a,b,f,q)=>{
    previous=f.toxinLoad??0;
    if(!omit||!matches(a,b,f,q))return false;
    neutralized++;
    return true;
  };
  grid.observeFangToxin=(a,b,f,q,released,added)=>{
    if(w.tick>start+scan)return;
    if(a===b)count.selfDoses++;else count.doses++;
    const key=a.id+'/'+(a===b?'self':'external');
    if(omit ? !matches(a,b,f,q) : (added<minimum || selected.has(key)))return;
    selected.add(key);
    const exposure={tick:w.tick,attacker:a.id,victim:b.id,fang:a.massPoints.indexOf(f),target:b.massPoints.indexOf(q)};
    const opening={previous,stock:q.toxinStock,released,toxin:b.surfaceGenes.toxin,
      resistance:a.surfaceGenes.resistance,extension:f.fangExtension,edge:f.edgeWear,strain:f.rootStrain,
      energy:[a.creatureEnergy,b.creatureEnergy],pose:[pose(a),pose(b)],cursor:w.checkpoint.rng.getState()};
    const outcome={added,activity:tissueActivity(f),toothTicks:0,available:0,loadTicks:0,
      punctures:0,repeat:0,repeatedLoss:0,externalIntake:0,selfInjury:0};
    trials.push({exposure,opening,outcome});
    watching.push({a,b,f,exposure,opening,outcome});
  };
  function strike(a,b,f,q,tooth,load,before,after,paid){
    if(!(load?.penetration>0))return;
    if(w.tick<=start+scan){
      if(a===b)count.self++;else count.external++;
    }
    for(const item of watching){
      if(f!==item.f)continue;
      const {exposure,opening,outcome}=item,age=w.tick-exposure.tick;
      if(age===0){
        opening.hit={work:load.work,impulse:load.impulse,penetration:load.penetration,before,after,paid};
      }else if(age<=follow){
        outcome.punctures++;
        if(b===item.b){outcome.repeat++;outcome.repeatedLoss+=paid}
        if(a===b)outcome.selfInjury+=paid;else outcome.externalIntake+=paid;
      }
    }
  }
  grid.observeLoad=strike;
  grid.observeSelfStrike=(a,...rest)=>strike(a,a,...rest);
  const stop=(omit?.tick??(start+scan))+follow;
  while(w.tick<stop){
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver)throw Error('Lost WebGPU');
    for(const {a,b,f,exposure,outcome} of watching){
      const age=w.tick-exposure.tick;
      if(age<=0||age>follow)continue;
      if(w.living.get(a.id)===a && a.massPoints.includes(f) && !f.detached){
        outcome.toothTicks++;
        outcome.available+=tissueActivity(f);
        outcome.loadTicks+=f.toxinLoad??0;
      }
      if(age===follow){
        outcome.attackerSurvived=w.living.has(a.id);
        outcome.victimSurvived=w.living.has(b.id);
      }
    }
  }
  if(omit&&neutralized!==1)throw Error('Missing or repeated intervention');
  return {start,count,trials};
}

export async function replayFangToxin(resume,scan=360,follow=180,minimum=.05){
  if(!resume||![scan,follow].every(n=>Number.isSafeInteger(n)&&n>0)||!(minimum>0&&minimum<=1))
    throw Error('Expected WebGPU checkpoint, positive scan and observation windows, and a dose threshold in (0,1]');
  const run=async omit=>{
    const host=await startChrome({resume},{intervene:track});
    try{
      const {seed,rules,scale,habitat,controller,adapter}=host;
      assert.ok(rules>=153,'Use a checkpoint with contact defenses');
      return {seed,rules,scale,habitat,controller,adapter,...await host.intervene({scan,follow,minimum,omit})};
    }finally{await host.dispose()}
  };
  const {trials,...meta}=await run();
  const pairs=[];
  for(const {exposure,opening,outcome} of trials){
    const copy=await run(exposure);
    assert.equal(copy.trials.length,1);
    const [replay]=copy.trials;
    assert.ok(opening.hit);
    assert.deepEqual(replay.exposure,exposure);
    assert.deepEqual(replay.opening,opening,'Pose, reserves, mechanics or payment differ at the selected strike');
    assert.equal(replay.outcome.added,0);
    const {pose,...contact}=opening;
    pairs.push({exposure,contact,normal:outcome,neutralized:replay.outcome});
  }
  return {...meta,scan,follow,minimum,pairs};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,...args]=process.argv.slice(2);
  console.log(JSON.stringify(await replayFangToxin(file,...args.map(Number))));
}
