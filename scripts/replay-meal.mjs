// Ask whether retaining the energy of a particular meal changed subsequent
// births. The physical strike, injury, prey debit, shell and contact feedback
// all stand. The experimental sink is applied only after a complete step.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { FANG_PASS_RULES } from '../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

function sample(w, id) {
  const body = w.living.get(id);
  return body ? { energy: body.creatureEnergy, capacity: body.currentMaxEnergy, threshold: body.reproductionEnergyThreshold,
    tissue: body.massPoints.length, light: body.energyGainedFromPhotosynthesis, food: body.energyGainedFromEating,
    prey: body.energyGainedFromPredation, provisioned: body.energyTransferredToOffspring ?? 0 } : null;
}

export async function followMeal(w, { id, prey, until, ticks, mode, capture }) {
  assert.ok(w.rules === FANG_PASS_RULES, 'Requires feeding after body updates');
  assert.ok(['ordinary', 'first', 'interval'].includes(mode));
  for (const n of [id, prey, ticks, until, w.tick + ticks]) assert.ok(Number.isSafeInteger(n) && n >= 0);
  assert.ok(id !== prey && w.living.has(id) && w.living.has(prey), 'Start with both participants alive');
  assert.ok(until > w.tick && until <= w.tick + ticks, 'Choose a cutoff within the replay');
  const grid = w.state.spatialGrid;
  assert.ok(!('observeExchange' in grid), 'Use a fresh process without a payment observer');
  const gpu = !!w.fluid.solver;
  const start = w.tick, opening = sample(w, id), children = [];
  let gain = 0, lost = 0, fromPrey = 0, removed = 0, debit = 0, bites = 0;
  let first, atCutoff, atDeath, firstFull, births = w.births;
  function observe(a, b, paid, fang, tissue) {
    if (b.id === id) lost += paid;
    if (a.id !== id) return;
    gain += paid;
    if (b.id !== prey || w.tick > until) return;
    fromPrey += paid;
    if (mode === 'interval' || (mode === 'first' && !bites)) debit += paid;
    bites++;
    first ??= { tick: w.tick, paid, tooth: fang.policyOrigin, target: tissue.policyOrigin,
      beforeSink: a.creatureEnergy, preyAfter: b.creatureEnergy };
  }
  Object.defineProperty(grid, 'observeExchange', { value: observe, configurable: true });
  try {
    if (capture) await capture(w);
    for (let i = 0; i < ticks; i++) {
      await advance(w, gpu);
      const body = w.living.get(id);
      if (debit) {
        // Do not invent a partial treatment or turn overdraw into a death.
        assert.ok(body && body.creatureEnergy >= debit - 1e-8, 'Payment not available at step boundary');
        body.creatureEnergy = Math.max(0, body.creatureEnergy - debit);
        removed += debit;
        debit = 0;
      }
      if (!body) atDeath ??= w.tick;
      if (w.tick === until) atCutoff = sample(w, id);
      if (body && first && body.creatureEnergy >= body.currentMaxEnergy) firstFull ??= w.tick;
      if (w.births !== births) {
        for (const b of w.population) {
          if (b.observation.tick !== w.tick || (b.parentBodyId !== id && b.pollenParentId !== id)) continue;
          children.push({ tick: w.tick, id: b.id, energy: b.creatureEnergy,
            route: b.pollenParentId == null ? 'direct' : b.pollenParentId === id ? 'donor' : 'seed' });
        }
        births = w.births;
      }
      if (capture) await capture(w);
    }
  } finally { delete grid.observeExchange; }
  for (const child of children) child.aliveAtEnd = w.living.has(child.id);
  return { mode, start, end: w.tick, opening, first: first ?? null, bites, fromPrey, removed,
    atCutoff, gain, lost, netRetained: gain - lost - removed, firstFull: firstFull ?? null, death: atDeath ?? null,
    final: sample(w, id), preyFinal: sample(w, prey), children, digest: await digest(w) };
}

export async function replayMeal({ source, id, prey, until, ticks, gpu = false }) {
  const settings = { gpu, maxScale: MAX_HEADLESS_SCALE };
  const runs = [];
  let initial, reference;
  for (const mode of ['reference', 'ordinary', 'first', 'interval']) {
    const w = await readWorld(source, undefined, settings);
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      const before = await digest(w);
      initial ??= before;
      assert.equal(before, initial);
      if (mode === 'reference') {
        assert.ok(Number.isSafeInteger(ticks) && ticks > 0);
        for (let i = 0; i < ticks; i++) await advance(w, gpu);
        reference = await digest(w);
        continue;
      }
      const result = await followMeal(w, { id, prey, until, ticks, mode });
      if (mode === 'ordinary') {
        assert.equal(result.digest, reference, 'Observation changed the replay');
        assert.ok(result.first, 'No payment in this interval');
      } else assert.deepEqual(result.first, runs[0].first, 'The first real payment must agree before intervention');
      runs.push(result);
    } finally { w.dispose(); }
  }
  return { id, prey, until, ticks, initial, reference, runs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', 'id', 'prey', 'until', 'ticks'].map(k => [k, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.prey || !v.until || !v.ticks) {
    console.error('node scripts/replay-meal.mjs --resume BEFORE.ngz --id ATTACKER --prey TARGET --until LAST_MEAL_TICK --ticks TOTAL_STEPS [--native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replayMeal({ source: v.resume, id: Number(v.id), prey: Number(v.prey),
      until: Number(v.until), ticks: Number(v.ticks), gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
