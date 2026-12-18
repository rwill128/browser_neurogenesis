import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedingFinder, findFeeding } from '../../sim-server/public/observatory/feedingFinder.mjs';

function row(id, parent = -1, type = 1, donor = -1, eye = 6) {
  return {
    id,
    parent,
    donor,
    region: 0,
    age: 1,
    x: 0,
    y: 0,
    count: 2,
    growth: 0,
    eaters: +(type === 1),
    predators: +(type === 0),
    light: 0,
    food: 0,
    prey: 0,
    cells: [1, 2 * type + 1, 1, 32 + 2 * eye + 1],
  };
}

function after(r) {
  return { ...r, age: r.age + 60, light: 5, food: r.eaters ? 7 : 0, prey: r.predators ? 9 : 0 };
}

// Use minBirths 0 for tests of brand-new mutations. The default search
// requires evidence that both endpoint roles were transmitted at least once.
function run(start, finish = start.slice(-2).map(after), options) {
  const matches = [];
  const f = feedingFinder({ minBirths: 0, onMatch: (p) => matches.push(p), ...options });
  f.sample(500, start.toReversed());
  return { ...f.sample(560, finish), matches };
}

const simple = () => [row(1), row(2, 1), row(3, 1, 0)];

test('same-frame births, exact gross differences, inclusive radius and no cumulative shortcut', () => {
  const r = simple();
  r[1].x = 100;
  r[1].food = 1e6;
  r[2].prey = 2e6;
  const end = r.slice(1).map(after);
  end[0].food += 1e6;
  end[1].prey += 2e6;
  const result = run(r, end);
  assert.equal(result.found, 1);
  const [p] = result.examples;
  assert.equal(p.ancestor, 1);
  assert.equal(p.score, 7 / 12);
  assert.equal(p.separation, 100);
  assert.deepEqual(p.eater.gains, [5, 7, 0]);
  assert.deepEqual(p.predator.gains, [5, 0, 9]);
  assert.deepEqual(p.feeding, [1, 0]);
  assert.deepEqual(p.shared, [1, 1]);
  assert.equal(p.role, 6);
  assert.equal(p.eater.roleBirths, 1);
  assert.equal(p.predator.roleBirths, 0);
  assert.equal(run(r, end, { minBirths: 1 }).found, 0);
  assert.equal(run(r, end, { radius: 99 }).found, 0);
  assert.equal(
    run(
      r,
      end.map((e, i) => ({ ...e, x: i ? -1 : 100 })),
    ).found,
    0,
  );
  const noGain = end.map((e, i) => ({ ...e, food: r[i + 1].food, prey: r[i + 1].prey }));
  assert.equal(run(r, noGain).found, 0);
});

test('a cross intersects both plausible parents and cannot assume a missing donor', () => {
  const r = [row(1), row(2, 1), row(3, 1, 0), row(4, 2, 1, 3), row(5, 3, 0)];
  const [p] = run(r).examples;
  assert.equal(p.ancestor, 1);
  assert.equal(p.eater.roleBirths, 0);
  assert.equal(run(r.filter((p) => p.id !== 2)).found, 0);
  const damaged = structuredClone(r);
  damaged[1].cells[3] = 37; // a retyped, later restored eye on one path
  assert.equal(run(damaged).found, 0);
  const excluded = structuredClone(r);
  excluded[1].cells.length = 2; // only the donor can supply the frame
  assert.equal(run(excluded).examples[0].ancestor, 3);
  const missingDonor = [row(1), row(2, 1), row(4, 2, 1, 3), row(5, 1, 0)];
  assert.equal(run(missingDonor).found, 0);
});

