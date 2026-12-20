import assert from 'node:assert/strict';
import test from 'node:test';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { RAY_RULES, validFrame } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  decodeBody, decodeGamete, encodeBody, encodeGamete,
} from '../../sim-server/public/observatory/specimens.mjs';

const index = (b, key) => b.blueprintPoints.findIndex((p) => p.frameSite === key);
function link(b, a, z) {
  b.blueprintSprings.push({ p1Index: index(b, a), p2Index: index(b, z) });
}
function unlink(b, a, z) {
  const i = index(b, a), j = index(b, z);
  const at = b.blueprintSprings.findIndex(({ p1Index: x, p2Index: y }) => (x === i && y === j) || (x === j && y === i));
  assert.ok(at >= 0);
  b.blueprintSprings.splice(at, 1);
}

// Reverse the material order and link direction in the copy. The donor
// has a fork and a missing third row. An unrelated cell has no address.
function frame(from = 4, source = 2, cells = 4) {
  const to = from + 1;
  const b = { blueprintPoints: [{}, { frameSite: 0 }], blueprintSprings: [],
    planChange: { ray: { from, to, source, cells } } };
  for (let ray = 1; ray <= to; ray++) {
    const offset = 16 * ray, copy = ray === to;
    const rows = ray === source || copy ? [1, 2, 4, 10].slice(0, cells) : [1, 2];
    for (const row of copy ? rows.slice().reverse() : rows)
      b.blueprintPoints.push({ frameSite: offset + row, nodeType: copy ? 3 : 1,
        ...(copy ? { frameRay: true } : row === 10 ? { frameBud: true } : {}) });
    for (const row of rows) {
      const a = row === 1 ? 0 : offset + (row === 4 ? 2 : 1), z = offset + row;
      if (copy) link(b, a, z);
      else link(b, z, a);
    }
  }
  return b;
}

test('ray receipts match actual copied topology at both limits and permit optional base braces', () => {
  for (const b of [frame(2, 1, 2), frame(7, 7), frame()]) {
    const before = structuredClone(b);
    assert.ok(validFrame(b, RAY_RULES) && validFrame(b));
    assert.equal(validFrame(b, 140), false);
    assert.deepEqual(b, before);
  }
  const b = frame();
  link(b, 81, 17); // spatial predecessor need not be arm 4
  assert.ok(validFrame(b));
  link(b, 33, 81);
  link(b, 0, 36);
  assert.equal(validFrame(b), false); // extra donor-hub link needs its own copy
  link(b, 84, 0);
  b.blueprintSprings.reverse();
  assert.ok(validFrame(b));
});

test('the added ray must be a complete, supported suffix, with an unambiguous receipt', () => {
  for (const edit of [
    (b) => { b.planChange.ray = null; },
    ...Object.entries({ from: [1, 3.5, 8], to: [4, 6, '5'], source: [0, 1, 2.5, 5], cells: [1, 3, 4.5, 5] })
      .flatMap(([name, values]) => values.map((value) => (b) => { b.planChange.ray[name] = value; })),
    ...['buds', 'duplication', 'brace', 'division', 'fusion'].map((name) => (b) => { b.planChange[name] = 0; }),
    (b) => { delete b.blueprintPoints[1].frameSite; },
    (b) => { for (const p of b.blueprintPoints) if (p.frameSite >> 4 === 1) p.frameSite *= -1; },
    (b) => { b.blueprintPoints[0].frameSite = 97; },
    (b) => { b.blueprintPoints[0].frameSite = 85; },
    (b) => { b.blueprintPoints.push({}); },
    (b) => { delete b.blueprintPoints.at(-2).frameRay; },
    (b) => { b.blueprintPoints.at(-3).frameSite = 85; },
    (b) => { b.blueprintPoints.at(-4).frameSite = 84; },
    (b) => { unlink(b, 0, 49); },
    (b) => { unlink(b, 17, 18); },
    (b) => { unlink(b, 81, 82); },
    (b) => { unlink(b, 81, 90); link(b, 90, 82); },
    (b) => { unlink(b, 82, 84); unlink(b, 34, 36); },
    (b) => { link(b, 0, 90); },
    (b) => { link(b, 82, 90); },
    (b) => { link(b, 82, 33); },
    (b) => { link(b, 81, 34); },
    (b) => { link(b, 81, undefined); },
    (b) => { link(b, 81, 17); link(b, 49, 81); },
    (b) => { link(b, 81, 33); link(b, 33, 81); },
    (b) => { link(b, 82, 81); },
  ]) {
    const b = frame();
    edit(b);
    assert.equal(validFrame(b, RAY_RULES), false, String(edit));
  }
});

test('surviving material may lose its base but cannot also be a bud or occupy an older or reflected site', () => {
  const p = { frameSite: 143, frameRay: true };
  const b = { blueprintPoints: [p] };
  assert.ok(validFrame(b, RAY_RULES) && validFrame(b));
  assert.equal(validFrame(b, 140), false);
  for (const frameSite of [undefined, 0, 17, 34, 47, 48, 49.5, 56, -49, 145])
    assert.equal(validFrame({ blueprintPoints: [{ ...p, frameSite }] }), false);
  for (const frameRay of [false, 0, 1, 'true', null])
    assert.equal(validFrame({ blueprintPoints: [{ ...p, frameRay }] }), false);
  p.frameBud = true;
  assert.equal(validFrame(b), false);
});

test('a real ray embryo retains its birth receipt while pollen passes only the inherited material', async (t) => {
  const w = await createBasin({ seed: 1321, rules: RAY_RULES, gpu: false });
  t.after(() => w.dispose());
  const parent = w.living.get(0);
  const embryo = withRandomSource(mulberry32(4), () => new SoftBody(-1, 300, 210, parent));
  w.dispersal.inherit(embryo, parent);
  const bytes = encodeBody(embryo);
  const child = decodeBody(bytes, {}, RAY_RULES);
  assert.deepEqual(child.planChange.ray, { from: 2, to: 3, source: 2, cells: 6 });
  assert.deepEqual(encodeBody(child), bytes);
  assert.throws(() => decodeBody(bytes, {}, 140));
  const added = child.blueprintPoints.slice(-6);
  assert.ok(added.every((p) => p.frameRay && !p.frameBud && p.policyLocus === null));
  child.id = 900;
  setOrganLoci(child, true);
  assert.ok(added.every((p) => p.policyLocus.startsWith('locus/900/')));
  const genome = child.exportBlueprint();
  genome.surfaceGenes = child.surfaceGenes;
  const pollen = encodeGamete({ genome, genes: child.dispersalGenes, record: { id: child.id } });
  const inherited = decodeGamete(pollen, RAY_RULES).genome;
  assert.ok(inherited.blueprintPoints.slice(-6).every((p) => p.frameRay));
  assert.equal(inherited.planChange?.ray, undefined);
  assert.throws(() => decodeGamete(pollen, 140));
  child.planChange.ray.cells--;
  assert.throws(() => decodeBody(encodeBody(child), {}, RAY_RULES));
});
