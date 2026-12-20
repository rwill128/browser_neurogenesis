#!/usr/bin/env node
// node scripts/audit-motor-scores.mjs --seed 1321 --scale 8 --ticks 120 --native-gpu
// Change only the learner's copy of each physically indistinguishable draw.
// Compare within a ruleset. Different rules need not produce the same world.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { MOTOR_SCORE_RULES } from '../sim-server/public/full-sim/js/classes/motorScore.mjs';
import { GRIP_THRESHOLD, LATCH_RULES, gripClosed } from '../sim-server/public/full-sim/js/classes/gripLatch.mjs';
import { logPdfGaussian } from '../sim-server/public/full-sim/js/utils.js';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const decisionsThrough = 10;
const defaultComparison = [111, MOTOR_SCORE_RULES];

// The caller already decoded and applied these commands on the previous
// tick. Preserve both their physical value and the inspector's exact log.
export function alternateSample(a, port, restingThrust) {
  const grab = port.endsWith('/GRABBER_TOGGLE/0');
  const raw = a.sampledAction;
  const muscle = port.startsWith('muscle/') && port.endsWith('/mean');
  const thrust = restingThrust && (port.endsWith('/JET/0') || port.endsWith('/SWIMMER/0'));
  if (!grab && !(raw <= 0 && (thrust || muscle))) return a;
  const on = grab && gripClosed(raw, a.gripThreshold);
  const sampledAction = raw + (on ? 1 : -1) * a.stdDev / 2;
  assert.ok(Number.isFinite(sampledAction) && sampledAction !== raw);
  assert.equal(grab ? gripClosed(sampledAction, a.gripThreshold) : sampledAction > 0, on);
  return { ...a, sampledAction, logProb: logPdfGaussian(sampledAction, a.mean, a.stdDev) };
}

function trainingProbe(rules) {
  const attached = new Set(), changed = new Set(), values = new Set();
  const counts = { idleJet: 0, idleSwimmer: 0, idleMuscle: 0, gripOn: 0, gripOff: 0 };
  if (rules >= LATCH_RULES) counts.gripChangedByLatch = 0;
  function settle(...args) {
    const d = this.brainNode.neuronData;
    const original = d.currentFrameActionDetails;
    d.currentFrameActionDetails = original.map(a => {
      const port = d.policyLayout.outputs[a.outputIndex];
      if (rules >= LATCH_RULES && port.endsWith('/GRABBER_TOGGLE/0')) {
        assert.equal(Math.abs(a.gripThreshold), GRIP_THRESHOLD);
        if (gripClosed(a.sampledAction, a.gripThreshold) !== gripClosed(a.sampledAction))
          counts.gripChangedByLatch++;
      }
      const copy = alternateSample(a, port, d.restingThrust);
      if (copy !== a) {
        const key = port.endsWith('/JET/0') ? 'idleJet' : port.endsWith('/SWIMMER/0') ? 'idleSwimmer' :
          port.startsWith('muscle/') ? 'idleMuscle' : gripClosed(a.sampledAction, a.gripThreshold) ? 'gripOn' : 'gripOff';
        counts[key]++;
        values.add(copy.sampledAction);
        changed.add(this.softBody.id);
      }
      return copy;
    });
    try { return Brain.prototype._updateBrainTrainingBuffer.apply(this, args); }
    finally { d.currentFrameActionDetails = original; }
  }
  return {
    attach(w) {
      for (const { brain } of w.population) if (brain && !attached.has(brain)) {
        assert.equal(brain._updateBrainTrainingBuffer, Brain.prototype._updateBrainTrainingBuffer);
        Object.defineProperty(brain, '_updateBrainTrainingBuffer', { value: settle, configurable: true });
        attached.add(brain);
      }
    },
    detach() {
      for (const brain of attached) delete brain._updateBrainTrainingBuffer;
      attached.clear();
    },
    report(w) {
      assert.ok(changed.size, 'No eligible samples. Try a larger scale or another seed.');
      // A mere raw-log mismatch must never count as evidence that a
      // learner changed. Check by value even across a topology remap.
      for (const b of w.population) {
        const d = b.brain?.brainNode?.neuronData;
        if (!d) continue;
        for (const row of d.experienceBuffer)
          for (const a of row.actionDetails) if (a) assert.ok(!values.has(a.sampledAction), 'Sample still buffered');
      }
      return { bodies: changed.size, ...counts };
    },
  };
}

function hashPose(hash, w) {
  hash.update(Float64Array.of(w.tick, w.population.length));
  for (const b of w.population) {
    const pose = new Float64Array(3 + 2 * b.massPoints.length);
    pose.set([b.id, b.creatureEnergy, b.massPoints.length]);
    let i = 3;
    for (const p of b.massPoints) {
      pose[i++] = p.pos.x;
      pose[i++] = p.pos.y;
    }
    hash.update(pose);
  }
  return hash;
}

async function run(options, ticks, probe) {
  const w = await createBasin(options);
  try {
    assert.equal(!!w.fluid.solver, !!options.gpu);
    const early = createHash('sha256');
    try {
      // Decisions 1–10 settle on ticks 2–11. The first training boundary
      // is tick 11. Include every pose and reserve before that update.
      while (w.tick <= decisionsThrough) {
        if (w.tick > 0) probe?.attach(w);
        await advance(w, options.gpu);
        if (w.tick <= decisionsThrough) hashPose(early, w);
      }
    } finally { probe?.detach(); }
    while (w.tick < ticks) await advance(w, options.gpu);
    const changed = probe?.report(w);
    return { early: early.digest('hex'), finalPose: hashPose(createHash('sha256'), w).digest('hex'),
      digest: await digest(w), changed };
  } finally { w.dispose(); }
}

export async function auditMotorScores({ seed = 1321, scale = 1, ticks = 120, rules = MOTOR_SCORE_RULES, gpu = false } = {}) {
  assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Expected a uint32 seed');
  assert.ok(Number.isSafeInteger(ticks) && ticks >= 21, 'Expected at least 21 ticks');
  assert.ok(Number.isInteger(rules) && rules >= 111 && rules <= CURRENT_RULES, `Expected rules 111–${CURRENT_RULES}`);
  const options = { seed, scale, rules, habitat: 'archipelago', gpu };
  const ordinary = await run(options, ticks);
  const alternate = await run(options, ticks, trainingProbe(rules));
  assert.equal(ordinary.early, alternate.early, 'Poses or reserves changed before the first update');
  const identical = ordinary.digest === alternate.digest;
  assert.equal(identical, rules >= MOTOR_SCORE_RULES, 'Unexpected outcome after the altered records cleared');
  return { rules, seed, scale, ticks, habitat: options.habitat, backend: gpu ? 'native-gpu' : 'cpu',
    decisionsThrough, ordinary, alternate, identical };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    seed: { type: 'string' }, scale: { type: 'string' }, ticks: { type: 'string' }, rules: { type: 'string' },
    'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help) {
    console.log(`node scripts/audit-motor-scores.mjs [--seed 1321 --scale 1 --ticks 120] [--rules 111..${CURRENT_RULES}] [--native-gpu]`);
    console.log('Defaults to rules 111 and 112. Compare early poses and reserves, then hash complete Archipelago worlds.');
  } else {
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    for (const rules of v.rules === undefined ? defaultComparison : [Number(v.rules)]) {
      const result = await auditMotorScores({ seed: Number(v.seed ?? 1321), scale: Number(v.scale ?? 1),
        ticks: Number(v.ticks ?? 120), rules, gpu });
      console.log(JSON.stringify(result));
    }
  }
}
