import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { findOnsets, onsetTrials } from '../../scripts/audit-onset.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { wrapDelta } from '../../sim-server/public/full-sim/js/engine/topology.mjs';

const options = { history: 11, search: 5, ticks: 13, repeats: 1, diet: 'majority', gpu: false };
async function opening(rules = 112) {
  const w = await createBasin({ rules, seed: 101, scale: 1, habitat: 'basin', gpu: false });
  while (w.tick < 36) w.step();
  return w;
}

test('the later eye sees a new particle after learning, and the matched replay pays for that exact object', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'onset-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'before.ngz'), w = await opening();
  const bytes = Buffer.from(await new Response(saveStream(w)).arrayBuffer());
  await writeFile(source, bytes);
  const hashes = new Map(), meals = [], balances = [];
  let target, gap, other, loose = 0;
  // Independent observation of the ordinary continuation. Cell 5 sees a
  // different, already present object before cell 8 sees the new one.
  try {
    const start = new WeakSet(w.state.particles), b = w.living.get(31);
    hashes.set(w.tick, await digest(w));
    const grid = w.state.spatialGrid;
    Object.defineProperty(grid, 'observeFood', { configurable: true, value: {
      sight(body, eye, particle) {
        if (body !== b || w.tick !== 50) return;
        if (eye === b.massPoints[4]) other = particle;
        if (eye !== b.massPoints[7]) return;
        assert.ok(other && start.has(other));
        assert.ok(!start.has(particle));
        target = particle;
        const mouth = b.massPoints[8];
        gap = Math.hypot(wrapDelta(target.pos.x - mouth.pos.x, w.width),
          wrapDelta(target.pos.y - mouth.pos.y, w.height)) - mouth.radius - target.radius;
      },
      bite(body, mouth, particle, amount) {
        if (body === b && w.tick >= 50) loose += amount;
        if (body === b && particle === target)
          meals.push({ tick: w.tick, cell: b.massPoints.indexOf(mouth) + 1, amount });
      },
    } });
    while (w.tick < 64) {
      w.step();
      if (w.tick >= 50 && w.tick <= 62) balances.push([w.tick, loose, b.creatureEnergy, b.currentMaxEnergy]);
      if ([49, 62, 64].includes(w.tick)) hashes.set(w.tick, await digest(w));
    }
    delete grid.observeFood;
    assert.deepEqual(meals.map(m => [m.tick, m.cell]), [[60, 9]]);
    assert.ok(meals[0].amount > 0 && target.isEaten);
  } finally { w.dispose(); }

  const reports = [];
  await onsetTrials({ ...options, source, only: 31, film: true }, (data, id) => reports.push({ data, id }));
  assert.deepEqual(reports.map(r => r.id), [undefined, 31]);
  const [screen, [header, online, ...forks]] = reports.map(r => r.data);
  assert.ok(!('memory' in screen) && !('memory' in header));
  assert.deepEqual([screen.origin, screen.through], [36, 64]);
  assert.equal(screen.initial, hashes.get(36));
  assert.equal(screen.final, hashes.get(64));
  assert.deepEqual(screen.cohort.map(r => r.id), [31]);
  const [item] = screen.cohort;
  assert.deepEqual([item.first.tick, item.first.cell, item.first.key], [50, 8, target.walkKey]);
  assert.notEqual(item.first.key, other.walkKey);
  assert.ok(item.changed > 0 && item.updates > 0 && item.exclusive);
  assert.equal(item.mouth, 9);
  assert.equal(item.gap, gap);
  assert.equal(item.end, hashes.get(62));
  assert.ok(!('prior' in item));
  assert.deepEqual([header.origin, header.history, header.start], [36, 13, 49]);
  assert.equal(header.initial, hashes.get(49));
  assert.equal(header.end, hashes.get(62));
  assert.equal(online.policy, 'online');
  assert.equal(online.endHash, header.end);
  assert.deepEqual([online.target.caught, online.target.bites, online.target.gained], [60, 1, meals[0].amount]);
  assert.equal(online.target.frames[0].tick, 50);
  assert.deepEqual(online.target.frames.map(f => [f.tick, f.loose, f.reserve, f.capacity]), balances);
  assert.equal(online.target.frames.find(f => f.tick === 60).meal, meals[0].amount);
  assert.equal(online.target.frames.at(-1).food, null);
  assert.equal(forks.length, 7);
  for (const row of forks) {
    assert.equal(row.initial, header.initial);
    assert.equal(row.updates, 0);
    assert.ok(row.withheld > 0);
  }
  assert.deepEqual(await readFile(source), bytes);
});

test('a memory screen and the per-animal trial retain the same prospective first sight and digests', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'onset-map-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const source = join(dir, 'before.ngz');
  const w = await createBasin({ rules:114, seed:4093, scale:1, habitat:'basin', gpu:false });
  const opts = { ...options, source, diet:'any', search:13, ticks:1 };
  let base;
  try {
    await writeFile(source, Buffer.from(await new Response(saveStream(w)).arrayBuffer()));
    base = await findOnsets(w, opts);
  } finally { w.dispose(); }
  const reports = [];
  const collect = row => reports.push(row);
  await onsetTrials({ ...opts, screen:true, memory:'image' }, collect);
  await onsetTrials({ ...opts, screen:true, memory:'pose' }, collect);
  await onsetTrials({ ...opts, memory:'image', only:24 }, collect);
  const [image, pose, again, [header, online]] = reports;
  assert.deepEqual(image, again);
  assert.deepEqual([image.memory, pose.memory, header.memory], ['image','pose','image']);
  assert.deepEqual([image.diet, header.diet], ['any','any']);
  assert.deepEqual(image.cohort.map(x => [x.id, x.first.tick]), [[24,24]]);
  assert.ok(!pose.cohort.some(x => x.id === 24));
  assert.deepEqual(image.cohort[0].first, base.selected.find(x => x.id === 24).first);
  for (const s of [image,pose]) assert.deepEqual([s.initial,s.final], [base.initial,base.final]);
  assert.equal(header.end, online.endHash);
  assert.equal(header.end, image.cohort[0].end);
  await assert.rejects(onsetTrials({ ...opts, screen:true, only:24 }, assert.fail), /individual trials/);
});

test('a sight exactly on the history boundary cannot enroll on a subsequent view', async () => {
  for (const history of [13, 14]) {
    const w = await opening();
    try {
      const r = await findOnsets(w, { ...options, history, search: 4, ticks: 1 });
      assert.ok(r.counts.stable > 0);
      assert.deepEqual(r.selected.map(x => [x.id, x.first.tick]), history === 13 ? [[31, 50]] : []);
      assert.equal('observeFood' in w.state.spatialGrid, false);
    } finally { w.dispose(); }
  }
});

test('failed discovery removes only its own observer', async () => {
  const w = await opening(), grid = w.state.spatialGrid, step = w.step;
  try {
    w.step = () => {
      assert.equal(typeof grid.observeFood.sight, 'function');
      throw new Error('interrupted');
    };
    await assert.rejects(findOnsets(w, options), /interrupted/);
    assert.equal('observeFood' in grid, false);
    w.step = step;
    const other = {};
    Object.defineProperty(grid, 'observeFood', { configurable: true, value: other });
    await assert.rejects(findOnsets(w, options), assert.AssertionError);
    assert.equal(grid.observeFood, other);
  } finally {
    delete grid.observeFood;
    w.dispose();
  }
});
