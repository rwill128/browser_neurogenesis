// Score each forecast against its own next outcome in a normal world.
// Include brain replacements, deaths, idle settlements and animals born
// after the start. No predictor or action is fitted to the audit sample.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { EXPECTATION_RULES } from '../sim-server/public/full-sim/js/classes/expectation.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const blank = () => ({ n: 0, baseAbs: 0, learnedAbs: 0, base2: 0, learned2: 0, better: 0, worse: 0 });
function add(row, base, learned) {
  row.n++;
  row.baseAbs += base;
  row.learnedAbs += learned;
  row.base2 += base * base;
  row.learned2 += learned * learned;
  if (learned < base) row.better++;
  else if (learned > base) row.worse++;
}

export async function auditExpectation(w, { ticks, expect, onSample }) {
  assert.ok(w.rules >= EXPECTATION_RULES, 'This world predates learned forecasts');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + ticks), 'Invalid interval');
  const start = w.tick, grid = w.state.spatialGrid;
  assert.ok(!('observeFood' in grid), 'Use a dedicated world without another food observer');
  const all = blank(), fresh = blank(), idle = blank(), large = blank();
  const animals = new Map();
  const observer = {
    sight() {}, bite() {},
    // After the previous reward settled and before the next action draw.
    decision(brain) {
      const nd = brain.brainNode.neuronData, e = nd.expectation;
      // pendingState still names the previous observation at this point.
      // Losing the final actuator stops settlement. A previously
      // scored forecast can still be present until the brain is replaced.
      if (!nd.pendingState || !nd.outputVectorSize || !e?.count) return;
      const b = brain.softBody;
      let r = animals.get(b.id);
      if (!r) {
        r = { id: b.id, first: w.tick, last: w.tick, all: blank(), fresh: blank() };
        animals.set(b.id, r);
      }
      r.last = w.tick;
      const base = Math.abs(nd.lastReward - nd.lastForecast), learned = Math.abs(nd.lastReward - e.last);
      assert.ok(Number.isFinite(base + learned));
      const sampled = nd.currentFrameActionDetails.length > 0;
      add(all, base, learned);
      add(r.all, base, learned);
      add(sampled ? fresh : idle, base, learned);
      if (sampled) add(r.fresh, base, learned);
      if (Math.abs(nd.lastReward) >= 10) add(large, base, learned);
      onSample?.(w.tick, b, nd, sampled);
    },
  };
  Object.defineProperty(grid, 'observeFood', { configurable: true, value: observer });
  try {
    while (w.tick < start + ticks) await advance(w, !!w.fluid.solver);
  } finally {
    delete grid.observeFood;
  }
  const end = await digest(w);
  if (expect) assert.equal(end, expect, 'Observed world diverged');
  return { seed: w.seed, scale: w.scale, rules: w.rules, start, until: w.tick, end,
    all, fresh, idle, large, animals: Array.from(animals.values()) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, ticks: { type: 'string' }, expect: { type: 'string' },
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.ticks) {
    console.log('node scripts/audit-expectation.mjs --resume WORLD.ngz --ticks 1200 [--native-gpu] [--expect END_DIGEST]');
  } else {
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the solver to the save');
      console.log(JSON.stringify(await auditExpectation(w, { ticks: Number(v.ticks), expect: v.expect })));
    } finally { w.dispose(); }
  }
}
