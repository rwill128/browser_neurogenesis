import assert from 'node:assert/strict';
import test from 'node:test';
import { filters, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const body = (id, x, y, regionId = 0) => ({
  id, observation: { regionId }, generation: 1, activityFlags: 0, getAveragePosition: () => ({ x, y }),
});
function world(...population) {
  return {
    population, rules: 106, width: 12, height: 6, fluid: { size: 3, scaleX: 4, scaleY: 2 },
    textures: { chemistry: new Uint8ClampedArray(36) },
  };
}
const find = w => observeLife(w, 'deepWater');

test('deep water compares the displayed 8-bit depth with 82%, independently of dye or regional means', () => {
  assert.ok(filters.some(([id, label]) => id === 'deepWater' && label === 'In deep water'));
  const w = world(body(0, 6, 3));
  w.textures.chemistry.fill(255);
  w.textures.chemistry[4 * 4 + 3] = 209;
  assert.equal(find(w).count, 0);
  w.textures.chemistry[4 * 4 + 3] = 210;
  assert.equal(find(w).count, 1);
  delete w.textures;
  assert.equal(find(w).count, 0);
  w.state = { depthField: new Float32Array(9) };
  for (const d of [0, .82, 209.49 / 255, 209.51 / 255, 1]) {
    w.state.depthField[4] = d;
    const byte = Uint8ClampedArray.of(w.state.depthField[4] * 255)[0];
    assert.equal(find(w).count, Number(byte / 255 >= .82));
  }
});

test('both seam directions wrap, old walls clamp, and the second filter and region remain independent', () => {
  const a = body(0, -.1, 6.1), b = body(1, 12, -.1, 1), c = body(2, 6, 2);
  const w = world(a, b, c);
  a.reefGrips = c.reefGrips = 1;
  w.textures.chemistry[2 * 4 + 3] = 255;
  assert.equal(find(w).body, a);
  w.textures.chemistry[6 * 4 + 3] = 255;
  assert.equal(find(w).count, 2);
  assert.equal(observeLife(w, 'deepWater', 1).body, b);
  assert.equal(observeLife(w, 'deepWater', null, 0, true).body, b);
  for (const [first, second] of [['grip', 'deepWater'], ['deepWater', 'grip']]) {
    const match = observeLife(w, first, null, null, false, second);
    assert.equal(match.count, 1);
    assert.equal(match.body, a);
  }
  w.rules = 85;
  w.textures.chemistry[6 * 4 + 3] = 0;
  assert.equal(find(w).body, b);
  a.getAveragePosition = () => { throw new Error('unrelated search sampled the map'); };
  assert.equal(observeLife(w, 'grip').count, 2);
});

test('live, linked and recorded searches follow the sampled terrain without materializing recorded cells', async t => {
  const w = await createBasin({ seed: 11, scale: 1, rules: 94, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const { fluid, state } = w, p = w.population[0].getAveragePosition();
  state.depthField.fill(.82);
  state.depthField[fluid.IX(Math.floor(p.x / fluid.scaleX), Math.floor(p.y / fluid.scaleY))] = .9;
  const first = packView(w).packet, view = unpackDisplay(first), film = unpackRecording(first);
  const expected = find(w);
  assert.ok(expected.count > 0 && expected.count < w.population.length);
  view.waterOmitted = true; // The linked viewer retains the current depth in chemistry alpha.
  for (const sample of [view, film]) {
    assert.equal(find(sample).count, expected.count);
    assert.equal(find(sample).body.id, expected.body.id);
  }
  w.tick = 240;
  state.depthField.fill(0);
  unpackDisplay(packView(w).packet, view);
  assert.equal(find(view).count, 0);
  assert.equal(find(film).count, expected.count);
  assert.ok(film.population.every(b => b.shape === null));
});