test('a shared role must remain on both bodies and the feeding organ must be unique', () => {
  const r = [row(1), row(2, 1), row(3, 1, 0), row(4, 2), row(5, 3, 0)];
  const [p] = run(r).examples;
  assert.equal(p.eater.roleBirths, 2);
  assert.equal(p.predator.roleBirths, 1);
  assert.equal(run(r, undefined, { depth: 1 }).found, 0);
  for (const mod of [
    { eaters: 2 },
    { count: 1 },
    { growth: 1 },
    { cells: [1, 2, 1, 45] },
    { cells: [1, 3, 1, 44] },
  ]) {
    const end = r.slice(-2).map(after);
    Object.assign(end[0], mod);
    assert.equal(run(r, end).found, 0);
  }
  const disconnected = [row(1), row(2), row(3, 2), row(4, 1, 0)];
  assert.equal(run(disconnected).found, 0);
});

test('earlier growth, damage and unequal live and blueprint point counts are permitted', () => {
  const r = simple();
  r[1].count = 14;
  r[1].growth = 7;
  r[2].cells.push(3, 69); // an inherited cell present at birth
  r[2].cells[5] &= ~1; // lost before observation
  assert.equal(run(r).found, 1);
  r[2].eaters = 1; // the same predator also has a separate particle source
  const end = r.slice(1).map(after);
  end[1].food = 4;
  assert.equal(run(r, end).found, 1);
  end[1].food = 400; // now the particle share is higher on the predator side
  assert.equal(run(r, end).found, 0);
});

test('retain a delayed pollen parent through the viable interval, then release its record', () => {
  const f = feedingFinder();
  f.sample(0, [row(1), row(2, 1), row(3, 1, 0)]);
  f.sample(10, []);
  const a = row(4, 2),
    b = row(5, 3, 0);
  f.sample(2100, [a, b]);
  const result = f.sample(2160, [after(a), after(b)]);
  assert.equal(f.size, 2);
  assert.equal(result.found, 1);
  assert.equal(result.examples[0].ancestor, 1);
  f.sample(2200, []);
  f.sample(4400, []);
  assert.equal(f.size, 0);
});

test('reject inconsistent samples and unavailable marker data', () => {
  const r = simple();
  for (const mod of [{ age: 4 }, { food: -1 }, { cells: [1, 1, 1, 45] }])
    assert.throws(() => run(r, [{ ...after(r[1]), ...mod }]), /Inconsistent/);
  assert.throws(() => run(r, [{ ...after(r[1]), cells: undefined }]), /lacks tissue/);
});

test('pairings and ancestry match explicit path enumeration in 80 small crossed pedigrees', () => {
  let seed = 17;
  function rand(k) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed * k) / 2 ** 32);
  }
  for (let round = 0; round < 80; round++) {
    const r = [row(1)],
      paths = [null, [[1]]];
    for (let i = 2; i <= 20; i++) {
      const a = 1 + rand(i - 1),
        b = 1 + rand(i - 1),
        donor = rand(2) && a !== b ? b : -1;
      const p = row(i, a, rand(2), donor, rand(10) ? 6 : 2);
      p.x = rand(130);
      r.push(p);
      paths[i] = [...paths[a], ...(paths[donor] ?? [])].map((path) => [i, ...path]);
    }
    const leaves = r.slice(-7);
    const observed = run(r, leaves.map(after));
    const expected = [];
    const same = (p, i, j) => p.cells[j] === r[i - 1].cells[j];
    const conserved = (p, j) =>
      Math.min(
        ...paths[p.id].map((path) => {
          const k = path.findIndex((v) => !same(p, v, j));
          return (k < 0 ? path.length : k) - 1;
        }),
      );
    for (const e of leaves.filter((p) => p.eaters))
      for (const p of leaves.filter((q) => q.predators)) {
        if (Math.abs(e.x - p.x) > 100) continue;
        const all = [...paths[e.id], ...paths[p.id]];
        const ancestor = all[0].find((id) => all.every((path) => path.includes(id)));
        if (!ancestor || ancestor === e.id || ancestor === p.id) continue;
        if (!all.every((path) => path.slice(0, path.indexOf(ancestor) + 1).every((i) => same(e, i, 3))))
          continue;
        expected.push([e.id, p.id, ancestor, conserved(e, 1), conserved(p, 1)]);
      }
    const actual = observed.matches.map((q) => [
      q.eater.id,
      q.predator.id,
      q.ancestor,
      q.eater.roleBirths,
      q.predator.roleBirths,
    ]);
    assert.deepEqual(actual.sort(), expected.sort());
  }
});

