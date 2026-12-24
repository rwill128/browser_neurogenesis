import test from 'node:test';
import assert from 'node:assert/strict';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';

const dt = 1 / 60;
const config = { WORLD_WIDTH: 253, WORLD_HEIGHT: 193, EVOLUTION_RULES: 204, IS_WORLD_WRAPPING: true };
const rock = (id, x, radius = 8, fixed = true) =>
  ({ id, x, y: 96, radius, fixed, mass: 8, vx: 0, vy: 0, grips: 0 });
const cell = (x, y) => ({ pos: { x, y }, prevPos: { x, y }, radius: 1, mass: 1 });

test('a particle projected off the sole candidate can hit a second rock outside the first tile', () => {
  const p = { pos: { x: 76, y: 96 }, vel: { x: 0, y: 0 }, life: 1, radius: 1 };
  // The second padded footprint starts at 81, beyond the [64, 80) tile.
  // The first hit pushes the particle to 89. The other surface stops it at 88.
  const state = { softBodyPopulation: [], particles: [p] };
  const snapshot = [rock(937, 68, 20), rock(2401, 109, 20)];
  createReefs({ state, config, snapshot }).step(dt);
  assert.equal(p.pos.x, 88);
});

test('each rock pair uses the initial bucket order even when a first projection crosses a bin', () => {
  const moving = rock(4, 94, 8, false);
  const snapshot = [moving, rock(11, 85), rock(29, 113)];
  const state = { softBodyPopulation: [], particles: [] };
  const reefs = createReefs({ state, config, snapshot });
  // The first surface pushes x to 101, crossing the 96 boundary. The
  // next pushes back to 97. Visiting either surface again changes the result.
  reefs.step(dt);
  assert.equal(moving.x, 97);
  assert.equal(moving.prevX, 94);
  assert.ok(reefs.visible(97, 96, 97, 96).includes(moving));
  const replacement = rock(450, 97);
  snapshot[0] = replacement;
  reefs.step(dt);
  assert.deepEqual(reefs.visible(97, 96, 97, 96), [replacement]);
});

test('periodic cell sweeps agree with forced broad queries across partial bins, grips and moving rocks', () => {
  function make() {
    const snapshot = [rock(43, 2, 10, false), rock(410, 236), rock(840, 94, 12, false)];
    snapshot[0].vx = -182;
    snapshot[2].vx = 241;
    const softBodyPopulation = [];
    for (const y of [85, 95, 96, 104, 118]) {
      for (let x = -1; x <= config.WORLD_WIDTH + 1; x += 2) {
        const p = cell(x, y);
        p.prevPos.x -= (x % 9) - 4;
        p.prevPos.y += (x % 7) - 3;
        p.canBeGrabber = p.isGrabbing = x % 5 === 0;
        softBodyPopulation.push({ massPoints: [p], springs: [] });
      }
    }
    const state = { softBodyPopulation, particles: [] };
    return { state, snapshot, reefs: createReefs({ state, config, snapshot }) };
  }
  const fast = make(), full = make();
  for (let i = 0; i < 6; i++) {
    // An impossible previous grip requests the ordered query. Preserve
    // all live grips so both runs exercise the same hold and release logic.
    for (const { massPoints: [p] } of full.state.softBodyPopulation)
      if (!p.reefContact?.gripped) p.reefContact = { gripped: true, id: -1 };
    fast.reefs.step(dt);
    full.reefs.step(dt);
    assert.deepEqual(fast.state, full.state);
    assert.deepEqual(fast.snapshot, full.snapshot);
  }
});
