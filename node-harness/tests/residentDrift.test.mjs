import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Particle, takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { EyeTargetType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SIGHT_COUNT } from '../../sim-server/public/full-sim/js/engine/sightBatch.mjs';
import { sightPool } from '../../sim-server/public/observatory/parallelSight.mjs';
import { driftPool } from '../../sim-server/public/observatory/parallelDrift.mjs';

const dt = 1/60;
const settings = {
  EVOLUTION_RULES:204, WORLD_WIDTH:32, WORLD_HEIGHT:32, IS_WORLD_WRAPPING:true,
  PARTICLE_BASE_LIFE_DECAY:.0005, PARTICLE_LIFE_DECAY_RANDOM_FACTOR:.0014,
  PARTICLE_FLUID_INFLUENCE:.26, IS_PARTICLE_LIFE_INFINITE:false,
};

function water() {
  return Object.assign(Object.create(FluidField.prototype), {
    size:8, scaleX:4, scaleY:4, periodic:true, referenceSize:8, solver:{},
    depthField:new Float32Array(new SharedArrayBuffer(64 * 4)), land:new Float32Array(64),
    Vx:new Float32Array(64).fill(.3), Vy:new Float32Array(64).fill(-.6),
  });
}

function food(field, i) {
  return Object.assign(Particle.forRestore(),{
    fluidField:field, pos:{x:i%32, y:12}, vel:{x:.2, y:0}, walkKey:i, walkAge:0,
    life:.9, radius:1, size:1, isEaten:false, planktonEnergy:62,
  });
}

function fake() {
  const field = water(), jobs = [];
  const pool = driftPool(field,[{postMessage(job) { jobs.push(structuredClone(job)); }}]);
  const launch = (items,sight) => {
    pool.launch(items,dt,settings,sight);
    return jobs.shift();
  };
  const commit = (job,items) => {
    Atomics.sub(job.remaining,0,1);
    const step = pool.collect();
    for (let i = items.length-1; i >= 0; i--) step.commit(i,items[i]);
  };
  return {field,pool,launch,commit};
}

test('contact entries keep identity and retire a slot for a complete sight pass, even with later appends', () => {
  const {field,pool,launch,commit} = fake();
  const items = Array.from({length:4},(_,i)=>food(field,i));
  const sight = {xy:new Float64Array(128), n:2};
  assert.ok(pool.stageSight(sight,items,settings));
  const [a,b,c,d] = sight.driftEntries, generation = sight.driftGeneration;
  assert.ok(sight.driftCapacity >= items.length);
  assert.equal(sight.driftStride,8);
  assert.deepEqual(b,{type:'particle',particleRef:items[1],x:1,y:12,at:sight.driftRows[1]});
  assert.deepEqual(Array.from(sight.xy.slice(4,12)),[0,12,1,12,2,12,3,12]);
  commit(launch(items,sight),items);

  items.splice(1,1);
  items[1].pos.x = 9;
  assert.ok(pool.stageSight(sight,items,settings));
  assert.equal(sight.driftGeneration,generation+1);
  for (const [i,entry] of [a,c,d].entries()) assert.equal(sight.driftEntries[i],entry);
  assert.equal(c.x,9);
  items.push(food(field,1));
  const next = launch(items,sight);
  assert.notEqual(next.rows[3],b.at);
  commit(next,items);

  items.push(food(field,1));
  assert.ok(pool.stageSight(sight,items,settings));
  assert.equal(sight.driftGeneration,generation+2);
  assert.equal(sight.driftRows[4],b.at);
  assert.notEqual(sight.driftEntries[4],b);
  assert.equal(sight.driftEntries[4].particleRef,items[4]);
  commit(launch(items,sight),items);

  items[0].update = () => {};
  assert.equal(pool.stageSight(sight,items,settings),false);
  assert.equal(sight.driftEntries,undefined);
  assert.equal(sight.driftRows,undefined);
  assert.equal(sight.driftCapacity,0);
  delete items[0].update;
  assert.ok(pool.stageSight(sight,items,settings));
  assert.ok(sight.driftGeneration > generation+3);
  assert.notEqual(sight.driftEntries[0],a);
});

test('residents follow identity across compaction, appends and reordered particles with identical walk keys', () => {
  const {field,pool,launch,commit} = fake();
  const items = Array.from({length:9},(_,i)=>food(field,i));
  for (const p of items) p.walkKey = 9;
  const a = launch(items);
  const offsets = new Map(items.map((p,i)=>[p,a.rows[i]]));
  commit(a,items);
  items.splice(3,2);
  items.shift();
  items.reverse();
  items.push(food(field,12));
  const b = launch(items);
  assert.equal(pool.stats.carried,6);
  assert.equal(new Set(b.rows.slice(0,items.length)).size,items.length);
  for (let i=0; i<6; i++) assert.equal(b.rows[i],offsets.get(items[i]));
  commit(b,items);
  const survivor = items[2], old = survivor.pos;
  survivor.pos.x = -0;
  survivor.vel.y = -.33;
  survivor.walkKey = 104;
  survivor.walkAge = 402;
  survivor.life = .43;
  const c = launch(items);
  const j = c.rows[2];
  assert.equal(j,offsets.get(survivor));
  assert.deepEqual([c.values[j],c.values[j+3],c.values[j+4],c.values[j+6],c.values[j+7]],
    [-0,-.33,.43,104,402]);
  assert.equal(pool.stats.carried,12);
  c.values[j] = 19;
  commit(c,items);
  assert.equal(old.x,-0);
  assert.equal(survivor.pos.x,19);
});

