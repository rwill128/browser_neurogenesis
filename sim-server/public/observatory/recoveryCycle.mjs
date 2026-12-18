import { openRecoveryStore } from './recoveryStore.mjs';

export const RECOVERY_MINUTES = 5;

// The timer only queues a request. Publication, restore and world changes
// share the worker's serial command queue with physical ticks and brushes.
export function recoveryCycle(
  enqueue,
  notify,
  {
    open = openRecoveryStore,
    interval = RECOVERY_MINUTES * 60_000,
    now = () => performance.now(),
    later = setTimeout,
    cancel = clearTimeout,
  } = {},
) {
  let store,
    run,
    summary,
    timer,
    due = 0,
    epoch = 0,
    changed = false;
  const storage = async () => (store ??= await open());
  const status = () => ({ active: run?.id ?? null, summary: summary ?? null });
  function disarm() {
    if (timer !== undefined) cancel(timer);
    timer = undefined;
    epoch++;
  }
  function arm() {
    if (!run || !changed || timer !== undefined) return;
    const ticket = epoch;
    timer = later(() => enqueue({ op: 'recoveryDue', ticket }), Math.max(0, due - now()));
    timer?.unref?.();
  }
  async function disable() {
    disarm();
    const old = run;
    run = summary = undefined;
    changed = false;
    await old?.close();
    return status();
  }
  async function write(world, progress) {
    if (!run || !changed) return status();
    disarm();
    try {
      summary = await run.save(world, progress);
      changed = false;
      due = now() + interval;
      return status();
    } catch (error) {
      // A failed write must not keep retrying on every step or stop the
      // simulation. Older published generations remain in the catalogue.
      await disable().catch(() => {});
      notify({ ...status(), error: error.message || String(error) });
      throw error;
    }
  }
  return {
    async list() {
      const db = await storage();
      return { ...status(), storage: db.storage, runs: await db.list() };
    },
    async enable(world, progress) {
      if (!run) {
        run = await (await storage()).create();
        changed = true;
      }
      return write(world, progress);
    },
    changed() {
      if (run) {
        changed = true;
        arm();
      }
    },
    async auto(world, ticket) {
      if (!run || ticket !== epoch || !changed) return;
      notify({ ...status(), saving: true });
      try {
        notify({ ...(await write(world)), saved: true });
      } catch {
        // write() has already released this lease and reported the error.
      }
    },
    write,
    disable,
    async remove(id) {
      if (run?.id === id) throw new Error('Turn off recovery for this world before deleting its saves.');
      return (await storage()).remove(id);
    },
    async restore(id, progress, options) {
      // Leave the active world, its deadline and its lock alone on failure.
      const restored = await (await storage()).restore(id, progress, options);
      const old = run;
      disarm();
      run = restored.run;
      summary = restored.summary;
      changed = false;
      due = now() + interval;
      if (old && old !== run) await old.close().catch(() => {});
      return { world: restored.world, result: { ...status(), fallback: restored.fallback } };
    },
    async close() {
      disarm();
      await store?.close();
    },
  };
}
