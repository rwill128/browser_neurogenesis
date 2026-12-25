import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

// Real 4× openings. Keep the default fast suite independent of Chrome.
// The same tests can exercise the serial solver with BASIN_TEST_LAND=1.
const gpu = process.env.BASIN_TEST_WEBGPU === '1';
const skip = !gpu && process.env.BASIN_TEST_LAND !== '1' && 'Set BASIN_TEST_WEBGPU=1 or BASIN_TEST_LAND=1.';

async function encounter(w, {base, gpu, mode, food}) {
  const {groundAt} = await import(base+'full-sim/js/engine/land.mjs');
  const {preyTrial} = await import(base+'observatory/preyTrial.mjs');
  if (gpu) {
    const {enableParallelFlow} = await import(base+'observatory/parallelFlow.mjs');
    const {enableParallelDrift} = await import(base+'observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Workers unavailable');
  }
  const grid = w.state.spatialGrid, hunter = w.living.get(food ? 83 : 13);
  const target = food ? null : w.living.get(163);
  const dry = p => groundAt(w.fluid,p.pos.x,p.pos.y) === 1;
  const start = food ? 136 : 0, end = food ? 276 : 300;
  const trial = food ? null : preyTrial(w,13,163,mode);
  let grain, mouth, key, age, paid = 0, requests = 0, opening, center, cost;
  if (food) {
    // Silence only this animal's response to one disk from its first
    // observation in the chosen interval. Other grains remain attractive.
    grid.observeFood = {
      sight(){}, tissue(){},
      course(b,m,p,v) {
        if (b !== hunter || w.tick <= start) return;
        if (w.tick === start+1) {
          grain = p;
          mouth = m;
          key = p.walkKey;
          age = p.walkAge;
          opening = [key,age,b.massPoints.indexOf(m),m.pos.x,m.pos.y,p.pos.x,p.pos.y,v.x,v.y];
        }
        if (p !== grain || p.walkKey !== key || p.walkAge < age) return;
        requests++;
        if (mode === 'off') v.off = true;
      },
      bite(b,m,p,n) {
        if (b === hunter && p === grain && m === mouth && p.walkKey === key && p.walkAge >= age) paid += n;
      },
    };
  } else {
    const course = grid.observePrey.course;
    grid.observePrey.course = (b,cue) => {
      if (b === hunter && cue.owner === target) {
        requests++;
        opening ??= [w.tick,cue.dx,cue.dy,cue.x,cue.y];
      }
      course(b,cue);
    };
  }
  function check() {
    if (w.tick < start) return;
    if (!hunter.massPoints.every(dry) || (target && !target.massPoints.every(dry)) ||
        (grain && !paid && !dry(grain))) throw Error('Wet pursuit at tick '+w.tick);
    if (hunter.numFootNodes !== 2 || hunter.numJetNodes || hunter.numSwimmerNodes)
      throw Error('Expected two feet as the only locomotor cells');
    if (!center) {
      center = hunter.getAveragePosition();
      cost = hunter.energyCostFromFootNodes ?? 0;
    }
  }
  check();
  while (w.tick < end) {
    w.step();
    if (gpu) {
      await w.fluid.settled();
      if (!w.fluid.solver) throw Error('Lost WebGPU');
    }
    check();
  }
  const last = hunter.getAveragePosition();
  return {opening,requests,paid:trial?.fromTarget ?? paid,footCost:hunter.energyCostFromFootNodes-cost,
    travel:Math.hypot(last.x-center.x,last.y-center.y)};
}

async function run(food,mode) {
  const options = {rules:213,seed:food ? 1321 : 134,scale:4,controller:'adaptive',habitat:'tidelands'};
  if (gpu) {
    const host = await startChrome(options,{intervene:encounter});
    try { return await host.intervene({food,mode,gpu,base:'./'}); } finally { await host.dispose(); }
  }
  const w = await createBasin({...options,gpu:false});
  try {
    return await encounter(w,{food,mode,gpu,base:new URL('../../sim-server/public/',import.meta.url).href});
  } finally { w.dispose(); }
}

test('two feet bring mouth 7 to the original dry grain only with its steering signal', {skip}, async () => {
  const on = await run(true,'ordinary'), off = await run(true,'off');
  assert.deepEqual(on.opening,off.opening);
  assert.equal(on.opening[2],6);
  assert.ok(on.requests>10 && on.footCost>0 && on.travel>20 && on.paid>100);
  assert.equal(off.paid,0);
});

test('a dry fang hunter needs prey steering to close and jaw aim to feed in seed 134', {skip}, async () => {
  const on = await run(false,'normal'), feet = await run(false,'no-thrust'), jaw = await run(false,'no-jaw');
  assert.deepEqual(on.opening,feet.opening);
  assert.deepEqual(on.opening,jaw.opening);
  assert.ok(on.requests>10 && on.footCost>0 && on.travel>70 && on.paid>100);
  assert.ok(feet.travel<5 && jaw.travel>70);
  assert.equal(feet.paid,0);
  assert.equal(jaw.paid,0);
});
