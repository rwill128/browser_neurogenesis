// The 600-tick viewer stops just before a delayed birth. Keep the same
// intervention in force for 1,200 ticks without resetting the trainer.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { TRIAL, trainBatch } from '../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { loadStream, saveStream } from '../sim-server/public/observatory/checkpoints.mjs';
import { motionCharge } from '../sim-server/public/observatory/energyTrail.mjs';
import { outletMotion } from '../sim-server/public/observatory/outletMotion.mjs';
import { viewOfBody } from '../sim-server/public/observatory/pairedTrial.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const out = join(process.argv[2] ?? 'docs', 'data');
const seed = 1321,
  scale = 4,
  rules = 145,
  id = 264,
  outlet = 16,
  start = 5400;
const gpu = await nativeFlowProvider();
const ref = await createBasin({ seed, scale, rules, habitat: 'archipelago', gpu });
const { width, height } = ref;
const controls = new Map();
let opening;
try {
  while (ref.tick < start) await advance(ref, true);
  opening = await new Response(saveStream(ref)).blob();
  for (const ticks of [600, 1200]) {
    while (ref.tick < start + ticks) await advance(ref, true);
    controls.set(ticks, await digest(ref));
  }
} finally {
  ref.dispose();
}

const rows = [];
let ordinary;

// Check the physical clearance test separately from the energy threshold
// and the landing site's nutrient bill. Never reroll a rejected position.
function watchPlacement(w, body) {
  const reproduce = body.reproduce,
    records = [];
  Object.defineProperty(body, 'reproduce', {
    value(options) {
      if (body.failedReproductionCooldown) return reproduce.call(body, options);
      const attempt = {
        tick: w.tick,
        before: body.creatureEnergy,
        threshold: body.reproductionEnergyThreshold,
        tested: 0,
        clear: 0,
      };
      const birthSpace = {
        ...options.birthSpace,
        canPlace(...args) {
          attempt.tested++;
          const ok = options.birthSpace.canPlace(...args);
          if (ok) attempt.clear++;
          return ok;
        },
      };
      const children = reproduce.call(body, { ...options, birthSpace });
      records.push({ ...attempt, cooldown: body.failedReproductionCooldown });
      return children;
    },
  });
  return records;
}

for (const mode of ['ordinary', 'motor', 'learning']) {
  const w = await loadStream(opening.stream(), undefined, { gpu });
  try {
    const b = w.living.get(id),
      point = b.massPoints[outlet - 1];
    assert.equal(point.nodeType, N.SWIMMER);
    assert.equal(start - point.ageTicks, 5297);
    assert.ok(point.deferredRole !== undefined);
    const placements = watchPlacement(w, b);
    const identities = new Map(b.massPoints.map((p, i) => [p, i + 1]));
    const frames = [];
    const sample = () =>
      frames.push({
        pose: viewOfBody(w, b, false),
        outlet: { ids: b.massPoints.map((p) => identities.get(p) ?? 0) },
      });
    const totals = () => ({
      path: b.observation.path.length,
      light: b.energyGainedFromPhotosynthesis,
      food: b.energyGainedFromEating + b.energyGainedFromPredation,
      motionCost: motionCharge(b),
      births: b.observation.offspring,
      transfer: b.energyTransferredToOffspring,
    });
    const initial = totals();
    assert.equal(initial.births, 2);
    let pushes = 0,
      blocked = 0,
      batches = 0,
      reverted = 0,
      nextBirth = null;
    assert.ok(!b[TRIAL] && !w.state.spatialGrid.observeRecoil);
    w.state.spatialGrid.observeRecoil = (owner, p, x, y) => {
      if (owner === b && p === point && (x || y)) pushes++;
    };
    if (mode === 'motor')
      b[TRIAL] = {
        blockPoints: new Set([point]),
        block(x, y) {
          if (x || y) blocked++;
        },
      };
    if (mode === 'learning')
      b[TRIAL] = {
        train(nd, pass) {
          // Preserve the mixed batch that includes pre-opening experience.
          if (!batches++) return pass();
          if (trainBatch(nd, pass, true)) reverted++;
        },
      };
    sample();
    for (const [ticks, control] of controls) {
      while (w.tick < start + ticks) {
        await advance(w, true);
        assert.equal(w.living.get(id), b);
        sample();
        if (!nextBirth && b.observation.offspring > initial.births) {
          const child = [...w.living.values()].find(
            (c) =>
              c.observation.tick === w.tick && c.observation.parent === id && c.observation.donor === null,
          );
          assert.ok(child, 'Expected a direct birth');
          nextBirth = w.tick;
        }
      }
      const hash = await digest(w);
      if (mode === 'ordinary') {
        assert.equal(hash, control);
        ordinary = frames;
      }
      if (mode === 'motor') assert.ok(blocked && !pushes);
      if (mode === 'learning') assert.ok(reverted);
      const delta = totals();
      for (const k in delta) delta[k] -= initial[k];
      // Compare the same surviving opening cells, excluding the swimmer.
      const arms = [{ frames: ordinary.slice(0, ticks + 1) }, { frames }];
      const motion = outletMotion({ width, height, outlet, mode: 'motor', arms });
      // Compare all three on the tick of the ordinary parent's next birth.
      const attempt = placements.find((p) => p.tick === (rows[0]?.nextBirth ?? nextBirth));
      assert.ok(attempt && attempt.tested > 0);
      const first = placements[0];
      assert.ok(first.tested && !first.clear);
      const row = {
        seed,
        scale,
        rules,
        id,
        outlet,
        start,
        ticks,
        mode,
        pushes,
        blocked,
        reverted,
        ...delta,
        nextBirth,
        reserve: b.creatureEnergy,
        firstFailure: first.tick,
        firstChecks: first.tested,
        ...attempt,
        birthChecks: placements.find((p) => p.tick === nextBirth)?.tested,
        tracked: motion.tracked.length,
        gap: motion.path.at(-1).gap,
        hash,
      };
      rows.push(row);
      console.log(JSON.stringify(row));
    }
  } finally {
    w.dispose();
  }
}
await mkdir(out, { recursive: true });
const csv = [Object.keys(rows[0]), ...rows.map(Object.values)].map((fields) => fields.join(',')).join('\n');
await writeFile(join(out, 'swimmer-264.csv'), csv + '\n');
