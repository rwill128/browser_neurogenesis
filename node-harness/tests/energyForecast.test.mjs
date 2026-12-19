import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const make = (rules) => createBasin({ rules, scale: 1, seed: 11, habitat: 'archipelago', gpu: false });
const brain = (w) => w.living.get(6).brain.brainNode.neuronData;
const until = (w, tick) => {
  while (w.tick < tick) w.step();
};
async function hash(w) {
  const h = createHash('sha256');
  for await (const c of checkpointFrames(w)) h.update(c);
  return h.digest('hex');
}

test('a partial window spanning a meal and full reserves resumes exactly, including its pending choice', async (t) => {
  const w = await make(101);
  t.after(() => w.dispose());
  until(w, 158);
  const nd = brain(w);
  const rows = nd.experienceBuffer;
  assert.ok(rows.at(-2).reward > 10);
  assert.ok(rows.at(-2).forecast > 0);
  assert.equal(rows.at(-1).reward, 0);
  assert.equal(rows.at(-1).forecast, 0);
  assert.ok(nd.rewardBaseline > 0);
  assert.equal(nd.pendingForecast, 0);
  const loaded = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => loaded.dispose());
  assert.equal(await hash(loaded), await hash(w));
  for (const [target, key, bad] of [
    [nd, 'pendingForecast', undefined],
    [nd, 'lastForecast', NaN],
    [nd, 'lastForecast', 123],
    [nd, 'rewardBaseline', undefined],
    [nd, 'experienceBuffer', null],
    [nd, 'pendingForecast', nd.rewardBaseline + 1],
    [rows[0], 'forecast', undefined],
    [rows.at(-1), 'forecast', Infinity],
  ]) {
    const previous = target[key];
    target[key] = bad;
    await assert.rejects(loadFrames(checkpointFrames(w), undefined, { gpu: false }));
    target[key] = previous;
  }
  until(w, 358);
  until(loaded, 358);
  assert.equal(await hash(loaded), await hash(w));
});

test('rewinding selected detail clears later energy estimates and investment history even across rule changes', async (t) => {
  const w = await make(101);
  t.after(() => w.dispose());
  until(w, 1);
  const first = packView(w, 6).packet;
  until(w, 158);
  const current = packView(w, 6).packet;
  const view = unpackDisplay(current);
  assert.equal(brain(view).lastForecast, 0);
  assert.equal(brain(view).lastReward, 0);
  brain(view).lastInvestment = { age: 157 };
  unpackDisplay(first, view);
  assert.equal(brain(view).lastForecast, undefined);
  assert.equal(brain(view).lastInvestment, undefined);
  unpackDisplay(current, view);
  assert.equal(brain(view).lastForecast, 0);
  const earlier = await make(100);
  t.after(() => earlier.dispose());
  until(earlier, 158);
  assert.equal(brain(earlier).pendingForecast, undefined);
  assert.ok(brain(earlier).experienceBuffer.every((row) => !('forecast' in row)));
  unpackDisplay(packView(earlier, 6).packet, view);
  assert.equal(brain(view).lastForecast, undefined);
});
