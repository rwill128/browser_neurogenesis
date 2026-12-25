import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin, CURRENT_RULES } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { cellPool, sampleCells } from '../../sim-server/public/observatory/cellSampling.mjs';
import { packView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { chaseDetail } from '../../sim-server/public/observatory/chaseWatch.mjs';
import { courseDetail } from '../../sim-server/public/observatory/courseWatch.mjs';
import { spacingDetail } from '../../sim-server/public/observatory/spacingWatch.mjs';
import { habitatDetail } from '../../sim-server/public/observatory/habitatWatch.mjs';
import { startAppetiteWatch, appetiteDetail } from '../../sim-server/public/observatory/appetiteWatch.mjs';
import { sightPool } from '../../sim-server/public/observatory/parallelSight.mjs';
import { searchSight } from '../../sim-server/public/full-sim/js/engine/sightBatch.mjs';
import { bodyWorkerCount, driftPool } from '../../sim-server/public/observatory/parallelDrift.mjs';
import { MeshBatch } from '../../sim-server/public/observatory/meshSampling.mjs';
import { sampleSun, solarPool } from '../../sim-server/public/full-sim/js/engine/parallelSun.mjs';
import { climateFor } from '../../sim-server/public/observatory/regionalClimate.mjs';

// Both worlds see the same current throughout a tick, as in the browser.
// Apply the actual wakes in order and advance the CPU solver afterwards.
function deferredWater(world) {
  const { fluid } = world;
  const wakes = [], add = fluid.addVelocity.bind(fluid), step = fluid.step.bind(fluid);
  fluid.addVelocity = (...args) => wakes.push(args);
  fluid.step = () => {};
  return () => {
    world.step();
    for (const args of wakes) add(...args);
    wakes.length = 0;
    step(world.tick - 1);
  };
}

function share(plane) {
  const copy = new Float32Array(new SharedArrayBuffer(plane.byteLength));
  copy.set(plane);
  return copy;
}

function installWorkers(world, count) {
  const { state, fluid } = world;
  fluid.Vx = share(fluid.Vx);
  fluid.Vy = share(fluid.Vy);
  state.lightField = fluid.lightField = share(state.lightField);
  for (const body of world.population) body.lightField = state.lightField;
  const field = Object.assign(Object.create(fluid), {
    solver: { worker:true }, nutrientField:state.nutrientField,
  });
  const clock = climateFor(world), pending = [];
  const installed = new Map();
  let installations = 0, lease, bindings = 0, reused = 0;
  // Each worker has its own mesh cache. Clone every message so only
  // explicitly shared buffers can publish a result to the coordinator.
  const workers = Array.from({length:count}, () => {
    const lane = Object.create(field);
    let opening;
    return { postMessage(message) {
      const job = structuredClone(message);
      if (job.sun) return sampleSun(job, clock);
      if (job.sight) return searchSight(job);
      if (job.foodOffset !== undefined) {
        if (job.food) {
          lease = job.food.remaining;
          bindings++;
        } else reused++;
      }
      installations += job.owners?.seeds?.length ?? 0;
      for (const seed of job.owners?.seeds ?? []) {
        // An animal that has lost a joint may rejoin a worker as soon
        // as its surviving wounds can be mended without another tear.
        // Mere reordering must not reinstall any unchanged survivor.
        const id = seed.budget.id, prior = installed.get(id);
        const body = world.population.find(b=>b.id===id);
        if (prior) {
          assert.equal(prior.lane, lane);
          assert.ok(prior.cells !== body.massPoints.length || prior.links !== body.springs.length ||
            prior.bud !== body.maturation?.active, 'reinstalled unchanged body ' + id);
        }
        installed.set(id, {lane, cells:body.massPoints.length, links:body.springs.length,
          bud:body.maturation?.active});
      }
      if (job.mesh) opening = job;
      if (job.motion && world.tick === 3) {
        // Lane zero has already read its assignment. It will compute
        // private results after the host falls back. The other lanes
        // still see cancellation and can skip their queued work.
        if (job.lane === 0) opening.mesh.status = opening.mesh.status.slice();
        pending.push(() => sampleCells(lane, job));
      } else sampleCells(lane, job);
    } };
  });
  const drift = state.drift = {
    stats:{workers:workers.length}, launch() {}, collect() {}, close() { this.stats.workers = 0; },
  };
  // Exercise the live viewer's read-only hooks and real resident food
  // index. Only stage the opening snapshot here. Water and particle drift
  // remain synchronous as in the reference world.
  packView(world);
  const opening = driftPool(fluid, workers);
  drift.sight = sightPool(field, workers, {
    stats:drift.stats,
    stageSight(...args) {
      const solver=fluid.solver;
      fluid.solver=field.solver;
      try { return opening.stageSight(...args); }
      finally { fluid.solver=solver; }
    },
  }, 1);
  drift.retainBuffers = true;
  drift.sun = solarPool(workers, drift, 1, fluid.climate);
  drift.cells = cellPool(field, workers, drift, 1, field);
  return {
    bank(index) { field.solver.front = index; },
    flush() {
      if (lease && pending.length) assert.equal(Atomics.load(lease,0), pending.length);
      for (const finish of pending.splice(0)) finish();
      if (lease) assert.equal(Atomics.load(lease,0), 0);
    },
    stats() { return { ...drift.cells.stats, installations, bindings, reused }; },
  };
}

function commands(body) {
  return {
    depth:body.depthSense,
    counters:[body.actuationEvaluationsByNodeType,body.actuationSkipsByNodeType,
      body.actuationIntervalTotal,body.actuationIntervalSamples,body.observation?.experience?.choices],
    sites:body.massPoints.map(p=>[p.__actuationEvaluatedThisTick,p.actuationCooldownByChannel,
      p.currentExertionLevel,p.isGrabbing,p.swimmerActuation,p.footActuation,p.jetData,
      p.jawCommand,p.dyeColor]),
    muscles:body.muscles?.map(s=>[s.actuationCooldownByChannel,s.__actuationEvaluatedThisTick,s.excitation]),
  };
}

function balances(body) {
  return {
    id:body.id, energy:body.creatureEnergy, depth:body.tunedDepth, receipt:body.lastExchange,
    preyTargetId:body.preyTargetId,
    maintenance:body.energyCostFromBaseNodes, light:body.energyGainedFromPhotosynthesis,
    tension:body.energyCostFromMuscleTension, work:body.energyCostFromMuscleWork,
    cells:body.massPoints.map(p => [p.localReserve, p.reclaim, p.nectar, p.pos.x, p.pos.y,
      p.prevPos.x, p.prevPos.y, p.force.x, p.force.y]),
  };
}

for (const rules of [204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222, 223])
for (const controller of rules >= 221 ? ['genetic','adaptive'] : ['adaptive'])
for (const spawnEyes of rules>=220 ? [false,true] : [true])
for (const dyes of rules>=221 && controller==='genetic' && !spawnEyes ? [true,false] : [true])
for (const [habitat, lanes] of [['archipelago', 2], ['tidelands', 4]])
test(`resident motion and metabolism pay once across late jobs and reordered ${habitat} bodies under rules ${rules} · ${controller}${spawnEyes ? '' : ' without eyes'}${dyes ? '' : ' without dyes'}`, async t => {
  const options = { seed:1467904446, scale:4, habitat, controller, rules, spawnEyes, dyes, fieldOrgans:rules < 222 || dyes, bodyScale:rules === 209 ? .5 : 1, gpu:false };
  const serial = await createBasin(options);
  t.after(() => serial.dispose());
  const world = await createBasin(options);
  t.after(() => world.dispose());
  const reference = deferredWater(serial), advance = deferredWater(world);
  const workers = installWorkers(world, lanes);
  const history = [];
  // Compare the requests on the same tick as the worker fallback. Checking
  // energy alone could miss the wrong target when two requests cancel.
  if (rules >= 218) startAppetiteWatch(serial);
  const remote = rules >= 221 && controller === 'genetic' && !spawnEyes;
  if (remote) packView(serial);
  let mixed = 0, targets = 0;
  for (let tick = 1; tick <= 5; tick++) {
    // Force a full binding on the late turn so the fake worker can
    // isolate the status it read, then reuse the original bank.
    workers.bank(tick === 3 ? 1 : 0);
    if (tick === 5) {
      serial.population.reverse();
      world.population.reverse();
    }
    reference();
    advance();
    // The entire third turn settles locally. A late proposal cannot
    // spend twice, and the same worker must be usable on the next turn.
    workers.flush();
    history.push(workers.stats());
    assert.ok(world.state.nutrientField.every((v,i) => v === serial.state.nutrientField[i]));
    assert.equal(world.population.length, serial.population.length);
    for (const [i, body] of world.population.entries()) {
      assert.deepEqual(balances(body), balances(serial.population[i]), `tick ${tick}, body ${body.id}`);
      if (remote) {
        const other=serial.population[i], label=`tick ${tick}, body ${body.id}`;
        assert.deepEqual(commands(body),commands(other),label);
        for (const detail of [courseDetail,chaseDetail,spacingDetail,habitatDetail])
          assert.deepEqual(detail(world,body),detail(serial,other),detail.name+' '+label);
      }
      if (body.preyTargetId !== undefined) targets++;
      if (rules >= 218) {
        const request = appetiteDetail(world, body);
        assert.deepEqual(request, appetiteDetail(serial, serial.population[i]), `tick ${tick}, body ${body.id}`);
        if (request?.tick === tick) mixed++;
      }
    }
  }
  if (rules >= 218) assert.ok(mixed > 0);
  if (rules >= 219) assert.ok(targets > 0);
  else assert.equal(targets, 0);
  const [, normal, late, recovered, end] = history;
  if (!dyes) assert.equal(end.cachedResistance ?? 0, 0);
  if (remote) {
    assert.ok(normal.commandBodies>0 && normal.commandPoints>normal.commandBodies);
    assert.ok(end.foodSearches > 0 && end.seedSearches <= end.foodSearches);
    assert.equal(late.commandBodies,normal.commandBodies);
    assert.ok(late.commandMisses>(normal.commandMisses??0));
    assert.ok(recovered.commandBodies>late.commandBodies && end.commandBodies>recovered.commandBodies);
  }
  assert.ok(normal.ownerBills > 0 && normal.ownerSolved > 0 && normal.ownerMotors > 0);
  assert.ok(normal.sweepBounds > 0 && normal.sweepBounds <= normal.checkedMeshes);
  assert.ok(late.ownerLate > normal.ownerLate);
  assert.equal(late.sweepBounds, normal.sweepBounds);
  assert.ok(recovered.sweepBounds > late.sweepBounds);
  assert.equal(late.ownerBills, normal.ownerBills);
  assert.equal(late.ownerSolved, normal.ownerSolved);
  assert.ok(recovered.ownerSolved > late.ownerSolved);
  assert.ok(end.installations > 0 && end.ownerBills > end.installations);
  assert.ok(end.meshResumed > recovered.meshResumed);
  assert.equal(recovered.ownerCarried, late.ownerCarried);
  assert.ok(end.ownerCarried > recovered.ownerCarried);
  assert.ok(end.mealSearches > 0 && end.mealMeshes <= end.checkedMeshes);
  assert.ok(end.bindings >= lanes && end.reused > 0);
  assert.ok(end.boundOpenings > 0 && end.boundSkies > 0);
  assert.ok(end.reusedPoses > 0 && end.verifiedSolves > 0);
  assert.equal(late.mealSearches, normal.mealSearches);
  assert.ok(recovered.mealSearches > late.mealSearches);
  assert.equal(end.installations, end.ownerSeeds);
  if (rules >= 222) {
    if (options.fieldOrgans) assert.ok(end.fieldSearches > 0);
    else assert.equal(end.fieldSearches ?? 0,0);
    assert.ok(end.muscleBills > 0);
    assert.ok(end.transportBodies > 0 && end.transportPoints > end.transportBodies);
  }
  if (rules >= 221) {
    assert.ok(end.courseJobs > 0);
    assert.ok(end.spacingSearches > 0 && end.preySearches > 0);
  }

  // An arbitrary extension can move cells. A previous turn's proof
  // must not exempt this turn from validating the live coordinates.
  const grid = world.population[0].spatialGrid;
  Object.defineProperty(grid, 'observeFieldForce', { value:() => {}, configurable:true });
  reference();
  advance();
  workers.flush();
  const instrumented = workers.stats();
  assert.ok(instrumented.ownerBills > end.ownerBills);
  assert.equal(instrumented.verifiedSolves, end.verifiedSolves);
  assert.equal(instrumented.reusedPoses, end.reusedPoses);
  assert.deepEqual(world.population.map(balances), serial.population.map(balances));
});

test('fresh worlds use at least rules 208 and loading each feeding model preserves its next step', async t => {
  const options = { seed:1321, habitat:'tidelands', controller:'adaptive', gpu:false };
  const legacy = await createBasin({ ...options, rules:204 });
  t.after(() => legacy.dispose());
  legacy.step();
  const fresh = await createBasin(options);
  t.after(() => fresh.dispose());
  assert.equal(fresh.rules, CURRENT_RULES);
  assert.ok(fresh.rules >= 208);
  fresh.step();
  const short = await createBasin({ ...options, rules:205 });
  t.after(() => short.dispose());
  short.step();
  const extended = await createBasin({ ...options, rules:206 });
  t.after(() => extended.dispose());
  extended.step();
  const abundant = await createBasin({ ...options, rules:207 });
  t.after(() => abundant.dispose());
  abundant.step();
  for (const world of [legacy, short, extended, abundant, fresh]) {
    const copy = await loadFrames(checkpointFrames(world), undefined, { gpu:false });
    t.after(() => copy.dispose());
    assert.equal(copy.rules, world.rules);
    world.step();
    copy.step();
    assert.equal(await digest(copy), await digest(world));
  }
});

test('turning body ownership back on reallocates plans built without a budget', () => {
  const plans = new MeshBatch();
  plans.begin([], {}, true, false);
  const previous = plans.generation;
  plans.begin([], {}, true, true);
  assert.notEqual(previous, plans.generation);
  const current = plans.generation;
  plans.begin([], {}, true, true);
  assert.equal(current, plans.generation);
});

test('reserve extra workers for large worlds with resident genetic control and spare cores', () => {
  const world = { controller:'adaptive', rules:204, population:[{massPoints:{length:2618}}] };
  for (const rules of [204,205,206,207,208,209,210,211,212,213,214,215,216,217,218,219,220,221,222,223]) for (const controller of ['adaptive','genetic'])
    assert.equal(bodyWorkerCount({...world, rules, controller}, 18), 4);
  const resident = {...world, rules:221, controller:'genetic', spawnEyes:false};
  assert.equal(bodyWorkerCount(resident, 18), 6);
  assert.equal(bodyWorkerCount(resident, 12), 4);
  assert.equal(bodyWorkerCount({...resident, spawnEyes:true}, 18), 4);
  assert.equal(bodyWorkerCount({...resident, controller:'adaptive'}, 18), 4);
  assert.equal(bodyWorkerCount(world, 6), 2);
  assert.equal(bodyWorkerCount(world, 2), 1);
  assert.equal(bodyWorkerCount({...world, controller:undefined}, 18), 2);
  assert.equal(bodyWorkerCount({...world, rules:203}, 18), 2);
  assert.equal(bodyWorkerCount({...world, population:[]}, 18), 2);
});

test('resident motion follows growing tips, local repairs and tears across a late turn', async t => {
  const opts = {seed:1467904446, scale:4, habitat:'archipelago', controller:'genetic', spawnEyes:false, gpu:false};
  const serial = await createBasin(opts);
  const world = await createBasin(opts);
  t.after(()=>{ serial.dispose(); world.dispose(); });
  const reference = deferredWater(serial), advance = deferredWater(world);
  const workers = installWorkers(world,4);
  // Use a real hinge as the tip, including its angular ramp. Other
  // bodies have a repairable joint, or both a repair and a pending cut.
  function seedChanges(w) {
    let growing=0;
    for (const [i,b] of w.population.entries()) {
      if (b.maturation || b.springs.length<3) continue;
      if (i%3===0 && b.bends?.length) {
        const point=b.bends[0].b;
        const rods=b.springs.filter(s=>s.p2===point).map(s=>({s,start:s.restLength,end:s.restLength*1.03}));
        if (!rods.length) continue;
        b.maturation={pending:[],waiting:0,active:{point,rods,elapsed:0,seconds:.09,
          radius:point.radius, grownRadius:point.radius*1.02, startMass:point.mass,grownMass:point.mass*1.03}};
        growing++;
      } else if (i%3===1) {
        b.springs[0].fray=.035;
        if (i%2) b.springs[1].fray=1;
      }
    }
    assert.ok(growing>0);
  }
  function snapshot(w) {
    return w.population.map(b=>[balances(b),b.massPoints.map(p=>[p.radius,p.mass,p.invMass]),
      b.springs.map(s=>[s.restLength,s.fray,s.coat])]);
  }
  seedChanges(world);
  seedChanges(serial);
  for (let i=1;i<=8;i++) {
    workers.bank(i===3 ? 1 : 0);
    reference();
    advance();
    workers.flush();
    assert.deepEqual(snapshot(world), snapshot(serial), 'turn '+i);
  }
  const stats=workers.stats();
  assert.ok(stats.growingBills>0 && stats.repairBills>0 && stats.ownerLate>0);
});
