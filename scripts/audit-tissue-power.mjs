// Observe only cells that actually paid a bite. Distinguish losing the
// cell from recovering and require a real subsequent payment to call a
// fang successful. Run with e.g. node scripts/audit-tissue-power.mjs 8 1322 2400
import { startChrome } from './webgpu-world.mjs';

async function observe(w, end) {
  const { localPower } = await import('./full-sim/js/classes/tissuePower.mjs');
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { motorFlow } = await import('./full-sim/js/classes/motorFlow.mjs');
  if (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w,2))) throw Error('Expected parallel workers.');
  const touched = new Map(), disabled = new Set(), reports = [], successes = [];
  const failures = [], byType = Array(10).fill(0);
  let strikes = 0, payments = 0, reduced = 0, back = 0, lost = 0, active = 0, silent = 0, episodes = 0;
  w.state.spatialGrid.observeStrike = (a, b, f, p, paid) => {
    strikes++;
    if (!localPower(f)) throw Error('Exhausted tooth struck at '+w.tick);
    if (!paid) return;
    payments++;
    if (disabled.has(f) && successes.length < 12 && !successes.some(e => e.id === a.id))
      successes.push({ tick:w.tick, id:a.id, cell:a.massPoints.indexOf(f)+1, prey:b.id, paid });
    if (!touched.has(p)) touched.set(p, { body:b });
    const recipient = touched.get(p);
    recipient.pending = w.tick;
    recipient.attacker = a.id;
  };
  while (w.tick < end) {
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver) throw Error('Lost WebGPU');
    for (const [cell, track] of touched) {
      const { body, hit, by } = track;
      if (!w.living.has(body.id) || cell.detached || !body.massPoints.includes(cell)) {
        if (track.out) lost++;
        touched.delete(cell);
        continue;
      }
      // If the cell was hit again this tick, that newer withdrawal
      // cannot explain a shutdown already present at its opening.
      if (track.pending) {
        track.hit = track.pending;
        track.by = track.attacker;
        track.pending = 0;
      }
      if (hit === undefined) continue;
      const power = localPower(cell);
      if (power < 1) reduced++;
      if (power === 0) {
        silent++;
        if (cell.nodeType === 5 || cell.nodeType === 7) {
          if (cell.currentExertionLevel > .01) active++;
          const jet = motorFlow(cell);
          if (jet && (jet.x || jet.y)) throw Error('Exhausted motor fired at '+w.tick);
        }
        if (!disabled.has(cell)) {
          disabled.add(cell);
          byType[cell.nodeType]++;
        }
        if (!track.out) {
          episodes++;
          track.out = { id:body.id, cell:body.massPoints.indexOf(cell)+1, type:cell.nodeType, hit, by, start:w.tick };
          if (reports.length < 60) reports.push(track.out);
          if (cell.nodeType === 0 && failures.length < 30) failures.push(track.out);
        }
      } else if (track.out) {
        track.out.restart = w.tick;
        back++;
        track.out = null;
      }
    }
  }
  return { rules:w.rules, seed:w.seed, scale:w.scale, tick:w.tick, living:w.population.length,
    births:w.births, strikes, payments, disabled:disabled.size, byType, silent, reduced,
    inactiveMotorCommands:active, episodes, restarts:back, lostDuringOutage:lost,
    stillOut:episodes-back-lost, failures, successes, reports };
}

const [scale=8,seed=1322,ticks=2400,rules=150] = process.argv.slice(2).map(Number);
if (![scale,seed,ticks,rules].every(Number.isSafeInteger) || ticks < 1) throw Error('Expected scale, seed, ticks, rules');
const host = await startChrome({ scale, seed, rules, habitat:'archipelago', controller:'adaptive' }, { intervene:observe });
try {
  console.log(JSON.stringify(await host.intervene(ticks), null, 2));
} finally {
  await host.dispose();
}
