import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { bodyComparison, inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { nodeNames } from '../../sim-server/public/observatory/tissues.mjs';

const origin = (p) => p.policyOrigin;

test('a save during out-of-order growth keeps both mirrored branches and resumes the blocked tip', async (t) => {
  const start = async (rules) => {
    const w = await createBasin({ rules, habitat: 'basin', scale: 1, seed: 6, gpu: false });
    t.after(() => w.dispose());
    return w;
  };
  const old = await start(144),
    w = await start(145);
  const ref = old.living.get(7),
    body = w.living.get(7);

  // This animal buys two three-tip branches in one instruction. Nothing
  // interferes with placement until the first tip reaches full size.
  while (w.tick < 461) {
    old.step();
    w.step();
    if (w.tick === 404 || w.tick === 461) {
      assert.deepEqual(encodeBody(body), encodeBody(ref));
      assert.equal(w.checkpoint.rng.getState(), old.checkpoint.rng.getState());
    }
  }
  const [blocked, ready, child, next, last] = body.maturation.pending;
  const living = body.massPoints.map(origin);
  const paid = body.totalGrowthEnergySpent;
  assert.ok(paid > 0);
  const queue = [blocked, child, next, last].map((item) => origin(item.point));
  old.step();
  w.step();
  assert.equal(ref.maturation.active, null);
  assert.equal(ref.maturation.waiting, DT);
  assert.equal(origin(ref.maturation.pending[0].point), origin(blocked.point));
  assert.equal(body.maturation.active.point, ready.point);
  assert.equal(body.maturation.pending[0], blocked);
  assert.equal(body.maturation.waiting, 0);

  const replay = await loadStream(saveStream(w), undefined, { gpu: false });
  t.after(() => replay.dispose());
  assert.equal(replay.rules, 145);
  assert.equal(await digest(replay), await digest(w));
  const restored = replay.living.get(7);
  const { active, pending } = restored.maturation;
  assert.equal(active.point.deferredRole, blocked.point.nodeType);
  const read = (rules = 145) => decodeBody(encodeBody(restored), replay.state, rules);
  assert.throws(() => read(144), /Invalid/);
  for (const bad of [10, -1, '0', 1.2]) {
    active.point.deferredRole = bad;
    assert.throws(() => read(), /Invalid/);
  }
  active.point.deferredRole = blocked.point.nodeType;
  for (const p of [pending[0].point, restored.massPoints[0], restored.blueprintPoints[0]]) {
    p.deferredRole = 0;
    assert.throws(() => read(), /Invalid/);
    delete p.deferredRole;
  }
  assert.equal(await digest(replay), await digest(w));
  const detail = inspectDevelopment(restored, replay.rules, replay.fluid);
  assert.deepEqual(detail.advanced, [[living.length, ready.point.nodeType, blocked.point.nodeType]]);
  const diagram = () => bodyComparison(restored, detail, nodeNames, true);
  assert.match(diagram(), /Dashed lilac rings/);
  assert.ok(diagram().includes(nodeNames[blocked.point.nodeType].toLowerCase() + ' bud waited.'));
  detail.advanced = [[living.length, ready.point.nodeType, '<invalid>']];
  assert.doesNotMatch(diagram(), /Dashed lilac rings|<invalid>/);
  detail.advanced = undefined;
  assert.doesNotMatch(diagram(), /Dashed lilac rings/);
  assert.deepEqual(restored.massPoints.map(origin), [...living, origin(ready.point)]);
  assert.deepEqual(
    pending.map((item) => origin(item.point)),
    queue,
  );
  assert.equal(active.point, restored.massPoints.at(-1));
  assert.equal(active.rods[0].s, restored.springs.at(-1));
  assert.equal(active.rods[0].s.p2, active.point);

  // A later link can depend on either an already living point or an
  // earlier pending point. A detached copy with the same name won't do.
  const [head, dependent, extension, tip] = pending;
  assert.equal(dependent.links[0].p1, head.point);
  assert.equal(extension.links[0].p1, active.point);
  assert.equal(tip.links[0].p1, dependent.point);
  assert.equal(tip.axis, head.point);
  for (const { point, links } of pending) {
    assert.ok(!restored.massPoints.includes(point));
    assert.equal(point.tissueEnergy, undefined);
    assert.ok(!restored.springs.includes(links[0]));
    assert.equal(links[0].p2, point);
  }

  // The free branch extends again, then the original site clears. The
  // delayed branch's last tip never fits and its paid share expires.
  for (const [tick, item] of [
    [520, extension],
    [579, head],
    [637, dependent],
  ]) {
    while (w.tick < tick) {
      w.step();
      replay.step();
    }
    assert.equal(restored.maturation.active.point, item.point);
    assert.equal(restored.springs.at(-1), item.links[0]);
    assert.equal(restored.totalGrowthEnergySpent, paid);
  }
  while (w.tick < 754) {
    w.step();
    replay.step();
  }
  assert.equal(restored.maturation, null);
  assert.deepEqual(restored.massPoints.map(origin), [
    ...living,
    origin(ready.point),
    origin(next.point),
    origin(blocked.point),
    origin(child.point),
  ]);
  assert.equal(restored.totalGrowthEnergySpent, paid);
  assert.equal(await digest(replay), await digest(w));
});
