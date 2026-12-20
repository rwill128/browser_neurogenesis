import assert from 'node:assert/strict';
import test from 'node:test';
import { observeBuilds, summarizeBuilds } from '../../scripts/audit-bud-order.mjs';

test('the growth audit assigns each ordered bud one outcome and counts a delayed head only once', () => {
  const grid = {};
  const w = { state: { spatialGrid: grid }, tick: 11, living: new Map() };
  const ledger = observeBuilds(w);
  function begin(id, count) {
    const body = { id, observation: { tick: 1 } };
    const items = Array.from({ length: count }, (_, i) => ({ point: { nodeType: i } }));
    const program = { pending: items.slice(), perCell: 2 };
    function place(i) {
      grid.observeBud(body, program.pending[i], null, program, i);
      program.pending.splice(i, 1);
    }
    w.living.set(id, body);
    place(0);
    body.maturation = program;
    return { body, items, place };
  }
  const { body, items, place } = begin(7, 4);
  grid.observeBudWait(body, items[1], 'blocked');
  place(1);
  w.tick++;
  grid.observeBudWait(body, items[1], 'blocked');
  place(1);
  w.tick++;
  place(0);
  begin(8, 2);
  w.living.delete(8);
  begin(9, 3);
  const other = begin(10, 3);
  grid.observeBudWait(other.body, other.items[1], 'blocked');
  grid.observeBudWait(other.body, other.items[1], 'expired');
  grid.observeBudWait(other.body, other.items[2], 'unsupported');
  ledger.close();
  assert.deepEqual(Object.getOwnPropertyNames(grid), []);
  assert.equal(ledger.rows[0].cells[1].blocked, 11);
  assert.deepEqual(summarizeBuilds(ledger.rows), {
    builds: 4,
    ordered: 12,
    allPlaced: 1,
    emerged: 7,
    death: 1,
    pending: 2,
    expired: 1,
    unsupported: 1,
    passed: 1,
    returned: 1,
    blocked: 2,
  });
});
