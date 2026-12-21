// node scripts/clasp-cohort.mjs SAVE TICKS > matched.jsonl
// Take every distinct pair whose active links have passed any energy at
// the starting tick. Rewind the whole world once per pair. Change only
// its exchange, including subsequent contacts between the same two IDs.
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';

async function experiment(w,{ticks,closed}) {
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
  const pairs=new Map(),subjects=new Map();
  const key=(a,b)=>Math.min(a,b)+'/'+Math.max(a,b);
  function individual(id) {
    if(subjects.has(id))return;
    const b=w.living.get(id);
    subjects.set(id,{b,born:b.observation.offspring,start:b.creatureEnergy,alive:0});
  }
  for(const r of w.clasps) {
    if(!(r.forward || r.backward))continue;
    const a=Math.min(r.a,r.b),b=Math.max(r.a,r.b),k=key(a,b);
    if(closed && k!==closed)continue;
    if(!pairs.has(k))pairs.set(k,{key:k,a,b,ab:0,ba:0,attached:0,cleanA:0,cleanB:0});
    individual(a);individual(b);
  }
  if(!pairs.size)throw Error('No eligible pair at this tick');
  const grid=w.state.spatialGrid;
  if(closed)grid.omitExchange=(a,b)=>key(a.id,b.id)===closed;
  grid.observeClasp=r=>{
    const p=pairs.get(key(r.a,r.b));
    if(!p)return;
    if(p.last!==w.tick){p.attached++;p.last=w.tick}
    const v=r.a===p.a?r.flow:-r.flow;
    if(v>0)p.ab+=v;else p.ba-=v;
    p.cleanA+=r.a===p.a?r.scrubA:r.scrubB;
    p.cleanB+=r.a===p.a?r.scrubB:r.scrubA;
  };
  for(let i=0;i<ticks;i++) {
    w.step();await w.fluid.settled();
    if(!w.fluid.solver)throw Error('WebGPU lost');
    for(const item of subjects.values())if(w.living.has(item.b.id))item.alive++;
  }
  function outcome(id) {
    const {b,born,start,alive}=subjects.get(id);
    return {id,parent:b.parentBodyId,root:b.lineageRootId,donor:b.pollenParentId,start,
      alive,end:w.living.has(id)?b.creatureEnergy:null,kids:b.observation.offspring-born};
  }
  return {seed:w.seed,scale:w.scale,from:w.tick-ticks,to:w.tick,n:w.population.length,births:w.births,
    deaths:w.deaths,closed,results:[...pairs.values()].map(p=>({...p,a:outcome(p.a),b:outcome(p.b)}))};
}

const [resume,duration]=process.argv.slice(2);
const ticks=Number(duration);
if(!resume || !Number.isSafeInteger(ticks) || ticks<=0)throw Error('Expected SAVE TICKS');
async function trial(closed) {
  const host=await startChrome({resume},{intervene:experiment});
  try {
    if(host.rules!==155)throw Error('Choose an R155 world');
    return await host.intervene({ticks,closed});
  } finally {await host.dispose()}
}
const natural=await trial(null);
console.log(JSON.stringify(natural));
for(const pair of natural.results) {
  const control=await trial(pair.key);
  const [row]=control.results;
  assert.equal(row.ab+row.ba,0);
  for(const k of ['a','b']) {
    assert.equal(pair[k].id,row[k].id);
    assert.equal(pair[k].start,row[k].start);
  }
  console.log(JSON.stringify(control));
}
