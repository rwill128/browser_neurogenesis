import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_RECEPTORS,
  SIGHT,
  LOCAL_DYE,
  FLOW,
  CONTACT,
  LIGHT,
  RAY_DYE,
  createTemporal,
  driveTemporal,
  settleTemporal,
  trainTemporal,
  clearTemporalCredit,
  restoreTemporal,
  temporalImprint,
  varyGene,
} from '../../sim-server/public/full-sim/js/classes/temporal.mjs';

const receptor = 'organ/locus/4/3/6/0/';
const head = receptor + 'Eye forward',
  lateral = receptor + 'Eye lateral';
const dye = receptor + 'Local G';
const layout = { inputs: ['seen/locus/4/3/6/0', head, lateral, dye], outputs: ['a/0', 'a/1', 'b/0', 'b/1'] };
const gene = { mask: SIGHT, halfLife: 3, rate: 0.18 };
const action = (outputIndex, sampledAction, mean = 0) => ({ outputIndex, sampledAction, mean });
const saved = (s) => structuredClone(s);

test('No initial motor direction, no effect from tonic input, no modification to input or scale', () => {
  const s = createTemporal(layout, gene);
  const x = [1, 0.2, -0.4, 0],
    y = [1, -0.2, 3, -0.4];
  driveTemporal(s, x, y);
  driveTemporal(s, x, y);
  assert.deepEqual(x, [1, 0.2, -0.4, 0]);
  assert.deepEqual(y, [1, -0.2, 3, -0.4]);
  assert.deepEqual([...s.senses.slice(-2)], [0, 0]);
  s.weights.set([0.8, 0.9, -0.1, 0.1]);
  driveTemporal(s, [1, 0.8, -0.3, 1], y);
  assert.notEqual(y[0], 1);
  assert.equal(y[1], -0.2);
  assert.equal(y[3], -0.4);
  assert(Math.hypot(...s.senses.slice(-2)) <= 1 + 1e-15);
});

test('Generic receptor masks include real physical sites and omit silent duplicated channels', () => {
  const names = ['Local G', 'Target B', 'Contact', 'Forward flow', 'Local light', 'Transmittance'];
  const eye = names.map((x) => receptor + x);
  const other = names.map((x) => 'organ/locus/4/3/2/' + x);
  const l = { ...layout, inputs: [layout.inputs[0], ...eye, ...other, receptor + 'Energy change'] };
  for (const [i, mask] of [LOCAL_DYE, RAY_DYE, CONTACT, FLOW, LIGHT, SIGHT].entries()) {
    const state = createTemporal(l, { ...gene, mask });
    assert.deepEqual(state.slots, [RAY_DYE, SIGHT].includes(mask) ? [i + 1] : [i + 1, i + 7]);
    driveTemporal(
      state,
      l.inputs.map(() => 0),
      [0, 0, 0, 0],
    );
    const x = l.inputs.map(() => 0);
    x[i + 1] = 0.125;
    driveTemporal(state, x, [0, 0, 0, 0]);
    settleTemporal(state, [action(2, -0.2)], 1, 0.98);
    trainTemporal(state, 1);
    assert(state.weights[state.slots.length] < 0);
    assert.equal(state.weights[0], 0);
  }
  assert.equal(createTemporal(l, { ...gene, mask: ALL_RECEPTORS }).slots.length, 10);
  const muted = createTemporal(l, { ...gene, mask: 0 });
  driveTemporal(muted, [1], []);
  assert.equal(muted.weights.length, 0);
  assert.notDeepEqual(
    varyGene(gene, 1, () => 0.5),
    gene,
  );
  assert.deepEqual(
    varyGene(gene, 0, () => {
      throw Error('Unexpected mutation draw');
    }),
    gene,
  );
});

