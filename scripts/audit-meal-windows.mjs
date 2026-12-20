// Start at a complete save, before we know who will eat. Count each animal
// and particle once. Repeated withdrawals stay in the original energy band.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { eligible, matchesDiet } from './audit-acquisition.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { startFoodHistory, stopFoodHistory, foodDetail } from '../sim-server/public/observatory/foodHistory.mjs';
import { phases } from '../sim-server/public/observatory/mealWindow.mjs';

const loose = b => b.energyGainedFromEating - (b.observation.seedIntake ?? 0);
function cohort(w) {
  const all = new Map();
  for (const b of w.population) {
    const capable = eligible(b,{diet:'any'});
    all.set(b,{ id:b.id, capable, exclusive:matchesDiet(b,'exclusive'), age:b.absoluteAgeTicks,
      initial:loose(b), meals:[], paid:new WeakMap(), energy:0, receipts:0 });
  }
  return all;
}

export async function auditMeals(w,ticks,expect) {
  assert.ok(w.rules >= 111 && Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick+ticks));
  const start = w.tick, initial = await digest(w), subjects = cohort(w);
  const tags = new WeakMap();
  let next = 0;
  function onMeal(b,p,amount,group,first) {
    const r = subjects.get(b);
    if (!r) return;
    assert.ok(phases[group] && amount > 0);
    let seen = r.paid.get(p);
    if (first) {
      assert.ok(!seen);
      if (!tags.has(p)) tags.set(p, ++next);
      seen = { object:tags.get(p), ...first, phase:phases[group], amount:0, receipts:0 };
      r.meals.push(seen);
      r.paid.set(p,seen);
    }
    assert.equal(seen.phase,phases[group]);
    seen.amount += amount;
    seen.receipts++;
    r.energy += amount;
    r.receipts++;
  }
  assert.ok(startFoodHistory(w,{onMeal}), 'Use a fresh observer');
  const animals = [];
  try {
    for (let i=0;i<ticks;i++) await advance(w,!!w.fluid.solver);
    for (const [b,r] of subjects) {
      const h = foodDetail(w,b);
      const diff = loose(b)-r.initial;
      assert.ok(Math.abs(r.energy-diff) < 1e-7 * Math.max(1,diff), 'Food ledger changed for #' + b.id);
      if (r.meals.length) {
        assert.ok(h.window);
        assert.equal(h.prior+h.same+h.unseen,r.meals.length);
        assert.equal(h.window.advance,r.meals.filter(m => m.sight !== null && m.sight < m.contact).length);
        assert.ok(Math.abs(h.window.energy.reduce((a,b)=>a+b,0)-diff) < 1e-7 * Math.max(1,diff));
      }
      delete r.paid;
      animals.push({ ...r,seen:h?.seen ?? 0, alive:w.living.get(b.id)===b });
    }
  } finally { stopFoodHistory(w); }
  const end = await digest(w);
  if (expect !== undefined) assert.equal(end,expect,'Observed world diverged');
  return { seed:w.seed,scale:w.scale,rules:w.rules,start,tick:w.tick,initial,end,animals };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {values:v} = parseArgs({options:{ resume:{type:'string'}, ticks:{type:'string'}, expect:{type:'string'},
    'native-gpu':{type:'boolean'}, help:{type:'boolean'} }});
  if (!v.resume || v.help) {
    console.error('node scripts/audit-meal-windows.mjs --resume WORLD.ngz [--ticks 1200] [--native-gpu] [--expect DIGEST]');
    if (!v.help) process.exitCode = 1;
  } else {
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    const w = await readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    try {
      assert.equal(!!w.fluid.solver,!!gpu,'Match the saved solver');
      console.log(JSON.stringify(await auditMeals(w, Number(v.ticks ?? 1200),v.expect)));
    } finally { w.dispose(); }
  }
}
