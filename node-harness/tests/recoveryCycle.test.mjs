import test from 'node:test';
import assert from 'node:assert/strict';
import { installSimulationWorker } from '../../sim-server/public/observatory/simulation-worker.mjs';
import { recoveryCycle } from '../../sim-server/public/observatory/recoveryCycle.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';

function fixture(t) {
  const messages = [],
    pending = new Map(),
    notifications = [],
    timers = new Set();
  let id = 0,
    time = 0,
    opened = 0,
    closed = 0;
  const saved = [];
  const options = {
    now: () => time,
    later(f, ms) {
      const task = { f, at: time + ms };
      timers.add(task);
      return task;
    },
    cancel: (task) => timers.delete(task),
    async open() {
      opened++;
      return {
        async create() {
          return run;
        },
        async list() {
          return saved.map((s) => s.summary);
        },
        async restore(id) {
          if (id !== run.id) throw new Error('Unknown recovery');
          const latest = saved.at(-1);
          const world = await loadStream(latest.data.stream(), undefined, { gpu: false });
          return { world, summary: latest.summary, run, fallback: false };
        },
        async close() {
          await run.close();
        },
      };
    },
  };
  const run = {
    id: 'first',
    close: async () => {
      closed++;
    },
    async save(world) {
      await run.wait;
      if (run.error) throw run.error;
      const data = await new Response(saveStream(world)).blob();
      const summary = { tick: world.tick, light: world.controls.light, size: data.size };
      saved.push({ summary, data });
      return summary;
    },
  };
  const port = {
    postMessage(message, transfer) {
      const m = structuredClone(message, { transfer });
      if (m.recovery) notifications.push(m.recovery);
      if (m.packet) messages.push(m.packet);
      if (m.fraction !== undefined || !m.id) return;
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) reject(new Error(m.error));
      else resolve(m.value);
    },
  };
  installSimulationWorker(port, options);
  const send = (op, extra = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      port.onmessage({ data: { op, id, ...extra } });
    });
  t.after(() => port.onmessage({ data: { op: 'release' } }));
  const start = () => send('start', { options: { seed: 19, scale: 1, gpu: false } });
  const advance = (ms) => {
    time += ms;
    for (const task of timers)
      if (task.at <= time) {
        timers.delete(task);
        task.f();
      }
  };
  return {
    run,
    saved,
    start,
    advance,
    send,
    messages,
    notifications,
    timers,
    get opened() {
      return opened;
    },
    get closed() {
      return closed;
    },
  };
}

test('recovery opens on demand, groups edits and ignores view changes and clean intervals', async (t) => {
  const f = fixture(t);
  await f.start();
  await f.send('step');
  assert.equal(f.opened, 0);
  assert.equal((await f.send('enableRecovery')).summary.tick, 1);
  await f.send('inspect', { body: 2 });
  await f.send('display', { visible: false });
  await f.send('writeRecovery');
  assert.equal(f.timers.size, 0);
  assert.equal(f.saved.length, 1);
  f.advance(270000);
  await f.send('controls', { patch: { light: 70 } });
  await f.send('brush', { args: ['shade', 120, 150] });
  await f.send('controls', { patch: { light: 43 } });
  assert.equal(f.timers.size, 1);
  f.advance(29999);
  assert.equal(f.saved.length, 1);
  f.advance(1);
  await f.send('listRecovery');
  assert.equal(f.saved.length, 2);
  assert.equal(f.saved[1].summary.light, 43);
  assert.equal(f.saved[1].summary.tick, 1);
  assert.equal(f.notifications[0].saving, true);
  assert.equal(f.notifications[1].saved, true);
  assert.equal(f.timers.size, 0);
  f.advance(600000);
  await f.send('brush', { args: ['feed', 120, 150] });
  f.advance(0);
  await f.send('listRecovery');
  assert.equal(f.saved.length, 3);
  assert.equal(f.saved[2].summary.tick, 1);
  assert.notDeepEqual(await f.saved[2].data.arrayBuffer(), await f.saved[1].data.arrayBuffer());
});

test('the writer holds a completed tick. Later commands execute once, after publication', async (t) => {
  const f = fixture(t);
  await f.start();
  await f.send('enableRecovery');
  await f.send('step');
  let finish;
  f.run.wait = new Promise((resolve) => {
    finish = resolve;
  });
  f.advance(300000);
  const edit = f.send('controls', { patch: { light: 26 } });
  const step = f.send('step');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.notifications.at(-1).saving, true);
  assert.equal(f.saved.length, 1);
  finish();
  await edit;
  assert.equal(await step, 2);
  assert.equal(f.saved[1].summary.light, 100);
  assert.equal(f.saved[1].summary.tick, 1);
  const latest = await f.send('writeRecovery');
  assert.equal(latest.summary.tick, 2);
  assert.equal(latest.summary.light, 26);
  assert.equal(f.timers.size, 0);
  await f.send('step');
  await assert.rejects(f.send('recover', { runId: 'absent' }), /Unknown recovery/);
  assert.equal(f.timers.size, 1);
  assert.equal((await f.send('recover', { runId: f.run.id })).summary.tick, 2);
  assert.equal(f.messages.at(-1).meta.tick, 2);
  assert.equal(f.messages.at(-1).controls.light, 26);
  assert.equal(f.messages.at(-1).detail, null);
  assert.equal(f.closed, 0);
  assert.equal(f.timers.size, 0);
  await assert.rejects(f.send('deleteRecovery', { runId: f.run.id }), /Turn off/);
  await f.send('step');
  const snapshot = await f.send('save');
  await assert.rejects(f.send('load', { file: snapshot.slice(0, -67) }));
  assert.equal(f.closed, 0);
  await f.send('load', { file: snapshot });
  assert.equal(f.closed, 1);
  assert.equal(f.timers.size, 0);
  assert.equal((await f.send('listRecovery')).active, null);
});

test('a failed automatic write is visible and never freezes physics or retries every tick', async (t) => {
  const f = fixture(t);
  await f.start();
  await f.send('enableRecovery');
  await f.send('step');
  f.run.error = new Error('Quota exceeded');
  f.advance(300000);
  assert.equal(await f.send('step'), 2);
  const status = await f.send('listRecovery');
  assert.equal(status.active, null);
  assert.equal(status.runs[0].tick, 0);
  assert.equal(f.closed, 1);
  assert.match(f.notifications.at(-1).error, /Quota exceeded/);
  assert.equal(f.timers.size, 0);
});

test('a queued timer from a prior world cannot publish its replacement', async () => {
  const queued = [],
    timers = [],
    writes = [];
  const cycle = recoveryCycle(
    (m) => queued.push(m),
    () => {},
    {
      async open() {
        return {
          create: async () => ({
            id: 'test',
            close: async () => {},
            save: async (w) => writes.push(w),
          }),
        };
      },
      later(callback) {
        timers.push(callback);
        return 1;
      },
      cancel() {},
    },
  );
  await cycle.enable('original');
  cycle.changed();
  timers[0]();
  await cycle.disable();
  await cycle.enable('another');
  cycle.changed();
  await cycle.auto('another', queued[0].ticket);
  assert.deepEqual(writes, ['original', 'another']);
  timers[1]();
  await cycle.auto('another', queued[1].ticket);
  assert.deepEqual(writes, ['original', 'another', 'another']);
});
