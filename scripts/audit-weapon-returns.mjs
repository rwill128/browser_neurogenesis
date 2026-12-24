#!/usr/bin/env node
// Run in a private browser. Bill each actual cell, including cells grown
// after birth and cells shed before the owner dies. Keep prey loss separate
// from receipts by the attacker. No observer owns a simulation decision.
import { startChrome } from './webgpu-world.mjs';
import { writeFile } from 'node:fs/promises';

const [out, ...args] = process.argv.slice(2);
const [seed, ticks = 12000, scale = 4, rules = 201] = args.map(Number);
if (!out || ![seed, ticks, scale, rules].every(Number.isSafeInteger) || ticks < 1 || rules < 201)
  throw Error('Usage: node scripts/audit-weapon-returns.mjs OUT.json SEED [TICKS SCALE RULES]');
const host = await startChrome({ seed, scale, rules, habitat:'tidelands', controller:'adaptive' }, {
  async intervene(w, {until, final}) {
    if (!w.audit) {
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Workers unavailable');
      const { startWeaponAudit } = await import('./observatory/weaponAudit.mjs');
      w.audit = startWeaponAudit(w, final);
    }
    const a=w.audit;
    while (w.tick < until) {
      w.step();
      await w.fluid.settled();
      if (!w.fluid.solver) throw Error('Lost WebGPU');
      a.census();
    }
    if (w.tick!==until || a.history.at(-1)?.tick!==until) throw Error('Incomplete weapon census');
    // Include dead owners in the denominator. A missed newborn can
    // bias the results toward points with enough time to earn a meal.
    if (a.owners.size!==a.history[0].pop+w.births) throw Error('Missing weapon owner');
    const ledger = w.tick === final && (await import('./observatory/weaponAudit.mjs')).reconcileWeapons(w,a);
    return { seed:w.seed, rules:w.rules, tick:w.tick, births:w.births, physics:w.state.instabilityTelemetry.totalPhysicsRemoved,
      current:a.history.at(-1), ...ledger && { ledger, history:a.history, rows:a.rows, episodes:a.episodes, owners:[...a.owners.values()] } };
  },
});
try {
  if (host.rules !== rules || host.seed !== seed || host.tick !== 0) throw Error('Unexpected world');
  let tick=0;
  while (tick<ticks) {
    const data=await host.intervene({until:Math.min(ticks,tick+600),final:ticks});
    tick=data.tick;
    console.log(JSON.stringify(data.current));
    if (tick===ticks) await writeFile(out,JSON.stringify({...data,scale}),{flag:'wx'});
  }
} finally { await host.dispose(); }
