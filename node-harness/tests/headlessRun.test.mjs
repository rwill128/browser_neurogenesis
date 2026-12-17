import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointWriter, parseOptions, readWorld, runWorld } from '../../scripts/run-world.mjs';

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

// The small integration fixture runs the same organism, field, observation
// and serialization paths. Production command-line scales are checked below.
async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'neurogenesis-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false });
  t.after(() => w.dispose());
  return { w, directory };
}

test('headless options require an explicit output and duration, and enforce app scales', () => {
  const args = ['--out', 'my-worlds', '--ticks', '3'];
  assert.equal(parseOptions(args).scale, 8);
  for (const scale of [8, 12, 16]) assert.equal(parseOptions([...args, '--scale', String(scale)]).scale, scale);
  assert.equal(parseOptions(['--out', '.', '--forever']).ticks, Infinity);
  for (const bad of [['--forever'], ['--scale', '1'], ['--scale', '9'], ['--report-every', '0'],
    ['--keep', '-1'], ['--resume', 'save.ngz', '--seed', '0'], ['--habitat', 'constructor']]) {
    assert.throws(() => parseOptions([...args, ...bad]));
  }
  assert.throws(() => parseOptions(['--out', '.']));
  assert.throws(() => parseOptions(['--ticks', '1']));
});

test('scheduled commands and periodic saves preserve the complete resumed world byte for byte', async t => {
  const { w, directory } = await fixture(t);
  const events = [];
  const inbox = { lines: [
    '{"op":"feed","at":2,"x":25,"y":100}',
    '{"op":"set","at":0,"light":53,"current":0}',
    '{"op":"stir","at":3,"x":372,"y":140,"dx":4,"dy":3}',
    '{"op":"shade","at":3,"x":130,"y":82}',
    '{"op":"set","mutation":201}',
    '{"op":"feed","x":-1,"y":50}',
    'invalid',
  ] };
  const options = { directory, keep: 2, ticks: 18, checkpointEvery: 9, reportEvery: 6 };
  const final = await runWorld(w, options, inbox, e => events.push(structuredClone(e)));
  const first = events.find(e => e.event === 'checkpoint');
  assert.equal(first.tick, 9);
  assert.equal(events.at(-1).tick, 18);
  assert.deepEqual(events.filter(e => e.event === 'command').map(e => e.tick), [0, 2, 3, 3]);
  assert.equal(events.filter(e => e.event === 'rejected').length, 3);
  assert.equal(events.at(-1).controls.light, 53);
  assert.equal(events.at(-1).regionalCensusTick, 15);
  assert.equal(events.at(-1).divergence.tick, 0);
  assert.equal(events.at(-1).regions.reduce((n, a) => n + a.population, 0), w.population.length);

  const resumed = await readWorld(first.file);
  t.after(() => resumed.dispose());
  assert.equal(resumed.tick, 9);
  assert.equal(resumed.controls.current, 0);
  assert.equal(resumed.paintVersion, 3);
  const nextDir = await mkdtemp(join(directory, 'restart-'));
  const restored = await runWorld(resumed, { ...options, directory: nextDir, ticks: 9, reportEvery: 1 },
    { lines: [] }, () => {});
  assert.equal(resumed.tick, 18);
  assert.equal(await digest(restored), await digest(final));
});

test('an indefinite run applies stop at a tick boundary, including a request during a save', async t => {
  const { w, directory } = await fixture(t);
  const inbox = { lines: [] }, events = [];
  const options = { directory, keep: 1, ticks: Infinity, checkpointEvery: 2, reportEvery: 1 };
  const final = await runWorld(w, options, inbox, e => {
    events.push(e.event);
    if (e.event === 'saving') inbox.lines.push('{"op":"stop"}');
  });
  assert.equal(w.tick, 2);
  assert.equal(events.filter(e => e === 'checkpoint').length, 1);
  const copy = await readWorld(final);
  t.after(() => copy.dispose());
  assert.equal(copy.tick, 2);
});

test('failed streams and collisions leave no partial or replaced file, rotation excludes unrelated saves', async t => {
  const { w, directory } = await fixture(t);
  const save = checkpointWriter(directory, 1);
  const existing = join(directory, 'tick-000000000000-1.ngz');
  await writeFile(existing, 'unrelated');
  await assert.rejects(save(w), { code: 'EEXIST' });
  await assert.rejects(save(w, () => { w.paintVersion++; }), /changed while saving/);
  assert.deepEqual(await readdir(directory), ['tick-000000000000-1.ngz']);
  const a = await save(w);
  await writeFile(a.file, 'changed by the owner');
  const b = await save(w);
  const c = await save(w);
  assert.equal(await readFile(existing, 'utf8'), 'unrelated');
  assert.equal(await readFile(a.file, 'utf8'), 'changed by the owner');
  assert.equal((await readdir(directory)).length, 3);
  await assert.rejects(readFile(b.file), { code: 'ENOENT' });
  const copy = await readWorld(c.file);
  copy.dispose();
});
