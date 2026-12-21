// Count depleted tissue in real worlds. Distinguish bodies that have
// paid a bite from bodies with no withdrawal observed during this run.
import { startChrome } from './webgpu-world.mjs';

async function sample(w, ticks) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { localPower } = await import('./full-sim/js/classes/tissuePower.mjs');
  const { motorFlow } = await import('./full-sim/js/classes/motorFlow.mjs');
  if (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w,2))) throw Error('Expected parallel workers');
  const bitten = new WeakSet(), seen = new WeakMap(), reports = [], samples = [];
  const first = w.population.length;
  let cells = 0, partial = 0, off = 0, motors = 0, reduced = 0, silent = 0;
  let unbitten = 0, restarts = 0, untouched = 0, maxError = 0, partialWork = 0, commands = 0;
  w.state.spatialGrid.observeStrike = (a,b,f,p,paid) => { if (paid > 0) bitten.add(b); };
  const start = performance.now();
  while (w.tick < ticks) {
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver) throw Error('Lost WebGPU');
    let count = 0, weak = 0, active = 0;
    for (const b of w.population) {
      let total = 0, defined = 0;
      const safe = !bitten.has(b);
      for (const p of b.massPoints) {
        if (p.localReserve !== undefined) {
          if (!(p.localReserve>=0 && Number.isFinite(p.localReserve))) throw Error('Invalid stock');
          total += p.localReserve;
          defined++;
        }
        const power = localPower(p);
        cells++; count++;
        if (!power) off++;
        if (power < 1) { partial++; weak++; }
        if (p.nodeType !== 5 && p.nodeType !== 7) continue;
        motors++;
        if (power < 1) reduced++;
        const fire = motorFlow(p);
        if (!power && (fire?.x || fire?.y)) throw Error('Active motor with no power');
        if (!safe) continue;
        untouched++;
        if (p.currentExertionLevel > .01) {
          commands++;
          if (power < 1) partialWork++;
        }
        if (!power) {
          silent++;
          if (!seen.has(p)) {
            const row = { id:b.id, cell:b.massPoints.indexOf(p)+1, type:p.nodeType, tick:w.tick,
              age:b.absoluteAgeTicks, level:p.currentExertionLevel, stock:b.creatureEnergy, size:b.massPoints.length,
              light:b.energyGainedFromPhotosynthesis, growth:b.growthEventsCompleted };
            seen.set(p,row);
            unbitten++;
            if (row.level > .01 && reports.length < 24) reports.push(row);
          }
        } else if (seen.has(p)) {
          const row = seen.get(p);
          row.restart = w.tick;
          restarts++;
          seen.delete(p);
        }
      }
      if (defined && w.rules >= 151) {
        const error = Math.abs(total-b.creatureEnergy);
        maxError = Math.max(maxError,error);
        if (error > 1e-7 || !Number.isFinite(error)) throw Error('Conservation failure at '+w.tick+' on '+b.id+': '+error);
      }
      if (b.massPoints.length > 1) active++;
    }
    if (w.tick % 600 === 0 || w.tick === ticks)
      samples.push({ tick:w.tick, living:w.population.length, multi:active, cells:count, weak, births:w.births, deaths:w.deaths });
  }
  return { scale:w.scale, seed:w.seed, rules:w.rules, ticks, first, maxError, cells, partial, off, motors, reduced,
    untouched, commands, partialWork, silent, unbitten, restarts, samples, reports, elapsed:(performance.now()-start)/1000 };
}
const [scale=8,seed=1321,ticks=2400,rules=151] = process.argv.slice(2).map(Number);
if (![scale,seed,ticks,rules].every(Number.isSafeInteger) || ticks < 1) throw Error('Expected scale, seed, ticks, rules');
const host = await startChrome({scale,seed,rules,controller:'adaptive',habitat:'archipelago'},{intervene:sample});
try { console.log(JSON.stringify(await host.intervene(ticks), null, 2)); }
finally { await host.dispose(); }
