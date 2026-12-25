import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanopy, prepareCanopy } from '../../sim-server/public/full-sim/js/engine/canopy.mjs';
import { sampleSun, solarPool } from '../../sim-server/public/full-sim/js/engine/parallelSun.mjs';
import { addStripLight } from '../../sim-server/public/full-sim/js/engine/linkTissue.mjs';
import { maintainLinks } from '../../sim-server/public/full-sim/js/engine/linkMetabolism.mjs';
import { incidentLight } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { createReefLight } from '../../sim-server/public/observatory/reefLight.mjs';
import { climateFor } from '../../sim-server/public/observatory/regionalClimate.mjs';
import { applyLight, collectorSlot, lightFrame } from '../../sim-server/public/observatory/ownerLight.mjs';

const settings = { EVOLUTION_RULES:204, WORLD_WIDTH:603, WORLD_HEIGHT:441,
  globalLightMultiplier:.9, PHOTOSYNTHESIS_EFFICIENCY:2.7 };

test('body workers harvest the live shared light under reefs, climate and competing strips', () => {
  const origin = { rules:204, width:603, height:441, fieldSize:97, seed:1321, tick:2123 };
  const clock = climateFor(origin), workerClock = climateFor({ ...origin });
  const jobs = [];
  const sun = solarPool([{ postMessage(job) { jobs.push(structuredClone(job)); } }],
    { stats:{workers:1} }, 1, clock);
  const rock = { x:600, y:1, radius:6 };
  const fluid = { climate:clock, lightField:new Float32Array(new SharedArrayBuffer(4)).fill(.8),
    reefs:{ light:createReefLight([rock],603,441,true) }, IX:() => 0, scaleX:6, scaleY:4 };
  const serial = { ...fluid, canopy:createCanopy(603,441,true) };
  const worker = { IX:fluid.IX, scaleX:6, scaleY:4 };
  const leaf = {}, other = {};
  const strip = { p1:{pos:{x:-11,y:446},radius:2,localReserve:1}, p2:{pos:{x:13,y:446},radius:2,localReserve:1},
    restLength:24, girth:.6, armor:.2, barb:.1, conductivity:.15, photo:.8 };
  let shaded = false, clear = false, dim = false;
  for (const tick of [2124,30918,30919,22061]) {
    clock.advance(tick);
    rock.x = tick === 2124 ? 600 : 200;
    fluid.reefs.light.rebuild();
    const canopy = prepareCanopy(fluid,settings,sun,2);
    serial.canopy.reset();
    for (const c of [canopy,serial.canopy]) {
      c.add(leaf,1,5,4);
      c.add(other,-4,0,4);
      addStripLight(c,{springs:[strip]});
    }
    canopy.launch();
    assert.equal(lightFrame(fluid), null);
    sampleSun(jobs.shift(),workerClock);
    const frame = structuredClone(lightFrame(fluid));
    applyLight(worker,frame);
    const localLeaf = {collectorSlot:collectorSlot(fluid,leaf)};
    const localStrip = structuredClone(strip);
    localStrip.collectorSlot = collectorSlot(fluid,strip);
    const value = fluid.reefs.light.transmission(1,5);
    shaded ||= value < 1;
    clear ||= value === 1;
    dim ||= clock.lightAt(1,5) < 1;
    for (const light of [.73,.05,0]) {
      fluid.lightField[0] = light;
      assert.equal(worker.lightField[0],fluid.lightField[0]);
      assert.equal(incidentLight(worker,worker.lightField[0],1,5,localLeaf),
        incidentLight(serial,fluid.lightField[0],1,5,leaf));
      assert.equal(worker.canopy.solar.collect(localLeaf),serial.canopy.solar.collect(leaf));
      const harvest = (water, edge) => maintainLinks({ lightField:water.lightField, springs:[edge] },
        water,settings,1/60,null,1);
      assert.deepEqual(harvest(worker,localStrip),harvest(serial,strip));
      assert.equal(localStrip.p1.localReserve,strip.p1.localReserve);
      assert.equal(localStrip.p2.localReserve,strip.p2.localReserve);
    }
    assert.equal(collectorSlot(fluid,{}),-1);
    assert.equal(worker.canopy.solar.collect({collectorSlot:-1}),0);
    assert.equal(worker.canopy.invalid,false);
    incidentLight(worker,.7,1.1,5,localLeaf);
    assert.equal(worker.canopy.invalid,true);
    clock.advance(tick+1);
    assert.equal(lightFrame(fluid),null);
  }
  assert.ok(shaded && clear && dim);
});

test('ambient light for a motor follows its own climate clock, and a missing clock rejects the proposal', () => {
  const origin = {rules:221,width:603,height:441,fieldSize:97,seed:1321,tick:2123};
  const reference=climateFor(origin);
  const worker={climate:climateFor({...origin})}, missing={};
  for (const tick of [2124,30918,30919,22061]) {
    reference.advance(tick);
    applyLight(worker,{tick});
    assert.equal(worker.climate.tick,tick);
    assert.equal(worker.climate.lightAt(1,5),reference.lightAt(1,5));
    assert.equal(worker.canopy.invalid,false);
    applyLight(missing,{tick});
    assert.equal(missing.canopy.invalid,false);
    missing.climate.lightAt(1,5);
    assert.equal(missing.canopy.invalid,true);
  }
});
