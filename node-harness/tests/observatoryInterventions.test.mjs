import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, compareTraits, cellMix, WIDTH, HEIGHT } from '../../sim-server/public/observatory/world.mjs';

test('feed, stir and shade change local resources, flow and light in the running world', async t => {
  const w = await createBasin({ seed: 1321, gpu: false });
  t.after(() => w.dispose());
  const { particles, lightField } = w.state;
  const { fluid } = w;
  const x = WIDTH * 0.43, y = HEIGHT * 0.35;
  const center = fluid.IX(Math.floor(x / fluid.scaleX), Math.floor(y / fluid.scaleY));
  const start = particles.length, light = lightField[center], far = lightField[0];

  w.brush('feed', x, y);
  assert.ok(particles.length > start);
  assert.ok(particles.slice(start).every(p => Math.hypot(p.pos.x - x, p.pos.y - y) <= 17));
  w.brush('stir', x, y, 2, -3);
  assert.ok(fluid.Vx[center] > 0 && fluid.Vy[center] < 0 && fluid.densityB[center] > 0);
  assert.equal(fluid.densityB[0], 0);
  w.brush('shade', x, y);
  const shaded = lightField[center];
  assert.ok(shaded < light * 0.1);
  assert.equal(lightField[0], far);
  for (let i = 0; i < 12; i++) w.step();
  assert.ok(lightField[center] > shaded && lightField[center] < light, 'shade recovers gradually');
});

test('an inherited cell change reaches both the newborn record and the birth log', async t => {
  // This R95 birth occurs within 300 ticks while the parent is still alive.
  const w = await createBasin({ seed: 1321, gpu: false, rules: 95 });
  t.after(() => w.dispose());
  while (!w.changed && w.tick < 300) w.step();
  const event = w.events.find(e => /Gained|Lost/.test(e.text));
  assert.ok(event, 'expected a visible cell-type change');
  const child = w.living.get(event.id);
  const parent = w.living.get(child.parentBodyId);
  assert.equal(event.root, parent.lineageRootId);
  assert.equal(child.observation.parent, parent.id);
  const traits = compareTraits(parent, child);
  assert.ok(traits.anatomyChanged);
  assert.notEqual(parent.observation.cellMix, child.observation.cellMix);
  assert.equal(child.observation.change, traits.description);
  assert.equal(event.text, child.observation.change);
  assert.ok(parent.observation.offspring > 0);
});

test('a maturity mutation alone does not count as a changed cell mix', () => {
  const blueprintPoints = [{ nodeType: 1 }, { nodeType: 2 }];
  const parent = { blueprintPoints, reproductionCooldownGene: 101 };
  const child = { blueprintPoints: [...blueprintPoints].reverse(), reproductionCooldownGene: 102 };
  assert.equal(cellMix(parent), cellMix(child));
  assert.deepEqual(compareTraits(parent, child), {
    anatomyChanged: false, description: 'Maturity gene 101 → 102'
  });
});

test('history retains the latest 30 seconds of measured population and founder counts', async t => {
  // The R95 birth log overflows before the first 30-second history rollover.
  const w = await createBasin({ seed: 1321, gpu: false, rules: 95 });
  t.after(() => w.dispose());
  // Cross the first rollover using real world steps, including founder deaths.
  const observed = [];
  assert.deepEqual(w.history[0].intake, [0, 0, 0]);
  for (let tick = 0; tick <= 1815; tick++) {
    if (tick) w.step();
    if (tick % 15 === 0) {
      const roots = new Set(w.population.map(b => b.lineageRootId)).size;
      observed.push({ tick, count: w.population.length, roots });
      const { intake } = w.history.at(-1);
      assert.equal(intake.length, 3);
      assert.ok(intake.every(n => Number.isFinite(n) && n >= 0));
    }
  }
  assert.deepEqual(w.history.map(({ tick, count, roots }) => ({ tick, count, roots })), observed.slice(-121));
  assert.ok(w.events.length <= 36 && w.births > w.events.length);
});
