import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { EyeTargetType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { sightPosition } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { SIGHT_COUNT, searchSight } from '../../sim-server/public/full-sim/js/engine/sightBatch.mjs';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { sightPool } from '../../sim-server/public/observatory/parallelSight.mjs';

const settings = {
  WORLD_WIDTH: 240, WORLD_HEIGHT: 240, GRID_CELL_SIZE: 24, GRID_COLS: 10, GRID_ROWS: 10,
  EYE_DETECTION_RADIUS: 52, EVOLUTION_RULES: 181, SENSORY_CONTROL: true, globalLightMultiplier: 1,
};
const point = (x, y) => ({ pos: { x, y } });
const eye = (x, y, eyeTargetType) => ({ ...point(x,y), nodeType: NodeType.EYE, eyeTargetType });
const food = (x, y) => ({ ...point(x,y), life: 1 });
function fixture(t) {
  const original = new Map(Object.keys(settings).map(k => [k, config[k]]));
  Object.assign(config, settings);
  t.after(() => {
    for (const [k,v] of original) if (v === undefined) delete config[k]; else config[k] = v;
  });
  const field = { solver: {}, periodic: true }, jobs = [];
  const worker = { postMessage(job) { jobs.push(structuredClone(job)); } };
  const pool = sightPool(field, [worker, worker], { stats: { workers: 2 } }, 1);
  const grid = Array.from({ length: 100 }, () => []);
  const observations = [];
  grid.observeFood = { sight(body, eye, particle) { observations.push(particle); } };
  const body = { massPoints: [
    eye(100,100,EyeTargetType.PARTICLE), point(100,101), eye(100,100,EyeTargetType.FOREIGN_BODY_POINT),
  ], spatialGrid: grid, surfaceGenes: { sensitivity: 0, directionality: 0 } };
  const population = [body, { massPoints: [point(100,115)] }];
  const particles = [food(115,100)];
  function run() {
    const bucket = ({ pos }) => grid[Math.floor(pos.x / 24) + 10 * Math.floor(pos.y / 24)];
    for (const body of population) if (!body.isUnstable) for (const p of body.massPoints)
      bucket(p).push({ type: 'softbody_point', bodyRef: body, pointRef: p });
    for (const p of particles) if (p.life > 0) bucket(p).push({ type: 'particle', particleRef: p });
    pool.launch(population, particles, config);
    while (jobs.length) searchSight(jobs.pop());
    return pool.collect().at(0,body.massPoints);
  }
  function scan(batch, observing = true) {
    SoftBody.prototype._updateEyeNodes.call(body, field, undefined, 1 / 60, observing, batch);
  }
  return { pool, population, particles, jobs, body, grid, field, observations, run, scan };
}

test('food and tissue preserve grid order, including ties, self exclusion and dead targets', t => {
  const { particles, population, observations, body, run, scan, pool } = fixture(t);
  particles.push({ ...food(101,100), life: 0 }, food(100,85), food(85,100));
  population[1].massPoints.push(point(115,100), { ...point(100,104), detached: true });
  population.push({ isUnstable: true, massPoints: [point(100,103)] });
  const batch = run();
  scan(batch);
  const [loose,, tissue] = body.massPoints;
  assert.equal(observations[0], particles[2]); // Earlier row wins despite later insertion.
  assert.equal(loose.nearestTargetDirection, -Math.PI / 2);
  assert.equal(tissue.nearestTargetDirection, Math.PI / 2); // Same bin, first wins.
  assert.equal(tissue.nearestTargetMagnitude, 15 / 52);
  assert.equal(pool.stats.resolved, 2);
  const before = structuredClone(body.massPoints);
  scan();
  assert.deepEqual(body.massPoints, before);
});

test('a blocked ray retries the next candidate and passive eyes do not report a meal', t => {
  const { particles, observations, field, run, scan, body } = fixture(t);
  field.reefs = { rocks: [{ x: 105, y: 100, radius: 2 }] };
  particles.push(food(100,120));
  const batch = run();
  scan(batch, false);
  assert.equal(body.massPoints[0].nearestTargetDirection, Math.PI / 2);
  assert.equal(observations.length, 0);
  scan(batch);
  assert.equal(observations[0], particles[1]);
});

test('a closer visible seed competes after the particle search', t => {
  const { grid, observations, run, scan, body } = fixture(t);
  const seed = { x: 90, y: 100, coat: 0.4 };
  grid.seedSight = (eye, best, fluid, light, gain) => {
    assert.equal(best, 15 ** 2);
    if (sightPosition(eye, seed, fluid, undefined, light, gain, seed)) return seed;
  };
  scan(run());
  assert.equal(body.massPoints[0].eyeSeedCoat, seed.coat);
  assert.equal(body.massPoints[0].nearestTargetMagnitude, 10 / 52);
  assert.equal(observations.length, 0);
});

test('a fully blocked shortlist falls through to the ordinary full optical scan', t => {
  const { particles, observations, field, run, scan, pool } = fixture(t);
  field.reefs = { rocks: [{ x: 105, y: 100, radius: 2 }] };
  for (let j = 0; j < SIGHT_COUNT; j++) particles.push(food(116 + j,100));
  const visible = food(100,135);
  particles.push(visible);
  scan(run());
  assert.equal(pool.stats.retries, 1);
  assert.equal(observations[0], visible);
});

test('edge eyes and changed poses are left to the host', t => {
  const { body, run, field } = fixture(t);
  const [loose,, tissue] = body.massPoints;
  loose.pos.x = 1;
  const batch = run();
  assert.equal(batch.resolve(body, loose, true, field, null, 1, null, 0), false);
  tissue.pos.y += 1;
  assert.equal(batch.resolve(body, tissue, false, field, null, 1, null, 2), false);
  assert.equal(batch.at(0, body.massPoints.slice(1)), undefined);
});

test('an incomplete job never blocks collection or supplies another tick', t => {
  const { jobs, population, particles, pool } = fixture(t);
  pool.launch(population,particles,config);
  assert.equal(jobs.length, 2);
  searchSight(jobs.pop());
  assert.equal(pool.collect(), undefined);
  pool.launch(population,particles,config);
  assert.equal(jobs.length, 1);
  searchSight(jobs.pop());
  assert.equal(pool.collect(), undefined);
  pool.launch(population,particles,config);
  while (jobs.length) searchSight(jobs.pop());
  assert.ok(pool.collect());
  assert.equal(pool.collect(), undefined);
  assert.equal(pool.stats.missed, 1);
  assert.equal(pool.stats.predicted, 2);
});

test('the contact grid shares only this tick’s food poses, including dead slots and aliased edge columns', t => {
  const { jobs, population, particles, pool, grid, field, body } = fixture(t);
  for (const b of population) b.__newbornStabilityApplied = true;
  // Body points occupy xy first. The skipped dead particle must still
  // advance the cursor, even when its neighbours share the same bucket.
  particles.push({ ...food(101,100), life:0 }, food(99,103), food(-1,48));
  let x=115, reads=0;
  particles[0].pos = { get x() { reads++; return x; }, y:100 };
  const stop = Error('grid built');
  field.step = () => { throw stop; };
  const state = { fluidField:field, softBodyPopulation:population, particles,
    spatialGrid:grid, drift:{ sight:pool } };
  function build() {
    reads=0;
    assert.throws(() => stepWorld(state, 1/60, {
      config:settings, useContactBounds:true, allowReproduction:false, applyEmitters:false,
      maintainParticleFloor:false, applySelectedPointPush:false,
    }), err=>err===stop);
    assert.equal(reads,1);
    assert.equal(grid.flat().some(e=>e.particleRef===particles[1]),false);
    assert.equal(grid[19][0].particleRef,particles[3]);
    assert.equal(grid[19][0].x,-1);
  }
  build();
  assert.equal(jobs.length,2);
  assert.deepEqual(grid[44].slice(grid.pointCounts[44]).map(e=>e.x),[115,99]);
  // No worker has finished. The missed launch must read the new pose.
  x=126;
  build();
  assert.equal(jobs.length,2);
  assert.equal(grid[45][0].x,126);
  while (jobs.length) searchSight(jobs.pop());
  // A tissue-only launch reuses xy without writing the food section.
  body.massPoints[0].eyeTargetType = EyeTargetType.FOREIGN_BODY_POINT;
  x=149;
  build();
  assert.equal(jobs.length,1);
  assert.equal(grid[45].length,0);
  assert.equal(grid[46][0].x,149);
});

test('Tidelands checkpoints match with alternating worker completion and fallback', async t => {
  const { createBasin } = await import('../../sim-server/public/observatory/world.mjs');
  const { checkpointFrames, loadFrames } = await import('../../sim-server/public/observatory/checkpoints.mjs');
  const serial = await createBasin({ seed: 1321, scale: 4, rules: 181, habitat: 'tidelands',
    gpu: false, controller: 'adaptive' });
  t.after(() => serial.dispose());
  const parallel = await loadFrames(checkpointFrames(serial), undefined, { gpu: false });
  t.after(() => parallel.dispose());

  // Keep water serial and alternate a complete search with a late one.
  // Complete late work only after both worlds have advanced.
  const pending = [];
  let late = false;
  const worker = { postMessage(job) {
    const payload = structuredClone(job);
    if (late) pending.push(payload);
    else searchSight(payload);
  } };
  const mock = { stats: { workers: 2 }, launch() {}, collect() {}, close() {} };
  mock.sight = sightPool({ solver: {}, periodic: true }, [worker, worker], mock);
  parallel.state.drift = mock;
  for (let tick = 0; tick < 12; tick++) {
    late = tick % 2 === 1;
    serial.step();
    parallel.step();
    while (pending.length) searchSight(pending.pop());
  }
  assert.equal(mock.sight.stats.batches, 12);
  assert.equal(mock.sight.stats.missed, 6);
  assert.ok(mock.sight.stats.resolved > 0);
  const bytes = async w => Buffer.from(await new Response(checkpointFrames(w)).arrayBuffer());
  assert.ok((await bytes(serial)).equals(await bytes(parallel)));
});

test('visual phases depend on identity, with uninterrupted full neural readings', async () => {
  const { visualTick } = await import('../../sim-server/public/full-sim/js/engine/visionTick.mjs');
  const bodies = [1,2,3].map(id => ({ id, motionGene: {} }));
  for (const b of bodies) assert.equal(visualTick(b,1), true);
  for (let tick = 2; tick < 14; tick++) {
    assert.deepEqual(bodies.filter(b => visualTick(b, tick)).map(b => b.id), [3 - tick % 3]);
    assert.equal(visualTick({ id: 3 },tick), true);
  }
});

test('holding a ray adapts pigment without a second sighting and losing power clears the signal', t => {
  const { body, field, observations, scan, run } = fixture(t);
  body.surfaceGenes.sensitivity = .4;
  const hold = () => SoftBody.prototype._retainVision.call(body, field, undefined, 1/60);
  assert.equal(hold(), false);
  scan(run());
  const p = body.massPoints[0];
  const { pigmentReady, eyeScanX, nearestTargetMagnitude } = p;
  p.pos.x++;
  assert.equal(hold(), true);
  assert.notEqual(p.pigmentReady, pigmentReady);
  assert.equal(p.eyeScanX, eyeScanX);
  assert.equal(p.nearestTargetMagnitude, nearestTargetMagnitude);
  assert.equal(observations.length, 1);
  p.localPower = 0;
  assert.equal(hold(), true);
  assert.equal(p.seesTarget, false);
  assert.equal(p.eyeTransmission, 0);
  assert.equal(p.eyeIrradiance, 0);
  p.localPower = 1;
  hold();
  assert.equal(p.seesTarget, false);
  body.massPoints.push(eye(90,100,EyeTargetType.PARTICLE));
  assert.equal(hold(), false);
});

test('the same observed tissue identity reaches a replay through the live and batched eye paths',t=>{
  const {body,population,grid,scan,run}=fixture(t);
  const sightings=[];
  grid.observeFood.tissue=(b,eye,p)=>sightings.push([b,eye,p]);
  const batch=run();
  scan(batch);
  scan();
  scan(batch,false);
  assert.equal(sightings.length,2);
  for(const [b,eye,p] of sightings){
    assert.equal(b,body);
    assert.equal(eye,body.massPoints[2]);
    assert.equal(p,population[1].massPoints[0]);
  }
});

test('share food buckets before the eye results, including dead and aliased particles', t => {
  const { jobs, population, particles, pool } = fixture(t);
  particles.push({ pos:{ x:-1, y:48 }, life:1 }, { pos:{x:10,y:10}, life:0 });
  const shared=pool.launch(population,particles,config);
  assert.equal(shared.foodCells(24,10,particles.length),undefined);
  const food=jobs.find(j=>j.food);
  searchSight(food);
  assert.equal(shared.foodCells(25,10,particles.length),undefined);
  assert.equal(shared.foodCells(24,11,particles.length),undefined);
  assert.equal(shared.foodCells(24,10,particles.length+1),undefined);
  const bins=shared.foodCells(24,10,particles.length);
  assert.deepEqual(Array.from(bins.slice(0,particles.length)),[44,19,-1]);
  assert.equal(pool.stats.indexedFood,particles.length);
  searchSight(jobs.find(j=>!j.food));
  pool.collect();
  const next=pool.launch(population,particles,config);
  assert.equal(next.foodCells(24,10,particles.length),undefined);
});
