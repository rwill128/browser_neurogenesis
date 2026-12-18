import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife, filters } from '../../sim-server/public/observatory/activity.mjs';
import { makeShapeReader, visitDrift } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { packView, unpackRecording, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';

function geometry({ massPoints, springs }) {
  return {
    cells: massPoints.map((p) => [
      p.pos.x,
      p.pos.y,
      p.radius,
      p.nodeType,
      p.neuronData,
      p.reefContact,
      p.currentExertionLevel,
      !!p.seesTarget,
      p.nearestTargetDirection ?? 0,
      motorFlow(p)?.x,
      motorFlow(p)?.y,
    ]),
    links: springs.map((s) => [massPoints.indexOf(s.p1), massPoints.indexOf(s.p2)]),
  };
}

test('recorded geometry streams every cell and edge while inspection keeps stable references', async (t) => {
  const world = await createBasin({ seed: 1321, gpu: false });
  t.after(() => world.dispose());
  for (let i = 0; i < 12; i++) world.step();
  const { packet } = packView(world, null, null, { exactGeometry: true });
  const draw = makeShapeReader();
  for (const legacy of [false, true]) {
    if (legacy) {
      delete packet.meta.eyeBearings;
      delete packet.meta.motorVectors;
    }
    const live = unpackView(packet),
      replay = unpackRecording(packet);
    for (const [key] of filters) {
      const summary = (w) => {
        const { body, ...counts } = observeLife(w, key);
        return { ...counts, id: body?.id };
      };
      assert.deepEqual(summary(replay), summary(live), key);
    }
    assert.equal(observeLife(replay, 'jet').count + observeLife(replay, 'paddle').count > 0, !legacy);
    // Deliberately alternate large and small animals, roles and legacy motor flags.
    const ordered = replay.population.slice().sort((a, b) => a.cellCount - b.cellCount);
    const inspect = ordered.at(-1);
    const links = inspect.springs,
      cells = inspect.massPoints;
    const original = geometry(inspect);
    assert.ok(links.length);
    for (let lo = 0, hi = ordered.length - 1; lo <= hi; lo++, hi--) {
      for (const body of [ordered[hi], ordered[lo]]) {
        const eager = live.living.get(body.id);
        assert.deepEqual(body.getAveragePosition(), eager.getAveragePosition());
        assert.deepEqual(body.getBoundingBox(), eager.getBoundingBox());
        assert.deepEqual(body.brain, eager.brain);
        assert.deepEqual(geometry(draw(body)), geometry(eager));
      }
    }
    assert.deepEqual(
      replay.population.filter((b) => b.shape).map((b) => b.id),
      [inspect.id],
    );
    assert.equal(inspect.massPoints, cells);
    assert.equal(inspect.springs, links);
    assert.deepEqual(geometry(inspect), original);
    for (const body of replay.population)
      assert.deepEqual(geometry(body), geometry(live.living.get(body.id)));
  }
});

test('streamed pollen, seeds and food preserve order and the full inspection arrays', async (t) => {
  const world = await createBasin({ seed: 711, gpu: false });
  t.after(() => world.dispose());
  for (const [i, kind] of ['pollen', 'seed', 'seed'].entries()) {
    world.dispersal.motes.push({
      x: i + 2,
      y: i + 1,
      vx: -i,
      vy: 0.01 * i,
      life: 1 - i / 8,
      kind,
      landed: i === 2,
    });
  }
  const { packet } = packView(world);
  const view = unpackRecording(packet),
    live = unpackView(packet);
  const motes = [],
    particles = [];
  visitDrift(
    view,
    (m) => motes.push({ ...m }),
    (p) => particles.push({ ...p, pos: { ...p.pos } }),
  );
  assert.ok(particles.length && motes.length >= 3);
  assert.deepEqual(motes, live.dispersal.motes);
  assert.deepEqual(particles, live.state.particles);
  assert.deepEqual(view.dispersal.motes, motes);
  assert.deepEqual(view.state.particles, particles);
  assert.equal(view.dispersal.motes, view.dispersal.motes);
  assert.equal(view.state.particles, view.state.particles);
});
