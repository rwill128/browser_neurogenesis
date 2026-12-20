import assert from 'node:assert/strict';
import test from 'node:test';
import { OUTLOOK_RULES, carryReturns, closeOutlookWindow } from '../../sim-server/public/full-sim/js/classes/mouthOutlook.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-11, `${actual} vs ${expected}`);
}

test('advances telescope for every decision, including scores from before the first window', () => {
  // This checks the unnormalized credit, before clipping and changing the
  // policy. It does not imply that the resulting weight updates cancel.
  for (const gamma of [.5, .971, 1]) {
    const e = { count: 0, outlook: {} }, nd = { expectation: e };
    const extra = [0]; // one old decision immediately before the first batch
    let prior = 0;
    for (const [n, advance] of [[2, 13], [7, -5], [32, 2.5], [10, 0], [3, 0]]) {
      const start = extra.length;
      e.count += n;
      nd.experienceBuffer = Array(n - 1);
      closeOutlookWindow(nd, advance);
      const b = e.outlook.boundary;
      if (!advance && !prior) {
        assert.equal(b, undefined);
        break;
      }
      assert.deepEqual(b, { at: e.count, prior, advance, span: n });
      const original = Float64Array.from({ length: n }, (_, j) => .375 - j);
      const values = original.slice(), past = -1.25;
      const incoming = carryReturns(values, n, past, gamma, b) - past;
      // Eligibility of a prior decision arrives with one factor of gamma
      // per elapsed step, including the first step into this window.
      for (let i = 0; i < start; i++) extra[i] += incoming * gamma ** (start - i);
      for (let j = 0; j < n; j++) extra.push(values[j] - original[j]);
      for (let i = 0; i < extra.length; i++) close(extra[i], advance * gamma ** (extra.length - 1 - i));
      prior = advance;
    }
  }
});

const brain = (w, id) => w.living.get(id).brain.brainNode.neuronData;
async function fixture(t) {
  const w = await createBasin({ rules: OUTLOOK_RULES, seed: 1321, scale: 1, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  while (w.tick < 100) w.step();
  return w;
}

async function restore(t, w) {
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  return copy;
}

// The t100 choices close a real ten-step window on the next settlement.
// Only #32 and #42 request an advance, for this one settlement alone.
function step(w, carry = false) {
  const grid = w.state.spatialGrid, b = w.living.get(32).brain;
  const train = b._trainRecurrentPolicy;
  let gradient;
  assert.ok(!('useExpectation' in grid) && !Object.hasOwn(b, '_trainRecurrentPolicy'));
  if (carry) Object.defineProperty(grid, 'useExpectation', { configurable: true,
    value: body => body.id === 32 || body.id === 42 ? 'carry' : undefined });
  Object.defineProperty(b, '_trainRecurrentPolicy', { configurable: true, value(nd) {
    gradient = nd.temporal.gradient.slice(); // trainTemporal clears this buffer
    return train.call(this, nd);
  } });
  try {
    w.step();
    assert.ok(gradient?.length);
    return gradient;
  } finally {
    delete b._trainRecurrentPolicy;
    if (carry) delete grid.useExpectation;
  }
}

function sameReference(a, b) {
  for (const key of ['lastReward', 'lastForecast', 'rewardBaseline', 'returnPower', 'lastAvgNormalizedReward'])
    assert.equal(a[key], b[key], key);
  assert.equal(a.expectation.last, b.expectation.last);
  assert.equal(a.expectation.error2, b.expectation.error2);
  assert.deepEqual(a.eligibility, b.eligibility);
  assert.deepEqual(a.temporal.trace, b.temporal.trace);
  assert.notDeepEqual(a.biasesO, b.biasesO);
}

test('R136 carries only on request and repays through both learners after restoring without the hook', async t => {
  const normal = await fixture(t), w = await restore(t, normal);
  const credits = new Map([32, 42].map(id => [id, brain(w, id).expectation.outlook.pending.credit]));
  assert.ok(credits.get(32) < 0 && credits.get(42) > 0);
  const base = step(normal), advanced = step(w, true);
  for (const [id, advance] of credits) {
    const a = brain(normal, id), b = brain(w, id);
    assert.equal(a.expectation.outlook.boundary, undefined);
    assert.deepEqual(b.expectation.outlook.boundary, { at: 100, span: 10, advance, prior: 0 });
    sameReference(a, b);
  }
  const trace = brain(w, 32).temporal.trace.slice(), amount = credits.get(32);
  assert.ok(trace.some(x => x !== 0));
  assert.notDeepEqual(brain(normal, 32).temporal.weights, brain(w, 32).temporal.weights);
  for (let j = 0; j < trace.length; j++) close(advanced[j] - base[j], amount * trace[j]);

  const resumed = await restore(t, w), forgiven = await restore(t, w);
  // Identical post-update state, with only the outstanding debt removed.
  for (const id of credits.keys()) delete brain(forgiven, id).expectation.outlook.boundary;
  for (let tick = 102; tick <= 110; tick++) {
    w.step();
    resumed.step();
    forgiven.step();
    const a = brain(resumed, 32).temporal.gradient, b = brain(forgiven, 32).temporal.gradient;
    for (let j = 0; j < trace.length; j++) close(a[j] - b[j], -amount * trace[j]);
  }
  w.step();
  const repaid = step(resumed), reference = step(forgiven);
  for (let j = 0; j < trace.length; j++) close(repaid[j] - reference[j], -amount * trace[j]);
  for (const [id, prior] of credits) {
    const a = brain(resumed, id), b = brain(forgiven, id);
    assert.deepEqual(a.expectation.outlook.boundary, { at: 110, span: 10, advance: 0, prior });
    sameReference(a, b);
  }
  assert.equal(await digest(w), await digest(resumed));
  while (w.tick < 121) { w.step(); resumed.step(); }
  for (const id of credits.keys()) assert.equal(brain(resumed, id).expectation.outlook.boundary, undefined);
  assert.equal(await digest(w), await digest(resumed));
});

test('restoring a carry receipt checks its timing, size, sign and outstanding forecast', async t => {
  const w = await fixture(t);
  step(w, true);
  const b = w.living.get(32), o = brain(w, 32).expectation.outlook;
  const decode = () => decodeBody(encodeBody(b), w.state, w.rules);
  const invalid = patch => {
    const receipt = o.boundary;
    try {
      o.boundary = { ...receipt, ...patch };
      assert.throws(decode, /Invalid/);
    } finally { o.boundary = receipt; }
  };
  assert.ok(decode());
  for (const patch of [{ at: 101 }, { at: 99 }, { at: 79 }, { span: 9 }, { span: 1 },
    { prior: Infinity }, { advance: 129 }, { advance: 0 }, { advance: -o.boundary.advance }]) invalid(patch);
  for (let i = 0; i < 4; i++) w.step();
  assert.ok(decode());
  invalid({ advance: -o.boundary.advance });
  invalid({ at: 101 });
  const mid = await restore(t, w);
  while (w.tick < 112) { w.step(); mid.step(); }
  assert.equal(await digest(mid), await digest(w));
});
