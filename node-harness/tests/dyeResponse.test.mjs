import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { rayTransmittance } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';

async function experiment(t, rules = 148) {
  const w = await createBasin({ seed: 1321, gpu: false, rules });
  t.after(() => w.dispose());
  const b = w.population[0];
  Object.assign(b, { dyePreferredHue: 0, dyeResponseSign: 1, dyeResponseGain: 1, dyeHueTolerance: 0.05 });
  b.dyeNodeTypeAffinity.PHOTOSYNTHETIC = 1;
  function sample(r, g, blue) {
    w.fluid.densityR.fill(r);
    w.fluid.densityG.fill(g);
    w.fluid.densityB.fill(blue);
    return b._getDyeEcologyStateAtBodyCenter();
  }
  const photo = state => b._resolveDyeEffectScale(state, { affinityKey: 'PHOTOSYNTHETIC', weight: 0.55 });
  const fertility = state => b._resolveDyeEffectScale(state, { weight: 0.7 });
  return { b, fluid: w.fluid, sample, photo, fertility };
}

test('clear or gray fluid has no hue signal, while dense gray still obscures vision and inhibits emission', async t => {
  const { b, fluid, sample, photo, fertility } = await experiment(t);
  const transmission = () => rayTransmittance(fluid, { x: 10, y: 20 }, { x: 48, y: 20 }, []);
  for (const sign of [1, -1]) for (const hue of [0, 0.1, 0.5, 0.999]) {
    b.dyeResponseSign = sign;
    b.dyePreferredHue = hue;
    const clear = sample(0, 0, 0);
    assert.equal(clear.response, 0);
    assert.equal(clear.match, 0.5);
    assert.equal(photo(clear), 1);
    assert.equal(fertility(clear), 1);
    assert.equal(clear.emitterInhibitionScale, 1);
    assert.equal(transmission(), 1);
    const gray = sample(240, 240, 240);
    assert.equal(gray.response, 0);
    assert.equal(fertility(gray), 1);
    assert.ok(gray.overexposure > 0);
    assert.ok(gray.emitterInhibitionScale < 1);
    assert.ok(transmission() < 0.01);
  }
});

test('dilution is continuous, preserves signed affinities and approaches neutral from either side', async t => {
  const { b, sample, photo, fertility } = await experiment(t);
  for (const sign of [1, -1]) {
    b.dyeResponseSign = sign;
    for (const value of [0.001, 1, 32, 64, 127.5, 255]) {
      const red = sample(value, 0, 0);
      const green = sample(0, value, 0);
      assert.ok(Math.abs(red.response - sign * Math.fround(value) / 255) < 1e-12);
      assert.ok(green.response * sign < 0 && Math.abs(green.response) <= value / 255 + 1e-10);
      if (value < 1) {
        assert.ok(Math.abs(photo(green) - 1) < 0.00001);
        assert.ok(Math.abs(fertility(red) - 1) < 0.00001);
      }
    }
    assert.equal(sample(150, 50, 50).response, sample(100, 0, 0).response);
  }
});

test('rules 1–3 retain their original clear-water response on replay', async t => {
  for (const rules of [1, 2, 3]) {
    const { sample, photo, fertility } = await experiment(t, rules);
    const clear = sample(0, 0, 0);
    assert.equal(photo(clear), 1.55);
    assert.equal(fertility(clear), 1.7);
    assert.equal(fertility(sample(0, 0.001, 0)), 0.35);
  }
});

test('internal dye samples are private to the body and independent of diagnostic snapshots', async t => {
  const w = await createBasin({ seed: 1321, gpu: false });
  t.after(() => w.dispose());
  const [first, second] = w.population;
  w.fluid.densityR.fill(144);
  const prior = first._getDyeEcologyStateAtBodyCenter(true);
  const snapshot = first._getDyeEcologyStateAtBodyCenter();
  const copy = { ...snapshot };
  const neighbor = second._getDyeEcologyStateAtBodyCenter(true);
  assert.deepEqual(prior, snapshot);
  w.fluid.densityR.fill(0);
  w.fluid.densityB.fill(99);
  const next = first._getDyeEcologyStateAtBodyCenter(true);
  assert.equal(next, prior);
  assert.equal(next.b, 99);
  assert.equal(next.r, 0);
  assert.deepEqual(next, first._getDyeEcologyStateAtBodyCenter());
  assert.equal(neighbor.r, 144);
  assert.deepEqual(snapshot, copy);
});

test('new chemistry leaves the old broad hue bonus and fertility penalty inactive, even in dense water', async t => {
  const { sample, photo, fertility } = await experiment(t, 149);
  for (const rgb of [[255, 0, 0], [0, 255, 0], [255, 255, 255]]) {
    const state = sample(...rgb);
    assert.equal(state.response, 0);
    assert.equal(state.overexposure, 0);
    assert.equal(state.emitterInhibitionScale, 1);
    assert.equal(photo(state), 1);
    assert.equal(fertility(state), 1);
  }
});
