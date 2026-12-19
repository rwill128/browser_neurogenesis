import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main as runAudit } from '../../scripts/audit-surfaces.mjs';
import { replayShell } from '../../scripts/replay-shell.mjs';
import { trackSurface } from '../../sim-server/public/observatory/surfaceFilm.mjs';

function scene() {
  const point = { nodeType: 6, policyOrigin: 'one', pos: { x: 4, y: 5 }, radius: 2, shell: .1 };
  const subject = { id: 7, massPoints: [point] }, spatialGrid = {};
  const world = { rules: 104, tick: 40, living: new Map([[subject.id, subject]]), state: { spatialGrid } };
  return { point, subject, world, spatialGrid };
}

test('the film counts all strikes between frames, even by a second attacker', () => {
  const { point, subject, world, spatialGrid } = scene();
  const film = trackSurface(world, subject, 'one');
  assert.equal(film.position(), point.pos);
  const initial = film.sample();
  assert.equal(initial.last, null);
  assert.equal(initial.role, 'Eye');
  const hit = (id, p, paid, after) => {
    world.tick++;
    spatialGrid.observeStrike({ id }, subject, { policyOrigin: 'tip' }, p, paid, p.shell, after);
    p.shell = after;
  };
  hit(15, { ...point }, 5, 0);
  hit(15, point, 0, .02);
  hit(15, point, .3, 0);
  hit(16, point, 2, 0);
  const next = film.sample();
  assert.deepEqual([next.start, next.hits, next.blocked, next.breaches, next.lost], [40, 3, 1, 1, 2.3]);
  assert.deepEqual(next.events.map(e => [e.tick, e.attacker]), [[42, 15], [43, 15], [44, 16]]);
  assert.deepEqual(next.shared, { breach: next.events[1], meal: next.events[2] });
  assert.deepEqual(film.sample(), { ...next, events: [] });
  assert.equal(initial.point.shell, .1);
  subject.massPoints[0] = { ...point };
  hit(17, subject.massPoints[0], 2, 0);
  assert.equal(film.position(), null);
  assert.deepEqual(film.sample(), { ...next, events: [], point: null });
  film.stop();
  assert.ok(!('observeStrike' in spatialGrid));
});

test('a different fang feeding in the same tick or after repair does not establish later use', () => {
  const { point, subject, world, spatialGrid } = scene();
  const film = trackSurface(world, subject, 'one');
  spatialGrid.observeStrike({ id: 4 }, subject, {}, point, 1, .01, 0);
  spatialGrid.observeStrike({ id: 5 }, subject, {}, point, 1, 0, 0);
  world.tick += 40;
  spatialGrid.observeStrike({ id: 5 }, subject, {}, point, 0, .2, .19);
  world.tick++;
  spatialGrid.observeStrike({ id: 5 }, subject, {}, point, 1, .19, 0);
  assert.equal(film.sample().shared, null);
  film.stop();
});

test('surface recording requires a unique living cell and leaves other observers alone', () => {
  const { point, subject, world, spatialGrid } = scene();
  const start = () => trackSurface(world, subject, 'one');
  assert.throws(() => trackSurface({ ...world, rules: 103 }, subject, 'one'), /predates/);
  assert.throws(() => trackSurface(world, subject, 'absent'), /unique/);
  subject.massPoints.push({ ...point });
  assert.throws(start, /unique/);
  subject.massPoints[1].detached = true;
  const film = start();
  assert.throws(start, /observer/);
  world.living.clear();
  assert.equal(film.sample().point, null);
  const other = () => {};
  Object.defineProperty(spatialGrid, 'observeStrike', { value: other });
  film.stop();
  assert.equal(spatialGrid.observeStrike, other);
});

test('film labels follow a living fang and never jump to a replacement', () => {
  const { point, subject, world, spatialGrid } = scene();
  const film = trackSurface(world, subject, 'one');
  const fang = { policyOrigin: 'tooth', pos: { x: 5, y: 3 }, radius: 1 };
  const attacker = { id: 18, massPoints: [fang] };
  world.living.set(attacker.id, attacker);
  spatialGrid.observeStrike(attacker, subject, fang, point, 0, .1, .05);
  fang.pos.y = 4;
  assert.deepEqual(film.sample().attackers, [{ id: 18, tick: 40, x: 5, y: 4, radius: 1 }]);
  attacker.massPoints[0] = { ...fang };
  assert.deepEqual(film.sample().attackers, []);
  film.stop();
});

test('restoring one layer after a real breach changes the next bite, ordinary playback stays exact', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'replay-shell-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'pre.ngz');
  await runAudit(['--scale', '2', '--rules', '104', '--seed', '917', '--ticks', '132', '--save', source], () => {});
  const trial = { source, id: 9, locus: 'locus/9/3', breach: 134 };
  const { runs: [live, repaired], hit, reference } = await replayShell(trial);
  assert.equal(live.end, reference);
  assert.equal(repaired.restored, hit.before);
  assert.equal(live.events[0].attacker, 41);
  assert.equal(repaired.events[0].attacker, 41);
  assert.ok(repaired.lost < live.lost && repaired.lost >= 0);
  await assert.rejects(replayShell({ ...trial, breach: 133 }), /breach/);
});
