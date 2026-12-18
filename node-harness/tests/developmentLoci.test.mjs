import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  markSites,
  mutateSites,
  expression,
} from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import {
  inheritedSites,
  storeGrowthPolicy,
  applyGrowthPolicy,
} from '../../sim-server/public/full-sim/js/classes/deferredPolicy.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { family } from '../fixtures/developmentFamily.mjs';
const gene = { id: 'site-20-0', seed: 444444, fidelity: 1 };
const point = (id, x, y, nodeType = 3) => ({
  policyOrigin: 'locus/6/' + id,
  pos: { x, y },
  nodeType,
});
const a = point(1, 0, 0),
  b = point(2, 4, 0);
const build = (points = [a, b]) => ({ massPoints: points, growthProgramState: {} });
function slot(op, x, y, first = a, second = b, slot = 0, kind = 'brace', mirror = false) {
  const p = { pos: { x, y }, nodeType: 3 };
  op.mark(p, first, second, slot, kind, mirror);
  return p.policyOrigin;
}
test('brace keys are material, local, rotation covariant and independent of age, clock and storage order', () => {
  const op = expression(build(), gene);
  const key = slot(op, 2, 3);
  assert(key.startsWith('dev/'));
  assert.equal(key, slot(op, 2, 3, b, a));
  const a2 = point(1, 42, 33),
    b2 = point(2, 42, 37);
  const other = expression(build([b2, a2]), gene);
  assert.equal(key, slot(other, 39, 35, b2, a2));
  assert.notEqual(key, slot(other, 45, 35, b2, a2));
  assert.notEqual(key, slot(op, 2, 3, a, b, 1));
  assert.notEqual(key, slot(op, 2, 3, a, b, 0, 'brace', true));
  assert.notEqual(key, slot(op, 2, 3, a, { ...b, nodeType: 4 }));
  assert.notEqual(slot(op, 4, 1, a, b, 0, 'tip'), slot(op, 4, 1, b, a, 0, 'tip'));
  assert.equal(slot(op, 2, 0), undefined);
});
test('ambiguous and unmarked material never gets an inherited key', () => {
  const duplicate = expression(build([a, b, { ...b }]), gene);
  assert.equal(slot(duplicate, 2, 3), undefined);
  assert.equal(duplicate.choose([a, b]), null);
  const op = expression(build(), gene);
  assert.equal(slot(op, 2, 3, a, { ...b, policyOrigin: 'grown/200/2' }), undefined);
  assert.equal(slot(op, 2, 3, a, a), undefined);
});
test('repeated and mirrored slots are distinct, an abandoned proposal consumes no number', () => {
  const body = build();
  const a0 = expression(body, gene);
  const o0 = slot(a0, 2, 3);
  const retry = expression(body, gene);
  assert.equal(slot(retry, 2, 3), o0);
  assert.equal(
    withRandomSource(
      () => 0.612,
      () => retry.roll(1),
    ),
    0.612,
  );
  retry.commit();
  const next = expression(body, gene);
  assert.notEqual(slot(next, 2, 3), o0);
  assert.equal(body.growthProgramState.siteUses.get(gene.id), 1);
});
test('admission resolves duplicate and missing sites without another RNG draw. Editing the program preserves original loci', () => {
  const prior = { op: 'GROW', site: structuredClone(gene) };
  const copy = structuredClone(prior);
  copy.site.id = null;
  const embryo = {
    id: -1,
    growthGenome: { growthProgram: [{ op: 'GROW' }, prior, copy, { op: 'WAIT' }] },
  };
  markSites(embryo, mulberry32(77));
  assert.equal(prior.site.id, gene.id);
  assert.equal(copy.site.id, null);
  embryo.id = 20;
  markSites(embryo, () => assert.fail());
  const program = embryo.growthGenome.growthProgram;
  const ids = program.slice(0, 3).map((op) => op.site.id);
  assert.equal(ids[1], gene.id);
  assert.equal(new Set(ids).size, 3);
  program.unshift({ op: 'GOTO', line: 1 });
  markSites(embryo, () => assert.fail());
  assert.deepEqual(
    program.slice(1, 4).map((op) => op.site.id),
    ids,
  );
  const collision = structuredClone(embryo);
  collision.growthGenome.growthProgram[3].site = structuredClone(prior.site);
  markSites(collision, () => assert.fail());
  assert(!collision.growthGenome.growthProgram.some((op) => op.site?.id === gene.id));
  const malformed = structuredClone(embryo);
  malformed.growthGenome.growthProgram[3].site.id = [gene.id];
  markSites(malformed, () => assert.fail());
  const corrected = malformed.growthGenome.growthProgram[3].site.id;
  assert.equal(typeof corrected, 'string');
  assert.notEqual(corrected, gene.id);
  const oldSeed = prior.site.seed;
  mutateSites(program, 1, 0.25, mulberry32(7));
  assert.equal(prior.site.id, gene.id);
  assert.notEqual(prior.site.seed, oldSeed);
});
test('proposal lottery is independent of traversal order. Later retries have fresh entropy', () => {
  const op = expression(build(), gene),
    op2 = expression(build([b, a]), gene);
  op.at(0, 0, 12);
  op2.at(0, 0, 12);
  assert.equal(op.choose([a, b]), op2.choose([b, a]));
  assert.equal(op.roll(7), op2.roll(7));
  const weights = [
    { neighbor: a, edgePreferenceWeight: 0.3 },
    { neighbor: b, edgePreferenceWeight: 2 },
  ];
  assert.equal(op.choose(weights, true), op2.choose([...weights].reverse(), true));
  op.at(0, 6, 12);
  assert.equal(op.choose([a, b]), null);
  assert.equal(
    withRandomSource(
      () => 0.625,
      () => op.roll(7),
    ),
    0.625,
  );
});
test('ineligible program, lost anchor, ambiguous channels, mismatched output pairs and second delivery are rejected', () => {
  const key = 'organ/' + slot(expression(build(), gene), 2, 3) + '/5/light';
  const body = {
    growthGenome: { growthProgram: [{ op: 'GROW', site: gene }] },
    blueprintPoints: [a, b].map((p) => ({ policyLocus: p.policyOrigin })),
  };
  const valid = inheritedSites(body);
  assert(valid(key));
  assert(!valid(key.replace('site-20-0', 'site-1-0')));
  body.blueprintPoints.pop();
  assert(!inheritedSites(body)(key));
  const two = [key, key],
    o = key + '/mean',
    w = key + '/scale';
  const dst = {
    biasesH: [0],
    policyLayout: { inputs: [], outputs: [] },
    weightsIH: [[0, 0]],
    innatePolicy: { weightsIH: [[0, 0]] },
  };
  const src = {
    biasesH: [0],
    policyLayout: { inputs: two, outputs: [o, w, o, w] },
    weightsIH: [[3, 2]],
    innatePolicy: { weightsIH: [[1, 0]] },
  };
  const p = storeGrowthPolicy(src, dst, valid, 0.25);
  assert.equal(p.inputs.size + p.outputs.size, 0);
  src.policyLayout = { inputs: [key], outputs: [o] };
  const q = storeGrowthPolicy(src, dst, valid, 0.25);
  assert.equal(q.inputs.size, 1);
  assert.equal(q.outputs.size, 0);
  const old = dst.policyLayout;
  dst.policyLayout = { inputs: two, outputs: [] };
  assert.equal(applyGrowthPolicy(dst, old), 0);
  dst.policyLayout = { inputs: [key], outputs: [] };
  assert.equal(applyGrowthPolicy(dst, old), 1);
  assert.equal(dst.weightsIH[0][0], 1.5);
  assert.equal(dst.deferredChanges, 1);
  assert.equal(dst.deferredMotorChanges, 0);
  assert.equal(applyGrowthPolicy(dst, old), 0);
});
test('actual founder reproduces, the child restores before expression and advances identically. Post-conception edits stay local', () => {
  const result = family(1);
  assert.equal(result.ageA, 383);
  assert.equal(result.ageB, 99);
  assert.equal(result.transferred, 162);
});
test('a rock blocks the proposal without spending energy or transferring weights', () => {
  assert(family(1, 'blocked').n > 0);
});
