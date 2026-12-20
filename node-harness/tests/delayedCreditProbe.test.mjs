import assert from 'node:assert/strict';
import test from 'node:test';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { productCount } from '../../sim-server/public/full-sim/js/classes/sensoryProducts.mjs';

test('both held-out signs and the chosen continuation start with the same receptor memory', async t => {
  const forward = Brain.prototype._propagateBrainOutputs;
  let prior, triples = 0, mixed = 0, changing = 0;
  t.mock.method(Brain.prototype, '_propagateBrainOutputs', function (input) {
    const d = this.brainNode.neuronData, s = d.temporal;
    // The training body calls its own forward pass. Only the detached
    // evaluation reuses one recurrent state for three consecutive calls.
    if (this.softBody || !s?.slots.length) return forward.call(this, input);
    const before = s.senses.slice();
    const products = productCount(s.gene, s.slots.length);
    if (products) {
      assert.equal(s.products?.length, products);
      mixed++;
    }
    if (prior?.hidden === d.hiddenState) {
      assert.deepEqual(before, prior.senses);
      if (++prior.calls === 3) triples++;
    } else {
      prior = { hidden: d.hiddenState, senses: before, calls: 1 };
    }
    const result = forward.call(this, input);
    if (s.senses.some((x, i) => x !== before[i])) changing++;
    return result;
  });
  const argv = process.argv;
  t.after(() => { process.argv = argv; });
  process.argv = [...argv.slice(0, 2), '--rules', '113', '--start', '1700', '--seeds', '10',
    '--ticks', '100', '--held', '8', '--delays', '9'];
  t.mock.method(console, 'log', () => {});
  await import('../delayedCredit.mjs');
  assert.ok(mixed > 0 && changing > 0 && triples > 0);
});
