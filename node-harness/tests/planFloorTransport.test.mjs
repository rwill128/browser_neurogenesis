import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { openBackgroundEngine } from '../../scripts/background-engine.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { FLOOR_INTERVAL } from '../../sim-server/public/observatory/planFloor.mjs';
import { openSession } from '../../sim-server/public/observatory/session.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';

const options = { seed: 1321, scale: 1, gpu: false };

test('an empty world reaches the next introduction both in the background and in the viewer', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'neurogenesis-floor-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'empty.ngz');
  const world = await createBasin(options);
  let empty;
  try {
    for (const b of world.population) b.creatureEnergy = -100;
    world.step();
    assert.equal(world.population.length, 0);
    assert.equal(world.dispersal.motes.length, 0);
    world.setPlanFloor(true, 4);
    empty = await buffer(saveStream(world));
  } finally {
    world.dispose();
  }
  await writeFile(file, empty);
  const engine = await openBackgroundEngine(file);
  const end = FLOOR_INTERVAL + 2;
  let background;
  try {
    assert.equal(engine.viable, true);
    while (engine.tick < end) {
      const tick = engine.tick;
      await engine.step(end - tick);
      assert.ok(engine.tick > tick);
    }
    assert.ok(engine.population > 0);
    background = await buffer(engine.stream());
  } finally {
    await engine.dispose();
  }
  const errors = [];
  let view;
  const session = openSession(null, v => { view = v; }, e => errors.push(e));
  t.after(() => session.close());
  await session.load(new Blob([empty]));
  view.setPlanFloor(false, 4);
  assert.equal((await session.progress()).viable, false);
  session.step();
  assert.equal((await session.progress()).tick, 1);
  view.setPlanFloor(true, 4);
  for (let i=1; i<end; i++) session.step();
  await session.clock(false, 1);
  assert.equal(view.tick, end);
  assert.equal(view.births, 0);
  assert.equal(view.planFloor.introduced, engine.population);
  const floor = view.planFloor;
  await session.load(new Blob([background]));
  assert.deepEqual(view.planFloor, floor);
  assert.deepEqual(errors, []);
});

test('a paused floor edit reaches the worker, its save and the next frame without advancing time', async t => {
  let view;
  const errors = [];
  const session = openSession(null, v => { view = v; }, e => errors.push(e));
  t.after(() => session.close());
  await session.start(options);
  assert.equal(view.planFloor.enabled, true);
  assert.equal(view.planFloor.minimum, 10);
  const fresh = await session.save();
  view.setPlanFloor(false, 10);
  const off = await session.save();
  await session.load(fresh);
  assert.equal(view.planFloor.enabled, true);
  // The off-at-ten encoding is also the format of older saves with no floor.
  await session.load(off);
  assert.equal(view.planFloor.enabled, false);
  await session.start(options);
  assert.equal(view.planFloor.enabled, true);
  const counts = view.planFloor.counts;
  assert.equal(Object.values(counts).reduce((a,b) => a+b), view.population.length);
  view.setPlanFloor(true, 7);
  const save = await session.save();
  assert.equal(view.tick, 0);
  assert.deepEqual(view.planFloor, { enabled: true, minimum: 7, introduced: 0, counts });
  view.setPlanFloor(false, 13);
  await session.clock(false, 1);
  assert.equal(view.planFloor.enabled, false);
  assert.equal(view.planFloor.minimum, 13);
  await session.load(save);
  assert.deepEqual(view.planFloor, { enabled: true, minimum: 7, introduced: 0, counts });
  assert.equal(typeof view.setPlanFloor, 'function');
  await session.start({ ...options, rules: 185 });
  assert.equal(view.planFloor, undefined);
  assert.equal(view.setPlanFloor, undefined);
  assert.deepEqual(errors, []);
});

test('body plan counts are validated in both live and replay views, and absent from historical frames', async t => {
  const world = await createBasin(options);
  t.after(() => world.dispose());
  const { packet } = packView(world);
  const { planFloor: floor } = packet;
  const view = unpackDisplay(packet);
  assert.deepEqual(view.planFloor, floor);
  for (const patch of [
    { enabled: 1 }, { minimum: 0 }, { minimum: 2.5 }, { minimum: 51 }, { introduced: -1 }, { introduced: 1 },
    { counts: null }, { counts: { ...floor.counts, radial: -1 } },
    { counts: { ...floor.counts, segmented: floor.counts.segmented + 1 } },
  ]) {
    const invalid = { ...packet, planFloor: { ...floor, ...patch } };
    assert.throws(() => unpackDisplay(invalid, view), /body plan census/);
    assert.throws(() => unpackRecording(invalid), /body plan census/);
  }
  assert.deepEqual(view.planFloor, floor);
  delete packet.planFloor;
  assert.equal(unpackDisplay(packet, view).planFloor, undefined);
});
