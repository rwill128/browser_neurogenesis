import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { grow, withDevelopmentFamily } from '../fixtures/developmentFamily.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import {
  captureDormant,
  validDormantController,
  dormantSize,
} from '../../sim-server/public/full-sim/js/classes/dormantCore.mjs';
import { pruneDeferred } from '../../sim-server/public/full-sim/js/classes/pruneDeferred.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  activityBytes,
  packView,
  unpackView,
  unpackRecording,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';

const policy = (b) => b.brain.brainNode.neuronData;
const run = (seed, fn) => withRandomSource(mulberry32(seed), fn);
const restore = (b) => decodeBody(encodeBody(b), {});
const check = (b) => validDormantController(policy(b), b.brain.brainNode);
function child(parent, id, seed, source) {
  const b = run(seed, () => new SoftBody(-1, 300, 215, parent, false, source));
  b.id = id;
  setOrganLoci(b, true);
  return b;
}
function family(seed = 6, rules = 58) {
  config.EVOLUTION_RULES = rules;
  const g = run(seed, () => new Founder(65, 300, 215));
  g.growthGenome.growthProgram[0].site.fidelity = 1;
  const organ = grow(g, seed + 3277);
  const src = policy(g),
    j = src.policyLayout.inputs.findIndex((k) => k.startsWith('organ/dev/')),
    m = src.policyLayout.outputs.findIndex((k) => k.startsWith('dev/'));
  src.weightsIH[0][j] += 0.04;
  if (m >= 0) src.biasesO[m] -= 0.02;
  const carrier = child(g, 77, seed + 2308);
  return { g, carrier, organ, conceive: (source) => child(carrier, 81, seed + 2309, source) };
}
function weigh(nd, side, key, innate = false) {
  const j = nd.policyLayout[side].indexOf(key),
    from = innate ? nd.innatePolicy : nd;
  assert.ok(j >= 0);
  return side === 'inputs' ? from.weightsIH.map((row) => row[j]) : [...from.weightsHO[j], from.biasesO[j]];
}
test('an absent jet keeps exact innate columns and complete output pairs for one more birth', () =>
  withDevelopmentFamily(() => {
    const { g, carrier, organ, conceive } = family();
    const parent = policy(carrier),
      p = parent.pendingGrowth;
    assert.ok(check(carrier) && p.canRelay);
    assert.equal(p.inputs.size, 19);
    assert.equal(p.outputs.size, 4);
    const grain = snapshotPolicy(parent);
    const direct = conceive(),
      maternal = conceive(parent),
      pollen = conceive(unpackPolicy(grain));
    const embryos = [direct, restore(direct), maternal, pollen, restore(pollen)];
    const pending = structuredClone(p);
    assert.ok(
      [...p.inputs.values(), ...p.outputs.values()].some((row) =>
        row.some((v, j) => j % 2 && v !== row[j - 1]),
      ),
    );
    for (const list of [p.inputs, p.outputs]) for (const row of list.values()) row.fill(999);
    for (const b of embryos) {
      const nd = policy(b);
      assert.ok(check(b) && nd.dormantCore);
      assert.equal(nd.dormantTransfers, undefined);
      assert.equal(nd.pendingGrowth, undefined);
      assert.equal(nd.learningUpdates, 0);
      assert.equal(grow(b, 426).policyOrigin, organ.policyOrigin);
      assert.equal(nd.dormantTransfers, 349);
      assert.equal(nd.dormantCore, undefined);
      assert.equal(nd.deferredTransfers, undefined);
      assert.equal(nd.deferredChanges, undefined);
      assert.equal(nd.learningUpdates, 0);
      for (const side of ['inputs', 'outputs'])
        for (const [key, row] of pending[side]) {
          const expected = row.filter((v, i) => !(i % 2));
          assert.deepEqual(expected, weigh(policy(g), side, key, true));
          assert.deepEqual(weigh(nd, side, key), expected);
          assert.deepEqual(weigh(nd, side, key, true), expected);
        }
      const key = pending.inputs.keys().next().value;
      const i = nd.policyLayout.inputs.indexOf(key);
      const changed = (nd.weightsIH[1][i] += 0.25);
      run(11, () => b.initializeBrain());
      assert.equal(nd.weightsIH[1][i], changed);
      assert.equal(nd.dormantTransfers, 349);
      assert.ok(check(restore(b)));
    }
  }));
