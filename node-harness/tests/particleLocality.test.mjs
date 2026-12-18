import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { captureRngSnapshot } from '../../sim-server/public/full-sim/js/engine/rngState.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { decodeParticles, encodeParticles } from '../../sim-server/public/observatory/specimens.mjs';

const fingerprint = async (w) => {
  const h = createHash('sha256');
  for await (const bytes of checkpointFrames(w)) h.update(bytes);
  return h.digest('hex');
};
const clock = (w) => captureRngSnapshot(w.checkpoint.rng);
const parcel = (p) => [p.pos.x, p.pos.y, p.vel.x, p.vel.y, p.life, p.walkKey, p.walkAge];
const brain = (b) => b.brain?.brainNode?.neuronData;

test('a real food brush can change nearby eyes without moving unrelated particles, pollen releases or motor noise', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 4, rules: 36, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 8; i++) w.step();
  const file = await new Response(saveStream(w)).blob();
  const eye = w.living.get(521).massPoints.find((p) => p.nodeType === 6);
  const x = eye.pos.x + 1,
    y = eye.pos.y + 1;
  function observe(v, feed) {
    const old = v.state.particles.slice(),
      rng = clock(v);
    if (feed) v.brush('feed', x, y);
    assert.deepEqual(clock(v), rng);
    assert.equal(v.state.particles.length, old.length + (feed ? 15 : 0));
    const samples = [];
    for (let j = 0; j < 2; j++) {
      v.step();
      samples.push({
        old: old.map(parcel),
        releases: v.dispersal.motes
          .filter((m) => m.kind === 'pollen')
          .map((m) => [m.donor.record.id, m.age, m.x, m.y]),
        decisions: new Map(
          v.population.flatMap((b) => {
            const nd = brain(b);
            if (!nd?.currentFrameActionDetails?.length) return [];
            const q = b.getAveragePosition();
            return [
              [
                b.id,
                {
                  d: Math.hypot(q.x - x, q.y - y),
                  input: Array.from(nd.pendingState),
                  actions: nd.currentFrameActionDetails.map((a) => a.sampledAction),
                  energy: b.creatureEnergy,
                },
              ],
            ];
          }),
        ),
      });
    }
    return samples;
  }
  const ref = observe(w, false);
  const v = await loadStream(file.stream());
  t.after(() => v.dispose());
  const edited = observe(v, true);
  let sensed = 0;
  for (const [i, row] of ref.entries()) {
    if (!i) assert.deepEqual(edited[i].old, row.old);
    // A nearby drifting grain can move differently in a changed current.
    // Check the donor and age everywhere, and positions at a distance.
    assert.equal(edited[i].releases.length, row.releases.length);
    for (const [j, grain] of row.releases.entries()) {
      const far = Math.hypot(grain[2] - x, grain[3] - y) > 600;
      assert.deepEqual(edited[i].releases[j].slice(0, far ? 4 : 2), grain.slice(0, far ? 4 : 2));
    }
    let far = 0;
    for (const [id, a] of row.decisions) {
      const b = edited[i].decisions.get(id);
      if (a.d > 600) {
        assert.deepEqual(b, a);
        far++;
      } else if (a.d < 120 && a.input.some((x, j) => x !== b?.input[j])) sensed++;
    }
    assert.ok(far > 400);
  }
  assert.ok(sensed > 0);
});

test('particle drift and decay stay with a particle through unrelated insertion, removal and reordering', async (t) => {
  const w = await createBasin({ seed: 457, scale: 1, rules: 36, gpu: false });
  t.after(() => w.dispose());
  const group = w.state.particles.slice(0, 12);
  const copies = decodeParticles(encodeParticles(group), w.state);
  const extra = copies.splice(2, 1)[0];
  copies.reverse();
  const origin = new Map(group.map((p) => [p.walkKey, p]));
  assert.equal(origin.size, group.length);
  withRandomSource(
    () => assert.fail('walking consumed a global draw'),
    () => {
      for (let i = 0; i < 90; i++) {
        for (const p of group) p.update(1 / 60);
        for (const p of copies) p.update(1 / 60);
        if (i % 2) extra.update(1 / 60);
      }
    },
  );
  for (const p of copies) assert.deepEqual(parcel(p), parcel(origin.get(p.walkKey)));
  assert.equal(extra.walkAge, 45);
});

test('save, resume and a second feed repeat all particle draws and reject impossible motion state', async (t) => {
  const w = await createBasin({ seed: 3500, gpu: false, rules: 36 });
  t.after(() => w.dispose());
  w.step();
  w.brush('feed', 310, 210);
  w.step();
  const blob = await new Response(saveStream(w)).blob();
  const step = async (v) => {
    v.brush('feed', 210, 130);
    for (let i = 0; i < 15; i++) v.step();
    return fingerprint(v);
  };
  const expected = await step(w),
    v = await loadStream(blob.stream());
  t.after(() => v.dispose());
  assert.equal(await step(v), expected);
  const p = v.state.particles[0];
  for (const [k, bad] of [
    ['walkKey', undefined],
    ['walkKey', Number.MAX_SAFE_INTEGER + 1],
    ['walkAge', -1],
    ['walkAge', 0.5],
  ]) {
    const value = p[k];
    p[k] = bad;
    await assert.rejects(loadStream(saveStream(v)), /checkpoint/);
    p[k] = value;
  }
});
