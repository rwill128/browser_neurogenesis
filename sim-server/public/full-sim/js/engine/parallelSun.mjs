import { applyShadow, shadowFactor } from './canopy.mjs';
import { createSolarBudget } from './solarBudget.mjs';

// Each submission owns a whole canopy. All four claims from every leaf
// and strip must reach the same load array before any payout is computed.
let previous;
export function sampleSun({ width, height, stride, head, shapes, entries, input, output, count, competition, remaining, tick }, climate) {
  if (climate) climate.advance(tick);
  if (!previous || previous.width !== width || previous.height !== height)
    previous = { width, height, budget:createSolarBudget(width, height), count:0 };
  const { budget } = previous;
  budget.reset(previous.count, competition);
  for (let i = 0, k = 0; i < count; ++i, k += 3)
    budget.add(null, i, input[k], input[k+1], input[k+2]);
  previous.count = count;
  for (let i = 0, k = 0; i < count; ++i, k += 3) {
    output[k] = budget.collect(i);
    output[k+1] = shadowFactor(width, height, stride, head, shapes, entries, null, input[k], input[k+1], i);
    output[k+2] = climate ? climate.lightAt(input[k],input[k+1]) : NaN;
  }
  Atomics.store(remaining, 0, 0);
}

const shared = n => new Float64Array(new SharedArrayBuffer(n * 8));

export function solarPool(workers, pool, minimum = 512, climate) {
  const stats = { batches: 0, missed: 0, predicted: 0, used: 0 };
  const remaining = new Int32Array(new SharedArrayBuffer(4));
  // A late worker may still be reading the shared shadow bins. Use a
  // separate serial canopy rather than clearing any of those bins.
  let busyCanopy = false;
  function available(population, collectors = 0) {
    // Avoid repeatedly allocating two different sets of shadow bins
    // as folding strips cross the dispatch threshold in both directions.
    busyCanopy = collectors >= (busyCanopy ? minimum / 2 : minimum);
    return (population >= minimum || busyCanopy) && pool.stats.workers && !Atomics.load(remaining, 0);
  }

  function reserve(width, height, sources) {
    const index = new WeakMap();
    let input = shared(3 * 2048), output = shared(3 * 2048);
    let count = 0, competition, pending, ready, local, serial, last, slot, tick;
    function reset(n, limit) {
      count = 0;
      competition = limit;
      pending = ready = serial = false;
      last = slot = undefined;
    }
    function add(source, i, x, y, radius) {
      const k = i * 3;
      if (k >= input.length) {
        const larger = shared(2 * input.length);
        larger.set(input);
        input = larger;
      }
      input[k] = x;
      input[k+1] = y;
      input[k+2] = radius;
      index.set(source, i);
      count++;
    }
    function launch(n, stride, head, shapes, entries) {
      if (!count || !pool.stats.workers) return;
      if (output.length < input.length) output = shared(input.length);
      tick = climate?.tick;
      Atomics.store(remaining, 0, 1);
      try {
        workers[0].postMessage({ sun:true, width, height, count, competition, stride, tick,
          head, entries, shapes, input, output, remaining });
        pending = true;
        stats.batches++;
      } catch {
        pool.close();
      }
    }

    function published() {
      if (pending && !Atomics.load(remaining,0)) {
        pending = false;
        ready = true;
        stats.predicted += count;
      }
      return ready;
    }
    // A leaf asks about shade then capture. A strip uses the opposite
    // order. Share the identity lookup without writing onto live tissue.
    function locate(source) {
      if (source !== last) {
        last = source;
        slot = index.get(source);
        if (sources[slot] !== source) slot = undefined;
      }
      return slot;
    }
    function factor(source, x, y) {
      if (!published()) return;
      const i = locate(source);
      if (i !== undefined && input[3*i] === x && input[3*i+1] === y) return output[3*i+1];
    }
    // An owner may use these read-only rows only after all collectors
    // have made their claims and the local climate has been sampled.
    function snapshot(clock) {
      if (clock && clock === climate && tick === clock.tick && published())
        return { input, output, count, tick };
    }
    // The same pose determines canopy shading and the regional delay.
    // Reproduction can spend light before a leaf's turn, so multiply
    // these factors by the live resource value only at harvest.
    function incident(source, x, y, base, sky, clock) {
      if (clock !== climate || clock.tick !== tick || !published()) return;
      const i = locate(source);
      if (i === undefined) return;
      const k = i * 3;
      if (input[k] !== x || input[k+1] !== y || !(output[k+2] >= 0)) return;
      return base * output[k+2] * applyShadow(sky, output[k+1]);
    }
    function collect(source) {
      const i = locate(source);
      if (i === undefined) return 0;
      if (published()) {
        stats.used++;
        return output[3*i];
      }
      // An early arbitrary light query only needs the live shadow index.
      // Reconstruct all claims only if harvesting beats the worker.
      if (!serial) {
        if (pending) stats.missed++;
        pending = false;
        local ??= createSolarBudget(width,height);
        local.reset(local.count ?? 0, competition);
        for (let j = 0, k = 0; j < count; ++j, k += 3)
          local.add(null, j, input[k], input[k+1], input[k+2]);
        local.count = count;
        serial = true;
      }
      return local.collect(i);
    }
    return { reset, add, launch, factor, collect, incident:climate && incident, snapshot, locate };
  }
  return { available, reserve, stats };
}
