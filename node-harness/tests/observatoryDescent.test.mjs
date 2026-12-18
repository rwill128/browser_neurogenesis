import test from 'node:test';
import assert from 'node:assert/strict';
import { createDescent } from '../../sim-server/public/observatory/descent.mjs';

// A connected four-cell chain and a closed six-cell ring. The fixture controls
// heritable differences independently of lifetime growth, damage and behavior.
function organism(id, parentBodyId = null, changed = false, root = 0) {
  const n = changed ? 6 : 4;
  return {
    id, parentBodyId, lineageRootId: parentBodyId === null ? id : root,
    blueprintPoints: Array.from({ length: n }, (_, i) => ({ nodeType: changed ? 2 : i % 2 })),
    blueprintSprings: Array.from({ length: changed ? n : n - 1 }, (_, i) =>
      ({ p1Index: i, p2Index: (i + 1) % n, isRigid: false })),
    growthGenome: { growthChancePerTick: changed ? 0.004 : 0.001 },
    reproductionCooldownGene: changed ? 200 : 100,
    dyePreferredHue: 0.99,
    getAveragePosition() { return { x: changed ? 300 : 50, y: this.id }; },
  };
}

function trial() {
  const observer = createDescent({ width: 500, height: 300 });
  const pop = new Map();
  function add(b, tick = b.id) {
    const token = observer.birth(b, tick);
    pop.set(b.id, b);
    return token;
  }
  function remove(id) { observer.death(id); pop.delete(id); }
  function sample(tick) { return observer.sample([...pop.values()], tick); }
  return { observer, add, remove, sample, pop };
}

test('a single changed domain, hue wrap, live damage and memory cannot establish divergence', () => {
  const { add, sample, observer } = trial();
  const founder = organism(0);
  const token = add(founder);
  assert.ok(!('descent' in founder));
  assert.ok(Object.isFrozen(token) && Object.isFrozen(token.traits));
  founder.blueprintPoints.length = 0;
  for (let i = 1; i < 8; i++) {
    const b = organism(i, i - 1);
    b.dyePreferredHue = 0.01;
    b.blueprintPoints.reverse().forEach(p => { p.nodeType = 2; });
    b.massPoints = Array(40).fill({ nodeType: 7 });
    b.brain = { hiddenState: [8, 9, 30] };
    add(b);
  }
  const result = sample(25);
  assert.equal(result.living, 8);
  assert.equal(result.effectiveFounders, 1);
  assert.equal(result.topFounderShare, 1);
  assert.equal(result.candidates + result.branches + result.replacements, 0);
  assert.equal(observer.inspect(7).evidence, null);
});

test('a shift must persist through the same inherited domains and cannot jump between siblings', () => {
  const { add, sample, observer } = trial();
  add(organism(0));
  for (let i = 1; i <= 4; i++) add(organism(i, 0, true));
  const initial = sample(10);
  assert.equal(initial.candidates, 4);
  assert.ok(initial.evidence.every(e => e.generations === 0));
  const next = organism(5, 1, true);
  next.growthGenome = { growthChancePerTick: 0.001 };
  next.reproductionCooldownGene = 100;
  add(next);
  const moved = organism(6, 5);
  moved.growthGenome = { growthChancePerTick: 0.004 };
  moved.reproductionCooldownGene = 200;
  add(moved);
  sample(20);
  assert.equal(observer.inspect(5).generations, 1);
  assert.equal(observer.inspect(6).generations, 0);
  assert.deepEqual(observer.inspect(6).evidence.shifts, ['Development', 'Regulation']);
});

function fork() {
  const t = trial();
  t.add(organism(0));
  t.add(organism(1, 0));
  t.add(organism(2, 0, true));
  t.add(organism(3, 2, true));
  t.add(organism(4, 3, true));
  return t;
}

