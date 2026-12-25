// Replay a naturally occurring encounter in two private Chrome worlds.
// Usage: node scripts/seed-pursuit.mjs [worldSeed bodyId decisionTick endTick]
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';

const [seed = 1321, id = 216, decision = 2532, end = 2800] = process.argv.slice(2).map(Number);
if (![seed,id,decision,end].every(n => Number.isSafeInteger(n) && n >= 0) || !decision || end < decision)
  throw Error('Expected a world seed, body ID, positive decision tick and ending tick.');

async function run(muted) {
  const host = await startChrome({seed,scale:4,habitat:'tidelands',controller:'adaptive',rules:215}, {
    async intervene(w,{id,decision,end,muted}) {
      const {enableParallelFlow} = await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift} = await import('./observatory/parallelDrift.mjs');
      const {NodeType} = await import('./full-sim/js/classes/constants.js');
      const {digestibility} = await import('./observatory/seedDiet.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2))
        throw Error('The comparison requires parallel flow and drift.');
      const grid = w.state.spatialGrid;
      let target, mouth, opening;
      const result = {muted, commands:0, firstBite:null, intake:0, byOriginalMouth:0, byFangs:0};
      function observe() {
        // Change only this individual's requested push toward this exact
        // seed. Preserve lookups, other motor inputs and real collisions.
        grid.observeFood = {
          sight(){}, tissue(){}, bite(){},
          seedCourse(b,p,m,v) {
            if (b.id !== id) return;
            if (!target && w.tick === decision) {
              mouth = p;
              target = m;
              opening = {id, tick:w.tick, mouth:b.massPoints.indexOf(p)+1, x:p.pos.x, y:p.pos.y,
                seedX:m.x, seedY:m.y, age:m.age, landed:m.landed, coat:m.coat,
                match:digestibility(b.dispersalGenes,m.coat), requested:[v.x,v.y]};
            }
            if (m !== target) return;
            result.commands++;
            if (muted) v.off = true;
          },
        };
        grid.observeSeedBite = (b,p,m,child,tick,amount) => {
          if (b.id !== id || m !== target) return;
          result.firstBite ??= tick;
          result.intake += amount;
          if (p === mouth) result.byOriginalMouth += amount;
          if (p.nodeType === NodeType.PREDATOR) result.byFangs += amount;
        };
      }
      while (w.tick < end) {
        if (w.tick === decision-1) observe();
        w.step();
        await w.fluid.settled();
        if (!w.fluid.solver) throw Error('WebGPU device lost.');
        if (w.tick === decision && !opening) throw Error('No seed targeted at this decision.');
      }
      return {opening,result};
    },
  });
  try { return await host.intervene({id,decision,end,muted}); }
  finally { await host.dispose(); }
}

const on = await run(false), off = await run(true);
assert.deepEqual(off.opening,on.opening,'Different opening encounters, cannot compare.');
console.log(JSON.stringify({seed,end,opening:on.opening,active:on.result,muted:off.result},null,2));
