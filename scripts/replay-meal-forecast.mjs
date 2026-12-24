// Retrospective single-meal comparison. The original outcome selects an
// object for observation, never a destination, action, or reward.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType, RLRewardStrategy } from '../sim-server/public/full-sim/js/classes/constants.js';
import { EXPECTATION_RULES } from '../sim-server/public/full-sim/js/classes/expectation.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { mouthRadius } from '../sim-server/public/observatory/encounters.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { blankTarget } from './replay-foraging.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const usage = `node scripts/replay-meal-forecast.mjs --resume WORLD.ngz --id ID --ticks N [--native-gpu] [--expect END_DIGEST]

Follow the subject's first paid loose particle from the opening save.
Organic keeps the full learner. Bypass withholds only its forecast correction
from new immediate scores. Blind blanks only this particle during input
gathering. Both combines those controls. All four continue learning.

Samples count eye readings before blanking. Amount sums gross payments from
the selected particle. Loose includes other loose food too. First payment
uses the contact gap before food withdrawal. Closest uses live mouth and
particle positions at opening and completed ticks before the first payment.
Gaps are signed surface clearances in world units. A miss covers only the
requested window. This outcome-selected comparison cannot estimate a general
success rate or establish that the animal intended to approach the food.`;

function subject(w, id, ticks) {
  assert.ok(w.rules >= EXPECTATION_RULES, 'Requires the learned energy forecast');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Invalid horizon');
  const b = w.living.get(id), nd = b?.brain?.brainNode?.neuronData;
  assert.ok(b && Number.isSafeInteger(id), 'Select a living animal');
  assert.ok(nd?.weightsHH && nd.outputVectorSize && b.rewardStrategy === RLRewardStrategy.ENERGY_CHANGE,
    'Select a recurrent energy-change learner with motor outputs');
  const grid = w.state.spatialGrid;
  assert.ok(!('useExpectation' in grid || 'observeFood' in grid), 'Use a dedicated world without other observers');
  return b;
}

// Keep the actual opening references. Compaction changes array positions,
// and a later restock can have the same walk key as an earlier particle.
export async function discoverMeal(w, { id, ticks }) {
  const b = subject(w, id, ticks), grid = w.state.spatialGrid, gpu = !!w.fluid.solver;
  const opening = w.state.particles.slice();
  let meal;
  const observer = {
    sight() {},
    bite(body, mouth, p, amount) {
      if (body !== b || meal || !(amount > 0)) return;
      const index = opening.indexOf(p);
      assert.ok(index >= 0, 'First paid particle did not exist at the opening tick');
      assert.ok(Number.isSafeInteger(p.walkKey) && p.walkKey >= 0, 'Missing particle walk key');
      meal = { index, walkKey: p.walkKey, kind: p.detritusEnergy === undefined ? 'plankton' : 'detritus',
        tick: w.tick, cell: b.massPoints.indexOf(mouth) + 1, amount };
    },
  };
  Object.defineProperty(grid, 'observeFood', { value: observer, configurable: true });
  try {
    for (let i = 0; i < ticks && !meal && w.living.has(id); i++) await advance(w, gpu);
    assert.ok(meal, 'No paid loose particle in this window');
    return meal;
  } finally { delete grid.observeFood; }
}

export async function followMeal(w, { id, ticks, target, mode }) {
  const b = subject(w, id, ticks), grid = w.state.spatialGrid, gpu = !!w.fluid.solver;
  const p = w.state.particles[target.index];
  assert.ok(p && p.walkKey === target.walkKey && p.life > 0 && !p.isEaten, 'Different opening particle');
  assert.ok(['organic', 'bypass', 'blind', 'both'].includes(mode), 'Unknown comparison');
  const bypass = mode === 'bypass' || mode === 'both', blank = mode === 'blind' || mode === 'both';
  const brain = b.brain, gather = brain._gatherBrainInputs, eyes = [];
  assert.ok(!Object.hasOwn(brain, '_gatherBrainInputs'), 'Input gatherer already overridden');
  const r = { samples: 0, sightTicks: 0, firstSight: null, lastSight: null, blanked: 0, settlements: 0,
    firstPayment: null, bites: 0, amount: 0, loose: 0, closest: null, lostAt: null, death: null };
  const gap = (m, radius) => Math.hypot(wrapDelta(m.pos.x - p.pos.x, w.width),
    wrapDelta(m.pos.y - p.pos.y, w.height)) - mouthRadius(w, b, m) - radius;
  function measure() {
    if (!w.living.has(id)) r.death ??= w.tick;
    if (p.isEaten || !(p.life > 0)) r.lostAt ??= w.tick;
    if (r.death !== null || r.lostAt !== null || r.firstPayment) return;
    for (const [i, m] of b.massPoints.entries()) if (m.nodeType === NodeType.EATER) {
      const clearance = gap(m, p.radius);
      if (!r.closest || clearance < r.closest.gap) r.closest = { tick: w.tick, cell: i + 1, gap: clearance };
    }
  }
  // takeFood can shrink the radius before the observer is called. Track
  // every earlier bite of this object, including those of other animals.
  let radius = p.radius;
  const observer = {
    sight(body, eye, item) {
      if (body !== b || item !== p) return;
      if (!eyes.length) r.sightTicks++;
      eyes.push(eye);
      r.samples++;
      r.firstSight ??= w.tick;
      r.lastSight = w.tick;
    },
    bite(body, mouth, item, amount) {
      if (body === b) r.loose += amount;
      if (item !== p) return;
      if (body === b) {
        r.firstPayment ??= { tick: w.tick, cell: b.massPoints.indexOf(mouth) + 1, gap: gap(mouth, radius), amount };
        r.bites++;
        r.amount += amount;
      }
      radius = p.radius;
    },
  };
  function useExpectation(body) {
    if (body !== b) return true;
    r.settlements++;
    return !bypass;
  }
  Object.defineProperties(grid, { useExpectation: { value: useExpectation, configurable: true },
    observeFood: { value: observer, configurable: true } });
  try {
    if (blank) Object.defineProperty(brain, '_gatherBrainInputs', { configurable: true, value(...args) {
      if (!eyes.length) return gather.apply(brain, args);
      r.blanked += eyes.length;
      return blankTarget(eyes, () => gather.apply(brain, args));
    } });
    measure();
    for (let i = 0; i < ticks; i++) {
      eyes.length = 0;
      await advance(w, gpu);
      measure();
    }
  } finally {
    delete grid.observeFood;
    delete grid.useExpectation;
    if (blank) delete brain._gatherBrainInputs;
  }
  return { ...r, end: await digest(w) };
}

export async function replayMealForecast({ source, id, ticks, gpu = false, expect }) {
  const result = { id, ticks, arms: {} };
  for (const mode of ['reference', 'discover', 'organic', 'bypass', 'blind', 'both']) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      subject(w, id, ticks);
      const initial = await digest(w);
      if (mode === 'reference') {
        Object.assign(result, { initial, seed: w.seed, scale: w.scale, rules: w.rules, start: w.tick, until: w.tick + ticks });
        while (w.tick < result.until) await advance(w, gpu);
        result.reference = await digest(w);
        if (expect !== undefined) assert.equal(result.reference, expect, 'Unexpected reference digest');
        continue;
      }
      assert.equal(initial, result.initial, 'Different starting checkpoint');
      if (mode === 'discover') {
        result.target = await discoverMeal(w, { id, ticks });
        continue;
      }
      const arm = await followMeal(w, { id, ticks, target: result.target, mode });
      result.arms[mode] = arm;
      if (mode === 'organic') {
        assert.equal(arm.end, result.reference, 'Observed continuation diverged');
        const { tick, cell, amount } = result.target;
        const receipt = arm.firstPayment;
        assert.deepEqual([receipt?.tick, receipt?.cell, receipt?.amount], [tick, cell, amount], 'Meal did not reproduce');
      }
    } finally { w.dispose(); }
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string' }, ticks: { type: 'string' }, expect: { type: 'string' },
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (v.help) console.log(usage);
  else {
    if (!v.resume || !v.id || !v.ticks) throw new Error(usage);
    console.log(JSON.stringify(await replayMealForecast({ source: v.resume, id: Number(v.id),
      ticks: Number(v.ticks), expect: v.expect, gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
