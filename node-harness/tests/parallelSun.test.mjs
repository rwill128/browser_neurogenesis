import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { createCanopy, prepareCanopy } from '../../sim-server/public/full-sim/js/engine/canopy.mjs';
import { solarPool, sampleSun } from '../../sim-server/public/full-sim/js/engine/parallelSun.mjs';
import { addStripLight } from '../../sim-server/public/full-sim/js/engine/linkTissue.mjs';
import { climateFor } from '../../sim-server/public/observatory/regionalClimate.mjs';
import { incidentLight } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const settings = { EVOLUTION_RULES:187, WORLD_WIDTH:603, WORLD_HEIGHT:441 };
function drift(worker, minimum = 1) {
  const pool = { stats:{ workers:1 }, close() { this.stats.workers = 0; }, launch() {}, collect() {} };
  pool.sun = solarPool([worker], pool, minimum);
  return pool;
}

test('a real worker shares claims and shadows across seams, strips, and changing competition', async t => {
  const path = new URL('../../sim-server/public/full-sim/js/engine/parallelSun.mjs',import.meta.url);
  const worker = new Worker(new URL('data:text/javascript,'+encodeURIComponent(
    "import {parentPort} from 'node:worker_threads';import {sampleSun} from '"+path.href+"';"+
    "parentPort.on('message', data => {sampleSun(data); parentPort.postMessage(data.count)});")));
  t.after(() => worker.terminate());
  const { sun } = drift(worker);
  const fluid = {}, serial = createCanopy(settings.WORLD_WIDTH, settings.WORLD_HEIGHT, true);
  const leaves = Array.from({length:2300},(_,i) =>
    ({x:610*Math.sin(i), y:450*Math.cos(12.7*i), radius:1.25+i%5}));
  const strip = {p1:{pos:{x:-10,y:441},radius:2},p2:{pos:{x:10,y:441},radius:2},
    restLength:21, girth:.5, armor:.2, barb:.1, photo:.9};
  let count = 0;
  for (const competition of [0,.5,1]) {
    const canopy = prepareCanopy(fluid,{...settings,solarCompetition:competition},sun,1000);
    serial.reset(competition);
    for (const field of [canopy,serial]) {
      addStripLight(field, {springs:[strip]});
      for (const p of leaves) field.add(p,p.x,p.y,p.radius);
    }
    const done = once(worker,'message');
    canopy.launch();
    // A seed or eye can require the live projection before the helper has replied.
    assert.equal(canopy.transmission(-2,443),serial.transmission(-2,443));
    const [n] = await done;
    assert.equal(n,leaves.length+1);
    count += n;
    for (const p of leaves) {
      assert.equal(canopy.transmission(p.x,p.y,p,.66),serial.transmission(p.x,p.y,p,.66));
      assert.equal(canopy.solar.collect(p),serial.solar.collect(p));
    }
    assert.equal(canopy.solar.collect(strip),serial.solar.collect(strip));
    assert.equal(canopy.transmission(0,441,strip),serial.transmission(0,441,strip));
    const p = leaves.pop();
    assert.equal(canopy.transmission(33,19,p),serial.transmission(33,19,p));
    assert.equal(canopy.solar.collect({...p}),0);
    leaves.reverse();
  }
  assert.deepEqual(sun.stats,{batches:3,missed:0,predicted:count,used:count});
});

test('a late worker cannot supply stale energy or read bins borrowed for a new tick', () => {
  const jobs = [], { sun } = drift({postMessage(job){jobs.push(structuredClone(job));}});
  const fluid = {}, a = {}, b = {};
  const first = prepareCanopy(fluid,settings,sun,2);
  first.add(a,0,0,5);
  first.add(b,0,0,5);
  first.launch();
  const share = first.solar.collect(a);
  assert.ok(share > 0 && share < 1);
  const next = prepareCanopy(fluid,settings,sun,2);
  assert.notEqual(next,first);
  next.add(a,0,0,5);
  sampleSun(jobs.shift());
  assert.equal(first.solar.collect(b),share);
  assert.equal(next.solar.collect(a),1);
  assert.equal(next.solar.collect(b),0);
  const third = prepareCanopy(fluid,settings,sun,2);
  third.add(b,200,200,5);
  third.launch();
  sampleSun(jobs.shift());
  assert.equal(third.solar.collect(a),0);
  assert.equal(third.solar.collect(b),1);
  assert.deepEqual(sun.stats,{batches:2,missed:1,predicted:1,used:1});
});

test('unsupported worlds and failed submissions keep sunlight available without a worker', () => {
  const pool = drift({postMessage() { throw Error('worker unavailable'); }},512), f = {};
  assert.equal(prepareCanopy(f,settings,pool.sun,511).launch,undefined);
  assert.equal(prepareCanopy(f,{...settings,EVOLUTION_RULES:174},pool.sun,512).solar,null);
  const sky = prepareCanopy(f,settings,pool.sun,512), leaf = {};
  sky.add(leaf,10,5,5);
  sky.launch();
  assert.equal(pool.stats.workers,0);
  assert.equal(sky.solar.collect(leaf),1);
  assert.equal(prepareCanopy(f,settings,pool.sun,512).launch,undefined);
});

