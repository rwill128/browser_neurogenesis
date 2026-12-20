// Enroll the first obstruction of each paid build with siblings in the
// original ledger, before looking at whether any other cell can emerge.
// Follow even those where neither order finds room.
// node scripts/compare-bud-order.mjs <R144-ledger.json> [idle-ticks-before-scan]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createBasin, DT } from '../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

const delay = Number(process.argv[3] ?? 0);
assert.ok(Number.isInteger(delay) && delay >= 0 && delay * DT < 1, 'Delay must be 0–59 idle ticks');
const log = JSON.parse(await readFile(process.argv[2], 'utf8'));
const { seed, scale, rules, ticks, rows } = log;
assert.equal(rules, 144);
const horizon = 600;
const jobs = rows
  .flatMap((row) => {
    const first = row.cells.find((c) => c.blocked !== undefined);
    if (!first || first === row.cells.at(-1)) return [];
    return [
      {
        id: row.id,
        paid: row.tick,
        blocked: first.blocked,
        origins: row.cells.slice(first.slot).map((c) => c.origin),
      },
    ];
  })
  .sort((a, b) => a.blocked - b.blocked);
const gpu = await nativeFlowProvider();
const ref = await createBasin({ seed, scale, rules, habitat: 'archipelago', gpu });
function follow(w, job) {
  const { id, origins, blocked } = job;
  const b = w.living.get(id),
    program = b.maturation,
    offspring = b.observation.offspring;
  assert.equal(w.tick, blocked - 1);
  const points = program.pending.map((item) => item.point);
  assert.deepEqual(
    points.map((p) => p.policyOrigin),
    origins,
  );
  const arrivals = [];
  return {
    b,
    program,
    onBud(body, item, active, plan, index) {
      if (plan !== program) return;
      assert.equal(body, b);
      const slot = points.indexOf(item.point);
      assert.ok(slot >= 0);
      arrivals.push({ slot, tick: w.tick, index });
    },
    finish() {
      assert.equal(w.tick, blocked + horizon - 1);
      const alive = w.living.get(id) === b;
      return {
        overtook: arrivals.some((a) => a.index > 0),
        emerged: arrivals.length,
        head: arrivals.find((a) => a.slot === 0)?.tick ?? 0,
        last: arrivals.at(-1)?.tick ?? 0,
        retained: alive ? points.filter((p) => b.massPoints.includes(p)).length : 0,
        pending: alive && b.maturation === program ? program.pending.length : 0,
        alive: +alive,
        offspring: b.observation.offspring - offspring,
      };
    },
  };
}
try {
  const controls = [],
    results = [];
  Object.defineProperty(ref.state.spatialGrid, 'observeBud', {
    value: (...args) => {
      for (const c of controls) c.track.onBud(...args);
    },
  });
  async function runTo(t) {
    while (ref.tick < t) {
      await advance(ref, true);
      if (ref.tick === ticks) assert.equal(await digest(ref), log.hash);
      while (controls.length && controls[0].stop === ref.tick) {
        const { track, job, trial, hash } = controls.shift();
        const base = track.finish();
        if (!trial.overtook) assert.equal(await digest(ref), hash);
        results.push({
          seed,
          scale,
          id: job.id,
          paid: job.paid,
          blocked: job.blocked,
          remaining: job.origins.length,
          base,
          trial,
        });
      }
    }
  }
  for (const job of jobs) {
    await runTo(job.blocked - 1);
    const track = follow(ref, job),
      stop = ref.tick + horizon;
    const snapshot = await new Response(checkpointFrames(ref)).blob();
    const w = await loadFrames(snapshot.stream(), undefined, { gpu });
    try {
      assert.equal(await digest(ref), await digest(w));
      const fork = follow(w, job);
      Object.defineProperties(w.state.spatialGrid, {
        observeBud: { value: fork.onBud },
        siblingDelayTicks: { value: delay },
        allowSiblingBud: { value: (b) => b === fork.b && b.maturation === fork.program },
      });
      while (w.tick < stop) await advance(w, true);
      const trial = fork.finish();
      controls.push({ stop, job, track, trial, hash: trial.overtook ? null : await digest(w) });
      console.error(seed, job.id, job.blocked, trial.overtook);
    } finally {
      w.dispose();
    }
  }
  await runTo(Math.max(ticks, controls.at(-1)?.stop ?? 0));
  assert.equal(results.length, jobs.length);
  console.log(JSON.stringify(results));
} finally {
  ref.dispose();
}
