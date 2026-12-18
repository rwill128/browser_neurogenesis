import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackView, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { visitDrift } from '../../sim-server/public/observatory/displayGeometry.mjs';

function visible(view, ...bounds) {
  const rows = [];
  visitDrift(view,
    (m) => rows.push([m.kind, m.x, m.y, m.vx, m.vy, m.life, m.landed]),
    (p) => rows.push(['food', p.pos.x, p.pos.y, p.size, p.life]),
    ...bounds);
  return rows;
}

function populate(world, xs) {
  const ys = [1, 3, 5, 3];
  world.dispersal.motes = xs.map((x, i) => ({
    x, y: ys[i], vx: 1, vy: i, life: .25, kind: i ? 'seed' : 'pollen', landed: i === 2,
  }));
  world.state.particles = xs.map((x, i) => ({ pos: { x, y: ys[i] }, size: i + 1, life: .75 }));
}

test('live and recorded drift cull the same centers in order, including both edges', async (t) => {
  const w = await createBasin({ seed: 711, gpu: false });
  t.after(() => w.dispose());
  populate(w, [7, 8, 13, 14]);
  const { packet } = packView(w);
  const all = visible(unpackView(packet));
  assert.equal(all.length, 8);
  for (const view of [unpackDisplay(packet), unpackRecording(packet), unpackView(packet)]) {
    assert.deepEqual(visible(view, 10, 3, 3, 2), all.filter((row) => row[1] <= 13));
    assert.deepEqual(visible(view, 10, 3, 3, 0), [all[1], all[5]]);
    assert.deepEqual(visible(view, 99, 15, 1, 1), []);
    assert.deepEqual(visible(view), all);
    assert.equal(view.drift?.seeds, undefined);
    assert.equal(view.drift?.food, undefined);
  }
});

test('recycling the worker packet never leaves drift readers on a detached buffer', async (t) => {
  const w = await createBasin({ seed: 1321, gpu: false });
  t.after(() => w.dispose());
  function send(xs, reuse) {
    populate(w, xs);
    const { packet, transfer } = packView(w, null, reuse);
    return structuredClone(packet, { transfer });
  }
  const v = unpackDisplay(send([5, 6, 7, 8]));
  const body = v.population[0], cell = body.massPoints[0], first = v.buffers;
  const second = send([11, 12]);
  assert.equal(unpackDisplay(second, v), v);
  const recycled = structuredClone(first, { transfer: first });
  assert.equal(first[1].byteLength, 0);
  assert.equal(v.drift.particles.buffer, second.buffers[1]);
  assert.deepEqual(visible(v), visible(unpackView(second)));
  assert.equal(v.drift.food, undefined);
  const food = v.state.particles, seeds = v.dispersal.motes, p = food[0], m = seeds[0];
  assert.equal(food.length, 2);
  assert.equal(p.pos.x, 11);
  const third = send([27], recycled);
  unpackDisplay(third, v);
  structuredClone(second.buffers, { transfer: second.buffers });
  assert.equal(v.population[0], body);
  assert.equal(body.massPoints[0], cell);
  assert.equal(v.state.particles, food);
  assert.equal(v.dispersal.motes, seeds);
  assert.equal(food[0], p);
  assert.equal(seeds[0], m);
  assert.equal(m.x, 27);
  assert.equal(p.pos.x, 27);
  assert.equal(seeds.length, 1);
  assert.equal(food.length, 1);
  // The HTTP reader can reuse both buffers in place, even for empty frames.
  populate(w, []);
  const last = packView(w, null, v.buffers).packet;
  assert.equal(last.buffers[1], v.buffers[1]);
  unpackDisplay(last, v);
  assert.deepEqual(visible(v), []);
  assert.equal(seeds.length + food.length, 0);
});
