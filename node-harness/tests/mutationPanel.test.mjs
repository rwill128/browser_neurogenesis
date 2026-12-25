import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { tune } from '../../sim-server/public/observatory/panels.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

test('the viewer describes mutation according to the saved rules', async (t) => {
  const nodes = {};
  const previous = globalThis.document;
  globalThis.document = { getElementById: (id) => (nodes[id] ??= {}) };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  for (const rules of [32, 31, 222, 223]) {
    const w = await createBasin({ rules, gpu: false });
    t.after(() => w.dispose());
    const { packet } = packView(w, null);
    const view = unpackView(packet);
    assert.equal(view.rules, rules);
    tune(view);
    assert.match(nodes.settings.innerHTML, rules >= 32 ? /Mutation strength/ : /Anatomy variation/);
    if (rules >= 222) {
      view.controls.mutation = 48;
      let applied;
      view.setControls = controls => { applied = controls; };
      nodes.resetSettings.onclick();
      const expected = rules === 222 ? 75 : 10;
      assert.equal(applied.mutation, expected);
      assert.equal(view.controls.mutation, expected);
      assert.ok(nodes.settings.innerHTML.includes('id="mutationValue">' + expected + '%'));
    } else {
      delete packet.meta.rules;
      tune(unpackView(packet));
      assert.match(nodes.settings.innerHTML, /Anatomy variation/);
    }
  }
});
