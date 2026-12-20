import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { openSession } from '../../sim-server/public/observatory/session.mjs';

async function setup(t) {
  const frames = [];
  const session = openSession(null, view => {
    frames.push({ tick: view.tick, population: view.population.length });
  }, assert.fail);
  t.after(() => session.close());
  await session.start({ seed: 1321, scale: 1, gpu: false });
  return { session, frames };
}

async function until(check) {
  for (let i = 0; i < 100; i++) {
    await delay(10);
    if (await check()) return;
  }
  assert.fail('The simulation did not advance');
}

test('progress reports live counts without sending frames and pause drains the final tick', { timeout: 15000 }, async t => {
  const { session, frames } = await setup(t);
  assert.deepEqual(await session.progress(), { ...frames[0], playing: false, viable: true });
  session.display(false);
  await session.clock(true, 4);
  await until(async () => (await session.progress()).tick > 0);
  const live = await session.progress();
  assert.equal(live.playing, true);
  assert.ok(live.population > 0);
  assert.equal(frames.length, 1);
  await session.clock(false, 4);
  assert.equal(frames.length, 2);
  assert.ok(frames[1].tick >= live.tick);
  assert.deepEqual(await session.progress(), { ...frames[1], playing: false, viable: true });
});

test('restoring the display catches up without pausing or restarting the clock', { timeout: 15000 }, async t => {
  const { session, frames } = await setup(t);
  session.display(false);
  await session.clock(true, 4);
  await until(async () => (await session.progress()).tick > 0);
  const hidden = await session.progress();
  assert.equal(frames.length, 1);
  session.display(true);
  await until(() => frames.length > 1);
  assert.ok(frames[1].tick >= hidden.tick);
  await until(async () => (await session.progress()).tick > frames[1].tick);
  assert.equal((await session.progress()).playing, true);
  await session.clock(false, 4);
});
