// Replay a choice inside an intact population. Only change the selected
// animal's response genes and verify its opening state across the runs.
import assert from 'node:assert/strict';
import {startChrome} from './webgpu-world.mjs';

const [seed=1321,id=7,start=587,end=706] = process.argv.slice(2).map(Number);
if (![seed,id,start,end].every(n=>Number.isSafeInteger(n) && n>=0) || !start || end<start)
  throw Error('Expected a seed, an organism ID and a positive tick interval.');

async function replay(arm) {
  const host=await startChrome({seed,scale:4,habitat:'tidelands',rules:218,controller:'adaptive',
    planFloorEnabled:false},{
    async intervene(w,{arm,id,start,end}) {
      const {enableParallelFlow} = await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift} = await import('./observatory/parallelDrift.mjs');
      const {wrapDelta} = await import('./full-sim/js/engine/topology.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Missing workers.');
      const grid=w.state.spatialGrid;
      let actor, target, grain, cue, opening, first, particleIntake=0, seedIntake=0, preyIntake=0;
      grid.watchCourse=(b,m,t)=>{if(b===actor && w.tick===start) grain=t;};
      grid.watchPrey=(b,f,t)=>{if(b===actor && w.tick===start) target=t;};
      grid.watchAppetite=(b,r)=>{if(b===actor && w.tick===start) cue=r;};
      grid.observeFood={sight(){},bite(b,p,t,n){if(b===actor) particleIntake+=n;}};
      grid.observeSeedBite=(b,p,t,c,tick,n)=>{if(b===actor) seedIntake+=n;};
      grid.observeExchange=(b,t,n)=>{if(b===actor) preyIntake+=n;};
      function position() {
        const {x,y}=actor.getAveragePosition();
        const other=target && w.living.get(target.id)===target && target.getAveragePosition();
        const food=grain && !grain.isEaten && !grain.consumed && (grain.pos ?? grain);
        const distance=p=>p ? Math.hypot(wrapDelta(x-p.x,w.width),wrapDelta(y-p.y,w.height)) : null;
        return {tick:w.tick,x,y,energy:actor.creatureEnergy,preyDistance:distance(other),foodDistance:distance(food)};
      }
      while (w.tick<end) {
        if(w.tick===start-1) {
          actor=w.living.get(id);
          if(!actor?.motionGene) throw Error('Missing animal or rhythm.');
          opening={...position(),population:w.population.length,gene:{...actor.motionGene}};
          // .5 is zero response. Keep the original base bias and both bearings.
          if(arm!=='normal') actor.motionGene.hungerBias=.5;
          if(arm==='fixed') actor.motionGene.mealValue=actor.motionGene.preyExposure=.5;
        }
        w.step();
        await w.fluid.settled();
        if(!w.fluid.solver) throw Error('Lost WebGPU.');
        if(w.tick===start) {
          if(!cue) throw Error('No mixed command at the requested tick.');
          first={...position(),cue};
        }
        if(actor && w.living.get(id)!==actor) break;
      }
      return {arm,opening,first,final:w.living.get(id)===actor ? position() : null,
        particleIntake,seedIntake,preyIntake};
    }});
  try { return await host.intervene({arm,id,start,end}); }
  finally { await host.dispose(); }
}

const normal=await replay('normal');
for(const trial of [normal,await replay('noHunger'),await replay('fixed')]) {
  assert.deepEqual(trial.opening,normal.opening);
  assert.equal(trial.first.cue.preyId,normal.first.cue.preyId);
  console.log(JSON.stringify(trial));
}
