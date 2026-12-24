import test from 'node:test';
import assert from 'node:assert/strict';
import { Particle } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { EyeTargetType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { driftPool } from '../../sim-server/public/observatory/parallelDrift.mjs';
import { sightPool } from '../../sim-server/public/observatory/parallelSight.mjs';

const config = {
  WORLD_WIDTH:200, WORLD_HEIGHT:200, GRID_CELL_SIZE:20, GRID_ROWS:10, GRID_COLS:10,
  EYE_DETECTION_RADIUS:40, EVOLUTION_RULES:204, IS_WORLD_WRAPPING:true,
};
const dt = 1/60;
const finish = job => Atomics.sub(job.remaining,0,1);

function fixture() {
  const field = { solver:{}, periodic:true, Vx:new Float32Array([0]), Vy:new Float32Array([0]) };
  const jobs = [];
  const workers = [{ postMessage(job) { jobs.push(structuredClone(job)); } }];
  const drift = driftPool(field,workers,1), sight = sightPool(field,workers,drift,1);
  const eye = { pos:{x:100,y:100}, nodeType:NodeType.EYE, eyeTargetType:EyeTargetType.PARTICLE };
  const grain = i => Object.assign(Particle.forRestore(), {
    pos:{x:i%200,y:35}, vel:{x:.5,y:-.3}, life:1, walkAge:4, walkKey:i+200, fluidField:field,
  });
  const scan = food => sight.launch([{massPoints:[eye]}],food,config,1);
  return {field,jobs,drift,eye,grain,scan};
}

test('sight and drift read one opening pose, then append arrivals and use the newly solved current', () => {
  const {field,jobs,drift,grain,scan} = fixture();
  // Appending even one arrival crosses a shared allocation boundary.
  const food = Array.from({length:2048},(_,i)=>grain(i));
  let reads = 0;
  food[0].pos = {get x() { reads++; return -0; }, y:71};
  food[1].life = 0;
  const old = food[0].pos;
  const opening = scan(food);
  assert.equal(jobs.length,1);
  assert.equal(opening.xy[2],-0);
  assert.ok(Number.isNaN(opening.xy[4]));
  food.push(grain(2048));
  field.Vx = new Float32Array([8]);
  drift.launch(food,dt,config,opening);
  const work = jobs[1];
  assert.equal(reads,1);
  assert.equal(work.Vx[0],8);
  assert.equal(work.values[0],-0);
  assert.equal(work.values[8],1);
  assert.equal(work.values[8+4],0);
  assert.equal(work.values[2048*8+6],2248);
  assert.equal(drift.stats.sharedPoses,2048);
  work.values[0] = 12;
  assert.equal(opening.xy[2],-0);
  finish(work);
  const batch = drift.collect();
  assert.equal(batch.count,2049);
  batch.commit(0,food[0]);
  assert.equal(old.x,-0);
  assert.equal(food[0].pos.x,12);
  finish(jobs[0]);
});

test('a pending drift cannot lend its buffer to the next food scan or leak a stale pose', () => {
  const {jobs,drift,grain,scan} = fixture();
  const food = [grain(1)];
  const initial = scan(food);
  finish(jobs[0]);
  drift.launch(food,dt,config,initial);
  const late = jobs[1];
  assert.equal(drift.collect(),undefined);
  food[0].pos.x = 47;
  const next = scan(food);
  assert.equal(next.xy[2],47);
  assert.equal(late.values[0],1);
  late.values[0] = -17;
  finish(late);
  drift.launch(food,dt,config,next);
  assert.equal(jobs[3].values[0],47);
  assert.equal(drift.stats.sharedPoses,1);
  finish(jobs[2]);
  finish(jobs[3]);
});

test('a tissue-only search and a custom particle both leave the ordinary paths available', () => {
  const {jobs,drift,grain,scan,eye} = fixture();
  const food = [grain(2),grain(39)];
  eye.eyeTargetType = EyeTargetType.FOREIGN_BODY_POINT;
  assert.equal(scan(food),undefined);
  finish(jobs[0]);
  food[0].pos.x = 51;
  drift.launch(food,dt,config);
  assert.equal(jobs[1].values[0],51);
  finish(jobs[1]);
  drift.collect();
  eye.eyeTargetType = EyeTargetType.PARTICLE;
  food[1].update = () => {};
  const opening = scan(food);
  assert.equal(opening.xy[4],39);
  drift.launch(food,dt,config,opening);
  assert.equal(jobs.length,3);
  assert.equal(drift.collect(),undefined);
  assert.equal(drift.stats.sharedPoses,0);
  finish(jobs[2]);
});