test('An earlier return cannot train a later choice. Idle ticks, boundaries and immediate costs have distinct effects', () => {
  const s = createTemporal(layout, gene);
  s.senses.set([0.4, 0.1], 4);
  settleTemporal(s, [], 5, 0.9);
  assert(s.gradient.every((x) => x === 0));
  settleTemporal(s, [action(0, 0.6, 0.1)], 0, 0.9);
  trainTemporal(s, 1);
  assert(s.weights.every((x) => x === 0));
  settleTemporal(s, [], 0, 0.9);
  settleTemporal(s, [action(2, -0.3, 0.2)], 1, 0.9);
  const expected = [0.4 * 0.5 * 0.9 ** 2, 0.1 * 0.5 * 0.9 ** 2, -0.4, -0.1];
  expected.forEach((v, i) => assert(Math.abs(v - s.gradient[i]) < 1e-15));
  trainTemporal(s, 1);
  expected.forEach((v, i) => assert(Math.abs((v * 0.18) / (1 + 1e-6) - s.weights[i]) < 1e-15));
  clearTemporalCredit(s);
  assert(s.trace.every((x) => x === 0) && s.gradient.every((x) => x === 0));
});

test('Growth remaps channels and complete motor pairs by identity. Lost, novel and ambiguous pairs receive no credit', () => {
  const s = createTemporal(layout, gene);
  s.senses.set([1, 2, 3, 4, 0.1, 0.2]);
  s.weights.set([1, 2, 2.5, 3]);
  s.gradient.set([11, 12, 13, 14]);
  s.trace.set([21, 22, 23, 24]);
  const next = {
    inputs: [lateral, dye, head, layout.inputs[0]],
    outputs: ['b/0', 'b/1', 'a/0', 'a/1', 'c/0', 'c/1'],
  };
  const opts = { source: s, previous: layout, living: true, keepWindow: true };
  const grown = createTemporal(next, gene, opts);
  assert.deepEqual([...grown.senses], [2, 1, 4, 3, 0.2, 0.1]);
  assert.deepEqual([...grown.weights], [3, 2.5, 2, 1, 0, 0]);
  assert.deepEqual([...grown.trace], [24, 23, 22, 21, 0, 0]);
  assert.deepEqual([...grown.gradient], [14, 13, 12, 11, 0, 0]);
  const lost = createTemporal(next, gene, { ...opts, keepWindow: false });
  assert(lost.trace.every((x) => x === 0) && lost.gradient.every((x) => x === 0));
  const broken = createTemporal({ ...next, outputs: ['b/0', 'a/1', 'b/0', 'b/1'] }, gene, opts);
  assert(broken.weights.every((x) => x === 0));
  const changed = createTemporal({ ...next, inputs: [head, head, layout.inputs[0]] }, gene, opts);
  assert(changed.weights.every((x) => x === 0));
});

test('A detached imprint transmits one quarter of matched acquired weights and no recent state', () => {
  const s = createTemporal(layout, gene);
  s.weights.set([1, -2, 0.5, 3]);
  s.senses.set([0.2, 1, 0.3, 0.4, 0.1, 0.2]);
  s.trace.fill(5);
  s.gradient.fill(10);
  const imprint = temporalImprint(s);
  assert.deepEqual(Object.keys(imprint), ['gene', 'weights']);
  s.weights.fill(0);
  const restored = restoreTemporal(layout, imprint, true);
  const child = createTemporal(layout, gene, { source: restored, previous: layout });
  assert.deepEqual([...child.weights], [0.25, -0.5, 0.125, 0.75]);
  assert.deepEqual([...child.senses], [0, 0, -1, -1, 0, 0]);
  assert(child.gradient.every((x) => x === 0) && child.trace.every((x) => x === 0));
  const grandchild = createTemporal(layout, gene, { source: child, previous: layout });
  assert.equal(grandchild.weights[0], 0.0625);
  const different = createTemporal(layout, { ...gene, mask: LOCAL_DYE }, { source: child, previous: layout });
  assert(different.weights.every((x) => x === 0));
});

