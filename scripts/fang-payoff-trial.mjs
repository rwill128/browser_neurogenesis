// Follow one owner in separate copies of the same whole-world save. The
// trial never mutates the genome and never changes the cost to offspring.
import { startChrome } from './webgpu-world.mjs';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const [file,...args]=process.argv.slice(2);
const [seed,opening,duration,...ids]=args.map(Number);
if (!file || ![seed,opening,duration,...ids].every(Number.isSafeInteger) ||
    opening<0 || duration<1 || ids.some(id=>id<0))
  throw Error('Usage: node scripts/fang-payoff-trial.mjs SAVE.ngz SEED OPENING_TICK DURATION [ID ...]');
async function intervene(saved,{id,mode,until}){
  // Reload the same file for each control. Release workers, fields and
  // device resources from the previous trial before creating another.
  let w=saved;
  if(saved.trialStarted) {
    const {loadStream}=await import('./observatory/checkpoints.mjs');
    w=await loadStream((await fetch('resume')).body,undefined,{gpu:true});
    if (!w.fluid.solver || w.tick!==saved.startTick || w.seed!==saved.seed || w.rules!==saved.rules)
      throw Error('Cannot restore opening checkpoint');
  } else {
    saved.startTick=w.tick;
    saved.trialStarted=true;
  }
  try {
    const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Workers unavailable');
    return await run();
  } finally {
    if (mode!=='start') await w.dispose();
  }
  async function run() {
    const grid=w.state.spatialGrid;
    if(mode!=='start' && !w.trial) {
      const {kinReason}=await import('./full-sim/js/engine/kinRecognition.mjs');
      const {NodeType}=await import('./full-sim/js/classes/constants.js');
      const targets=id===null ? w.population : [w.living.get(id)];
      const census=new Map();
      const current=b=>[b.creatureEnergy,b.energyCostFromBaseNodes,b.energyGainedFromPredation,
        b.energyGainedFromPhotosynthesis,b.energyGainedFromEating];
      for (const b of targets) {
        if (!b) throw Error('Missing animal at opening '+id);
        if (b.massPoints.some(p=>p.nodeType===NodeType.PREDATOR && !p.thorn)) {
          census.set(b,{id:b.id,opening:current(b),last:w.tick,children:[],meals:[],loss:0});
        }
      }
      if (!census.size) throw Error('No feeding fang at opening');
      const focal=w.living.get(id);
      if(mode==='full') grid.fullFangBillAt=focal;
      const exchange=grid.observeExchange;
      function log(b,v,p,gain){
        const r=census.get(b);
        if (r) r.meals.push([w.tick,v.id,b.massPoints.indexOf(p),gain,kinReason(b,v)??null]);
      }
      grid.observeExchange=(b,v,gain,p,...rest)=>{
        exchange?.(b,v,gain,p,...rest);
        log(b,v,p,gain);
      };
      if (mode==='forfeit') grid.forfeitFangMeal=(b,v,p,q,gain)=>{
        if (b!==focal) return false;
        log(b,v,p,gain);
        return true;
      };
      grid.observeSelfStrike=(b,p,q,t,load,before,after,paid)=>{
        if (!p.thorn && census.has(b)) census.get(b).loss+=paid;
      };
      const byId=new Map([...census.values()].map(r=>[r.id,r]));
      const known=new Set(w.population.map(b=>b.id));
      w.trial={
        pose:focal && [focal.id,...current(focal),...focal.massPoints.map(p=>
          [p.nodeType,p.pos.x,p.pos.y,p.prevPos.x,p.prevPos.y,p.localReserve,p.fangExtension,p.fangBend])],
        sample(checkBirths){
          for (const [b,r] of census) if (w.living.has(b.id)) r.last=w.tick;
          if (!checkBirths) return;
          for (const b of w.population) if (!known.has(b.id)) {
            known.add(b.id);
            for (const parent of new Set([b.parentBodyId,b.pollenParentId])) {
              byId.get(parent)?.children.push([w.tick,b.id]);
            }
          }
        },
        results:()=>[...census].map(([b,r])=>({...r,final:current(b)})),
      };
    }
    while (w.tick<until) {
      const births=w.births;
      w.step();
      await w.fluid.settled();
      if (!w.fluid.solver) throw Error('Lost WebGPU');
      w.trial?.sample(births!==w.births);
    }
    return {tick:w.tick,pose:w.trial?.pose,rows:w.trial?.results()};
  }
}

// Without IDs, create and scan a new save. Any subsequent trial starts
// from that exact file, never from a reconstruction from the seed.
if (!ids.length) {
  const start=await startChrome({seed,scale:4,habitat:'tidelands',controller:'adaptive',rules:203},{intervene});
  try {
    await start.intervene({id:null,mode:'start',until:opening});
    await pipeline(start.stream(true),createWriteStream(file,{flags:'wx'}));
  } finally {await start.dispose()}
}
const host=await startChrome({resume:file},{intervene});
async function replay(id,mode) {
  const {tick,pose,rows}=await host.intervene({id,mode,until:opening+duration});
  const fingerprint=pose && createHash('sha256').update(JSON.stringify(pose)).digest('hex');
  console.log(JSON.stringify({seed,opening,tick,id,mode,fingerprint,rows}));
  return fingerprint;
}
try {
  assert.equal(host.seed,seed);
  assert.equal(host.rules,203);
  assert.equal(host.tick,opening);
  if (!ids.length) await replay(null,'scan');
  for (const id of ids) {
    const pose=await replay(id,'normal');
    assert(pose);
    for (const mode of ['full','forfeit']) assert.equal(await replay(id,mode),pose);
  }
} finally {await host.dispose()}
