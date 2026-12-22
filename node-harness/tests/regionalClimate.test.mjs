import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { climateFor, localEpoch, REGIONAL_RULES } from '../../sim-server/public/observatory/regionalClimate.mjs';
import { EPOCH_RULES, epochAt } from '../../sim-server/public/observatory/epochs.mjs';
import { incidentLight } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { planktonFlux } from '../../sim-server/public/observatory/foodLight.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const seed = 3396761542;
const options = { gpu: false, seed, habitat: 'archipelago', rules: REGIONAL_RULES, controller: 'adaptive' };
const fixture = () => ({ ...options, tick: 0, width: 2400, height: 1760, fieldSize: 384 });

test('the same resource cycles reach distinct shores without seams or a permanent sanctuary', () => {
  const w = fixture();
  const sky = climateFor(w);
  const early = [], late = [];
  for (let x = 0; x < w.width; x += 37) {
    const y = x * 1.13;
    const lag = sky.delayAt(x, y);
    assert.equal(sky.delayAt(x + w.width, y - w.height), lag);
    assert.ok(Math.abs(sky.delayAt(x, -.0001) - sky.delayAt(x, .0001)) <= 1);
    assert.ok(Math.abs(sky.delayAt(-.0001, y) - sky.delayAt(.0001, y)) <= 1);
    if (lag < 1500) early.push([x, y]);
    if (lag > 16500) late.push([x, y]);
    assert.equal(localEpoch(w, x, y, 0).light, 1);
    for (const dt of [0, 7000, 12000, 19000, 24000, 31000]) {
      const e = localEpoch(w, x, y, dt + lag), control = epochAt(seed, dt);
      assert.equal(e.source, control.source);
      assert.equal(e.light, control.light);
      assert.equal(e.food, control.food);
      assert.equal(e.start, control.start + lag);
    }
  }
  assert.ok(early.length && late.length);
  assert.ok(localEpoch(w, ...early[0], 7500).light < .4);
  assert.equal(localEpoch(w, ...late[0], 7500).light, 1);
  assert.notEqual(climateFor({ ...w, seed: 1321 }).delayAt(0, 0), sky.delayAt(0, 0));
});

test('rolling sky matches point forecasts through a shared start, reverse seeks and wraparound', () => {
  const w = { ...fixture(), epochOrigin: 13, regionalStart: 12013 };
  const sky = climateFor(w);
  for (const tick of [13, 7013, 12012, 12013, 12014, 19013, 32767, 32768, 32769, 90001, 2 ** 32 + 9000, 12014, 16]) {
    w.tick = tick;
    sky.advance(tick);
    for (let i = 0; i < sky.n ** 2; i += 139) {
      const x = (i % sky.n + .5) * w.width / sky.n, y = (Math.floor(i / sky.n) + .5) * w.height / sky.n;
      const e = localEpoch(w, x, y);
      assert.equal(sky.lightAt(x, y), e.light);
      assert.equal(sky.foodAt(x, y), e.food);
      assert.equal(sky.lightAtIndex(i), e.light);
      assert.equal(sky.foodAtIndex(i), e.food);
      if (tick < w.regionalStart) assert.deepEqual(e, epochAt(seed, tick, w.epochOrigin));
      else if (tick < w.regionalStart + sky.delayAt(x, y)) assert.equal(e.food, 1);
    }
  }
  w.regionalStart += 12000;
  assert.notEqual(climateFor(w), sky);
  w.rules = EPOCH_RULES;
  assert.equal(climateFor(w), undefined);
});

test('real incident light and new food sample the receiving location, including outside Archipelago', async t => {
  for (const habitat of ['archipelago', 'twilight']) {
    const w = await createBasin({ ...options, habitat });
    t.after(() => w.dispose());
    const flux = habitat === 'archipelago' ? planktonFlux(seed, w.fluid, w.state.depthField, w.targetNutrients) : () => 1;
    w.tick = 19999;
    w.step();
    let dim = 0, scarce = 0;
    for (let x = 0; x < w.width; x += 5) for (let y = 0; y < w.height; y += 5) {
      const e = localEpoch(w, x, y);
      const received = incidentLight(w.fluid, .75, x, y);
      const shade = w.fluid.reefs?.light?.transmission(x, y) ?? 1;
      assert.ok(Math.abs(received - .75 * e.light * w.fluid.canopy.transmission(x, y, undefined, shade)) < 1e-10);
      if (e.light < .5) dim++;
      const chance = flux(x, y) * e.food;
      if (!chance) continue;
      if (e.food < .5) scarce++;
      assert.equal(w.state.ambientFood(x, y, () => chance * .999), true);
      assert.equal(w.state.ambientFood(x, y, () => chance), false);
    }
    assert.ok(dim && scarce);
  }
});

test('regional copies preserve old worlds, finish any shared epoch and restore the same weather and residents', async t => {
  const copy = async (w, startEpochs = false) => {
    const next = await loadFrames(checkpointFrames(w), undefined, { gpu: false, startEpochs });
    t.after(() => next.dispose());
    return next;
  };
  const old = await createBasin({ ...options, rules: 174 });
  t.after(() => old.dispose());
  for (let i = 0; i < 17; i++) old.step();
  const original = await digest(old);
  const fork = await copy(old, 'regional');
  assert.equal(fork.epochOrigin, 17);
  assert.equal(fork.rules, REGIONAL_RULES);
  assert.equal(fork.recolonization.start, 17);
  assert.equal(await digest(old), original);
  const shared = await copy(old, true);
  for (let i = 0; i < 6; i++) shared.step();
  const regional = await copy(shared, 'regional');
  assert.equal(regional.epochOrigin, 17);
  assert.equal(regional.regionalStart, 12017);
  assert.equal(regional.recolonization.start, 23);
  assert.deepEqual(localEpoch(regional, 123, 456), epochAt(seed, 23, 17));
  assert.equal((await copy(shared)).rules, EPOCH_RULES);
  const restored = await copy(regional);
  assert.equal(restored.regionalStart, 12017);
  for (let i = 0; i < 22; i++) { regional.step(); restored.step(); }
  assert.equal(await digest(restored), await digest(regional));
  assert.deepEqual(restored.recolonization, regional.recolonization);
  await assert.rejects(copy(regional, 'regional'), /174 or 175/);
  const packet = packView(regional).packet, display = unpackDisplay(packet);
  assert.equal(display.regionalStart, 12017);
  assert.deepEqual(display.recolonization, regional.recolonization);
  assert.throws(() => unpackDisplay({ ...packet, recolonization: null }), /regional population/);
  assert.throws(() => unpackDisplay({ ...packet, meta: { ...packet.meta, regionalStart: 12016 } }), /epoch origin/);
  const legacy = unpackDisplay(packView(old).packet, display);
  assert.equal(legacy.regionalStart, undefined);
  assert.equal(legacy.recolonization, undefined);
  regional.regionalStart--;
  await assert.rejects(copy(regional));
});