test('leaves and light-harvesting links can justify a worker even on a few bodies', () => {
  const { sun } = drift({ postMessage:sampleSun }, 4), fluid = {};
  const serial = createCanopy(settings.WORLD_WIDTH, settings.WORLD_HEIGHT, true);
  const leaf = {}, strip = { p1:{ pos:{ x:15, y:11 }, radius:2 }, p2:{ pos:{ x:30, y:14 }, radius:2 },
    restLength:18, girth:1, armor:.6, barb:.4, photo:.7 };
  // A cold start has no estimate. Once shared, a canopy stays shared
  // through small declines, then returns to serial when claims vanish.
  for (const [n,active] of [[4,false],[3,true],[4,true],[1,true],[1,false]]) {
    const canopy = prepareCanopy(fluid,settings,sun,1);
    assert.equal(!!canopy.pool,active);
    serial.reset();
    for (const c of [canopy,serial]) {
      c.add(leaf,20,12,3);
      addStripLight(c, { springs:n>1 ? [strip] : [] });
      for(let i=2;i<n;i++) c.add({},20+i,12,4);
    }
    canopy.launch?.();
    assert.equal(canopy.solar.collect(leaf),serial.solar.collect(leaf));
    assert.equal(canopy.solar.collect(strip),serial.solar.collect(strip));
    assert.equal(canopy.transmission(20,12,leaf),serial.transmission(20,12,leaf));
  }
  assert.equal(sun.stats.batches,3);
});

test('the Tidelands energy ledger and checkpoint survive alternating completed and late solar batches', async t => {
  const serial = await createBasin({rules:187, seed:1321, habitat:'tidelands', scale:1, controller:'adaptive',gpu:false});
  t.after(()=>serial.dispose());
  const parallel = await loadFrames(checkpointFrames(serial),undefined,{gpu:false});
  t.after(()=>parallel.dispose());
  let late;
  const pool = drift({postMessage(data) {
    const job = structuredClone(data);
    if (parallel.tick % 2) late = job;
    else sampleSun(job);
  }});
  parallel.state.drift = pool;
  for (let i=0; i<12; i++) {
    serial.step();
    parallel.step();
    if (late) { sampleSun(late); late = null; }
    assert.deepEqual(parallel.population.map(b=>b.energyGainedFromPhotosynthesisThisTick),
      serial.population.map(b=>b.energyGainedFromPhotosynthesisThisTick));
  }
  assert.equal(pool.sun.stats.batches,12);
  assert.equal(pool.sun.stats.missed,6);
  assert.ok(pool.sun.stats.used > 0);
  assert.equal(await digest(serial),await digest(parallel));
});

test('the solar worker keeps the regional clock but uses live light and verifies the harvest pose', () => {
  const source = { rules:187, width:603, height:441, fieldSize:97, seed:1321, tick:2123,
    epochOrigin:642, regionalStart:4000 };
  const clock = climateFor(source), workerClock = climateFor({ ...source });
  const jobs = [];
  const sun = solarPool([{ postMessage(job) { jobs.push(structuredClone(job)); } }],
    { stats:{workers:1} }, 1, clock);
  const fluid = { climate:clock, reefs:{ light:{ transmission:() => .74 } } };
  const serial = { ...fluid, canopy:createCanopy(603,441,true) };
  const leaf = {}, other = {};
  const strip = { p1:{pos:{x:-12,y:441},radius:2}, p2:{pos:{x:12,y:441},radius:2},
    restLength:24, girth:.6, armor:.2, barb:.1, photo:.8 };
  let dim = false;
  for (const tick of [2124,4193,30918,30919,22061]) {
    clock.advance(tick);
    const canopy = prepareCanopy(fluid,settings,sun,2);
    serial.canopy.reset();
    for (const c of [canopy,serial.canopy]) {
      c.add(leaf,10,12,4);
      c.add(other,5,7,4);
      addStripLight(c,{springs:[strip]});
    }
    canopy.launch();
    assert.equal(incidentLight(fluid,.9,10,12,leaf),incidentLight(serial,.9,10,12,leaf));
    sampleSun(jobs.shift(),workerClock);
    assert.equal(workerClock.tick,tick);
    for (const [receiver,x,y] of [[leaf,10,12],[strip,0,441]]) {
      dim ||= clock.lightAt(x,y) < 1;
      for (const base of [.9,.16,0]) {
        const expected = incidentLight(serial,base,x,y,receiver);
        assert.equal(canopy.solar.incident(receiver,x,y,base,.74,clock),expected);
        assert.equal(incidentLight(fluid,base,x,y,receiver),expected);
      }
      assert.equal(canopy.solar.incident(receiver,x+.2,y,.9,.74,clock),undefined);
      assert.equal(incidentLight(fluid,.9,x+.2,y,receiver),incidentLight(serial,.9,x+.2,y,receiver));
    }
    clock.advance(tick+1);
    assert.equal(canopy.solar.incident(leaf,10,12,.9,.74,clock),undefined);
    assert.equal(incidentLight(fluid,.9,10,12,leaf),incidentLight(serial,.9,10,12,leaf));
  }
  assert.ok(dim);
});
