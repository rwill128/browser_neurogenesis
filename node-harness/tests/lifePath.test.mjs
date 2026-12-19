import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  startPath,
  extendPath,
  copyPath,
  markFirstChild,
  validPath,
} from '../../sim-server/public/observatory/lifePath.mjs';
import {
  lifePath,
  pathPanel,
  pathSites,
  pathDrawing,
} from '../../sim-server/public/observatory/lifePathView.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

function sample() {
  const w = { tick: 0, width: 100, height: 100, rules: 99 },
    c = { x: 99, y: 50 };
  const b = {
    massPoints: [
      { pos: { x: 96, y: 46 }, radius: 2 },
      { pos: { x: 102, y: 54 }, radius: 3 },
    ],
    observation: { experience: { first: null }, tick: 0 },
    getAveragePosition: () => c,
  };
  const p = (b.observation.path = startPath(b, c, w));
  const step = (x) => {
    c.x = x;
    w.tick++;
    extendPath(p, c, w.tick, w);
  };
  return { w, c, b, p, step };
}
test('crossing a seam takes two units and clips the line at both margins', () => {
  const { w, p, b, step } = sample();
  assert.equal(p.size, 15);
  step(1);
  assert.equal(p.far, 2);
  assert.equal(p.length, 2);
  assert.ok(validPath(b, w));
  const camera = { view: { x: 50, y: 50, w: 100, h: 100, z: 1 }, screenPos: (q) => q };
  const drawing = pathDrawing(w, camera, pathSites(p), p, () => '');
  assert.match(drawing, /M99.00 50.00L100.00 50.00/);
  assert.match(drawing, /M0.00 50.00L1.00 50.00/);
  assert.doesNotMatch(drawing, /M99.00 50.00L1.00 50.00/);
});
test('an excursion between samples and the first child survive repeated thinning and a changing body', () => {
  const { w, b, p, step } = sample();
  step(1);
  b.observation.experience.first = { age: 1 };
  markFirstChild(b, w);
  step(47);
  step(99);
  b.massPoints.pop();
  const early = copyPath(p);
  for (let t = 4; t <= 30000; t++) {
    step(99);
    if (t % 600 === 0) assert.ok(validPath(b, w));
  }
  markFirstChild(b, w);
  assert.equal(p.size, 15);
  assert.equal(p.length, 96);
  assert.equal(p.far, 48);
  assert.deepEqual(p.first, [1, 1, 50, 2]);
  assert.equal(p.stride, 768);
  assert.ok(p.xy.length <= 128);
  assert.equal(early.stride, 12);
  assert.deepEqual(early.xy, [99, 50]);
  const sites = pathSites(p);
  assert.equal(sites.at(-1).age, 30000);
  assert.equal(sites.find((q) => q.key === 'peak').age, 2);
  assert.match(pathPanel(p, 'life-path'), /6.40/);
  for (const corrupt of [
    (q) => q.xy.push(42),
    (q) => (q.stride *= 2),
    (q) => (q.length = 1),
    (q) => (q.peak[1] = 2),
    (q) => (q.peak[0] = 0),
    (q) => q.first[0]++,
    (q) => (q.x = NaN),
    (q) => (q.size = 0),
  ]) {
    const v = copyPath(p);
    corrupt(v);
    b.observation.path = v;
    assert.equal(validPath(b, w), false);
  }
});
async function hash(w) {
  const h = createHash('sha256');
  for await (const c of checkpointFrames(w)) h.update(c);
  return h.digest('hex');
}
test('normal births and sprouts keep private live paths through a save and selected packet reuse', async (t) => {
  const make = (rules) => createBasin({ rules, scale: 1, seed: 11, habitat: 'archipelago', gpu: false });
  const w = await make(99);
  t.after(() => w.dispose());
  const until = (world, at) => {
    while (world.tick < at) world.step();
  };
  until(w, 767);
  const saved = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => saved.dispose());
  assert.equal(await hash(saved), await hash(w));
  const id = 6;
  const v = unpackDisplay(packView(w, id).packet);
  const original = lifePath(v, v.living.get(id));
  assert.equal(original.first[0], 631);
  assert.notEqual(original.xy, w.living.get(id).observation.path.xy);
  let births = 0;
  for (const world of [w, saved]) {
    while (world.tick < 1500) {
      world.step();
      for (const b of world.population) {
        const p = b.observation.path;
        if (b.observation.tick === world.tick) {
          assert.equal(p.length, 0);
          assert.equal(p.far, 0);
          if (b.observation.journey) births++;
        }
        assert.ok(validPath(b, world), world.tick + ' ' + b.id);
      }
    }
  }
  assert.ok(births > 0);
  assert.equal(original.age, 767);
  assert.equal(await hash(saved), await hash(w));
  const prior = await make(98);
  t.after(() => prior.dispose());
  until(prior, 1500);
  assert.equal(w.births, prior.births);
  assert.deepEqual(
    w.population.map((b) => b.getAveragePosition()),
    prior.population.map((b) => b.getAveragePosition()),
  );
  unpackDisplay(packView(prior, id, v.buffers).packet, v);
  assert.equal(lifePath(v, v.living.get(id)), undefined);
  assert.equal(pathPanel(undefined), '');
  w.population[0].observation.path.far = Infinity;
  await assert.rejects(loadFrames(checkpointFrames(w), undefined, { gpu: false }));
});

test('an earlier maximum still counts when the parent comes home', () => {
  const { w, b, p, step } = sample();
  step(20);
  step(99);
  b.observation.experience.first = { age: 2 };
  markFirstChild(b, w);
  assert.equal(p.first[3], 21);
  assert.ok(validPath(b, w));
  p.first[3] = 0;
  assert.equal(validPath(b, w), false);
  p.first[3] = 21;
  p.first[1] = 98;
  assert.equal(validPath(b, w), false);
});
