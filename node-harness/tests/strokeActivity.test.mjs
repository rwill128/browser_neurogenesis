import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { strokeActivity } from '../../sim-server/public/observatory/strokeActivity.mjs';
import {
  activityBytes,
  packView,
  unpackRecording,
  unpackView,
} from '../../sim-server/public/observatory/viewPacket.mjs';

test('only distinct living copies from the same paid stroke qualify as several arms', () => {
  const mark = (slot, mirror = 0, use = 0, name = 'site-1-0') => ({
    policyOrigin: 'dev/' + name + '/' + use + '/' + slot + '/' + mirror + '/tip/1/~1-0123456789abcdef',
  });
  const b = {
    growthProgramState: {
      siteUses: new Map([
        ['site-1-0', 2],
        ['site-1-1', 1],
      ]),
    },
    growthNodesAdded: 9,
    massPoints: [mark(0), mark(152), mark(26, 1, 2)],
    maturation: { pending: [{ point: mark(8) }] },
  };
  b.massPoints[0].policyOrigin += '/' + mark(26).policyOrigin;
  assert.equal(strokeActivity(b), 0);
  b.massPoints.push(mark(8), mark(9), mark(11), mark(26, 0, 1), mark(8, 1, 0, 'site-1-1'));
  assert.equal(strokeActivity(b), 1);
  b.massPoints.push(mark(8, 1));
  assert.equal(strokeActivity(b), 2);
  b.massPoints.at(-1).detached = true;
  assert.equal(strokeActivity(b), 1);
  b.massPoints.push(mark(26));
  assert.equal(strokeActivity(b), 2);
});

test('live, recycled and recorded frames find strokes without enlarging old recordings', async (t) => {
  const w = await createBasin({ gpu: false, seed: 7319, scale: 1, rules: 79 });
  t.after(() => w.dispose());
  const b = w.population.at(-1);
  const id = b.growthGenome.growthProgram.find((o) => o.op === 'GROW').site.id;
  b.growthProgramState = { siteUses: new Map([[id, 1]]) };
  b.growthNodesAdded = 2;
  b.growthEventsCompleted = 1;
  const [a, c] = b.massPoints;
  a.policyOrigin = 'dev/' + id + '/0/8/0/tip/1/support';
  c.policyOrigin = 'dev/' + id + '/0/8/1/tip/-1/support';
  const packet = packView(w, b.id).packet;
  const n = w.population.length;
  assert.equal(packet.counts.activities - activityBytes(n, 78), 2 * Math.ceil(n / 8));
  const live = unpackView(packet),
    recorded = unpackRecording(structuredClone(packet));
  for (const data of [w, live, recorded]) {
    for (const key of ['stroke', 'severalArms']) {
      const found = observeLife(data, key);
      assert.equal(found.count, 1);
      assert.equal(found.body.id, b.id);
    }
  }
  assert.ok(live.hasStrokes && recorded.hasStrokes);
  c.policyOrigin = null;
  unpackView(packView(w, b.id, live.buffers).packet, live);
  assert.equal(observeLife(live, 'severalArms').count, 0);
  assert.equal(observeLife(live, 'stroke').count, 1);
  assert.equal(observeLife(recorded, 'severalArms').count, 1);
  const prior = await createBasin({ gpu: false, seed: 7319, rules: 78 });
  t.after(() => prior.dispose());
  const old = packView(prior).packet;
  old.meta.rules = 79;
  assert.equal(unpackRecording(old).hasStrokes, false);
});
