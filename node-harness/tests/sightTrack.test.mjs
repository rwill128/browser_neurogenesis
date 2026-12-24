import assert from 'node:assert/strict';
import test from 'node:test';
import { createSightTrack } from '../../scripts/sight-track.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const mouth = (x, y, radius = 1) => ({ pos: { x, y }, radius, nodeType: N.EATER });
function fixture() {
  const m = mouth(99, 79), other = mouth(93, 72), eye = { ...mouth(2, 3), nodeType: N.EYE };
  const food = { pos: { x: 2, y: 3 }, radius: 2, life: 1, walkKey: 12 };
  const body = { id: 0, massPoints: [eye, other, m], springs: [{ p1: m, p2: other }],
    creatureEnergy: 70, currentMaxEnergy: 85, energyGainedFromPhotosynthesis: 4,
    energyGainedFromPredation: 1, energyTransferredToOffspring: 3, observation: { seedIntake: 6 } };
  const w = { tick: 400, width: 100, height: 80, living: new Map([[body.id, body]]) };
  return { w, body, m, other, food };
}

test('R205 offline frames and receipts measure the fringe edge before a partial payment', () => {
  const { w, body, m, food } = fixture();
  w.rules = 205;
  body.surfaceGenes = { fringe: .5 };
  const track = createSightTrack(w, body, food, { film: true });
  m.pos = { x: 2, y: -.25 };
  food.radius = 1;
  track.bite(w, body, m, food, 4);
  track.step(w);
  const r = track.summary();
  assert.equal(r.opening.gap, 1.5);
  assert.equal(r.frames[0].cells[2][3], 1.5);
  assert.equal(r.firstPayment.gap, -.25);
  assert.equal(r.firstPayment.mouth[2], 1.5);
  assert.equal(r.frames[1].gap, .75);
});

test('the opening pose, end samples and actual partial receipts are distinct across both seams', () => {
  const { w, body, m, other, food } = fixture();
  const track = createSightTrack(w, body, food, { film: true });
  track.bite(w, body, m, structuredClone(food), 3); // Same key, another particle.
  m.pos.x = 2;
  track.step(w);
  w.tick++;
  food.radius = 1.5;
  track.bite(w, { id: 2 }, other, food, 7);
  m.pos.y = .6;
  food.radius = .5;
  track.bite(w, body, m, food, 4);
  m.pos.y = 3;
  body.creatureEnergy = 77;
  track.step(w);
  w.tick++;
  food.life = 0;
  food.isEaten = true;
  track.bite(w, { id: 2 }, other, food, 1);
  track.step(w);
  const r = track.summary();
  assert.deepEqual(r.opening, { tick: 400, cell: 3, gap: 2 });
  assert.deepEqual(r.closest, { tick: 400, cell: 3, gap: 1 });
  assert.ok(Math.abs(r.firstPayment.gap + .1) < 1e-12);
  assert.deepEqual(r.firstPayment.food, [2, 3, 1.5]);
  assert.deepEqual(r.firstPayment.mouth, [2, .6, 1]);
  assert.deepEqual([r.caught, r.amount, r.loose, r.consumedBy, r.lostAt], [401, 4, 7, 2, 402]);
  assert.deepEqual(r.paidTo, [
    { id: 2, first: 401, bites: 2, amount: 8 }, { id: 0, first: 401, bites: 1, amount: 4 },
  ]);
  assert.deepEqual(r.frames.map(f => [f.tick, f.step, f.meal, f.loose, f.gap]), [
    [400, 0, 0, 0, 2], [400, 1, 0, 3, 1], [401, 2, 4, 7, -1.5], [402, 3, 0, 7, null],
  ]);
  assert.deepEqual(r.frames[0].cells[2], [N.EATER, 99, 79, 1]);
  assert.deepEqual(r.frames[0].links, [[2, 1]]);
  assert.equal(r.frames.at(-1).food, null);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});

