import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import {
  bodyComparison,
  musclePanel,
  inspectMuscles,
} from '../../sim-server/public/observatory/development.mjs';

test('pin individual muscles across a view refresh, losing another link and changing selection', async (t) => {
  const w = await createBasin({ seed: 23, gpu: false, scale: 1, rules: 14 });
  t.after(() => w.dispose());
  let b;
  for (let i = 0; i < 600 && !b; i++) {
    w.step();
    b = w.population.find((c) => c.muscles?.length >= 2 && c.energyCostFromMuscleTension > 0);
  }
  assert.ok(b);
  const send = (id) => {
    const { packet, transfer } = packView(w, id);
    return structuredClone(packet, { transfer });
  };
  const view = unpackView(send(b.id));
  const d = view.development;
  assert.equal(d.muscles.length, b.muscles.length);
  assert.equal(new Set(d.muscles.map((m) => m.key)).size, b.muscles.length);
  const m = d.muscles[1],
    spring = b.muscles[1];
  assert.equal(m.activation, spring.activation);
  assert.equal(m.tension, spring.muscleTension);
  assert.equal(d.holdCost, b.energyCostFromMuscleTension);
  assert.ok(!view.population.some((b) => b.muscles));
  const subject = view.living.get(b.id);
  const pin = m.key;
  const html = bodyComparison(subject, d, nodeNames, true, pin);
  assert.equal(html.match(/stroke="#fff7cf"/g).length, 2);
  const panel = musclePanel(subject, d, nodeNames, () => '', pin);
  assert.equal(panel.match(/aria-pressed="true"/g).length, 1);
  assert.ok(panel.includes('data-muscle="' + pin + '"'));
  m.activation = 47;
  assert.notEqual(spring.activation, 47);
  w.step();
  unpackView(send(b.id), view);
  assert.equal(view.development.muscles.find((m) => m.key === pin).activation, spring.activation);
  // Removing an earlier edge moves the numeric index. Reversing endpoints
  // leaves this particular muscle's identity unchanged.
  const filtered = b.springs.filter((s) => s !== b.muscles[0]);
  const reversed = { ...spring, p1: spring.p2, p2: spring.p1 };
  const i = filtered.indexOf(spring);
  filtered[i] = reversed;
  const [after] = inspectMuscles({ springs: filtered, muscles: [reversed] });
  assert.equal(after.edge, m.edge - 1);
  assert.equal(after.key, pin);
  unpackView(send(null), view);
  assert.equal(view.development, null);
  const other = w.population.find((c) => !c.muscles);
  unpackView(send(other.id), view);
  assert.deepEqual(view.development.muscles, []);
  assert.equal(
    musclePanel(view.living.get(other.id), view.development, nodeNames, () => '', pin),
    '',
  );
});
