// One cell at a time, in an otherwise untouched copy of the whole ocean.
// node scripts/replay-support.mjs --out DIR [--native-gpu] SAVE.ngz ...
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { limbFunction } from './limb-function.mjs';
import { RENEWAL_RULES } from '../sim-server/public/full-sim/js/classes/renewal.mjs';
import { checkpointFrames, loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { lossIfRemoved, lossCounts } from '../sim-server/public/observatory/structuralLoss.mjs';
import { armSite } from '../sim-server/public/observatory/frameArms.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';

const horizon = 120, cutWindow = 400, matchWindow = 180;
const round = n => Math.round(n * 1000) / 1000;

// Opening positions are 1-based in the JSON. Match only cells which
// paid on the previous step. No future observation enters this choice.
export function supportPair(b) {
  if (!(b.energyCostFromRenewal > 0) || b.massPoints.length < 4) return;
  const counts = lossCounts(b);
  const candidates = b.massPoints.flatMap((p, i) => {
    if (!(p.renewalStep > 0)) return [];
    // Find the first integer step when the existing wear credit runs out.
    // Use the exact subtraction order of the aging pass at the boundary.
    let due = Math.max(1, Math.floor(p.maxAgeTicks - p.ageTicks + p.renewedTicks));
    if (p.ageTicks + due - p.renewedTicks < p.maxAgeTicks) due++;
    return [{ cell: i + 1, due, type: p.nodeType, delay: p.renewedTicks,
      step: p.renewalStep, site: armSite(b.blueprintPoints, p, i) ?? null }];
  });
  const loss = p => counts[p.cell - 1];
  const supports = candidates.filter(p => p.due <= cutWindow && loss(p) >= 2);
  supports.sort((a, b) => loss(b) - loss(a) || a.due - b.due || a.cell - b.cell);
  for (const support of supports) {
    const branch = lossIfRemoved(b, support.cell - 1).map(i => i + 1);
    const gap = p => Math.abs(p.due - support.due);
    const other = candidates.filter(p => !loss(p) && !branch.includes(p.cell) && gap(p) <= matchWindow);
    other.sort((a, b) => (a.type !== support.type) - (b.type !== support.type) || gap(a) - gap(b) || a.cell - b.cell);
    if (other.length) return { id: b.id, generation: b.generation, count: b.massPoints.length,
      support, comparison: other[0], branch };
  }
}

// The observation window starts *after* the scheduled expiration, even
// when earlier growth or death prevents it. Never discard such a trial.
export function followSupport(w, plan, mode) {
  assert.ok(w.rules >= RENEWAL_RULES);
  assert.ok(['normal', 'support', 'comparison'].includes(mode));
  const b = w.living.get(plan.id);
  assert.ok(b && !('renewalTrial' in w.state.spatialGrid));
  assert.deepEqual(supportPair(b), plan);
  const start = w.tick, due = start + plan.support.due, stop = due + horizon;
  const opening = b.massPoints.slice(), ids = new Map(opening.map((p, i) => [p, i + 1]));
  const support = opening[plan.support.cell - 1], branch = new Set(plan.branch.map(i => opening[i - 1]));
  const omit = mode === 'normal' ? null : opening[plan[mode].cell - 1];
  const originalCredit = omit?.renewedTicks;
  const initial = b.getAveragePosition(), ox = initial.x, oy = initial.y;
  const frames = [], losses = [];
  let last = start, points = b.massPoints, death = null, arm, activity, solar = 0, branchSolar = 0;
  let openingSolar, priorEnergy, spent, closing, armExposure = 0;
  const trial = {
    omit,
    light(body, p, value) {
      if (body !== b || w.tick <= due || w.tick > stop) return;
      solar += value;
      if (branch.has(p)) branchSolar += value;
    },
  };
  // Instrument only this world. The subject can itself lose the selected
  // cell, grow others, spawn, or die. Its descendants keep the normal gene.
  function frame() {
    const points = b.massPoints;
    const center = b.getAveragePosition();
    const cells = points.map(p => {
      if (!ids.has(p)) ids.set(p, ids.size + 1);
      return [ids.get(p), p.nodeType, round(p.pos.x - center.x), round(p.pos.y - center.y), round(p.radius)];
    });
    frames.push({ tick: w.tick, cells, links: b.springs.map(s => [ids.get(s.p1), ids.get(s.p2)]),
      x: round(wrapDelta(center.x - ox, w.width)), y: round(wrapDelta(center.y - oy, w.height)),
      energy: round(b.creatureEnergy), renewal: round(b.energyCostFromRenewal),
      branchSun: round(branchSolar), sun: round(solar) });
  }
  frame();
  function sample() {
    assert.equal(w.tick, ++last);
    assert.ok(w.tick <= stop);
    let changed = false;
    if (!death) {
      if (b.massPoints !== points) {
        const lost = points.filter(p => !b.massPoints.includes(p));
        if (lost.length) {
          const expired = lost.filter(p => p.ageTicks - (p.renewedTicks ?? 0) >= p.maxAgeTicks);
          losses.push({ tick: w.tick, lost: lost.map(p => ids.get(p)), expired: expired.map(p => ids.get(p)) });
          changed = true;
        }
      }
      points = b.massPoints;
      if (!w.living.has(plan.id)) death = w.tick;
      else {
        for (const p of points) if (!ids.has(p)) ids.set(p, ids.size + 1);
        if (changed || w.tick % 6 === 0 || Math.abs(w.tick - due) <= 1 || w.tick === stop) frame();
      }
    }
    if (w.tick === due) {
      openingSolar = b.energyGainedFromPhotosynthesis;
      priorEnergy = b.creatureEnergy;
      spent = b.energyCostFromRenewal;
      if (!death) {
        const present = new Set(b.massPoints.filter(p => branch.has(p)));
        arm = limbFunction(w, b, present);
        activity = limbFunction(w, b, new Set(b.massPoints));
      }
    } else if (w.tick > due) {
      arm?.sample(w);
      activity?.sample(w);
      if (!death && b.massPoints.includes(support)) armExposure++;
    }
  }
  function result() {
    assert.equal(last, stop);
    if (omit) assert.equal(omit.renewedTicks, originalCredit);
    assert.ok(Math.abs((b.energyGainedFromPhotosynthesis - openingSolar) - solar) < 1e-7);
    closing = death ? null : b.creatureEnergy;
    const event = losses.find(e => e.lost.includes(plan.support.cell));
    return { start, due, stop, mode, death, losses, supportLost: event?.tick ?? null,
      supportExpired: event?.expired.includes(plan.support.cell) ?? false,
      supportTicks: armExposure, sun: solar, branchSun: branchSolar,
      renewal: b.energyCostFromRenewal - spent, energyAtDue: death && death <= due ? null : priorEnergy,
      energyAtEnd: closing, branch: arm?.summary() ?? null, bodyAtDue: activity?.summary() ?? null, frames };
  }
  return { trial, sample, result, stop };
}

export async function replaySupports(w, plans, gpu) {
  if (!plans.length) return [];
  const seed = w.seed, scale = w.scale, tick = w.tick, rules = w.rules;
  const original = await digest(w);
  const blob = await new Response(checkpointFrames(w)).blob();
  async function run(subset, mode) {
    const copy = await loadFrames(blob.stream(), undefined, { gpu });
    try {
      assert.equal(await digest(copy), original);
      const tracks = subset.map(p => followSupport(copy, p, mode));
      const stop = Math.max(...tracks.map(t => t.stop));
      // Only untreated baselines can share a run. Every intervention gets
      // a separate copy, so two subjects can never affect each other's test.
      assert.ok(mode === 'normal' || tracks.length === 1);
      const trial = tracks.length === 1 ? tracks[0].trial : {
        light(b, p, value) { for (const t of tracks) t.trial.light(b, p, value); },
      };
      Object.defineProperty(copy.state.spatialGrid, 'renewalTrial', { value: trial, configurable: true });
      const rows = new Map();
      while (copy.tick < stop) {
        await advance(copy, gpu);
        for (const [i, t] of tracks.entries()) if (copy.tick <= t.stop) {
          t.sample();
          if (copy.tick === t.stop) rows.set(subset[i].id, t.result());
        }
      }
      return rows;
    } finally { copy.dispose(); }
  }
  const base = await run(plans, 'normal');
  const results = [];
  for (const p of plans) {
    const row = { seed, scale, tick, rules, original, plan: p, normal: base.get(p.id) };
    for (const mode of ['support', 'comparison']) {
      row[mode] = (await run([p], mode)).get(p.id);
      assert.deepEqual(row[mode].frames[0], row.normal.frames[0]);
    }
    results.push(row);
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    out: { type: 'string' }, 'native-gpu': { type: 'boolean' }, list: { type: 'boolean' },
  } });
  assert.ok(positionals.length && (values.out || values.list), 'Supply saves and --out DIR or --list');
  const gpu = values['native-gpu'] ? await nativeFlowProvider() : false;
  if (!values.list) await mkdir(values.out, { recursive: true });
  const seen = new Map();
  for (const file of positionals) {
    const w = await readWorld(file, undefined, { gpu });
    try {
      assert.ok(w.rules >= RENEWAL_RULES && !!w.fluid.solver === !!gpu);
      const name = [w.habitat, w.seed, w.scale, w.rules].join('-');
      if (!seen.has(name)) seen.set(name, { tick: -1, ids: new Set() });
      const cohort = seen.get(name);
      assert.ok(w.tick > cohort.tick, 'Pass saves from the same run in chronological order');
      cohort.tick = w.tick;
      const plans = [];
      for (const body of w.population) if (!cohort.ids.has(body.id)) {
        const p = supportPair(body);
        if (p) { plans.push(p); cohort.ids.add(p.id); }
      }
      console.log(JSON.stringify({ name, tick: w.tick, living: w.population.length, plans }));
      if (values.list) continue;
      const rows = await replaySupports(w, plans, gpu);
      for (const row of rows) await writeFile(join(values.out, name+'-'+row.tick+'-'+row.plan.id+'.json'), JSON.stringify(row));
    } finally { w.dispose(); }
  }
}