test('motion follows the original mouth through reordering, complete wraps and tissue loss', () => {
  const { w, body, m, other, food } = fixture();
  const track = createSightTrack(w, body, food);
  body.massPoints.reverse();
  for (let i = 1; i <= 120; i++, w.tick++) {
    m.pos.x = (m.pos.x + 4) % w.width;
    food.pos.y = (food.pos.y + 1) % w.height;
    other.pos = { ...food.pos };
    if (i === 31) body.massPoints.shift();
    track.step(w);
  }
  const r = track.summary();
  assert.deepEqual(r.motion[30], { tick: 429,
    mouth: { dx: 120, dy: 0, distance: 120, along: 72 },
    food: { dx: 0, dy: 30, distance: 30, along: 24 }, gap: Math.hypot(17, 34) - 3 });
  assert.equal(r.motion[120].mouth, null);
  assert.equal(r.motion[120].gap, null);
  assert.equal(r.motion[120].food.distance, 120);
  assert.equal(r.closest.cell, 2);
  assert.equal(r.closest.gap, -3);
  assert.equal(r.caught, null); // A negative sampled gap alone proves no payment.
  assert.ok(!('frames' in r));
});

test('death and decay are separate, and a posthumous child can be alive at the end', () => {
  const { w, body, food } = fixture();
  const track = createSightTrack(w, body, food, { film: true });
  body.energyGainedFromPhotosynthesis += 3;
  body.energyGainedFromPredation += 2;
  body.energyTransferredToOffspring += 5;
  body.observation.seedIntake += 6;
  w.living.delete(body.id);
  track.step(w);
  assert.throws(() => track.step(w), /each completed tick/);
  w.tick++;
  food.life = 0;
  track.step(w);
  w.tick++;
  w.living.set(1, { parentBodyId: 0, observation: { tick: 399 } });
  w.living.set(2, { pollenParentId: 0, observation: { tick: 402 } });
  w.living.set(3, { parentBodyId: 0, observation: { tick: 400 } });
  track.step(w);
  const r = track.summary();
  assert.deepEqual([r.death, r.lostAt, r.consumedBy, r.closest], [400, 401, null, null]);
  assert.deepEqual([r.initialReserve, r.finalReserve, r.light, r.prey, r.transferred, r.seeds, r.livingChildren],
    [70, null, 3, 2, 5, 6, 2]);
  assert.deepEqual(r.frames[1].food, [2, 3, 2]);
  assert.deepEqual(r.frames.at(-1).cells, []);
});

test('production optical and bite callbacks reproduce the untouched CPU world byte for byte', async t => {
  const w = await createBasin({ rules: 121, scale: 1, seed: 1321, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 4; i++) w.step();
  const control = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => control.dispose());
  const b = w.living.get(16), initial = b.energyGainedFromEating;
  let track;
  const grid = w.state.spatialGrid;
  Object.defineProperty(grid, 'observeFood', { configurable: true, value: {
    sight(who, eye, p) {
      if (who === b && !track) track = createSightTrack(w, b, p, { film: true });
    },
    bite(who, m, p, amount) { track?.bite(w, who, m, p, amount); },
  } });
  try {
    for (let i = 0; i < 30; i++) {
      w.step();
      track?.step(w);
    }
  } finally { delete grid.observeFood; }
  const r = track.summary();
  assert.deepEqual([r.start, r.end, r.steps, r.caught, r.consumedBy], [5, 34, 30, 28, b.id]);
  assert.equal(r.frames.length, 31);
  assert.equal(r.motion[30].food, null);
  assert.equal(r.closest.tick, 27);
  assert.ok(r.closest.gap > 0 && r.firstPayment.gap < 0);
  assert.equal(r.loose, b.energyGainedFromEating - initial);
  assert.equal(r.amount, r.loose);
  assert.equal(r.finalReserve, b.creatureEnergy);
  for (let i = 0; i < 30; i++) control.step();
  assert.equal(await digest(w), await digest(control));
});
