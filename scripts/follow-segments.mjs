// Continue a private WebGPU checkpoint. Track direct descent, reporting
// pollen crosses separately. Measure the living structure at each census.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';

async function follow(w,{until,ids}) {
  const { tissueName }=await import('./observatory/tissues.mjs');
  const { segmentRank }=await import('./observatory/segmentView.mjs');
  const { looseIntake }=await import('./full-sim/js/classes/fringeForecast.mjs');
  const { MAX_SECTIONS }=await import('./full-sim/js/engine/segmentPlan.mjs');
  const mouths=b=>b.massPoints.filter(p=>!p.detached && tissueName(p)==='Mouth').length;
  const signature=b=>[segmentRank(b,'segmented'),mouths(b)].join('/');
  if (!w.familyStudy) {
    const { enableParallelFlow }=await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift }=await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w)||!await enableParallelDrift(w,2)) throw Error('Worker setup failed');
    const example=w.living.get(ids[0]);
    if (!example || !segmentRank(example,'segmented') || ids.some(id=>!w.living.has(id)))
      throw Error('Choose living IDs and a segmented first animal.');
    w.familyStudy={ids:new Set(ids),target:signature(example),births:0,crosses:0};
  }
  const f=w.familyStudy;
  const events=[];
  while (w.tick<until) {
    const first=w.state.nextSoftBodyId;
    w.step();
    await w.fluid.settled();
    for (let id=first;id<w.state.nextSoftBodyId;id++) {
      const b=w.living.get(id);
      if (!b || !f.ids.has(b.parentBodyId) && !f.ids.has(b.pollenParentId)) continue;
      if (b.pollenParentId!=null) {f.crosses++;continue;}
      f.ids.add(id);
      f.births++;
      events.push({tick:w.tick,id,parent:b.parentBodyId,change:b.observation.change});
    }
  }
  const line=w.population.filter(b=>f.ids.has(b.id));
  return {tick:w.tick,population:w.population.length,segmented:w.population.filter(b=>segmentRank(b,'segmented')).length,
    alive:line.length,matchingCounts:line.filter(b=>signature(b)===f.target).length,
    births:f.births,crosses:f.crosses,physics:w.state.instabilityTelemetry.totalPhysicsRemoved,events,
    animals:line.map(b=>{
      const rank=segmentRank(b,'segmented');
      return {id:b.id,gen:b.generation,axis:Math.floor(rank/(MAX_SECTIONS+1)),pairs:rank%(MAX_SECTIONS+1),
        mouths:mouths(b),eating:b.energyGainedFromEating,particles:looseIntake(b),light:b.energyGainedFromPhotosynthesis};
    })};
}

const {values}=parseArgs({options:{resume:{type:'string'},ids:{type:'string'},ticks:{type:'string'}}});
const ids=values.ids?.split(',').map(Number), ticks=values.ticks?.split(',').map(Number);
if (!values.resume || !ids || !ticks || [...ids,...ticks].some(n=>!Number.isSafeInteger(n)||n<0))
  throw Error('Specify --resume FILE.ngz --ids 482,515 --ticks 12000,14000,16000');
const world=await startChrome({resume:values.resume},{intervene:follow});
try {
  let previous=world.tick-1;
  for (const until of ticks) {
    if (until<=previous) throw Error('Supply increasing absolute ticks at or after the checkpoint.');
    console.log(JSON.stringify(await world.intervene({until,ids})));
    previous=until;
  }
} finally {await world.dispose();}
