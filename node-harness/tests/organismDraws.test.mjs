import test from 'node:test';
import assert from 'node:assert/strict';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import {
  captureRngSnapshot,
  sampleStandardNormal,
} from '../../sim-server/public/full-sim/js/engine/rngState.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('event addresses separate all four phases, high limbs and long mutation sequences', () => {
  const streams = organismDraws(0);
  function sample(at, id = 31, tick = 211) {
    const draw = at(id, tick);
    return Array.from({ length: 8 }, () => draw());
  }
  const cases = Object.values(streams).flatMap((at) => [
    sample(at),
    sample(at, 31 + 2 ** 32),
    sample(at, 31, 211 + 2 ** 32),
    sample(at, 31, 212),
  ]);
  assert.equal(new Set(cases.map((a) => a.join(','))).size, cases.length);
  assert.notDeepEqual(cases[0], sample(organismDraws(1).update));
  assert.deepEqual(cases[0], sample(streams.update));
  const next = streams.fertilize(31, 211);
  const first = Array.from({ length: 4 }, () => next());
  for (let i = 4; i < 4096; i++) next();
  assert.notDeepEqual(
    Array.from({ length: 4 }, () => next()),
    first,
  );
  assert.deepEqual(sample(streams.fertilize).slice(0, 4), first);
});

test('an unpaired normal draw from one embryo cannot enter a later one', () => {
  const { fertilize } = organismDraws(7319);
  const other = fertilize(8, 991);
  sampleStandardNormal(other);
  const target = fertilize(51, 300);
  const fresh = organismDraws(7319).fertilize(51, 300);
  for (let i = 0; i < 5; i++) assert.equal(sampleStandardNormal(target), sampleStandardNormal(fresh));
  // The same donor can release on adjacent ticks and its grains can
  // arrive together. The release tick remains part of the address.
  assert.notEqual(sampleStandardNormal(fertilize(51, 301)), sampleStandardNormal(fertilize(51, 300)));
});

test('development, direct births, fertilization and deaths leave the ambient food stream untouched', async (t) => {
  const w = await createBasin({ rules: 49, gpu: false, seed: 7319 });
  t.after(() => w.dispose());
  // Leave the existing food, water, light and all life cycles running.
  // Disable only the ongoing random rain of external food.
  w.controls.food = 0;
  const before = captureRngSnapshot(w.checkpoint.rng);
  for (let i = 0; i < 450; i++) w.step();
  assert.ok(w.deaths > 0 && w.dispersal.stats.pollinated > 0 && w.dispersal.stats.germinated > 0);
  assert.ok(w.births > w.dispersal.stats.germinated);
  assert.deepEqual(captureRngSnapshot(w.checkpoint.rng), before);
  w.controls.food = 100;
  w.step();
  w.step();
  assert.notDeepEqual(captureRngSnapshot(w.checkpoint.rng), before);
});
