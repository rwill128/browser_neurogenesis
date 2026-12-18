import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin, nodeNames, compareTraits } from '../../sim-server/public/observatory/world.mjs';
import { bodyComparison } from '../../sim-server/public/observatory/development.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

test('the birth marker stays on the inherited drawing and does not change the historical cell-mix counter', async (t) => {
  const w = await createBasin({ seed: 1321, rules: 31, gpu: false });
  t.after(() => w.dispose());
  const b = w.population.at(-1);
  for (const [planChange, mark, summary] of [
    [
      { division: b.blueprintPoints.length - 1 },
      /New cell along an inherited spring/,
      /Cell divided along a link/,
    ],
    [{ fusion: true }, /two-link cell fused/, /Joint fused/],
  ]) {
    b.planChange = planChange;
    const v = unpackView(packView(w, b.id).packet);
    assert.equal(observeLife(v, 'reshaped').body.id, b.id);
    assert.deepEqual(v.development.planChange, planChange);
    const html = bodyComparison(v.living.get(b.id), v.development, nodeNames, true);
    assert.match(html, mark);
    if (planChange.division) {
      const [inherited, living] = html.split('<figcaption>Inherited');
      assert.match(inherited, /#8be9eb/);
      assert.doesNotMatch(living, /#8be9eb/);
    }
    const changes = compareTraits(b, b);
    assert.equal(changes.anatomyChanged, false);
    assert.match(changes.description, summary);
  }
});
