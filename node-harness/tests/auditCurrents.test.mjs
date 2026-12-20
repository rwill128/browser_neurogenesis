import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditCurrents, trackCurrents } from '../../scripts/audit-currents.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { checkpointWriter } from '../../scripts/run-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';

function scene(...particles) {
  const body = { id: 1 };
  return {
    width: 300, height: 300, population: [body], living: new Map([[body.id, body]]),
    fluid: { scaleX: 100, scaleY: 100, IX: x => (x + 3) % 3 },
    state: { particles, depthField: [.82, .6, .45] },
  };
}

const parcel = (x, detritusEnergy) => ({ pos: { x, y: 298 }, life: 1, radius: 2, detritusEnergy });

test('finite detritus splits into actual gains, lost stock, expiry and surviving stock', () => {
  const food = parcel(250, 40), expires = parcel(250, 6), remains = parcel(250, 5);
  const w = scene(food, expires, remains, { ...parcel(250, 9), life: 0 }, { ...parcel(250, 8), isEaten: true });
  const trace = trackCurrents(w), eater = w.population[0];
  const mouth = { pos: { x: -2, y: 1 } };
  const bite = () => eater.onParticleBite(mouth, food, takeFood(food, 20, 8, 18));
  try {
    assert.equal(Object.keys(eater).includes('onParticleBite'), false);
    food.pos.x = 4;
    trace.observe();
    mouth.pos.x = 4;
    bite();
    expires.life = 0;
    trace.observe();
    const mid = trace.finish().detritus.shelf;
    assert.deepEqual([mid.count, mid.expired, mid.remaining, mid.enteredOffshore], [3, 1, 2, 1]);
    assert.deepEqual([mid.storedAtStart, mid.gained, mid.dissipatedOnBite, mid.expiredStock, mid.remainingStock],
      [51, 10, 10, 6, 25]);
    assert.deepEqual(trace.finish().detritus.shelf, mid);
    bite();
    trace.observe();
    const end = trace.finish().detritus.shelf;
    assert.equal(mid.remainingStock, 25);
    assert.deepEqual([end.eaten, end.remaining, end.bites, end.bitesOffshore, end.tastedOffshore], [1, 1, 2, 2, 1]);
    assert.deepEqual([end.gained, end.gainedOffshore, end.dissipatedOnBite, end.remainingStock], [20, 20, 20, 5]);
    assert.equal(trace.finish().detritus.offshore.count, 0);
  } finally { trace.dispose(); }
  assert.equal('onParticleBite' in eater, false);
});

test('R117 balances partial shares at resume, subsequent arrivals, conversion losses and expiry', () => {
  const grain = (whole, foodFraction = 1) => ({ ...parcel(250), planktonEnergy: whole, foodFraction });
  const food = grain(80, .5), expires = grain(40, .25), scrap = parcel(250, 3);
  const w = { ...scene(food, expires, scrap), rules: 117, tick: 2400 };
  const trace = trackCurrents(w);
  try {
    const bite = (p, demand, capacity) =>
      w.population[0].onParticleBite({ pos: { x: 1, y: 0 } }, p, takeFood(p, demand, 0, capacity));
    bite(food, 40, 10); // 10 credited, 10 dissipated, 20 still available
    const incoming = grain(60);
    w.state.particles.push(incoming);
    expires.life = 0;
    trace.observe();
    const mid = trace.finish();
    assert.equal(food.planktonEnergy, 80);
    assert.equal(mid.detritus.shelf.remainingStock, 3);
    const r = mid.plankton.shelf;
    assert.deepEqual(r.atResume, { count: 2, stock: 50 });
    assert.deepEqual([r.storedAtStart, r.gained, r.dissipatedOnBite, r.expiredStock, r.remainingStock],
      [110, 10, 10, 10, 80]);
    bite(incoming, 100, 100); // capped by the whole parcel
    bite(food, 100, 100);
    trace.observe();
    const end = trace.finish().plankton.shelf;
    assert.deepEqual([end.eaten, end.expired, end.remaining, end.gainedOffshore, end.tastedOffshore],
      [2, 1, 0, 90, 2]);
    assert.equal(r.remainingStock, 80);
  } finally { trace.dispose(); }
  assert.throws(() => trackCurrents({ ...scene(parcel(2)), rules: 117 }), /Missing loose food stock/);
});

