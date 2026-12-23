import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Particle, takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { looseStock } from '../../sim-server/public/full-sim/js/classes/plankton.mjs';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { OFFSHORE_RULES } from '../../sim-server/public/full-sim/js/engine/deepPassage.mjs';
import { driftPool } from '../../sim-server/public/observatory/parallelDrift.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const dt = 1 / 60;
function setup(t) {
  const old = { ...config };
  t.after(() => { Object.assign(config, old); if (!('EVOLUTION_RULES' in old)) delete config.EVOLUTION_RULES; });
  Object.assign(config, {
    EVOLUTION_RULES: OFFSHORE_RULES, WORLD_WIDTH: 16, WORLD_HEIGHT: 16, IS_WORLD_WRAPPING:true,
    PARTICLE_BASE_LIFE_DECAY: .0005, PARTICLE_LIFE_DECAY_RANDOM_FACTOR: .0014,
    PARTICLE_FLUID_INFLUENCE: .26, IS_PARTICLE_LIFE_INFINITE:false,
  });
  return Object.assign(Object.create(FluidField.prototype), {
    size:4, scaleX:4, scaleY:4, periodic:true, referenceSize:4, solver:{},
    depthField:new Float32Array(16).fill(1), land:new Float32Array(16),
    Vx:new Float32Array(16).fill(.3), Vy:new Float32Array(16).fill(-.6),
  });
}

function grain(field, extra = {}) {
  return Object.assign(Particle.forRestore(), {
    fluidField:field, pos:{ x:15.99, y:2 }, vel:{ x:.4, y:0 }, walkKey:13, walkAge:0,
    life:1, radius:1, size:1, isEaten:false, planktonEnergy:62,
  }, extra);
}

test('a moving grain uses its starting tile each step, without changing its motion or meal size', t => {
  const field = setup(t), p = grain(field), historical = grain(field);
  assert.equal(takeFood(p, 62, 0, 31), 31);
  for (const [depth, scale] of [[.47,1],[.645,.65],[.82,.3],[1,.3],[.21,1]]) {
    field.depthField.fill(0);
    field.depthField[field.IX(Math.floor(p.pos.x/4),Math.floor(p.pos.y/4))] = depth;
    const before = p.life, beforeOld = historical.life;
    config.EVOLUTION_RULES = 198;
    historical.update(dt);
    config.EVOLUTION_RULES = OFFSHORE_RULES;
    p.update(dt);
    assert.ok(Math.abs((before-p.life)/(beforeOld-historical.life)-scale) < 1e-6);
    assert.deepEqual([p.pos,p.vel,p.walkAge],[historical.pos,historical.vel,historical.walkAge]);
    assert.equal(looseStock(p),31);
    assert.equal(p.radius,Math.sqrt(.5));
  }
});

test('dry, eaten, non-plankton and infinite-life particles keep their ordinary clocks', t => {
  const f = setup(t);
  const ordinary = grain(f,{ planktonEnergy:undefined });
  ordinary.update(dt);
  for (const payload of [
    { planktonEnergy:undefined, detritusEnergy:72 }, { planktonEnergy:0 }, { planktonEnergy:Infinity },
  ]) {
    const p = grain(f,payload);
    p.update(dt);
    assert.equal(p.life,ordinary.life);
  }
  f.land.fill(1);
  const dry = grain(f);
  dry.update(dt);
  assert.equal(dry.life,ordinary.life);
  f.land.fill(0);
  const eaten = grain(f);
  takeFood(eaten,62,0,62);
  eaten.update(dt);
  assert.equal(eaten.life,-.2);
  assert.equal(eaten.walkAge,0);
  const infinite = grain(f,{life:.2});
  config.IS_PARTICLE_LIFE_INFINITE = true;
  infinite.update(dt);
  assert.equal(infinite.life,1);
  config.IS_PARTICLE_LIFE_INFINITE = false;
  delete f.depthField;
  const missing = grain(f);
  missing.update(dt);
  assert.equal(missing.life,ordinary.life);
});

test('parallel drift reads the moving bed once per batch and preserves bites during prediction', async t => {
  const field = setup(t);
  const entry = new URL('../../sim-server/public/observatory/particleWorker.mjs', import.meta.url);
  const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(`
    import { parentPort } from 'node:worker_threads';
    globalThis.self = { postMessage: v => parentPort.postMessage(v) };
    await import(${JSON.stringify(entry.href)});
    parentPort.on('message', data => {
      self.onmessage({data});
      if (data.values) parentPort.postMessage('done');
    });
  `)));
  t.after(() => worker.terminate());
  const { size, scaleX, scaleY, referenceSize, periodic, land } = field;
  const ready = once(worker, 'message');
  worker.postMessage({ startup:{size, scaleX, scaleY, referenceSize, periodic, land} });
  assert.deepEqual(await ready,['ready']);
  const pool = driftPool(field,[worker],1);
  const batch = () => Array.from({length:2051},(_,i) => grain(field,
    i % 2 ? {walkKey:i} : {walkKey:i,planktonEnergy:undefined,detritusEnergy:50}));
  const actual = batch(), reference = batch();
  for (const [rules,z] of [[198,1],[199,1],[199,.6],[199,0]]) {
    config.EVOLUTION_RULES = rules;
    field.depthField.fill(z);
    const done = once(worker,'message');
    pool.launch(actual,dt,config);
    for (const a of [actual,reference]) takeFood(a[1],62,0,5);
    for (const p of reference) p.update(dt);
    assert.deepEqual(await done,['done']);
    const step = pool.collect();
    assert.equal(step.count,actual.length);
    actual.forEach((p,i) => step.commit(i,p));
    assert.deepEqual(actual,reference);
  }
});

test('offshore grains still expire, and older partially consumed stock resumes from the archive', async t => {
  const f = setup(t), p = grain(f);
  while (p.life > 0 && p.walkAge < 6668) p.update(dt);
  assert.ok(p.walkAge > 2000 && p.walkAge <= 6667);
  assert.equal(looseStock(p),0);
  const w = await createBasin({scale:1, rules:OFFSHORE_RULES, seed:1321, habitat:'tidelands', gpu:false});
  t.after(() => w.dispose());
  const g = w.state.particles[0];
  g.walkAge = 2600;
  g.life = .075;
  takeFood(g,g.planktonEnergy,0,g.planktonEnergy / 2);
  const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(() => copy.dispose());
  const other = copy.state.particles[0];
  const stock = a => [a.walkAge,a.life,a.radius,a.foodFraction,looseStock(a),a.pos.x,a.pos.y];
  assert.deepEqual(stock(other),stock(g));
  w.step();
  copy.step();
  assert.equal(g.walkAge,2601);
  assert.deepEqual(stock(other),stock(g));
});