test('parallel reproductive cohorts, observed crossing and later replacement carry distinct evidence', () => {
  const { add, sample, observer, remove } = fork();
  const first = sample(10);
  assert.equal(first.candidates, 1);
  const evidence = first.evidence[0];
  assert.deepEqual(evidence.shifts, ['Mesh', 'Tissues', 'Development', 'Regulation']);
  assert.equal(evidence.root, 0);
  assert.equal(evidence.firstTick, 2);
  assert.equal(evidence.births, 2);
  assert.equal(evidence.generations, 2);
  assert.equal(evidence.x, 300);
  assert.equal(evidence.comparison.x, 50);
  assert.equal(evidence.relatives, 2);
  assert.equal(sample(15).branches, 0, 'waiting without new births cannot establish a branch');
  add(organism(5, 4, true), 17);
  assert.equal(sample(20).branches, 0, 'renewal on one side is insufficient');
  add(organism(6, 1), 22);
  const branch = sample(25);
  assert.equal(branch.branches, 1);
  assert.equal(branch.replacements, 0);
  assert.equal(branch.evidence[0].since, 10);
  assert.equal(branch.evidence[0].id, 5);
  const crossed = organism(7, 6, true);
  crossed.pollenParentId = 5;
  add(crossed, 26);
  const mixed = sample(30);
  assert.equal(mixed.pairedBirths, 1);
  assert.equal(mixed.hybridBirths, 0, 'exchange within a family is separate from crossing founders');
  assert.equal(mixed.evidence[0].crossings, 1);
  assert.equal(mixed.evidence[0].lastCrossTick, 26);
  assert.equal(observer.inspect(7).generations, 4, 'the shifted form can continue through the donor');
  for (const id of [0, 1, 6]) remove(id);
  assert.equal(sample(35).candidates, 1);
  add(organism(8, 7, true), 40);
  const replacement = sample(45);
  assert.equal(replacement.replacements, 1);
  assert.equal(replacement.branches, 0);
  assert.equal(replacement.evidence[0].relatives, 0);
  assert.deepEqual(replacement.evidence[0].history.map(h => h.status),
    ['candidate', 'branch', 'candidate', 'replacement']);
  assert.equal(first.evidence[0].history.length, 1);
  assert.equal(observer.inspect(0), null);
});

test('delayed germination preserves both pedigrees and prior donor divergence beyond the finite archive', () => {
  const { add, sample, observer, remove } = trial();
  const a = add(organism(0)), b = add(organism(1));
  const donor = add(organism(2, 1, true, 1));
  const seedParents = structuredClone([{ id: 0, descent: a }, { id: 2, descent: donor }]);
  for (const id of [0, 1, 2]) remove(id);
  for (let i = 10; i < 800; i++) { add(organism(i)); remove(i); }
  const archived = observer.snapshot();
  assert.equal(archived.live.length, 0);
  assert.equal(archived.forms.length, 0);
  assert.ok(archived.recent.length <= 512);
  const embryo = organism(800, 0, true);
  embryo.seedParents = seedParents;
  const offspring = add(embryo);
  assert.equal(offspring.root, b.id);
  assert.equal(offspring.depth, 1);
  const first = sample(801);
  assert.equal(first.hybridBirths, 1);
  assert.equal(first.mixed, 1);
  assert.equal(first.effectiveFounders, 2);
  assert.equal(first.topFounderShare, 0.5);
  assert.equal(first.unresolvedShare, 0);
  assert.match(first.evidence[0].uncertainty, /incomplete/);
  assert.deepEqual(observer.inspect(800).parents, [0, 2]);
  const backcross = organism(801, 800, true);
  backcross.seedParents = [{ id: 800, descent: offspring }, { id: 0, descent: a }];
  add(backcross);
  remove(800);
  assert.deepEqual(observer.inspect(801).ancestry, [{ root: 0, share: 0.75 }, { root: 1, share: 0.25 }]);
  assert.equal(sample(900).effectiveFounders, 1.6);
});

test('ancestry truncation and an empty population report their uncertainty explicitly', () => {
  const { add, remove, sample, observer } = trial();
  assert.equal(sample(0).effectiveFounders, 0);
  let generation = Array.from({ length: 16 }, (_, i) => add(organism(i)));
  let id = 16;
  while (generation.length > 1) {
    const children = [];
    for (let i = 0; i < generation.length; i += 2) {
      const [a, b] = generation.slice(i, i + 2);
      const child = organism(id++, a.id, false, a.maternalRoot);
      child.pollenParentId = b.id;
      children.push(add(child));
      remove(a.id);
      remove(b.id);
    }
    generation = children;
  }
  const result = sample(100);
  assert.equal(result.living, 1);
  assert.equal(result.unresolvedShare, 0.5);
  assert.equal(result.topFounderShare, 1 / 16);
  assert.equal(observer.inspect(id - 1).ancestry.length, 8);
  assert.equal(observer.inspect(id - 1).unresolvedShare, 0.5);
  remove(id - 1);
  assert.deepEqual(sample(105).evidence, []);
});

