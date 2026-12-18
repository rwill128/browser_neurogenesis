import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewPlayer } from '../../sim-server/public/observatory/reviewPlayer.mjs';
import { feedingPanel } from '../../sim-server/public/observatory/feedingPanel.mjs';

function row(id, parent = -1, role = 1) {
  return {
    id,
    parent,
    donor: -1,
    region: 0,
    age: 1,
    x: 0,
    y: 0,
    count: 2,
    growth: 0,
    eaters: +(role === 1),
    predators: +(role === 0),
    light: 0,
    food: 0,
    prey: 0,
    cells: [1, 2 * role + 1, 1, 45],
  };
}

// Two lines, each retaining its role for a birth. The first two samples
// qualify. Delay the third so a user can navigate during the scan.
async function visit(t, action) {
  const stub = () => ({ style: {}, replaceChildren() {}, append() {}, setAttribute() {} });
  const elements = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, stub());
    return elements.get(id);
  };
  const doc = globalThis.document;
  globalThis.document = { getElementById: el, createElement: stub };
  t.after(() => {
    if (doc) globalThis.document = doc;
    else delete globalThis.document;
  });
  const a = [row(1), row(2, 1), row(3, 1, 0), row(4, 2), row(5, 3, 0)];
  const b = a.slice(-2).map((v) => ({ ...v, age: 61, food: v.eaters * 3, prey: v.predators * 4 }));
  const slow = Promise.withResolvers(),
    loading = Promise.withResolvers();
  const visits = [];
  const source = {
    ticks: [0, 60, 120],
    async parents(i) {
      if (i === 2) await slow.promise;
      return [a, b, []][i];
    },
    async frame(i) {
      if (i === 2) await loading.promise;
      return { view: { index: i } };
    },
  };
  const player = reviewPlayer(source, { view: {} }, { present() {}, pause() {}, notify: assert.fail });
  const panel = feedingPanel({
    player: () => player,
    pause() {},
    active: () => true,
    visitPair(item, i) {
      visits.push(i);
    },
  });
  panel.open(source);
  let pending;
  if (action === 'already loading') pending = player.seek(2);
  const work = el('feedingScan').onclick();
  if (action === 'pending') pending = player.seek(2);
  if (action === 'returned') {
    await player.seek(1);
    await player.seek(0);
  }
  if (action === 'cancel') await el('feedingScan').onclick();
  if (action === 'closed') {
    panel.open(null);
    player.close();
  }
  slow.resolve();
  await work;
  loading.resolve();
  await pending;
  if (pending) assert.equal(player.index, 2);
  if (action === 'cancel' || action === 'closed') assert.ok(el('feedingEvidence').hidden);
  else assert.equal(el('feedingEvidence').hidden, false);
  return visits;
}
for (const action of ['untouched', 'already loading', 'pending', 'returned', 'cancel', 'closed']) {
  test('recording scan respects navigation and cancellation, ' + action, async (t) => {
    assert.deepEqual(await visit(t, action), action === 'untouched' ? [1] : []);
  });
}
