// Isolate water + dissolved transport on real 4x inputs. No population
// evolves during measurement. This is not a whole-world tick rate.
import { startChrome } from './webgpu-world.mjs';
import { launchFeatures } from '../sim-server/public/observatory/worldFeatures.mjs';

async function compare(world) {
  const { createFlow } = await import('./observatory/flow.mjs');
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { TRANSPORT_INTERVAL } = await import('./observatory/solute.mjs');
  const source = world.fluid, size = source.size, cells = size * size;
  const block = 32, warmupPairs = 2, pairs = 12;
  const step = async () => { world.step(); await source.settled(); };
  for (let i = 0; i < block; i++) await step();

  // Both water workers start on the same physical snapshot. Only the
  // dye-enabled worker receives initial RGB or subsequent pigmentation.
  async function open(dyes) {
    const fluid = await createFlow({ ...source.config, DYES_ENABLED:dyes });
    if (!fluid.solver) throw Error('Hardware WebGPU required');
    fluid.setViscosityField(source.viscosityField);
    if (source.reefDrag) fluid.reefDrag = source.reefDrag;
    for (const channel of ['Vx','Vy',...(dyes ? ['densityR','densityG','densityB'] : [])])
      fluid[channel].set(source[channel]);
    if (!await enableParallelFlow({fluid})) throw Error('Missing parallel water worker');
    return { fluid, stock:world.state.nutrientField.slice(), trace:source.foodTrace.slice(), tick:world.tick, tape:[] };
  }
  const on = await open(true), off = await open(false);
  try {
    // Record the merged, post-tissue input exactly at dispatch, including
    // currents and rock wake. Retain even zero-velocity sites in both arms.
    let deposits = 0, pigmented = 0;
    const solve = source.step;
    source.step = function(tick) {
      const full = source.pendingInputs();
      const compact = new Float32Array(3 * full.length/8);
      for (let i=0, j=0; i<full.length; i+=8, j+=3) {
        compact[j] = full[i];
        compact[j+1] = full[i+1];
        compact[j+2] = full[i+2];
        deposits++;
        if (full[i+3] !== 1 || full[i+4] || full[i+5] || full[i+6]) pigmented++;
      }
      on.tape.push(full);
      off.tape.push(compact);
      return solve.call(source,tick);
    };
    try {
      for (let i=0; i<block; i++) await step();
    } finally {
      delete source.step;
    }
    if (!deposits || on.tape.length !== block) throw Error('Incomplete water input capture');
    async function run(arm) {
      const {fluid, stock, trace, tape} = arm;
      const solver = fluid.solver, q = solver.inputs;
      const start = performance.now();
      for (const rows of tape) {
        // Ensure the real sparse queue is sized and indexed before copying
        // premerged rows. Advance publishes to its worker and awaits readback.
        for (let i=0; i<rows.length; i+=q.stride) q.offset(rows[i]);
        q.data.set(rows);
        fluid.step(++arm.tick);
        if (arm.tick % TRANSPORT_INTERVAL === 0) fluid.carry(stock, trace);
        await fluid.settled();
      }
      const elapsed = performance.now() - start;
      if (!solver.worker || solver.closed || solver.serial !== solver.published || fluid.solver !== solver)
        throw Error('Missing water publication');
      return elapsed / block;
    }
    // The 2- and 5-plane shaders can round differently on Metal. Report
    // the final accumulated error after every timed and warmup iteration.
    const relativeL2 = {};
    function comparePlane(a,b,label) {
      if (a.length !== b.length) throw Error('Mismatched ' + label);
      let error = 0, energy = 0;
      for (let i=0; i<a.length; i++) {
        error += (a[i]-b[i])**2;
        energy += a[i]**2;
      }
      relativeL2[label] = Math.sqrt(error / energy);
      if (!(relativeL2[label] < 1e-4))
        throw Error('Empty, non-finite or divergent ' + label + ' error ' + relativeL2[label]);
    }
    const samples = [];
    for (let i = -warmupPairs; i < pairs; i++) {
      let onMs, offMs;
      if (i % 2) { offMs = await run(off); onMs = await run(on); }
      else { onMs = await run(on); offMs = await run(off); }
      if (i >= 0) samples.push({onMs,offMs,savedMs:onMs-offMs,cutPercent:100*(1-offMs/onMs)});
    }
    for (const axis of ['Vx','Vy']) comparePlane(on.fluid[axis], off.fluid[axis], axis);
    for (const name of ['stock','trace']) comparePlane(on[name], off[name], name);
    const dyes = ['densityR','densityG','densityB'];
    if (dyes.some(key => off.fluid[key].some(Boolean)) || !dyes.some(key => on.fluid[key].some(Boolean)))
      throw Error('Expected dye only in the enabled control');
    const median = key => {
      const a = samples.map(p => p[key]).sort((a,b) => a-b);
      return (a[pairs/2-1] + a[pairs/2]) / 2;
    };
    return {
      seed:world.seed, habitat:world.habitat, scale:world.scale, size, captureTicks:[world.tick-block+1,world.tick],
      deposits, pigmented, relativeL2, resourceInterval:TRANSPORT_INTERVAL, block, warmupPairs, pairs,
      readbackBytesPerWaterStep:{on:20*cells, off:8*cells},
      median:Object.fromEntries(['onMs','offMs','savedMs','cutPercent'].map(k => [k,median(k)])),
      fasterOffPairs:samples.filter(p => p.savedMs>0).length, samples,
    };
  } finally {
    on.fluid.dispose();
    off.fluid.dispose();
  }
}

const host = await startChrome({
  seed:1467904446, habitat:'archipelago', scale:4, controller:'genetic', spawnEyes:false,
  planFloorEnabled:true, ...launchFeatures(true),
}, { intervene:compare });
try {
  console.log(JSON.stringify({adapter:host.adapter, ...await host.intervene()}, null, 2));
} finally {
  await host.dispose();
}