test('JSON checkpoints preserve windows, token inheritance and follow-up census exactly', () => {
  const { add, sample, observer, pop } = fork();
  sample(10);
  const saved = JSON.parse(JSON.stringify(observer.snapshot()));
  const copy = createDescent();
  copy.restore(saved);
  saved.live.length = 0;
  for (const b of [organism(5, 4, true), organism(6, 1)]) {
    add(b, 20);
    copy.birth(b, 20);
  }
  const expected = sample(25);
  assert.equal(expected.branches, 1);
  assert.deepEqual(copy.sample([...pop.values()], 25), expected);
  assert.deepEqual(copy.inspect(5), observer.inspect(5));
  assert.throws(() => copy.restore({ version: 2 }), /Unsupported/);
});

test('15,000 founder census needs no position lookup or pairwise body comparison', () => {
  const { add, sample } = trial();
  const start = performance.now();
  for (let i = 0; i < 15000; i++) {
    const b = organism(i);
    b.getAveragePosition = () => assert.fail('no divergent lineage to locate');
    add(b);
  }
  const ready = performance.now();
  const report = sample(0);
  if (process.env.BENCH_DESCENT) console.log({ birthsMs: ready - start, censusMs: performance.now() - ready });
  assert.equal(report.living, 15000);
  assert.equal(report.effectiveFounders, 15000);
  assert.equal(report.mixed, 0);
  assert.equal(report.topFounderShare, 1 / 15000);
});

test('two reproducing variants after extinction of the original form count as one pair in either direction', () => {
  const { observer, add, remove, sample } = trial();
  add(organism(0));
  const fork = (id, parent, second) => {
    const b = organism(id, parent, true);
    if (second) {
      b.blueprintPoints.forEach(p => { p.nodeType = 3; });
      b.growthGenome.growthChancePerTick = 0.00025;
    }
    add(b);
  };
  fork(1, 0, false);
  fork(2, 0, true);
  remove(0);
  for (let i = 3; i <= 6; i++) fork(i, i - 2, i % 2 === 0);
  const initial = sample(10);
  assert.equal(observer.survey(initial, 10).contrasts, 0);
  fork(7, 5, false);
  fork(8, 6, true);
  const raw = sample(20);
  const state = observer.snapshot();
  const paired = observer.survey(raw, 20);
  assert.equal(paired.branches, 2);
  assert.equal(paired.contrasts, 1);
  assert.equal(paired.evidence.length, 1);
  assert.equal(paired.evidence[0].living, 4);
  assert.equal(paired.evidence[0].relatives, 4);
  assert.equal(raw.evidence.length, 2);
  assert.equal(observer.inspect(7).evidence.comparison.id, 8);
  assert.equal(observer.inspect(8).evidence.comparison.id, 7);
  assert.equal(observer.survey(raw, 21), raw, 'do not infer missing pairs between observation ticks');
  assert.deepEqual(observer.snapshot(), state);
  const restored = createDescent();
  restored.restore(state);
  assert.deepEqual(restored.survey(raw, 20), paired);
});

test('range pairs follow both records after the survey examples die', () => {
  const { add, sample, observer, remove } = fork();
  sample(10);
  assert.deepEqual(observer.rangePairs(), []);
  add(organism(5, 4, true), 17);
  add(organism(6, 1), 22);
  const evidence = sample(25).evidence[0];
  assert.deepEqual(observer.rangePairs(), [[0, 2]]);
  remove(evidence.id);
  remove(evidence.comparison.id);
  assert.deepEqual(observer.rangePairs(), [[0, 2]]);
  const copy = createDescent();
  copy.restore(observer.snapshot());
  assert.deepEqual(copy.rangePairs(), [[0, 2]]);
  remove(0);
  sample(30);
  assert.deepEqual(observer.rangePairs(), []);
});