test('A partially settled save restores exactly and rejects invalid shapes or numbers', () => {
  const s = createTemporal(layout, gene);
  driveTemporal(s, [1, 0.2, 0.3, 0], [0, 0, 0, 0]);
  driveTemporal(s, [1, 0.5, 0.1, 0], [0, 0, 0, 0]);
  settleTemporal(s, [action(0, 0.5)], 0.3, 0.98);
  const wire = JSON.parse(JSON.stringify(s, (_, x) => (x instanceof Float64Array ? Array.from(x) : x)));
  const copy = restoreTemporal(layout, wire);
  for (const state of [s, copy]) {
    driveTemporal(state, [1, 0.1, 0.2, 0], [0, 0, 0, 0]);
    settleTemporal(state, [action(2, -0.15)], 1.25, 0.98);
    trainTemporal(state, 0.65);
  }
  assert.deepEqual(s, copy);
  for (const corrupt of [
    (x) => (x.gene.rate = Infinity),
    (x) => (x.gene.mask = 256),
    (x) => (x.weights[0] = 4),
    (x) => x.slots.reverse(),
    (x) => x.trace.pop(),
    (x) => (x.gradient[0] = NaN),
    (x) => (x.senses[3] = -2),
    (x) => (x.senses[5] = 1.1),
  ]) {
    const bad = saved(wire);
    corrupt(bad);
    assert.throws(() => restoreTemporal(layout, bad));
  }
});

test('received direct and mixed weights are an independent reference for each generation', () => {
  const g = { ...gene, mix: 71 };
  const donor = createTemporal(layout, g, { recordReceipt: true });
  assert.equal(donor.received, null);
  donor.weights.set([2, -2, 1, -1, 0.5, -0.5]);
  const child = createTemporal(layout, g, {
    source: donor, previous: layout, recordReceipt: true, transfer: 0.25,
  });
  const original = child.weights.slice();
  assert.deepEqual(child.received, original);
  child.gradient.fill(1);
  assert.ok(trainTemporal(child, 1));
  assert.notDeepEqual(child.weights, original);
  assert.deepEqual(child.received, original);
  const imprint = temporalImprint(child);
  assert.equal(imprint.received, undefined);
  const next = createTemporal(layout, g, {
    source: imprint, previous: layout, recordReceipt: true, transfer: 0.5,
  });
  assert.deepEqual(next.received, child.weights.map(x => x / 2));
  const restored = restoreTemporal(layout, child);
  assert.deepEqual(restored.received, original);
  assert.notEqual(restored.received, child.received);
  for (const received of [[1], [0,0,0,0,0,Infinity], [0,0,0,0,0,-3.01]]) {
    assert.throws(() => restoreTemporal(layout, { ...child, received }));
  }
  const lost = createTemporal({ ...layout, inputs: [] }, g, {
    source: restored, previous: layout, living: true,
  });
  assert.equal(lost.received, null);
  assert.equal(restoreTemporal(layout, createTemporal(layout, g)).received, undefined);
});

test('one direct retinal connection learns from direction modulo full turns only under circular credit', () => {
  const ports = ['p/5/SWIMMER/0','p/5/SWIMMER/1','p/5/SWIMMER/2','p/5/SWIMMER/3'];
  function sample(angle,circular) {
    const s = createTemporal({...layout,outputs:ports},gene);
    driveTemporal(s,[0,0,0,0],[0,0,0,0]);
    driveTemporal(s,[1,.8,.3,0],[0,0,0,0]);
    settleTemporal(s,[{...action(2,angle),stdDev:2.4}],1,.98,ports,.35,circular);
    return [s.gradient,s.trace];
  }
  assert.deepEqual(sample(.5,true),sample(.5+Math.PI*2,true));
  assert.notDeepEqual(sample(.5,false),sample(.5+Math.PI*2,false));
  assert.ok(sample(Math.PI,true).every(row=>row.every(x=>x===0)));
  assert.ok(sample(.5,true).every(row=>row.some(x=>x!==0)));
});
