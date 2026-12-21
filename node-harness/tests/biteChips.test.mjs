import assert from 'node:assert/strict';
import test from 'node:test';
import { CHIP_TICKS, snapshotBiteFlow, startBiteFlow } from '../../sim-server/public/observatory/biteFlow.mjs';
import { packView, unpackRecording, validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('local shell cuts retain the measured impact, even across skipped frames and a later moving bite', async t => {
  const w = await createBasin({ rules: 136, habitat: 'basin', scale: 1, seed: 4093, gpu: false });
  t.after(() => w.dispose());
  startBiteFlow(w);
  let impact;
  w.state.spatialGrid.observeStrike = (a,b,fang,p,paid,before,after, ...more) => {
    if (a.id !== 25 || b.id !== 26 || w.tick !== 54) return;
    const load = more.at(-1);
    impact = {
      tick: 54, order: 0, a: 25, b: 26,
      x: p.pos.x - p.radius * load.nx, y: p.pos.y - p.radius * load.ny,
      nx: -load.nx, ny: -load.ny, radius: p.radius, width: load.width,
      cleared: true, loss: before - after, slip: load.signed,
    };
  };
  while (w.tick < 57) w.step();
  assert.ok(impact.loss > 0 && impact.slip > 0);
  const flow = snapshotBiteFlow(w);
  assert.deepEqual(flow.chips.map(e => e.tick), [54,55,56,57]);
  assert.deepEqual(flow.chips[0], impact);
  assert.ok(validBiteFlow(flow, w));
  const { packet } = packView(w, null, undefined, { exactGeometry: true });
  const review = unpackRecording(structuredClone(packet));
  assert.deepEqual(review.biteFlow.chips, flow.chips);
  assert.ok(review.population.every(b => b.shape === null));
  flow.chips[0].x += 10;
  while (w.tick < 54 + CHIP_TICKS - 1) w.step();
  assert.deepEqual(snapshotBiteFlow(w).chips[0], impact);
  w.step();
  assert.equal(snapshotBiteFlow(w).chips[0].tick, 55);
  while (w.tick < 112) w.step();
  const block = snapshotBiteFlow(w).chips.find(e => e.a === 25 && e.tick === 112);
  assert.ok(block.loss > 0 && !block.cleared);
});

function scene() {
  const fang = { radius: 1 }, target = { radius: 2, pos: { x: 0, y: 10 } };
  const a = { id: 0, massPoints: [fang] };
  const b = { id: 1, massPoints: [target], surfaceGenes: { hardness: .5 } };
  const grid = {};
  const w = { tick: 0, rules: 133, living: new Map([[0,a],[1,b]]), state: { spatialGrid: grid } };
  const tooth = { ux: 1, uy: 0, x: 3, y: 0, d2: 9, first: 1, radius: 2 };
  const load = { nx: 1, ny: 0, width: 2, signed: 0, closing: .1, impulse: .1, friction: 0,
    work: .005, normalWork: .005, patch: { start: 0, count: 1, opposite: 0 } };
  startBiteFlow(w);
  w.tick++;
  const hit = (before, after = 0) => grid.observeBiteFlow(a, b, fang, target,
    0, before, after, 0, 1, 0, 0, after, tooth, 0, load);
  return { w, hit, snapshot: () => snapshotBiteFlow(w) };
}

test('a bare hit or unchanged surface adds no fragments and cannot erase an earlier cut', () => {
  const { w, hit, snapshot } = scene();
  hit(.15, .15);
  assert.equal(snapshot().chips, undefined);
  hit(.3);
  hit(0);
  const flow = snapshot();
  assert.equal(flow.chips.length, 1);
  assert.equal(flow.chips[0].order, 1);
  assert.equal(flow.chips[0].x, -2); // Surface point in the target's periodic image.
  assert.ok(!flow.rows[0].coatedLast && validBiteFlow(flow, w));
  w.living.delete(1);
  assert.deepEqual(snapshot().chips, flow.chips);
  w.tick += CHIP_TICKS;
  assert.equal(snapshot().chips, undefined);
});

test('a burst retains large and recent cuts in strike order without truncating bite history', () => {
  const { w, hit, snapshot } = scene();
  hit(.75);
  for (let i = 0; i < 100; ++i) hit(.1);
  w.tick += CHIP_TICKS - 1;
  hit(.01);
  const flow = snapshot();
  assert.equal(flow.chips.length, 64);
  assert.equal(flow.chips[0].order, 0);
  assert.equal(flow.chips[1].order, 39);
  assert.equal(flow.chips.at(-1).tick, w.tick);
  assert.equal(flow.rows[0].hits, 102);
  assert.ok(validBiteFlow(flow, w));
  w.tick++;
  assert.equal(snapshot().chips.length, 1);
  assert.equal(snapshot().rows[0].hits, 102);
});

test('reject unsafe or inconsistent cut histories while allowing films without one', () => {
  const { w, hit, snapshot } = scene();
  hit(.2);
  const { chips, ...legacy } = snapshot();
  assert.ok(validBiteFlow(legacy, w));
  const valid = chips => validBiteFlow({ ...legacy, chips }, w);
  assert.ok(valid(JSON.parse(JSON.stringify(chips))));
  for (const bad of [null, undefined, [], [null], [...chips, ...chips], Array(65).fill(chips[0])])
    assert.ok(!valid(bad));
  for (const bad of [{ tick: 2 }, { order: 2 }, { a: 8 }, { b: 0 }, { radius: 0 },
    { width: .1 }, { x: Infinity }, { y: NaN }, { nx: 0 }, { ny: .1 }, { slip: 1 },
    { cleared: false }, { loss: .5 }, { loss: 0 }]) assert.ok(!valid([{ ...chips[0], ...bad }]));
  const fake = structuredClone({ ...legacy, chips });
  fake.rows[0].contact.order = 1; // A single strike cannot have an earlier chip.
  assert.ok(!validBiteFlow(fake, w));
  w.tick += CHIP_TICKS;
  assert.ok(!valid(chips));
});
