// Compare one naturally occurring encounter without creating, moving or
// changing any animals. Arguments: world seed, actor, neighbor, first
// decision to mute, final tick. Other encounters still affect both runs.
import assert from 'node:assert/strict';
import {startChrome} from './webgpu-world.mjs';

const [seed=1321, id=248, other=194, start=2405, end=3182] = process.argv.slice(2).map(Number);
if (![seed,id,other,start,end].every(x => Number.isSafeInteger(x) && x >= 0) ||
    id === other || !start || start > end)
  throw Error('Expected a seed, two different IDs and a positive tick interval.');

async function run(muted) {
  const host = await startChrome({seed,scale:4,habitat:'tidelands',rules:216,controller:'adaptive'}, {
    async intervene(w,{id,other,start,end,muted}) {
      const {enableParallelFlow} = await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift} = await import('./observatory/parallelDrift.mjs');
      const {wrapDelta} = await import('./full-sim/js/engine/topology.mjs');
      const {kinReason} = await import('./full-sim/js/engine/kinRecognition.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Missing workers.');
      // Independently measure the final pose, including ticks on which no
      // new command is issued or a different neighbor has taken precedence.
      function gap(a,b) {
        let d = Infinity;
        for (const p of a.massPoints) for (const q of b.massPoints) {
          if (p.detached || q.detached) continue;
          const dx = wrapDelta(q.pos.x-p.pos.x,w.width), dy = wrapDelta(q.pos.y-p.pos.y,w.height);
          d = Math.min(d,Math.hypot(dx,dy)-p.radius-q.radius);
        }
        return Math.max(0,d);
      }
      let opening, last, commands = 0, withinOne = 0, sampled = 0;
      const tail = [];
      w.state.spatialGrid.observeSpacing = {course(b,cue) {
        if (b.id !== id || cue.owner.id !== other || w.tick < start) return;
        opening ??= {tick:w.tick, population:w.population.length, id, other, generation:b.generation,
          kin:kinReason(b,cue.owner) ?? null, similar:cue.similar, weight:cue.weight,
          preferred:cue.preferred, gap:cue.gap, x:cue.x, y:cue.y};
        commands++;
        if (muted) cue.off = true;
      }};
      while (w.tick < end) {
        w.step();
        await w.fluid.settled();
        if (!w.fluid.solver) throw Error('Lost WebGPU.');
        if (w.tick < start) continue;
        if (!opening) throw Error('No matching command at the requested starting tick.');
        const a = w.living.get(id), b = w.living.get(other);
        if (!a || !b) break;
        const distance = gap(a,b);
        sampled++;
        if (Math.abs(distance-opening.preferred) <= 1) withinOne++;
        if (w.tick > end-120) tail.push(distance);
        last = {tick:w.tick,gap:distance,cells:a.massPoints.length};
      }
      return {opening,result:{muted,last,commands,sampled,withinOne,
        finalRange:tail.length ? [Math.min(...tail),Math.max(...tail)] : null}};
    },
  });
  try { return await host.intervene({id,other,start,end,muted}); }
  finally { await host.dispose(); }
}

const active = await run(false), muted = await run(true);
assert.deepEqual(active.opening,muted.opening,'The initial observations differed.');
console.log(JSON.stringify({seed,opening:active.opening,active:active.result,muted:muted.result},null,2));
