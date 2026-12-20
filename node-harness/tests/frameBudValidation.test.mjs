import assert from 'node:assert/strict';
import test from 'node:test';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { BUD_RULES, validFrame } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  decodeBody, decodeGamete, encodeBody, encodeGamete,
} from '../../sim-server/public/observatory/specimens.mjs';

// Reverse every other link. The point array records birth order, but
// attachment is a property of the graph and must survive edge reordering.
function frame(row = 2, copies = 2, fork = false) {
  const blueprintPoints = [{ frameSite: 0 }], blueprintSprings = [];
  const connect = (a, b) => blueprintSprings.push({ p1Index: a, p2Index: b });
  for (let ray = 1; ray <= copies; ray++) {
    let parent = 0;
    for (let i = 1; i <= row; i++) {
      const index = blueprintPoints.length;
      blueprintPoints.push({ frameSite: (ray === 2 ? -1 : 1) * (ray * 16 + i) });
      if (i % 2) connect(index, parent);
      else connect(parent, index);
      parent = index;
    }
  }
  for (let ray = 1; ray <= copies; ray++) {
    const index = blueprintPoints.length;
    const source = blueprintPoints[ray * row].frameSite;
    blueprintPoints.push({ frameSite: source + Math.sign(source) * (fork ? 8 : 1), frameBud: true });
    connect(index, ray * row - Number(fork));
  }
  return { blueprintPoints, blueprintSprings, planChange: { buds: { row, copies, fork } } };
}

test('receipts identify every matching ray for extensions and forks, including reflected tips', () => {
  for (const b of [frame(), frame(2, 8, true), frame(6), frame(7, 2, true)]) {
    const before = structuredClone(b);
    assert.ok(validFrame(b, 140));
    assert.ok(validFrame(b));
    assert.equal(validFrame(b, 139), false);
    assert.deepEqual(b, before);
  }
  for (const invalid of [frame(1), frame(7), frame(2, 1), frame(2, 9)]) {
    assert.equal(validFrame(invalid, BUD_RULES), false);
  }
});

test('a bud receipt cannot undercount, skip a support, or name a tip attached to the wrong joint', () => {
  for (const fork of [false, true]) {
    for (const corrupt of [
      (b) => { b.planChange.buds = null; },
      (b) => { b.planChange.buds.copies--; },
      (b) => { b.planChange.buds.row = 2.5; },
      (b) => { b.planChange.buds.fork = Number(fork); },
      (b) => { b.planChange.buds.fork = !fork; },
      (b) => { delete b.blueprintPoints.at(-1).frameBud; },
      (b) => { b.blueprintPoints.at(-1).frameSite *= -1; },
      (b) => { b.blueprintPoints.at(-1).frameSite = b.blueprintPoints.at(-2).frameSite; },
      (b) => { b.blueprintPoints.at(-1).frameSite += 16; },
      (b) => { b.blueprintPoints.push({}); },
      (b) => { b.blueprintSprings.pop(); },
      (b) => { b.blueprintSprings.push({ ...b.blueprintSprings.at(-1) }); },
      (b) => { b.blueprintSprings.at(-1).p2Index = fork ? 6 : 5; },
      (b) => { b.blueprintSprings.splice(5, 1); }, // predecessor to source
      (b) => { b.blueprintSprings.shift(); }, // hub to first row
      ...['duplication', 'division', 'fusion', 'brace'].map((name) => (b) => { b.planChange[name] = true; }),
    ]) {
      const b = frame(2, 3, fork);
      corrupt(b);
      assert.equal(validFrame(b, BUD_RULES), false, String(corrupt));
    }
  }
});

test('inherited bud markers allow broken paths but require a real non-hub address and supported rules', () => {
  const b = frame(3);
  b.blueprintPoints[3].frameBud = true; // an older bud can itself divide
  assert.ok(validFrame(b, BUD_RULES));
  delete b.planChange;
  b.blueprintPoints = [b.blueprintPoints.at(-1)];
  b.blueprintSprings = [];
  assert.ok(validFrame(b, BUD_RULES) && validFrame(b));
  assert.equal(validFrame(b, 139), false);
  for (const frameSite of [0, undefined, null, 16, 24, -144]) {
    assert.equal(validFrame({ blueprintPoints: [{ frameSite, frameBud: true }] }, BUD_RULES), false);
  }
  for (const value of [false, 0, 1, 'true', null]) {
    b.blueprintPoints[0].frameBud = value;
    assert.equal(validFrame(b), false);
  }
});

test('a conceived bud frame round-trips before admission and passes its markers into pollen', async (t) => {
  const world = await createBasin({ seed: 1321, rules: BUD_RULES, gpu: false });
  t.after(() => world.dispose());
  const parent = world.living.get(10);
  const embryo = withRandomSource(mulberry32(0), () => new SoftBody(-1, 300, 210, parent));
  world.dispersal.inherit(embryo, parent);
  const bytes = encodeBody(embryo);
  const child = decodeBody(bytes, {}, BUD_RULES);
  assert.equal(child.planChange.buds.copies, 2);
  assert.deepEqual(encodeBody(child), bytes);
  assert.throws(() => decodeBody(bytes, {}, 139));
  const tips = child.blueprintPoints.slice(-2);
  assert.ok(tips.every((p) => p.frameBud && p.policyLocus === null));
  child.id = 900;
  setOrganLoci(child, true);
  assert.ok(tips.every((p) => p.policyLocus.startsWith('locus/900/')));
  const genome = child.exportBlueprint();
  genome.surfaceGenes = child.surfaceGenes;
  const donor = { genome, genes: child.dispersalGenes, record: { id: child.id } };
  const pollen = encodeGamete(donor);
  const inherited = decodeGamete(pollen, BUD_RULES).genome;
  assert.ok(inherited.blueprintPoints.slice(-2).every((p) => p.frameBud));
  assert.equal(inherited.planChange?.buds, undefined);
  assert.throws(() => decodeGamete(pollen, 139));
  assert.deepEqual(decodeBody(encodeBody(child), {}, BUD_RULES).planChange, child.planChange);
  child.planChange.buds.fork = !child.planChange.buds.fork;
  assert.throws(() => decodeBody(encodeBody(child), {}, BUD_RULES));
});
