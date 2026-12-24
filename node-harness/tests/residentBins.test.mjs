import assert from 'node:assert/strict';
import test from 'node:test';
import { Particle } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { EyeTargetType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { indexBins, reserveBins } from '../../sim-server/public/full-sim/js/engine/residentBins.mjs';
import { searchSight } from '../../sim-server/public/full-sim/js/engine/sightBatch.mjs';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { driftPool } from '../../sim-server/public/observatory/parallelDrift.mjs';
import { sightPool } from '../../sim-server/public/observatory/parallelSight.mjs';

function list(grid, bin) {
  const out = [];
  for (let i = grid.heads[bin] - 1; i >= 0; i = grid.next[i] - 1) {
    assert.ok(i < grid.next.length && out.length < grid.next.length, 'broken or cyclic list');
    out.push(i);
  }
  return out;
}

test('new food ordinals preserve slot chains, including shifted offsets after births', () => {
  const grid = reserveBins(null, 100, 29, true);
  grid.stride = 8;
  function build(start, items) {
    const xy = new Float64Array(2 * (start + items.length));
    grid.epoch++;
    items.forEach(([slot,x],i) => {
      grid.order[i] = slot * 8;
      xy[2 * (start+i)] = x;
    });
    indexBins(grid, xy, null, start, start + items.length, true, 10, 10, 100, 100);
  }
  build(8, [[4,21],[28,3],[6,0],[2,8]]);
  assert.deepEqual(list(grid,0), [28,6,2]);
  build(3, [[28,4],[6,1],[2,7]]);
  assert.deepEqual(Array.from(grid.counts), [1,3,0]);
  assert.equal(grid.revisions[0], 1);
  assert.equal(grid.ranks[28], 0);
  assert.deepEqual(list(grid,2), []);
  build(5, [[2,2],[28,3],[6,12]]);
  assert.deepEqual(list(grid,0), [2,28]);
  assert.deepEqual(list(grid,1), [6]);
  build(5, []);
  assert.equal(grid.counts[0],0);
  assert.equal(grid.heads.some(Boolean), false);
  assert.equal(reserveBins(grid,100,30,true), grid);
  assert.notEqual(reserveBins(grid,101,30,true), grid);
  assert.notEqual(reserveBins(grid,100,2049,true), grid);
  grid.epoch = 0x7fffffff;
  assert.notEqual(reserveBins(grid,100,30,true), grid);
});

test('repeated tissue moves, detachments and seam crossings match fresh ordered bins', () => {
  const grid = reserveBins(null, 36, 86, false);
  const xy = new Float64Array(172), owners = new Int32Array(86);
  for (let t = 0; t < 250; t++) {
    const n = t % 37 === 0 ? 0 : 60 + t % 27;
    const expected = Array.from({length:36}, () => []);
    for (let i = 0; i < n; i++) {
      const x = xy[2*i] = (i * 17 + t) % 64 - 2;
      const y = xy[2*i+1] = (i * 19 - t) % 60;
      owners[i] = (i + t) % 7 === 0 ? -1 : i;
      if (x >= 0 && x < 60 && y >= 0 && owners[i] >= 0)
        expected[Math.floor(y/10)*6 + Math.floor(x/10)].push(i);
    }
    grid.epoch++;
    indexBins(grid,xy,owners,0,n,false,6,10,60,60);
    expected.forEach((ids,k) => assert.deepEqual(list(grid,k),ids));
    assert.equal(grid.counts[0],expected.filter(ids=>ids.length).length);
  }
});

test('live feeding buckets keep order and identities through compaction, mixed prefixes and missed publications', () => {
  const config = {
    WORLD_WIDTH:200, WORLD_HEIGHT:200, GRID_CELL_SIZE:20, GRID_ROWS:10, GRID_COLS:10,
    EYE_DETECTION_RADIUS:40, EVOLUTION_RULES:204, IS_WORLD_WRAPPING:true, SENSORY_CONTROL:true,
  };
  const stop = Error('after indexing');
  const field = { solver:{}, periodic:true, step() { throw stop; } };
  const jobs = [];
  let late = false;
  const workers = [{ terminate() {}, postMessage(job) {
    const copy = structuredClone(job);
    if (late) jobs.push(copy);
    else searchSight(copy);
  } }];
  const drift = driftPool(field,workers);
  const sight = drift.sight = sightPool(field,workers,drift,1);
  const point = x => ({pos:{x,y:110}, radius:1});
  const eye = {...point(110), nodeType:NodeType.EYE, eyeTargetType:EyeTargetType.PARTICLE};
  const limb = point(115);
  const body = {massPoints:[eye,limb], __newbornStabilityApplied:true};
  const grain = x => Object.assign(Particle.forRestore(), point(x), {
    life:1, fluidField:field, vel:{x:0,y:0}, walkKey:1, walkAge:0,
  });
  const a = grain(111), b = grain(112), c = grain(130);
  const particles = [a,b,c], grid = Array.from({length:100},()=>[]);
  const state = { spatialGrid:grid, particles, softBodyPopulation:[body], fluidField:field, drift };
  function check() {
    assert.throws(() => stepWorld(state, 1/60, {
      config, useContactBounds:true, allowReproduction:false, applyEmitters:false,
      maintainParticleFloor:false, applySelectedPointPush:false,
    }), err=>err===stop);
    for (const k of [55,56]) {
      const here = p => Math.floor(p.pos.x/20)+50 === k;
      const points = body.massPoints.filter(here);
      assert.equal(grid.pointCounts[k],points.length);
      const items = points.concat(particles.filter(p=>p.life>0 && here(p)));
      assert.equal(grid[k].length,items.length);
      items.forEach((p,i) => {
        const entry = grid[k][i];
        assert.equal(entry.pointRef ?? entry.particleRef,p);
        assert.equal(entry.x,p.pos.x);
      });
    }
    return sight.collect();
  }
  const first = check();
  const storage = first.foodGrid.heads.buffer;
  const record = grid[55][3];
  assert.ok(storage instanceof SharedArrayBuffer);
  a.life = 0;
  particles.shift();
  b.pos.x = 113;
  assert.equal(check().foodGrid.heads.buffer,storage);
  assert.equal(grid[55][2],record);
  limb.pos.x = 125;
  check();
  assert.equal(grid[55][1],record);
  const d = grain(113);
  particles.unshift(d);
  assert.equal(check().results[1],2); // earlier equal-distance grain wins
  particles.reverse();
  assert.equal(check().results[1],3);
  late = true;
  c.pos.x = 109;
  assert.equal(check(), undefined);
  particles.splice(0,1);
  b.pos.x = 128;
  check(); // still locked, use serial data
  assert.equal(jobs.length,1);
  searchSight(jobs.pop());
  late = false;
  check();
  assert.equal(sight.stats.missed,1);
  assert.ok(sight.stats.residentFood > 0);
  particles.length = 0;
  check();
  // The sun helper can fail to dispatch after the food job published.
  // Its pool is shared with drift and closing it clears the resident rows.
  particles.push(d,b);
  drift.sun = {
    available: () => true,
    reserve: () => ({reset() {}, launch() { drift.close(); }}),
  };
  check();
  assert.equal(drift.stats.workers,0);
});

test('a late search keeps its frozen rank map when the next drift compacts the public array', () => {
  const config = {
    WORLD_WIDTH:200, WORLD_HEIGHT:200, GRID_CELL_SIZE:20, GRID_ROWS:10, GRID_COLS:10,
    EYE_DETECTION_RADIUS:40, EVOLUTION_RULES:204, IS_WORLD_WRAPPING:true,
  };
  const field = { solver:{}, periodic:true };
  const pending = [];
  const workers = [{ postMessage(job) { pending.push(structuredClone(job)); } }];
  const drift = driftPool(field,workers);
  const sight = sightPool(field,workers,drift,1);
  const eye = {nodeType:NodeType.EYE, eyeTargetType:EyeTargetType.PARTICLE, pos:{x:110,y:110}};
  const bodies = [{massPoints:[eye]}];
  const particles = [103,111,114].map(x=>Object.assign(Particle.forRestore(), {
    pos:{x,y:110}, vel:{x:0,y:0}, walkAge:1, walkKey:1, life:1, fluidField:field,
  }));
  const seen = sight.launch(bodies,particles,config);
  const search = pending.shift();
  drift.launch(particles,1/60,config,seen);
  Atomics.sub(pending.shift().remaining,0,1);
  drift.collect();
  assert.equal(sight.collect(),undefined);
  particles.shift();
  particles.reverse();
  assert.equal(sight.launch(bodies,particles,config),undefined);
  drift.launch(particles,1/60,config);
  const later = pending.shift();
  assert.deepEqual(Array.from(later.rows.slice(0,2)),[16,8]);
  assert.deepEqual(Array.from(search.grid.order.slice(0,3)),[0,8,16]);
  searchSight(search);
  assert.equal(search.results[1],2);
  assert.equal(sight.collect(),undefined);
  Atomics.sub(later.remaining,0,1);
  drift.collect();
  sight.launch(bodies,particles,config);
  searchSight(pending.shift());
  assert.deepEqual(list(sight.collect().foodGrid,55),[2,1]);
});