test('cover distinct loci first, then a different pair only for a nondominated tradeoff', () => {
  const first = [],
    last = [];
  function family(cases) {
    const root = first.length + 1;
    function add(parent, type, x) {
      const p = row(first.length + 1, parent, type);
      p.cells[0] = p.cells[2] = root;
      p.x = x;
      first.push(p);
      return p;
    }
    add(-1, 1, 0);
    for (const [x, n, amount] of cases) {
      let e = root,
        p = add(root, 0, x).id;
      for (let i = 0; i < n; i++) {
        e = add(e, 1, x).id;
        p = add(p, 0, x).id;
      }
      last.push({ ...after(first[e - 1]), food: amount }, { ...after(first[p - 1]), prey: amount });
    }
  }
  family([
    [0, 1, 10],
    [500, 5, 6],
    [1000, 4, 4],
    [1500, 5, 5],
  ]);
  family([[0, 1, 3]]);
  const a = run(first, last, { limit: 10 });
  assert.equal(a.found, 5);
  assert.equal(a.examples.length, 3);
  assert.deepEqual(
    a.examples.map((q) => q.persistence),
    [1, 1, 5],
  );
  assert.notDeepEqual(a.examples[0].feeding, a.examples[1].feeding);
  assert.deepEqual(a.examples[0].feeding, a.examples[2].feeding);
  assert.deepEqual(run(first.toReversed(), last.toReversed()).examples, a.examples);
  assert.deepEqual(run(first, last, { limit: 2 }).examples, a.examples.slice(0, 2));
});

test('the recording adapter reads only the requested columns and honors cancellation before reading', async () => {
  const first = [row(1), row(2, 1), row(3, 1, 0), row(4, 2), row(5, 3, 0)];
  let calls = 0;
  const source = {
    ticks: [100, 160],
    async parents(i, signal, feeding) {
      assert.equal(feeding, true);
      calls++;
      return i ? first.slice(-2).map(after) : first;
    },
  };
  await assert.rejects(findFeeding(source, {}, AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(calls, 0);
  const progress = [];
  const result = await findFeeding(source, {}, undefined, (i, n) => progress.push([i, n]));
  assert.deepEqual(progress, [
    [1, 2],
    [2, 2],
  ]);
  assert.equal(result.found, 1);
  assert.equal(result.examples[0].ancestorFrame, 0);
  assert.equal(result.examples[0].frame, 1);
});

test('a pending cancel is processed inside a crowded million-pair neighborhood', async () => {
  const first = [row(1), row(2, 1), row(3, 1, 0)];
  for (let i = 0; i < 2000; i++) first.push(row(i + 4, i % 2 ? 2 : 3, i % 2));
  const source = {
    ticks: [0, 60],
    async parents(i) {
      return i ? first.slice(3).map(after) : first;
    },
  };
  const c = new AbortController();
  let seen = 0;
  const onMatch = () => {
    if (++seen === 1) setTimeout(() => c.abort(), 0);
  };
  await assert.rejects(findFeeding(source, { onMatch }, c.signal), { name: 'AbortError' });
  assert.ok(seen > 0 && seen < 1000000);
});

test('meal comparisons omit a sole mouth if a fang could have supplied seed income', () => {
  const relatives = simple();
  relatives[1].predators = 1;
  const end = relatives.slice(1).map(after);
  end[0].prey = 0;
  assert.equal(run(relatives, end).found, 1);
  end[0].ambiguousFood = true;
  assert.equal(run(relatives, end).found, 0);
});
