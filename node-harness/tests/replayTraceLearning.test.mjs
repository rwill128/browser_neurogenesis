import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { projectProducts } from '../../sim-server/public/full-sim/js/classes/sensoryProducts.mjs';
import { createTemporal, MEMBRANE } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { expressTrace, replayTraceLearning, traceLinks, traceReference } from '../../scripts/replay-trace-learning.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const cue = 'organ/locus/5/1/1/Food trace';
const eye = 'organ/locus/5/2/6/Target G';
const fixture = () => ({
  policyLayout: { inputs: [cue, eye], outputs: ['jet/mean', 'jet/scale'] },
  weightsIH: [[.3, .8]],
  innatePolicy: { weightsIH: [[.1, .8]] },
});
const bindings = (nd, ref) => Array.from(traceLinks(nd), ([key, r]) => ({ ...r, reference: ref.get(key) }));

test('the cue follows its anatomical name across remaps, with distinct acquired, received and innate values', () => {
  const nd = fixture();
  const born = traceReference(nd, 4);
  nd.policyLayout.inputs = [eye, cue, 'organ/dev/site-2/1/Food trace'];
  nd.weightsIH = [[.85, .43, -.25]];
  nd.innatePolicy.weightsIH = [[.8, .1, -.05]];
  const adult = traceReference(nd, 10, born);
  assert.deepEqual([...adult.values()].map(r => [r.first, r.received]), [[4, .3], [10, -.25]]);
  nd.weightsIH[0][1] = .56;
  for (const [mode, row] of [
    ['ordinary', [.85, .56, -.25]], ['adult', [.85, .43, -.25]],
    ['received', [.85, .3, -.25]], ['innate', [.85, .1, -.05]],
  ]) {
    expressTrace(nd, bindings(nd, adult), mode, () => assert.deepEqual(nd.weightsIH[0], row));
    assert.deepEqual(nd.weightsIH[0], [.85, .56, -.25]);
  }
  assert.throws(() => expressTrace(nd, bindings(nd, adult), 'received', () => { throw Error('interrupt'); }), /interrupt/);
  assert.deepEqual(nd.weightsIH[0], [.85, .56, -.25]);
  nd.innatePolicy.weightsIH[0][1] = .8;
  assert.throws(() => traceReference(nd, 11, adult), /genetic reference/);
  delete nd.innatePolicy;
  assert.throws(() => traceReference(nd, 4), /missing trace link/);
});

test('only terms using food trace change inside a normalized mixed product', () => {
  const nd = fixture();
  nd.policyLayout.inputs = [cue, ...Array.from({length: 5}, (_, j) => 'organ/site'+j+'/Membrane response')];
  nd.weightsIH = [[.3, 0, 0, 0, 0, 0]];
  nd.innatePolicy.weightsIH = [[.1, 0, 0, 0, 0, 0]];
  const products = [[0, 1, 2, 3, 4, 5, 6], [1, 1, 2, 3, 4, 5, 6], [2, 1, 2, 3, 4, 5, 6], [3, 3, 4, 5, 6]];
  const t = nd.temporal = {
    products, gene: {mix: 11}, slots: [0, 1, 2, 3, 4, 5], senses: new Float64Array(22),
    weights: new Float64Array(10), received: null,
  };
  t.senses.fill(.4, 12, 18);
  projectProducts(products, t.senses, 6, t.senses, 18);
  const initial = traceReference(nd, 0);
  t.weights.set([3, 4, 0, 0, 0, 0, 8, -2, 1, 5]);
  const adult = traceReference(nd, 12, initial);
  const copy = t.weights.slice();
  const before = t.senses.slice();
  const live = bindings(nd, adult);
  assert.equal(live.length, 5); // one core, one direct, three mixed
  expressTrace(nd, live, 'received',()=>{
    assert.equal(t.weights[0], 0);
    assert.equal(t.weights[1], 4);
    nd.rawOutputs = [t.weights[1]*.4, 17];
    for (let k=0;k<4;k++) nd.rawOutputs[0] += t.weights[6+k]*t.senses[18+k];
  });
  // Removing one of three equal summands on one side of each product
  // leaves two thirds, holding the realized divisive gain fixed.
  const expected = 4*.4 + (8-2+1)*(2/3)*t.senses[18] + 5*t.senses[21];
  assert.ok(Math.abs(nd.rawOutputs[0]-expected)<1e-12);
  assert.equal(nd.rawOutputs[1], 17);
  assert.deepEqual(t.weights, copy);
  assert.deepEqual(t.senses, before);
  t.received = undefined;
  assert.throws(()=>traceReference(nd, 13, adult),/Missing temporal/);
});

