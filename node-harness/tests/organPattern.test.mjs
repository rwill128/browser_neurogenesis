import assert from 'node:assert/strict';
import test from 'node:test';
import { MovementType, NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { newOrganLocus } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { mutateWeapons } from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { validFrame } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { varyAnatomy } from '../../sim-server/public/full-sim/js/engine/foraging.mjs';
import { varyOrganGenes } from '../../sim-server/public/full-sim/js/engine/germline.mjs';
import { expressOrgan, sameOrgan, varyPattern } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { copyTract } from '../../sim-server/public/observatory/tract.mjs';

function draws(...values) {
  return () => {
    assert.ok(values.length, 'unexpected independent draw');
    return values.shift();
  };
}
function repeat(sites = [18, 34, 50, 66, 82, 98]) {
  const blueprintPoints = sites.map((frameSite, i) => ({
    policyLocus: 'locus/3/' + i, frameSite, organRepeat: true, nodeType: N.PREDATOR,
    fangAngle: frameSite < 0 ? -.1 : .1, thorn: false, venom: .4, eyeTargetType: 0,
    coatTarget: i / sites.length, canBeGrabber: false, neuronDataBlueprint: null,
  }));
  return { blueprintPoints, blueprintSprings: [], _bumpMutationStat() {} };
}

test('one change of function reaches all six tips while an independent locus keeps its tissue', () => {
  const b = repeat();
  const points = b.blueprintPoints;
  const spare = { ...points[0], frameSite: 17 };
  points.push(spare);
  delete points[2].organRepeat;
  const expected = structuredClone(points);
  withRandomSource(draws(.01, .6, .24, .99), () => varyAnatomy(b, 1));
  for (const [i,p] of points.entries()) {
    if (i === 2 || p === spare) assert.deepEqual(p,expected[i]);
    else {
      assert.equal(p.nodeType, N.NEURON);
      assert.deepEqual(p.neuronDataBlueprint, { hiddenLayerSize: 8 });
      assert.equal(p.policyLocus, expected[i].policyLocus);
      assert.equal(p.coatTarget, expected[i].coatTarget);
    }
  }
  assert.notEqual(points[0].neuronDataBlueprint, points[1].neuronDataBlueprint);
  assert.ok(validFrame(b, 182));
});

test('a weapon changes once per linked row and reflects its angle into living tissue', () => {
  const b = repeat([18, -34]);
  b.massPoints = [{ localReserve: 3 }, { localReserve: 7 }];
  mutateWeapons(b, 1, draws(.1,.8,.3,0,.1,.9));
  const [a,c] = b.blueprintPoints;
  assert.ok(a.thorn && a.fangAngle > .1 && a.venom > .4);
  assert.equal(a.fangAngle,-c.fangAngle);
  assert.ok(sameOrgan(a,c));
  for (const [i,p] of b.massPoints.entries()) {
    const { fangAngle, thorn, venom } = b.blueprintPoints[i];
    assert.deepEqual(p, { localReserve: i ? 7 : 3, fangAngle, thorn, venom });
  }
});

test('release, independent variation and rejoining all preserve the material address', () => {
  const b = repeat([18, -34]);
  const [a,c] = b.blueprintPoints;
  varyPattern(b.blueprintPoints,1,draws(0,.9,0));
  assert.equal(c.organRepeat, undefined);
  c.thorn = true;
  assert.ok(validFrame(b,182));
  varyPattern(b.blueprintPoints,1,draws(0,.9,0));
  assert.equal(c.organRepeat,true);
  assert.ok(sameOrgan(a,c));
  assert.equal(c.frameSite,-34);
  assert.equal(c.fangAngle,-a.fangAngle);
  assert.equal(c.policyLocus, 'locus/3/1');
  const newLocus = newOrganLocus(structuredClone(c));
  assert.equal(newLocus.organRepeat,undefined);
  assert.equal(newLocus.frameSite,undefined);
});

test('a formerly independent row can acquire a shared gene, then mutate eye and grip just once', () => {
  const b = repeat();
  for (const p of b.blueprintPoints) delete p.organRepeat;
  const last = b.blueprintPoints.at(-1);
  last.nodeType = N.EYE;
  varyPattern(b.blueprintPoints,1,draws(0,.99));
  varyOrganGenes(b, { GLOBAL_MUTATION_RATE_MODIFIER: 1, GRABBER_GENE_MUTATION_CHANCE: 1,
    EYE_TARGET_TYPE_MUTATION_CHANCE: 1 }, draws(.5,.5));
  assert.ok(b.blueprintPoints.every(p => p.organRepeat && p.nodeType === N.EYE &&
    p.canBeGrabber && p.eyeTargetType !== 0 && sameOrgan(p,last)));
  expressOrgan(last, { ...last, nodeType: N.SWIMMER });
  assert.equal(last.movementType, MovementType.NEUTRAL);
});

test('a single pollen tract can specialize one arm without altering either parent', () => {
  const frame = repeat(), donor = repeat();
  for (const p of donor.blueprintPoints) p.thorn = true;
  const saved = structuredClone([frame.blueprintPoints, donor.blueprintPoints]);
  const child = copyTract(frame,donor,draws(.64,.45));
  assert.deepEqual(child.loci,['locus/3/2']);
  assert.ok(child.blueprintPoints[2].thorn && !child.blueprintPoints[2].organRepeat);
  assert.ok(child.blueprintPoints.every((p,i) => i === 2 || p.organRepeat && !p.thorn));
  assert.deepEqual([frame.blueprintPoints, donor.blueprintPoints],saved);
  assert.ok(validFrame(child,182));
});

test('saved links require a valid row, compatible rule set and consistent handed organ genes', () => {
  const b = repeat([18,-34]);
  assert.ok(validFrame(b,182));
  assert.ok(!validFrame(b,181));
  for (const bad of [{ frameSite: 0 },{ frameSite: undefined },{ organRepeat: 1 },{ nodeType: N.JET },
    { fangAngle: .1 },{ venom: .8 },{ canBeGrabber: true },{ thorn: true }]) {
    const points = structuredClone(b.blueprintPoints);
    Object.assign(points[1],bad);
    assert.ok(!validFrame({ blueprintPoints: points },182));
  }
});
