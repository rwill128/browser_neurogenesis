// Instrumented correctness check. Use bench-restored-worlds.mjs for timings.
// Both branches run parallel water, sensing and particle drift. The control
// only disables worker integration of the spring meshes.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';
import { CURRENT_RULES, DEFAULT_SCALE, browserScales } from '../sim-server/public/observatory/dimensions.mjs';

// Playwright sends this whole function to the private world.
async function exercise(world, { mesh, ticks }) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { loadStream, saveStream } = await import('./observatory/checkpoints.mjs');
  const { SoftBody } = await import('./full-sim/js/classes/SoftBody.js');
  const { NodeType } = await import('./full-sim/js/classes/constants.js');
  const { motorFlow } = await import('./full-sim/js/classes/motorFlow.mjs');
  const { default: config } = await import('./full-sim/js/config.js');

  const { packLiveView } = await import('./observatory/viewPacket.mjs');

  function census(w) {
    let cells=0, links=0, energy=0, x=0, y=0, px=0, py=0;
    for (const body of w.population) {
      cells += body.massPoints.length;
      links += body.springs.length;
      energy += body.creatureEnergy;
      for (const p of body.massPoints) {
        x += p.pos.x; y += p.pos.y; px += p.prevPos.x; py += p.prevPos.y;
      }
    }
    if (![x,y,px,py,energy].every(Number.isFinite)) throw Error('Invalid motion or energy at tick '+w.tick);
    return {tick:w.tick, living:w.population.length, cells, links, energy, x, y, px, py};
  }

  const original = SoftBody.prototype._performPhysicalUpdates;
  const counts = () => ({ bodies:0, powered:0, jets:0, swimmers:0, exhaust:0 });
  const all = counts(), accepted = { ...counts(), reusedPowered:0, resumedPowered:0 };
  async function run(w, count) {
    if (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w,2)))
      throw Error('Cannot start all three workers');
    if (!mesh) config.PARALLEL_MESH = false;
    const stats = w.state.drift.cells.stats;
    // Read the outlet actually deposited into water, after the command,
    // clipping, terrain and tissue gates. Having a motor alone is insufficient.
    SoftBody.prototype._performPhysicalUpdates = function(...args) {
      const before = stats.meshBodies ?? 0, reused = stats.meshReused ?? 0, resumed = stats.meshResumed ?? 0;
      const result = original.apply(this,args);
      const used = (stats.meshBodies ?? 0) > before;
      all.bodies++;
      if (used) accepted.bodies++;
      let active = false;
      for (const p of this.massPoints) {
        const jet = p.nodeType === NodeType.JET;
        if (!jet && p.nodeType !== NodeType.SWIMMER) continue;
        const out = motorFlow(p);
        if (!out || !Number.isFinite(out.x + out.y)) throw Error('Missing or invalid motor wake');
        if (!out.x && !out.y) continue;
        const key = jet ? 'jets' : 'swimmers', magnitude = Math.hypot(out.x,out.y);
        all[key]++;
        all.exhaust += magnitude;
        if (used) { accepted[key]++; accepted.exhaust += magnitude; }
        active = true;
      }
      if (active) all.powered++;
      if (active && used) {
        accepted.powered++;
        if (stats.meshReused > reused) accepted.reusedPowered++;
        if (stats.meshResumed > resumed) accepted.resumedPowered++;
      }
      return result;
    };
    // The normal live view installs recoil and bite observers. Exercise
    // these for the entire run, including the first tick after reload.
    await packLiveView(w,null);
    const start = w.tick, prior = w.state.instabilityTelemetry;
    const physics = prior?.totalPhysicsRemoved ?? 0, unknown = prior?.totalUnknownRemoved ?? 0;
    try {
      for (let i=1; i<=count; i++) {
        w.step();
        await w.fluid.settled();
        const solver = w.fluid.solver;
        if (w.tick !== start+i || !solver?.worker || solver.closed || w.state.drift.stats.workers !== 2)
          throw Error('Worker loss or incomplete step at tick '+w.tick);
        census(w);
      }
    } finally {
      SoftBody.prototype._performPhysicalUpdates = original;
    }
    const t = w.state.instabilityTelemetry;
    return { ...stats, physicsRemovals:(t?.totalPhysicsRemoved ?? 0)-physics,
      unknownRemovals:(t?.totalUnknownRemoved ?? 0)-unknown };
  }

  const start = census(world);
  const first = await run(world,ticks);
  const mid = census(world);
  const restored = await loadStream(saveStream(world));
  try {
    world.dispose();
    if (JSON.stringify(census(restored)) !== JSON.stringify(mid)) throw Error('Reload changed the motion census');
    const second = await run(restored,ticks);
    return { start, mid, end:census(restored), all, accepted, first, second };
  } finally {
    restored.dispose();
  }
}

const { values, positionals } = parseArgs({ allowPositionals:true, options:{
  seed:{type:'string'}, scale:{type:'string'}, ticks:{type:'string'},
}});
const seed=Number(values.seed ?? 1321), scale=Number(values.scale ?? DEFAULT_SCALE), ticks=Number(values.ticks ?? 60);
if (!Number.isSafeInteger(ticks) || ticks < 2 || !Number.isSafeInteger(seed) || seed<0 || seed>0xffffffff ||
    !browserScales('tidelands').includes(scale) || positionals.length>1 ||
    (positionals.length && (values.seed !== undefined || values.scale !== undefined)))
  throw Error('Usage: node scripts/check-worker-motion.mjs [WORLD.ngz | --seed 1321 --scale 8] [--ticks 60] (ticks per side of save)');
const options = positionals.length ? {resume:positionals[0]} :
  {seed,scale,habitat:'tidelands',controller:'adaptive',rules:CURRENT_RULES};
const report = {};
for (const mesh of [false,true]) {
  const w = await startChrome(options,{intervene:exercise});
  try {
    report[mesh?'worker':'control'] = await w.intervene({mesh,ticks});
  } finally {
    await w.dispose();
  }
}
console.log(JSON.stringify(report,null,2));
const {control,worker} = report;
if (JSON.stringify(control.start) !== JSON.stringify(worker.start) || control.accepted.bodies)
  throw Error('Invalid control run');
if (worker.accepted.bodies !== (worker.first.meshBodies ?? 0)+(worker.second.meshBodies ?? 0) ||
    !worker.accepted.powered || !worker.second.meshReused || !worker.second.meshResumed)
  throw Error('Did not verify powered integration and resident mesh reuse across ticks after reload');