test('actual temporal transmission distinguishes direct and product receipts from later updates', () => {
  const nd = fixture(), layout = nd.policyLayout;
  layout.inputs[1] = 'organ/locus/5/1/1/Membrane response';
  const gene = { mask: MEMBRANE, halfLife: 3, rate: .1, mix: 4 };
  const source = createTemporal(layout, gene);
  source.weights.set([2, -1, .5]);
  const t = nd.temporal = createTemporal(layout, gene, { source, previous: layout, recordReceipt: true });
  const birth = traceReference(nd, 0);
  assert.deepEqual([...birth.values()].map(r => [r.kind, r.received]),
    [['core', .3], ['direct', .5], ['mixed', .125]]);
  t.weights.set([.7, .1, -.2]);
  const adult = traceReference(nd, 20, birth);
  assert.deepEqual([...adult.values()].map(r => r.received), [.3, .5, .125]);
  t.received[2] = .6;
  assert.throws(() => traceReference(nd, 21, adult), /Inconsistent temporal receipt/);
});

async function open(t) {
  const w = await createBasin({ seed: 11, scale: 1, habitat: 'archipelago', rules: 131, gpu: false });
  t.after(() => w.dispose());
  for (let i=0;i<38;i++) w.step();
  const dir = await mkdtemp(join(tmpdir(), 'trace-learning-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const source = join(dir, 'start.ngz');
  const save = async () => writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  await save();
  return {w, source, save};
}

test('a real founder matches uninterrupted and ordinary branches, with exact draws and a delayed adult divergence', async t => {
  const {w, source} = await open(t), initial = await digest(w);
  const {subjects, ...result} = await replayTraceLearning({source, ids: [9], ticks: 40, checkpoint: 50});
  assert.equal(initial, result.initial);
  const { ordinary, adult, received, innate, links } = subjects[0];
  assert.equal(links.core.receivedChanges, 0);
  assert.ok(links.core.laterChanges>0);
  while (w.tick<50) w.step();
  assert.equal(ordinary.interim.digest, await digest(w));
  while (w.tick<78) w.step();
  assert.equal(ordinary.end, await digest(w));
  assert.equal(ordinary.end, result.reference);
  assert.notEqual(adult.end, ordinary.end);
  assert.ok(adult.expression.firstSubstitution>39);
  assert.equal(received.expression.firstSubstitution, 39);
  assert.notEqual(received.end, adult.end);
  assert.equal(innate.end, received.end);
  assert.equal(innate.pair.firstCommand, null);
  for (const arm of [adult, received, innate]) {
    assert.ok(arm.pair.draws>0);
    assert.equal(arm.pair.unmatched, 0);
    assert.ok(Object.keys(arm.pair.ports).length>0);
    assert.equal(arm.stats.changes, 0); // receptor signals always left live
  }
});

test('an unmatched world cannot borrow another history by sharing a seed and IDs', async t => {
  const {w, source, save} = await open(t);
  w.living.get(9).creatureEnergy -= 1;
  await save();
  await assert.rejects(replayTraceLearning({source, ids: [9], ticks: 1}), /does not reproduce/);
});