test('late work cannot supply a survivor with a stale row after another particle dies', () => {
  const {field,pool,launch,commit} = fake();
  const items = [food(field,1),food(field,2)];
  commit(launch(items),items);
  const late = launch(items);
  assert.equal(pool.collect(),undefined);
  items.shift();
  items[0].pos.x = 17;
  assert.equal(launch(items),undefined);
  late.values[late.rows[1]] = 24;
  Atomics.sub(late.remaining,0,1);
  const recovered = launch(items);
  assert.equal(recovered.values[recovered.rows[0]],17);
  assert.equal(pool.stats.carried,2);
  commit(recovered,items);
  assert.equal(items[0].pos.x,17);
  items.push(items[0]);
  assert.equal(launch(items),undefined);
  items.pop();
  assert.ok(launch(items));
});

test('resident drift matches serial particles through changing shared depths, partial meals and new arrivals', async t => {
  const before = { ...config };
  t.after(() => {
    Object.assign(config,before);
    if (!('EVOLUTION_RULES' in before)) delete config.EVOLUTION_RULES;
  });
  Object.assign(config,settings);
  const url = new URL('../../sim-server/public/observatory/particleWorker.mjs',import.meta.url);
  const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(`
    import { parentPort } from 'node:worker_threads';
    globalThis.self = {postMessage:m=>parentPort.postMessage(m)};
    await import(${JSON.stringify(url.href)});
    parentPort.on('message',data=>{
      self.onmessage({data});
      if (!data.startup) parentPort.postMessage(data.sight ? 'sight' : 'done');
    });
  `)));
  t.after(() => worker.terminate());
  const field = water();
  field.land[25] = 1;
  const {size,scaleX,scaleY,referenceSize,periodic,land} = field;
  const ready = once(worker,'message');
  worker.postMessage({startup:{size,scaleX,scaleY,referenceSize,periodic,land}});
  assert.deepEqual(await ready,['ready']);
  const sharedPlane = v => new Float32Array(new SharedArrayBuffer(64 * 4)).fill(v);
  const currents = [sharedPlane(.3),sharedPlane(-.2)];
  field.Vy = sharedPlane(-.6);
  const pool = driftPool(field,[worker],1,true);
  const list = () => Array.from({length:50},(_,i) => {
    const p = food(field,i);
    if (i%3===0) p.detritusEnergy = 13;
    if (i%5===0) p.planktonEnergy = undefined;
    return p;
  });
  const items = list(), reference = list();
  let count = 0;
  for (const [tick,z] of [1,0,.64,.9].entries()) {
    field.solver.front = tick % 2;
    field.Vx = currents[field.solver.front];
    field.depthField.fill(z);
    const done = once(worker,'message');
    pool.launch(items,dt,settings);
    count += items.length;
    takeFood(items[1],62,0,2);
    takeFood(reference[1],62,0,2);
    for (const p of reference) p.update(dt);
    assert.deepEqual(await done,['done']);
    const batch = pool.collect();
    for (let i = items.length-1; i >= 0; i--) batch.commit(i,items[i]);
    assert.deepEqual(items,reference);
    for (const a of [items,reference]) {
      a.splice(8,2);
      a.push(food(field,300+tick));
    }
  }
  assert.equal(pool.stats.depthSamples,count);
  assert.equal(pool.stats.carried,count-53);
  assert.equal(pool.stats.boundJobs,2); // one fresh binding per current plane

  // One dedicated worker can own both layers. Grow the arena during
  // the replay to check that the old views are replaced independently.
  const sight = sightPool(field,[worker],pool,1);
  const eye = eyeTargetType => ({ nodeType:NodeType.EYE, eyeTargetType, pos:{x:12,y:12} });
  const bodies = [{massPoints:[eye(EyeTargetType.PARTICLE),eye(EyeTargetType.FOREIGN_BODY_POINT)]},
    {massPoints:[{pos:{x:14,y:12}}]}];
  const cfg = {...settings, GRID_CELL_SIZE:4, GRID_COLS:8, GRID_ROWS:8, EYE_DETECTION_RADIUS:10};
  const grains = [food(field,11),food(field,10)];
  for (let tick = 0; tick < 4; tick++) {
    grains.reverse();
    if (tick === 2) for (let i=0; i<2050; i++) grains.push(food(field,31));
    const finished = new Promise(resolve => {
      let seen = 0;
      const onReply = msg => {
        if (msg === 'sight' && ++seen === 2) {
          worker.off('message',onReply);
          resolve();
        }
      };
      worker.on('message',onReply);
    });
    sight.launch(bodies,grains,cfg,tick);
    await finished;
    const batch = sight.collect();
    assert.equal(batch.results[1],3+grains.findIndex(g=>g.pos.x===11));
    assert.equal(batch.results[SIGHT_COUNT+2],2);
    assert.equal(batch.foodGrid.epoch,tick%2+1);
  }
  assert.equal(sight.stats.boundJobs,4);
});
