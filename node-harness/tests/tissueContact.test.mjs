import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { MassPoint } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { MovementType } from '../../sim-server/public/full-sim/js/classes/constants.js';

// Close two cells along a horizontal normal. With an optional unloaded
// soft link the only initial force is self-contact in the production solver.
function compression(w, separation, { linked = false, anchored = false } = {}) {
  const b = w.population[0];
  const a = new MassPoint(200, 200, 1, 2);
  const c = new MassPoint(200 + separation, 200, 2, 2);
  if (anchored) a.movementType = MovementType.FIXED;
  b.massPoints = [a, c];
  b.springs = linked ? [new Spring(a, c, 200, 20, separation, false)] : [];
  b._performPhysicalUpdates(DT, null);
  assert.equal(b.isUnstable, false);
  assert.equal(a.pos.y, 200);
  assert.equal(c.pos.y, 200);
  const left = 200 - a.pos.x;
  const right = c.pos.x - (200 + separation);
  if (anchored) assert.equal(left, 0);
  else assert.ok(Math.abs(left - 2 * right) < 1e-10, 'no net impulse');
  return (2 * right) / (DT * DT);
}

test('a folding limb stays compliant before contact and pushes back without a net thrust', async (t) => {
  const w = await createBasin({ rules: 30, gpu: false });
  t.after(() => w.dispose());
  for (const linked of [false, true]) {
    assert.equal(compression(w, 4.5, { linked }), 0);
    assert.equal(compression(w, 3.875, { linked }), 0);
    const load = compression(w, 3, { linked });
    assert.ok(Math.abs(load - 180) < 1e-8, String(load));
    assert.ok(Math.abs(compression(w, 3, { linked, anchored: true }) - load) < 1e-8);
  }
});

test('opening an older world reinstalls its contact slope and leaves later worlds independent', async () => {
  for (const [rules, expected] of [[30, 180], [29, 4], [30, 180]]) {
    const w = await createBasin({ rules, gpu: false });
    try {
      assert.ok(Math.abs(compression(w, 3) - expected) < 1e-8);
    } finally {
      w.dispose();
    }
  }
});
