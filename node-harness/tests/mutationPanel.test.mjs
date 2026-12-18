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
  for (const rules of [32, 31]) {
    const w = await createBasin({ rules, gpu: false });
    t.after(() => w.dispose());
    const { packet } = packView(w, null);
    const view = unpackView(packet);
    assert.equal(view.rules, rules);
    tune(view);
    assert.match(nodes.settings.innerHTML, rules >= 32 ? /Mutation strength/ : /Anatomy variation/);
    delete packet.meta.rules;
    tune(unpackView(packet));
    assert.match(nodes.settings.innerHTML, /Anatomy variation/);
  }
});
