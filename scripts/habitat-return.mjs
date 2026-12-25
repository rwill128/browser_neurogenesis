// A paired replay in an intact population. The selected body still senses
// the fields in the control. Suppress only its habitat motor contribution.
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';

const [seed=1321,id=169,start=361,end=1001] = process.argv.slice(2).map(Number);
if (![seed,id,start,end].every(x=>Number.isSafeInteger(x) && x>=0) || !start || start>end)
  throw Error('Expected a seed, an organism ID and a positive tick interval.');

async function run(muted) {
  const host = await startChrome({seed,scale:4,habitat:'tidelands',rules:217,controller:'adaptive'}, {
    async intervene(w,{id,start,end,muted}) {
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Missing workers.');
      const grid = w.state.spatialGrid, fields = {};
      let opening, last, signal, food=0, prey=0, opposingFood=0, opposingPrey=0;
      grid.observeHabitat = {course(body,cue) {
        if (body.id!==id || w.tick<start) return;
        const {x,y} = body.getAveragePosition();
        opening ??= {tick:w.tick,id,generation:body.generation,x,y,population:w.population.length,
          energy:body.creatureEnergy,request:[cue.x,cue.y]};
        last = {tick:w.tick,x,y,energy:body.creatureEnergy};
        signal = cue;
        for (const key of ['sun','land','water']) {
          if (!cue[key]) continue;
          const value = cue[key].value, g = body.motionGene;
          const r = fields[key] ??= {target:g[key+'Target'],weight:g[key+'Weight'],
            firstTick:w.tick,initial:value,samples:0,withinFivePoints:0,tail:[]};
          r.samples++;
          r.lastTick = w.tick;
          r.final = value;
          if (Math.abs(r.target-value)<=.05) r.withinFivePoints++;
          if (w.tick>end-120) r.tail.push(value);
        }
        if (muted) cue.off = true;
      }};
      grid.watchCourse = (body,p,q,v) => {
        if (body.id!==id || !signal || !v || !(v.x || v.y)) return;
        food++;
        if (v.x*signal.x+v.y*signal.y<0) opposingFood++;
      };
      grid.watchPrey = (body,f,other,p,v) => {
        if (body.id!==id || !signal || !v || !(v.x || v.y)) return;
        prey++;
        if (v.x*signal.x+v.y*signal.y<0) opposingPrey++;
      };
      while (w.tick<end) {
        signal = null;
        w.step();
        await w.fluid.settled();
        if (!w.fluid.solver) throw Error('Lost WebGPU.');
        if (w.tick===start && !opening) throw Error('No habitat sample at the requested starting tick.');
        if (w.tick>=start && !w.living.has(id)) break;
      }
      for (const r of Object.values(fields)) {
        r.tailSamples = r.tail.length;
        r.finalRange = r.tail.length ? [Math.min(...r.tail),Math.max(...r.tail)] : null;
        delete r.tail;
      }
      return {opening,run:{last,alive:w.living.has(id),fields,food,opposingFood,prey,opposingPrey}};
    },
  });
  try { return await host.intervene({id,start,end,muted}); }
  finally { await host.dispose(); }
}

const active = await run(false), muted = await run(true);
assert.deepEqual(active.opening,muted.opening,'Different starting conditions.');
console.log(JSON.stringify({seed,opening:active.opening,active:active.run,muted:muted.run},null,2));