test('periodic distances use fixed enrollment and previous coordinates even when positions mutate in place', () => {
  const p = parcel(299), w = scene(p), trace = trackCurrents(w);
  try {
    Object.assign(p.pos, { x: 1, y: 0 });
    trace.observe();
    const first = trace.finish().plankton.shelf;
    assert.equal(first.longestStep, Math.sqrt(8));
    assert.deepEqual([first.overOne, first.overTwo, first.overFive, first.reached100], [1, 1, 0, 0]);
    Object.assign(p.pos, { x: 299, y: 298 });
    trace.observe();
    p.pos = { x: 99, y: 298 };
    trace.observe();
    const last = trace.finish().plankton.shelf;
    assert.deepEqual([last.movements, last.enteredOffshore, last.longestStep, last.reached100], [3, 1, 100, 1]);
    assert.equal(first.movements, 1);
  } finally { trace.dispose(); }
});

test('new food and mouths join the next step and dead bodies lose their observation hook', () => {
  const w = scene(), old = w.population[0], trace = trackCurrents(w);
  const b = { id: 2 }, food = parcel(140);
  try {
    w.population = [b];
    w.living = new Map([[b.id, b]]);
    w.state.particles.push(food);
    trace.observe();
    assert.equal('onParticleBite' in old, false);
    b.onParticleBite({ pos: { x: 302, y: 1 } }, food, takeFood(food, 15, 0, 20));
    trace.observe();
    const r = trace.finish().plankton.slope;
    assert.deepEqual([r.count, r.eaten, r.gained, r.gainedOffshore, r.storedAtStart], [1, 1, 15, 15, 0]);
  } finally { trace.dispose(); }
  assert.equal('onParticleBite' in b, false);
});

test('failed attachment preserves other observers and rolls back partial registration', () => {
  const w = scene(), existing = () => {};
  w.population.push({ id: 2, onParticleBite: existing });
  assert.throws(() => trackCurrents(w), /dedicated headless/);
  assert.equal('onParticleBite' in w.population[0], false);
  assert.equal(w.population[1].onParticleBite, existing);
});

for (const rules of [108, 112, 117]) test(`the R${rules} observer preserves whole-world CPU checkpoint bytes`, async () => {
  const options = { seed: 1321, scale: 1, habitat: 'archipelago', rules, gpu: false };
  const plain = await createBasin(options);
  let expected;
  try {
    for (let i = 0; i < 20; i++) plain.step();
    expected = await digest(plain);
  } finally { plain.dispose(); }
  const w = await createBasin(options);
  try {
    const result = await auditCurrents(w, 20);
    assert.equal(result.digest, expected);
    assert.equal(await digest(w), expected);
    assert.equal(w.population.some(b => 'onParticleBite' in b), false);
    const rows = Object.values(result.rows).flatMap(Object.values);
    assert.ok(rows.some(r => r.movements > 0));
    assert.equal(rows.reduce((sum, r) => sum + r.remaining, 0), w.state.particles.length);
    assert.equal(Object.values(result.rows.plankton).some(r => r.storedAtStart > 0), rules >= 117);
  } finally { w.dispose(); }
});

test('the CLI resumes an exact checkpoint and checks both endpoints of the requested interval', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'audit-currents-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const w = await createBasin({ seed: 1321, scale: 1, habitat: 'archipelago', rules: 117, gpu: false });
  const script = fileURLToPath(new URL('../../scripts/audit-currents.mjs', import.meta.url));
  const run = (...args) => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8', stdio: 'pipe' });
  try {
    for (let i = 0; i < 8; i++) w.step();
    const source = { tick: w.tick, births: w.births, digest: await digest(w) };
    const count = w.state.particles.length;
    const { file } = await checkpointWriter(dir, 0, 'browser')(w);
    for (let i = 0; i < 4; i++) w.step();
    const result = JSON.parse(run('--resume', file, '--ticks', '4', '--expect-source', source.digest,
      '--expect', await digest(w)));
    assert.equal(result.tick, 12);
    assert.deepEqual(result.source, source);
    const rows = Object.values(result.rows).flatMap(Object.values);
    assert.equal(rows.reduce((sum, r) => sum + r.atResume.count, 0), count);
    assert.throws(() => run('--resume', file, '--expect-source', '0'.repeat(64)), /Source digest mismatch/);
    assert.throws(() => run('--resume', file, '--rules', '117'), /Provide only --resume/);
  } finally { w.dispose(); }
});