test('dormant weights are never exported through a second silent parent or earlier rules', () =>
  withDevelopmentFamily(() => {
    const { conceive } = family();
    const b = restore(conceive()),
      nd = policy(b);
    assert.ok(nd.dormantCore);
    assert.equal(captureDormant(nd), undefined);
    assert.equal(snapshotPolicy(nd).template.dormant, undefined);
    for (const source of [undefined, unpackPolicy(snapshotPolicy(nd))]) {
      const next = child(b, 93, 2316, source);
      assert.equal(policy(next).dormantCore, undefined);
      grow(next, 426);
      assert.equal(policy(next).dormantTransfers, undefined);
    }
    const old = family(6, 57);
    assert.equal(policy(old.carrier).pendingGrowth.canRelay, undefined);
    const control = old.conceive();
    assert.equal(policy(control).controllerOrigin, undefined);
    assert.equal(grow(control, 426).policyOrigin, old.organ.policyOrigin);
    assert.equal(policy(control).dormantTransfers, undefined);
  }));
test('recognition requires the same controller, program, anchors, role and material at expression', () =>
  withDevelopmentFamily(() => {
    for (const change of ['controller', 'program', 'anchor', 'width', 'first-birth']) {
      const { carrier, conceive } = family();
      const nd = policy(carrier);
      if (change === 'controller') nd.controllerOrigin = 'locus/901/4';
      if (change === 'program') carrier.growthGenome.growthProgram[0].site.id = 'site-901-2';
      if (change === 'anchor') {
        const first = nd.pendingGrowth.inputs
          .keys()
          .next()
          .value.match(/locus\/\d+\/\d+/)[0];
        carrier.blueprintPoints.find((p) => p.policyLocus === first).policyLocus = 'locus/990/4';
      }
      if (change === 'width')
        carrier.blueprintPoints.find((p) => p.policyLocus === nd.controllerOrigin).neuronDataBlueprint
          .hiddenLayerSize--;
      if (change === 'first-birth') delete nd.pendingGrowth.canRelay;
      assert.equal(policy(conceive()).dormantCore, undefined, change);
    }
    const { conceive, organ } = family(7);
    const b = conceive(),
      nd = policy(b);
    assert.ok(nd.dormantCore);
    assert.notEqual(grow(b, 427).nodeType, organ.nodeType);
    assert.equal(nd.dormantTransfers, undefined);
    assert.ok(b.maturation);
    pruneDeferred(b);
    assert.ok(nd.dormantCore);
    b.maturation = null;
    pruneDeferred(b);
    assert.equal(nd.dormantCore, undefined);
  }));
test('pending and expressed data are disjoint and invalid rows fail closed on restore', () =>
  withDevelopmentFamily(() => {
    const { conceive, carrier } = family();
    const b = conceive(),
      nd = policy(b);
    const d = nd.dormantCore,
      first = d.inputs.keys().next().value;
    assert.ok(check(b));
    nd.pendingGrowth = { inputs: new Map([[first, []]]), outputs: new Map() };
    assert.ok(!check(b));
    delete nd.pendingGrowth;
    d.inputs.get(first).pop();
    assert.ok(!check(b));
    const packet = captureDormant(policy(carrier));
    assert.equal(dormantSize(packet), 349);
    for (const changes of [
      { inputs: [...packet.inputs, packet.inputs[0]] },
      { outputs: packet.outputs.slice(1) },
      { outputs: packet.outputs.toReversed() },
      { values: packet.values.subarray(1) },
      { origin: 'embryo/2' },
      { learned: true },
      { proofs: ['invalid'] },
      { inputs: ['organ/dev/site-1-0/0/0/0/tip/1/~1-0000000000000000/5/Light'] },
    ])
      assert.throws(() => dormantSize({ ...packet, ...changes, values: changes.values }), /Invalid dormant/);
  }));
test('viewer distinguishes return of innate links from transfer of learned changes, including buffer reuse', async (t) => {
  const w = await createBasin({ gpu: false, rules: 58, seed: 1321 });
  t.after(() => w.dispose());
  const b = w.population.find((b) => b.brain.brainNode?.neuronData?.weightsHH),
    nd = policy(b);
  const n = w.population.length;
  assert.equal(activityBytes(n, 58) - activityBytes(n, 57), Math.ceil(n / 8));
  nd.dormantTransfers = 349;
  const { packet } = packView(w, b.id, undefined, { exactGeometry: true });
  const v = unpackView(packet);
  for (const world of [w, v, unpackRecording(packet)]) {
    assert.equal(observeLife(world, 'restoredCore').body.id, b.id);
    assert.equal(observeLife(world, 'transfer').count, 0);
    assert.equal(observeLife(world, 'developed').count, 0);
  }
  assert.equal(policy(v.living.get(b.id)).dormantTransfers, 349);
  delete nd.dormantTransfers;
  const next = unpackView(packView(w, b.id, v.buffers, { exactGeometry: true }).packet, v);
  assert.equal(observeLife(next, 'restoredCore').count, 0);
});
