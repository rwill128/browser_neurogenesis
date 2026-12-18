import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { openRecordings, openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { parseOptions, readWorld, runWorld } from '../../scripts/run-world.mjs';

async function fixture(t, options, inbox = { lines: [] }, onEvent = () => {}) {
  const { seed = 1321, ...overrides } = options;
  const directory = await mkdtemp(join(tmpdir(), 'ng-series-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const world = await createBasin({ seed, gpu: false });
  const events = [];
  try {
    const final = await runWorld(
      world,
      {
        directory,
        ticks: 7,
        reviewEvery: 2,
        reviewSamples: 2,
        reviewKeep: 0,
        keep: 2,
        reportEvery: 5,
        checkpointEvery: 3,
        ...overrides,
      },
      inbox,
      async (e) => {
        events.push(e);
        await onEvent(e, directory);
      },
    );
    const records = events.filter((e) => e.event === 'recording');
    const observations = events.filter((e) => e.event === 'observation');
    const files = await readdir(directory);
    return { final, events, records, observations, files, directory };
  } finally {
    world.dispose();
  }
}

const blob = async (file) => new Blob([await readFile(file)]);

test('recording is opt-in, with cadence, file length and retention independent of saves', () => {
  const args = ['--out', '.', '--forever'];
  assert.equal(parseOptions(args).reviewEvery, undefined);
  for (const key of ['--review-keep', '--review-samples'])
    assert.throws(() => parseOptions([...args, key, '2']));
  const chosen = [...args, '--review-every', '120'];
  for (const [flag, n] of [
    ['--review-every', '0'],
    ['--review-samples', '0'],
    ['--review-keep', '-1'],
  ])
    assert.throws(() => parseOptions([...(flag === '--review-every' ? args : chosen), flag, n]));
  const value = parseOptions([...chosen, '--review-samples', '17', '--review-keep', '0']);
  assert.deepEqual([value.reviewEvery, value.reviewSamples, value.reviewKeep, value.keep], [120, 17, 0, 3]);
});

test('rotation preserves the exact trajectory and allows unordered selection and reverse seeks', async (t) => {
  const commands = ['{"op":"set","at":2,"light":65}', '{"op":"stir","at":5,"x":90,"y":80,"dx":4,"dy":3}'];
  const { final, records, observations, files } = await fixture(t, {}, { lines: [...commands] });
  assert.deepEqual(
    observations.map((e) => e.tick),
    [0, 2, 4, 6, 7],
  );
  assert.deepEqual(
    records.map((e) => [e.first, e.tick, e.samples]),
    [
      [0, 2, 2],
      [4, 6, 2],
      [7, 7, 1],
    ],
  );
  assert.equal(files.filter((f) => f.endsWith('.ngz')).length, 2);
  assert.equal(files.length, 5);
  const parts = await Promise.all(records.map((e) => blob(e.file)));
  await assert.rejects(openRecordings([parts[1], parts[1]]), /overlap/);
  const review = await openRecordings(parts.toReversed());
  assert.deepEqual(review.ticks, [0, 2, 4, 6, 7]);
  // The command at 2 arrives after the sample of the just-completed tick.
  assert.equal((await review.frame(2)).view.controls.light, 65);
  assert.equal((await review.frame(1)).view.controls.light, 100);
  const end = await review.frame(4);
  assert.equal((await end.detail(0)).id, 0);
  assert.equal(end.view.tick, 7);
  const control = await fixture(t, { reviewEvery: undefined }, { lines: [...commands] });
  assert.deepEqual(await readFile(final), await readFile(control.final));
  const other = await fixture(t, { seed: 75, ticks: 0 });
  const mixed = await openRecordings([await blob(other.records[0].file), parts[1]]);
  await mixed.frame(0);
  await assert.rejects(mixed.frame(1));
});

test('rotation only retires files written by this run and preserves edited observations', async (t) => {
  const { records, files } = await fixture(t, { reviewKeep: 1 }, undefined, async (e) => {
    if (e.event === 'recording' && e.first === 0) await writeFile(e.file, 'replacement');
  });
  assert.equal(await readFile(records[0].file, 'utf8'), 'replacement');
  await assert.rejects(readFile(records[1].file), { code: 'ENOENT' });
  assert.deepEqual((await openReview(await blob(records[2].file))).ticks, [7]);
  assert.equal(files.filter((f) => f.endsWith('.ngv')).length, 2);
});

test('a failed publication disables only recording and leaves a valid final world', async (t) => {
  const { events, files, final, directory } = await fixture(t, {}, undefined, async (e, d) => {
    if (e.event === 'ready') await writeFile(join(d, 'recording-000000000000.ngv'), 'original');
  });
  assert.equal(await readFile(join(directory, 'recording-000000000000.ngv'), 'utf8'), 'original');
  assert.equal(events.filter((e) => e.event === 'recording-error').length, 1);
  assert.equal(events.at(-1).event, 'stopped');
  assert.equal(
    files.some((f) => f.endsWith('.part')),
    false,
  );
  const w = await readWorld(final);
  try {
    assert.equal(w.tick, 7);
  } finally {
    w.dispose();
  }
});

test('manual steps, a stop during capture and a resource guard settle at complete boundaries', async (t) => {
  const inbox = {
    lines: [],
    viewer: {
      paused: true,
      async service(w, actions) {
        await actions.advance();
      },
    },
  };
  const run = await fixture(t, { ticks: Infinity, reviewSamples: 8 }, inbox, (e) => {
    if (e.event === 'observation' && e.tick === 4) inbox.stop = 'SIGINT';
  });
  assert.equal(run.events.at(-1).tick, 4);
  assert.equal(run.events.at(-1).reason, 'SIGINT');
  assert.deepEqual((await openReview(await blob(run.records[0].file))).ticks, [0, 2, 4]);
  const guard = await fixture(t, { stopAtBodies: 1 });
  assert.equal(guard.events.at(-1).reason, 'stop-at-bodies');
  assert.equal(guard.observations.length, 0);
  assert.ok(guard.final.endsWith('.ngz'));
});
